import { createHash } from "node:crypto";
import { archive, connect } from "./github.mjs";

// Node/SQLite only. All writes for a downloaded book commit together.
export function createSync(db, env, send = fetch) {
  const minutes = Number(env.MARGIVO_SYNC_MINUTES || 0);
  if (minutes === 0) return;
  if (
    !Number.isInteger(minutes) ||
    minutes < 5 ||
    minutes > 1440 ||
    !env.MARGIVO_TOKEN ||
    !env.MARGIVO_REPO
  )
    throw Error(
      "Set a private repository, token and interval of 5–1440 minutes",
    );
  const stmt = (sql, ...args) => db.prepare(sql).bind(...args);
  const row = (id) => stmt("SELECT * FROM books WHERE id=?", id).first();
  const unit = 1048576;
  let running,
    last = null,
    error = "";
  async function cycle() {
    const { head, api } = await connect(env, send);
    const repo = env.MARGIVO_REPO.toLowerCase();
    const bound = stmt("SELECT value FROM settings WHERE id=2").first();
    if (bound && bound.value !== repo) throw Error("Repository changed");
    const tree = await api(
      "/git/trees/" + head.commit.tree.sha + "?recursive=1",
    );
    if (tree.truncated) throw Error("Incomplete tree");
    const files = new Map(
      tree.tree.filter((x) => x.type === "blob").map((x) => [x.path, x.sha]),
    );
    const blob = async (path) => {
      const sha = files.get(path);
      if (!sha) throw Error("Missing file");
      const data = await api("/git/blobs/" + sha);
      if (data.encoding !== "base64") throw Error("Unexpected encoding");
      return Buffer.from(data.content, "base64");
    };
    const remote = new Set();
    for (const path of files.keys()) {
      const match = /^margivo\/([a-f0-9]{64})\/book\.json$/.exec(path);
      if (match) remote.add(match[1]);
    }
    const local = stmt("SELECT id,backed FROM books").all().results;
    if (local.some((b) => b.backed && !remote.has(b.id)))
      throw Error("Missing remote book");
    stmt("INSERT OR IGNORE INTO settings VALUES(2,?)", repo).run();
    const conflicts = [];
    for (const id of remote) {
      const base = "margivo/" + id + "/",
        path = base + "book.json";
      const known = stmt("SELECT sha FROM sync_heads WHERE id=?", id).first();
      const old = row(id);
      if (old && known?.sha === files.get(path)) continue;
      const b = JSON.parse((await blob(path)).toString("utf8"));
      if (
        b.schema !== 1 ||
        b.id !== id ||
        !Number.isSafeInteger(b.revision) ||
        b.revision < 1 ||
        !Number.isInteger(b.bytes) ||
        b.bytes < 5 ||
        b.bytes > 100 * unit ||
        !Number.isInteger(b.pages) ||
        b.pages < 1 ||
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.cover) ||
        b.cover.length > 300000 ||
        ![0, 1].includes(b.archived) ||
        !Array.isArray(b.activity)
      )
        throw Error("Invalid manifest");
      const m = JSON.parse(b.metadata),
        reading = JSON.parse(b.reading);
      if (
        typeof m.title !== "string" ||
        !Number.isInteger(reading.page) ||
        reading.page < 1 ||
        reading.page > b.pages ||
        !Array.isArray(reading.boxes) ||
        !Array.isArray(reading.pins) ||
        !Number.isInteger(reading.rev)
      )
        throw Error("Invalid reading data");
      const mark = stmt(
        "INSERT OR REPLACE INTO sync_heads VALUES(?,?)",
        id,
        files.get(path),
      );
      if (
        old &&
        !known &&
        old.backed === b.revision &&
        old.backed === old.revision &&
        old.reading === b.reading &&
        old.metadata === b.metadata &&
        old.archived === b.archived
      ) {
        mark.run();
        continue;
      }
      if (
        old &&
        (!known ||
          old.revision !== old.backed ||
          b.revision <= old.backed ||
          b.bytes !== old.bytes)
      ) {
        conflicts.push(id);
        continue;
      }
      const writes = [];
      if (!old) {
        const digest = createHash("sha256");
        writes.push(stmt("DELETE FROM parts WHERE id=?", id));
        for (let i = 0; i < Math.ceil(b.bytes / unit); i++) {
          const bytes = await blob(base + String(i).padStart(3, "0") + ".part");
          if (
            bytes.length !== Math.min(unit, b.bytes - i * unit) ||
            (!i && bytes.subarray(0, 5).toString() !== "%PDF-")
          )
            throw Error("Invalid PDF");
          digest.update(bytes);
          writes.push(
            stmt("INSERT INTO parts VALUES(?,?,?,?)", id, i, bytes, Date.now()),
          );
        }
        if (digest.digest("hex") !== id) throw Error("PDF checksum mismatch");
      }
      writes.push(
        stmt(
          "INSERT OR REPLACE INTO books VALUES(?,?,?,?,?,?,?,?,?,?,?)",
          id,
          b.metadata,
          b.cover,
          b.bytes,
          b.pages,
          b.added,
          b.touched,
          b.revision,
          b.revision,
          b.reading,
          b.archived,
        ),
      );
      for (const a of b.activity)
        writes.push(
          stmt(
            "INSERT OR IGNORE INTO activity VALUES(?,?,?,?,?)",
            a.id,
            id,
            a.at,
            a.seconds,
            a.pages,
          ),
        );
      writes.push(mark);
      if (row(id)?.revision !== old?.revision) {
        conflicts.push(id);
        continue;
      }
      db.batch(writes);
    }
    let expected = head.sha;
    for (const { id } of local) {
      const b = row(id);
      if (b.revision === b.backed || conflicts.includes(id)) continue;
      let manifest;
      expected = await archive(
        env,
        b,
        (i) =>
          stmt("SELECT payload FROM parts WHERE id=? AND idx=?", id, i).first()
            .payload,
        stmt("SELECT * FROM activity WHERE book=?", id).all().results,
        send,
        expected,
        (content) => {
          manifest = content;
        },
      );
      const sha = createHash("sha1")
        .update("blob " + Buffer.byteLength(manifest) + "\0")
        .update(manifest)
        .digest("hex");
      db.batch([
        stmt("UPDATE books SET backed=? WHERE id=?", b.revision, id),
        stmt("INSERT OR REPLACE INTO sync_heads VALUES(?,?)", id, sha),
      ]);
    }
    if (conflicts.length) throw Error("Conflict");
  }
  const status = () => ({ minutes, running: !!running, last, error });
  const run = () =>
    (running ??= cycle()
      .then(() => {
        last = Date.now();
        error = "";
      })
      .catch((e) => {
        error =
          e.message === "Conflict"
            ? "Conflicting edits preserved. Review both copies."
            : "Sync paused. Check private repository access and archive integrity.";
      })
      .finally(() => {
        running = undefined;
      }));
  return { status, run };
}
