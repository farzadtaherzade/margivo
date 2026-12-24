import { Hono } from "hono";
import { basicAuth } from "hono/basic-auth";
import { bodyLimit } from "hono/body-limit";
import { archive } from "./github.mjs";
const unit = 1048576;
const valid = (id) => /^[a-f0-9]{64}$/.test(id);
const xml = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const clean = (s, n = 240) =>
  typeof s === "string"
    ? s
        .replace(/[\x00-\x1f]/g, "")
        .trim()
        .slice(0, n)
    : "";
function metadata(m) {
  return JSON.stringify({
    title: clean(m.title) || "Untitled",
    author: clean(m.author),
    tags: clean(m.tags),
    folder: clean(m.folder),
    collection: clean(m.collection),
    favorite: !!m.favorite,
    queued: !!m.queued,
    rank: Number(m.rank) || 0,
  });
}
const unpack = (b) => ({
  ...b,
  ...JSON.parse(b.metadata),
  reading: JSON.parse(b.reading),
  metadata: undefined,
});
export function createApi(db, env, services = {}) {
  const app = new Hono();
  app.get("/healthz", (c) => c.text("ok"));
  services.login?.(app, env);
  const stmt = (sql, ...p) =>
    p.length ? db.prepare(sql).bind(...p) : db.prepare(sql);
  const one = (...args) => stmt(...args).first();
  const all = async (...args) => (await stmt(...args).all()).results;
  const run = async (...args) => (await stmt(...args).run()).meta.changes;
  const find = (id) => one("SELECT * FROM books WHERE id=?", id);
  const chunk = async (id, i) =>
    (await one("SELECT payload FROM parts WHERE id=? AND idx=?", id, i))
      .payload;
  const configured = !!(env.MARGIVO_TOKEN && env.MARGIVO_REPO);
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    if (
      c.req.method === "POST" &&
      (c.req.header("X-Margivo") !== "1" ||
        (c.req.header("Origin") &&
          new URL(c.req.header("Origin")).host !== c.req.header("host")))
    )
      return c.text("Forbidden", 403);
    if (!env.MARGIVO_PASSWORD || env.MARGIVO_PASSWORD.length < 16)
      return c.text("Set a password of at least 16 characters", 503);
    if (c.get("ownerSession")) return next();
    return basicAuth({ username: "reader", password: env.MARGIVO_PASSWORD })(
      c,
      next,
    );
  });
  app.use("/api/*", bodyLimit({ maxSize: unit + 4096 }));
  app.get("/api/library", async (c) => {
    const books = await all(
      "SELECT id,metadata,pages,bytes,added,touched,revision,backed,reading,archived FROM books ORDER BY added DESC",
    );
    return c.json({
      books: books.map(unpack),
      activity: await all(
        "SELECT * FROM activity WHERE at>?",
        Date.now() - 365 * 86400000,
      ),
      settings: JSON.parse(
        (await one("SELECT value FROM settings WHERE id=1"))?.value || "{}",
      ),
      configured,
      session: !!c.get("ownerSession"),
      sync: services.sync?.status(),
    });
  });
  app.post("/api/settings", async (c) => {
    const s = await c.req.text();
    if (s.length > 16000 || !Array.isArray(JSON.parse(s).widgets))
      return c.text("Invalid settings", 400);
    await run("INSERT OR REPLACE INTO settings VALUES(1,?)", s);
    return c.json(true);
  });
  app.post("/api/part/:id/:i", async (c) => {
    const { id, i } = c.req.param(),
      idx = Number(i);
    const buf = await c.req.arrayBuffer();
    if (
      !valid(id) ||
      !Number.isInteger(idx) ||
      idx < 0 ||
      idx >= 100 ||
      !buf.byteLength ||
      buf.byteLength > unit ||
      (!idx && new TextDecoder().decode(buf.slice(0, 5)) !== "%PDF-")
    )
      return c.text("Invalid PDF chunk", 400);
    await run(
      "INSERT OR IGNORE INTO parts VALUES(?,?,?,?)",
      id,
      idx,
      buf,
      Date.now(),
    );
    return c.json(true);
  });
  app.post("/api/import", async (c) => {
    const b = await c.req.json();
    if (
      !valid(b.id) ||
      !Number.isInteger(b.pages) ||
      b.pages < 1 ||
      !Number.isInteger(b.bytes) ||
      b.bytes < 5 ||
      b.bytes > 100 * unit ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.cover) ||
      b.cover.length > 300000
    )
      return c.text("Invalid PDF or cover", 400);
    const pieces = await all(
      "SELECT idx,length(payload) AS n FROM parts WHERE id=? ORDER BY idx",
      b.id,
    );
    if (
      pieces.length !== Math.ceil(b.bytes / unit) ||
      pieces.some(
        (p, i) => p.idx !== i || p.n !== Math.min(unit, b.bytes - i * unit),
      )
    )
      return c.text("Incomplete upload", 400);
    const n = await run(
      "INSERT OR IGNORE INTO books(id,metadata,cover,bytes,pages,added,touched) VALUES(?,?,?,?,?,?,?)",
      b.id,
      metadata(b),
      b.cover,
      b.bytes,
      b.pages,
      Date.now(),
      0,
    );
    return n ? c.json(true) : c.text("Already in library", 409);
  });
  app.get("/api/cover/:id", async (c) => {
    const b = await find(c.req.param("id"));
    if (!b) return c.notFound();
    return new Response(
      Uint8Array.from(atob(b.cover.split(",")[1]), (ch) => ch.charCodeAt(0)),
      { headers: { "Content-Type": "image/jpeg" } },
    );
  });
  app.post("/api/edit/:id", async (c) => {
    const b = await c.req.json();
    const n = await run(
      "UPDATE books SET metadata=?,archived=?,revision=revision+1 WHERE id=? AND revision=?",
      metadata(b),
      b.archived ? 1 : 0,
      c.req.param("id"),
      b.revision,
    );
    return n ? c.json(true) : c.text("Book changed. Refresh and retry.", 409);
  });
  app.post("/api/read/:id", async (c) => {
    const id = c.req.param("id"),
      b = await find(id);
    if (!b) return c.notFound();
    const { page, pins, boxes, rev } = await c.req.json();
    const ok = (n) => Number.isInteger(n) && n >= 1 && n <= b.pages;
    if (
      !ok(page) ||
      !Array.isArray(pins) ||
      !pins.every(ok) ||
      !Array.isArray(boxes) ||
      !boxes.every(
        (r) =>
          r &&
          ok(r.p) &&
          [r.x, r.y, r.w, r.h].every(
            (n) => Number.isFinite(n) && n >= 0 && n <= 1,
          ),
      )
    )
      return c.text("Invalid marks", 400);
    if (JSON.parse(b.reading).rev !== rev)
      return c.text(
        "Position changed on another device. Reload before continuing.",
        409,
      );
    const reading = { page, pins, boxes, rev: rev + 1 };
    const n = await run(
      "UPDATE books SET reading=?,touched=?,revision=revision+1 WHERE id=? AND reading=?",
      JSON.stringify(reading),
      Date.now(),
      id,
      b.reading,
    );
    return n ? c.json(reading) : c.text("Reading conflict. Reload.", 409);
  });
  app.post("/api/activity/:id", async (c) => {
    const { event, seconds, pages } = await c.req.json(),
      id = c.req.param("id");
    if (
      !valid(id) ||
      !Number.isInteger(seconds) ||
      seconds < 0 ||
      seconds > 60 ||
      ![0, 1].includes(pages) ||
      !/^[-a-f0-9]{36}$/.test(event)
    )
      return c.text("Bad event", 400);
    await db.batch([
      stmt(
        "INSERT OR IGNORE INTO activity VALUES(?,?,?,?,?)",
        event,
        id,
        Date.now(),
        seconds,
        pages,
      ),
      stmt("UPDATE books SET revision=revision+1 WHERE id=?", id),
    ]);
    return c.json(true);
  });
  app.post("/api/sync", async (c) => {
    if (!services.sync) return c.text("Automatic sync is disabled", 400);
    await services.sync.run();
    return c.json(services.sync.status());
  });
  app.post("/api/backup/:id", async (c) => {
    if (services.sync) return c.text("Use Sync now instead", 409);
    const id = c.req.param("id"),
      b = await find(id);
    if (!b || !configured)
      return c.text("Configure a private repository first", 400);
    try {
      const sha = await archive(
        env,
        b,
        (i) => chunk(id, i),
        await all("SELECT * FROM activity WHERE book=?", id),
      );
      await run(
        "UPDATE books SET backed=max(backed,?) WHERE id=?",
        b.revision,
        id,
      );
      return c.json({ sha });
    } catch (e) {
      return c.text("Backup pending. " + e.message, 502);
    }
  });
  app.get("/opds", async (c) => {
    const url = new URL(c.req.url).origin;
    const rows = await all(
      "SELECT id,metadata,bytes,added,touched FROM books WHERE archived=0 ORDER BY added DESC",
    );
    const date = (b) => new Date(Math.max(b.added, b.touched)).toISOString();
    return c.body(
      `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><id>${url}/opds</id><title>Margivo</title><updated>${rows.length ? date(rows[0]) : new Date(0).toISOString()}</updated><link rel="self" href="${url}/opds" type="application/atom+xml;profile=opds-catalog;kind=acquisition"/>${rows
        .map((b) => {
          const m = JSON.parse(b.metadata);
          return `<entry><id>urn:sha256:${b.id}</id><title>${xml(m.title)}</title><author><name>${xml(m.author || "Unknown")}</name></author><updated>${date(b)}</updated><link rel="http://opds-spec.org/image" type="image/jpeg" href="${url}/api/cover/${b.id}"/><link rel="http://opds-spec.org/acquisition" type="application/pdf" href="${url}/pdf/${b.id}.pdf" length="${b.bytes}"/></entry>`;
        })
        .join("")}</feed>`,
      200,
      {
        "Content-Type":
          "application/atom+xml;profile=opds-catalog;kind=acquisition;charset=utf-8",
      },
    );
  });
  app.get("/pdf/:file", async (c) => {
    const id = c.req.param("file").replace(/\.pdf$/, ""),
      b = await find(id);
    if (!b) return c.notFound();
    const range = /^bytes=(\d*)-(\d*)$/.exec(c.req.header("Range") || "");
    let start = 0,
      end = b.bytes - 1;
    if (range) {
      start = range[1]
        ? Number(range[1])
        : Math.max(0, b.bytes - Number(range[2]));
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
      if (start > end)
        return c.body(null, 416, { "Content-Range": "bytes */" + b.bytes });
      c.header("Content-Range", `bytes ${start}-${end}/${b.bytes}`);
    }
    let i = Math.floor(start / unit);
    const stream = new ReadableStream({
      async pull(controller) {
        const offset = i * unit;
        if (offset > end) return controller.close();
        const bytes = new Uint8Array(await chunk(id, i++));
        controller.enqueue(
          bytes.subarray(Math.max(0, start - offset), end - offset + 1),
        );
      },
    });
    const title =
      Array.from(
        String(JSON.parse(b.metadata).title || "Book")
          .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
          .replace(/\.pdf$/i, "")
          .trim(),
      )
        .slice(0, 120)
        .join("") || "Book";
    const filename = encodeURIComponent(title.toWellFormed()).replace(
      /['()*]/g,
      (ch) => "%" + ch.charCodeAt(0).toString(16).toUpperCase(),
    );
    return c.body(stream, range ? 206 : 200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${id}.pdf"; filename*=UTF-8''${filename}.pdf`,
      "Accept-Ranges": "bytes",
      "Content-Length": String(end - start + 1),
    });
  });
  return app;
}
