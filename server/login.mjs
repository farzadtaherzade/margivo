import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { randomBytes, createHash } from "node:crypto";

const providers = {
  github: [
    "https://github.com/login/oauth/authorize",
    "https://github.com/login/oauth/access_token",
    "https://api.github.com/user",
    "read:user",
  ],
  google: [
    "https://accounts.google.com/o/oauth2/v2/auth",
    "https://oauth2.googleapis.com/token",
    "https://openidconnect.googleapis.com/v1/userinfo",
    "openid email",
  ],
};
const random = () => randomBytes(32).toString("base64url");

// One Node process owns the short-lived login challenges and sessions.
export function login(app, env, send = fetch) {
  const enabled = new Map();
  for (const [name, endpoints] of Object.entries(providers)) {
    const prefix = "MARGIVO_" + name.toUpperCase() + "_";
    const [id, secret, owner] = ["CLIENT_ID", "CLIENT_SECRET", "OWNER"].map(
      (k) => env[prefix + k],
    );
    if (!id && !secret && !owner) continue;
    if (!id || !secret || !owner)
      throw Error("Incomplete " + name + " login configuration");
    enabled.set(name, { id, secret, owner, endpoints });
  }
  if (!enabled.size) return;
  const origin = new URL(env.MARGIVO_ORIGIN);
  if (origin.protocol !== "https:" || origin.origin !== env.MARGIVO_ORIGIN)
    throw Error(
      "Set MARGIVO_ORIGIN to an HTTPS origin without a trailing slash",
    );
  const options = { path: "/", secure: true, httpOnly: true, sameSite: "Lax" };
  const sid = "__Host-margivo",
    nonce = "__Host-margivo-state";
  const states = new Map(),
    sessions = new Map();
  const remember = (map, key, value, seconds) => {
    for (const [k, v] of map) if (v.until <= Date.now()) map.delete(k);
    if (map.size >= 1024) map.delete(map.keys().next().value);
    map.set(key, { ...value, until: Date.now() + 1000 * seconds });
  };
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Frame-Options", "DENY");
    if (c.req.header("host") !== origin.host)
      return c.text("Invalid host", 400);
    await next();
  });
  app.get("/auth/login", (c) =>
    c.html(
      `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in · Margivo</title><style>body{background:#fbfaf6;color:#172725;font:17px system-ui;margin:16vh auto;width:min(88%,360px)}h1{font:48px Georgia}a{display:block;color:white;text-align:center;background:#006454;padding:14px;border-radius:12px;margin:12px 0;text-decoration:none}</style><h1>Margivo</h1><p>Sign in to your private library.</p>${[...enabled.keys()].map((n) => '<a href="/auth/' + n + '">Continue with ' + (n === "github" ? "GitHub" : "Google") + "</a>").join("")}</html>`,
    ),
  );
  app.get("/auth/:name", (c) => {
    const name = c.req.param("name"),
      provider = enabled.get(name);
    if (!provider) return c.notFound();
    const state = random(),
      verifier = random(),
      binding = random();
    const redirect_uri = origin.origin + "/auth/" + name + "/callback";
    remember(states, state, { binding, verifier, redirect_uri, name }, 600);
    setCookie(c, nonce, binding, { ...options, maxAge: 600 });
    const params = new URLSearchParams({
      response_type: "code",
      client_id: provider.id,
      scope: provider.endpoints[3],
      state,
      redirect_uri,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    return c.redirect(provider.endpoints[0] + "?" + params);
  });
  app.get("/auth/:name/callback", async (c) => {
    const { state, code } = c.req.query(),
      flow = states.get(state);
    if (
      !code ||
      !flow ||
      flow.until <= Date.now() ||
      flow.name !== c.req.param("name") ||
      getCookie(c, nonce) !== flow.binding
    )
      return c.text("Login expired. Start again.", 400);
    states.delete(state);
    deleteCookie(c, nonce, options);
    const p = enabled.get(flow.name);
    const request = async (url, params) => {
      const r = await send(url, {
        ...params,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw Error();
      return r.json();
    };
    try {
      const token = await request(p.endpoints[1], {
        method: "POST",
        headers: { Accept: "application/json" },
        body: new URLSearchParams({
          client_id: p.id,
          client_secret: p.secret,
          code,
          redirect_uri: flow.redirect_uri,
          code_verifier: flow.verifier,
          grant_type: "authorization_code",
        }),
      });
      if (!token.access_token) throw Error();
      const user = await request(p.endpoints[2], {
        headers: {
          Authorization: "Bearer " + token.access_token,
          "User-Agent": "Margivo",
        },
      });
      const allowed =
        flow.name === "github"
          ? Number.isSafeInteger(user.id) && String(user.id) === p.owner
          : user.email_verified === true &&
            typeof user.email === "string" &&
            user.email.toLowerCase() === p.owner.toLowerCase();
      if (!allowed)
        return c.text("This account does not own this library.", 403);
      const key = random();
      remember(sessions, key, {}, 43200);
      setCookie(c, sid, key, { ...options, maxAge: 43200 });
      return c.redirect("/");
    } catch {
      return c.text("Sign-in failed. Check provider settings and retry.", 502);
    }
  });
  app.post("/auth/logout", (c) => {
    if (c.req.header("origin") !== origin.origin)
      return c.text("Forbidden", 403);
    sessions.delete(getCookie(c, sid));
    deleteCookie(c, sid, options);
    return c.redirect("/auth/login", 303);
  });
  app.use("*", async (c, next) => {
    const session = sessions.get(getCookie(c, sid));
    if (session?.until > Date.now()) {
      c.set("ownerSession", true);
      return next();
    }
    if (
      c.req.method === "GET" &&
      /^\/(opds|pdf\/[a-f0-9]{64}\.pdf|api\/cover\/[a-f0-9]{64})$/.test(
        c.req.path,
      )
    )
      return next();
    return c.req.path === "/"
      ? c.redirect("/auth/login")
      : c.text("Sign in again", 401);
  });
}
