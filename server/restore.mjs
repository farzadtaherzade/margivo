// Restore from an already cloned, trusted Margivo archive, into a new database.
import { readFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { sqlite } from "./sqlite.mjs";
const [repo, destination] = process.argv.slice(2);
if (!repo || !destination || existsSync(destination))
  throw Error("Provide a cloned repository and a NEW database filename");
const root = join(repo, "margivo");
const db = sqlite(destination);
try {
  for (const id of readdirSync(root)) {
    if (!/^[a-f0-9]{64}$/.test(id)) continue;
    const path = join(root, id),
      b = JSON.parse(readFileSync(join(path, "book.json"), "utf8"));
    if (
      b.schema !== 1 ||
      b.id !== id ||
      !Number.isInteger(b.bytes) ||
      b.bytes > 104857600 ||
      b.bytes < 5
    )
      throw Error("Invalid manifest");
    const h = createHash("sha256");
    const writes = [];
    for (let i = 0; i < Math.ceil(b.bytes / 1048576); i++) {
      const data = readFileSync(
        join(path, String(i).padStart(3, "0") + ".part"),
      );
      h.update(data);
      writes.push(
        db
          .prepare("INSERT INTO parts VALUES(?,?,?,?)")
          .bind(id, i, data, Date.now()),
      );
    }
    if (h.digest("hex") !== id) throw Error("Checksum mismatch: " + id);
    writes.push(
      db
        .prepare("INSERT INTO books VALUES(?,?,?,?,?,?,?,?,?,?,?)")
        .bind(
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
        db
          .prepare("INSERT INTO activity VALUES(?,?,?,?,?)")
          .bind(a.id, id, a.at, a.seconds, a.pages),
      );
    db.batch(writes);
    console.log("Restored", id);
  }
} finally {
  db.close();
}
