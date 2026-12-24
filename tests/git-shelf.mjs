import { GitShelf } from "../native/GitShelf.ts";
import assert from "node:assert/strict";
import test from "node:test";
const path = "/Margivo/Readest/books/abc/book.epub";
test("refuse a public or truncated archive before sending content", async () => {
  for (const info of [
    { private: false },
    {
      private: true,
      default_branch: "main",
      commit: { tree: { sha: "base" } },
      truncated: true,
    },
  ]) {
    await assert.rejects(
      new GitShelf("me/books", "test", async (_, opts) => {
        assert.equal(opts.method, "GET");
        return Response.json(info);
      }).connect(),
      /private|incomplete/,
    );
  }
});
test("round-trip Unicode and binary content and preserve state when branch moves", async () => {
  let head = "base",
    deny = false;
  const blobs = new Map();
  const send = async (url, o) => {
    const data = o.body && JSON.parse(o.body);
    if (url.endsWith("/git/blobs")) {
      const sha = String(blobs.size + 1);
      blobs.set(sha, data.content);
      return Response.json({ sha });
    }
    if (url.includes("/git/blobs/")) {
      const sha = url.split("/").pop();
      return Response.json({
        encoding: "base64",
        sha,
        content: blobs.get(sha),
      });
    }
    if (url.endsWith("/git/commits")) {
      assert.deepEqual(data.parents, [head]);
      return Response.json({ sha: head + "x" });
    }
    if (o.method === "PATCH") {
      assert.equal(data.force, false);
      if (deny) return new Response("", { status: 409 });
      head = data.sha;
    }
    return Response.json({
      private: true,
      default_branch: "main",
      tree: [],
      sha: head,
      commit: { tree: { sha: "tree" } },
    });
  };
  const shelf = await new GitShelf("me/books", "test", send).connect();
  const index = "/Margivo/Readest/library.json";
  await Promise.all([
    shelf.writeText(index, "کتاب"),
    shelf.writeBinary(path, new Uint8Array([0, 255, 42]).buffer),
  ]);
  assert.equal(await shelf.readText(index), "کتاب");
  assert.deepEqual(
    [...new Uint8Array(await shelf.readBinary(path))],
    [0, 255, 42],
  );
  assert.equal((await shelf.list("/Margivo/Readest/books"))[0].name, "abc");
  assert.equal((await shelf.list("/Margivo/Readest/books/abc"))[0].path, path);
  const invalid = await new GitShelf("me/books", "test", send).connect();
  await assert.rejects(invalid.writeText("/Margivo/Readest/../oops", "x"));
  deny = true;
  await assert.rejects(shelf.writeText(index, "bad"), /409/);
  assert.throws(() => shelf.checkTransfer(), /409/);
  assert.equal(await shelf.readText(index), "کتاب");
});
