import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { sqlite } from "../server/sqlite.mjs";
import { login } from "../server/login.mjs";
import { createApi } from "../server/api.mjs";
import { createSync } from "../server/sync.mjs";
const origin = "https://library.example";
const pass = "example-password-only";
for (const name of ["github", "google"])
  test(
    name + " owner login, session binding, one-use state and sign out",
    async (t) => {
      const prefix = "MARGIVO_" + name.toUpperCase() + "_";
      const env = {
        MARGIVO_ORIGIN: origin,
        MARGIVO_PASSWORD: pass,
        [prefix + "CLIENT_ID"]: "client",
        [prefix + "CLIENT_SECRET"]: "secret",
        [prefix + "OWNER"]: name === "github" ? "123" : "owner@example.org",
      };
      const db = sqlite(":memory:");
      t.after(() => db.close());
      let allowed = false;
      const app = createApi(db, env, {
        login: (a, e) =>
          login(a, e, async (url, options) => {
            if (options.method === "POST") {
              assert.ok(options.body.get("code_verifier"));
              return Response.json({ access_token: "test" });
            }
            return Response.json({
              id: allowed ? 123 : 456,
              email: "owner@example.org",
              email_verified: allowed,
            });
          }),
      });
      const req = (path, cookie = "", method = "GET") =>
        app.request(origin + path, {
          method,
          headers: {
            host: "library.example",
            origin,
            cookie,
            Authorization: "Basic " + btoa("reader:" + pass),
          },
        });
      assert.equal((await req("/api/library")).status, 401);
      assert.equal((await req("/opds")).status, 200);
      for (allowed of [false, true]) {
        const r = await req("/auth/" + name);
        const state = new URL(r.headers.get("location")).searchParams.get(
          "state",
        );
        const cookie = r.headers.get("set-cookie").split(";")[0];
        const path = "/auth/" + name + "/callback?code=test&state=" + state;
        assert.equal((await req(path)).status, 400);
        const result = await req(path, cookie);
        assert.equal(result.status, allowed ? 302 : 403);
        assert.equal((await req(path, cookie)).status, 400);
        if (!allowed) continue;
        const session = result.headers
          .getSetCookie()
          .find((s) => s.startsWith("__Host-margivo="))
          .split(";")[0];
        assert.equal((await req("/api/library", session)).status, 200);
        assert.equal((await req("/auth/logout", session, "POST")).status, 303);
        assert.equal((await req("/api/library", session)).status, 401);
      }
    },
  );

test("private sync round trip, corruption rejection and concurrent changes", async (t) => {
  const db = sqlite(":memory:"),
    peer = sqlite(":memory:");
  t.after(() => {
    db.close();
    peer.close();
  });
  const bytes = readFileSync("public/samples/1.pdf");
  const id = createHash("sha256").update(bytes).digest("hex");
  db.prepare(
    "INSERT INTO books(id,metadata,cover,bytes,pages,added,touched) VALUES(?,?,?,?,4,10,0)",
  )
    .bind(
      id,
      JSON.stringify({ title: "Sample" }),
      "data:image/jpeg;base64,YQ==",
      bytes.length,
    )
    .run();
  db.prepare("INSERT INTO parts VALUES(?,0,?,1)").bind(id, bytes).run();
  const files = new Map(),
    blobs = new Map();
  let version = 1,
    corrupt = false;
  function add(data) {
    const sha = createHash("sha1")
      .update("blob " + data.length + "\0")
      .update(data)
      .digest("hex");
    blobs.set(sha, data);
    return sha;
  }
  async function send(url, opts) {
    const body = opts.body && JSON.parse(opts.body);
    if (url.endsWith("/git/blobs"))
      return Response.json({ sha: add(Buffer.from(body.content, "base64")) });
    if (url.includes("/git/blobs/")) {
      const data = blobs.get(url.split("/").pop());
      return Response.json({
        encoding: "base64",
        content: (corrupt && data[0] === 37
          ? Buffer.alloc(data.length)
          : data
        ).toString("base64"),
      });
    }
    if (url.endsWith("?recursive=1"))
      return Response.json({
        tree: [...files].map(([path, sha]) => ({ path, sha, type: "blob" })),
      });
    if (url.endsWith("/git/trees"))
      for (const item of body.tree)
        files.set(item.path, item.sha || add(Buffer.from(item.content)));
    if (url.endsWith("/git/commits"))
      return Response.json({ sha: String(version + 1) });
    if (opts.method === "PATCH") version++;
    return Response.json({
      private: true,
      default_branch: "main",
      sha: String(version),
      commit: { tree: { sha: "base" } },
    });
  }
  const env = {
    MARGIVO_TOKEN: "fake",
    MARGIVO_REPO: "owner/private",
    MARGIVO_SYNC_MINUTES: "5",
  };
  const a = createSync(db, env, send),
    b = createSync(peer, env, send);
  await Promise.all([a.run(), a.run()]);
  assert.equal(version, 2);
  corrupt = true;
  await b.run();
  assert.ok(b.status().error);
  assert.equal(peer.prepare("SELECT * FROM books").first(), undefined);
  corrupt = false;
  await b.run();
  assert.equal(b.status().error, "");
  assert.deepEqual(
    Buffer.from(peer.prepare("SELECT payload FROM parts").first().payload),
    bytes,
  );
  const edit = (d, page) =>
    d
      .prepare(
        "UPDATE books SET reading=json_set(reading,'$.page',?),revision=revision+1",
      )
      .bind(page)
      .run();
  const page = (d) =>
    JSON.parse(d.prepare("SELECT reading FROM books").first().reading).page;
  edit(peer, 2);
  await b.run();
  await a.run();
  assert.equal(page(db), 2);
  edit(db, 3);
  edit(peer, 4);
  await a.run();
  await b.run();
  assert.match(b.status().error, /Conflicting/);
  assert.equal(page(db), 3);
  assert.equal(page(peer), 4);
});
