import test from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { sqlite } from "../server/sqlite.mjs";
import { createApi } from "../server/api.mjs";
import { archive } from "../server/github.mjs";
const pass = "test-margivo-password";
function setup(t) {
  const db = sqlite(":memory:");
  t.after(() => db.close());
  const app = createApi(db, { MARGIVO_PASSWORD: pass });
  const call = (path, data, headers = {}) =>
    app.request(path, {
      method: data ? "POST" : "GET",
      headers: {
        Authorization: "Basic " + btoa("reader:" + pass),
        "X-Margivo": "1",
        ...headers,
      },
      body: data instanceof Buffer ? data : JSON.stringify(data),
    });
  return { db, call, app };
}
const bytes = Buffer.concat([
  readFileSync("public/samples/1.pdf"),
  Buffer.alloc(1048576),
]);
const id = createHash("sha256").update(bytes).digest("hex");
const book = {
  id,
  bytes: bytes.length,
  pages: 4,
  title: "A & B",
  cover: "data:image/jpeg;base64,YQ==",
};
async function seed(call) {
  for (let i = 0; i < 2; i++)
    assert.equal(
      (
        await call(
          "/api/part/" + id + "/" + i,
          bytes.subarray(i * 1048576, (i + 1) * 1048576),
        )
      ).status,
      200,
    );
  assert.equal((await call("/api/import", book)).status, 200);
}
test("owner only, cross-origin rejection and incomplete uploads", async (t) => {
  const { call, app } = setup(t);
  assert.equal((await app.request("/opds")).status, 401);
  assert.equal(
    (await call("/api/import", book, { Origin: "https://other.invalid" }))
      .status,
    403,
  );
  assert.equal((await call("/api/import", book)).status, 400);
});
test("duplicate detection, OPDS escaping and range across chunks", async (t) => {
  const { call } = setup(t);
  await seed(call);
  assert.equal((await call("/api/import", book)).status, 409);
  assert.match(await (await call("/opds")).text(), /A &amp; B/);
  const r = await call("/pdf/" + id + ".pdf", undefined, {
    Range: "bytes=1048572-1048580",
  });
  assert.equal(r.status, 206);
  assert.match(r.headers.get("Content-Disposition"), /filename\*=UTF-8''A%20%26%20B\.pdf/);
  assert.deepEqual(
    Buffer.from(await r.arrayBuffer()),
    bytes.subarray(1048572, 1048581),
  );
  assert.equal(
    (await call("/pdf/" + id + ".pdf", undefined, { Range: "bytes=9999999-" }))
      .status,
    416,
  );
});
test("stale device cannot wipe reading progress", async (t) => {
  const { call } = setup(t);
  await seed(call);
  const update = { page: 2, rev: 0, pins: [2], boxes: [] };
  assert.equal((await call("/api/read/" + id, update)).status, 200);
  assert.equal((await call("/api/read/" + id, update)).status, 409);
  const library = await (await call("/api/library")).json();
  assert.deepEqual(library.books[0].reading.pins, [2]);
  assert.equal(
    (await call("/api/edit/" + id, { ...book, revision: 1 })).status,
    409,
  );
});
test("refuse public archive and restore mocked private Git tree to clean SQLite", async (t) => {
  const { db, call } = setup(t);
  await seed(call);
  const row = db.prepare("SELECT * FROM books").first(),
    env = { MARGIVO_REPO: "me/archive", MARGIVO_TOKEN: "test" };
  await assert.rejects(
    archive(env, row, null, [], async () => Response.json({ private: false })),
    /private/,
  );
  const dir = mkdtempSync(tmpdir() + "/margivo-");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(dir + "/margivo/" + id, { recursive: true });
  const blobs = [];
  let patched = false;
  await archive(
    env,
    row,
    (i) =>
      db.prepare("SELECT payload FROM parts WHERE idx=?").bind(i).first()
        .payload,
    [],
    async (url, options) => {
      const data = options.body && JSON.parse(options.body);
      if (url.endsWith("/blobs"))
        return Response.json({
          sha: blobs.push(Buffer.from(data.content, "base64")) - 1,
        });
      if (url.endsWith("/trees"))
        for (const item of data.tree)
          writeFileSync(dir + "/" + item.path, item.content ?? blobs[item.sha]);
      if (options.method === "PATCH") {
        assert.equal(data.force, false);
        patched = true;
      }
      return Response.json({
        private: true,
        default_branch: "main",
        sha: "sha",
        commit: { tree: { sha: "base" } },
      });
    },
  );
  assert.ok(patched);
  execFileSync(process.execPath, ["server/restore.mjs", dir, dir + "/copy.db"]);
  const copy = sqlite(dir + "/copy.db");
  assert.equal(copy.prepare("SELECT id FROM books").first().id, id);
  copy.close();
});
