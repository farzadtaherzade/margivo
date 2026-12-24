import test from "node:test";
import assert from "node:assert/strict";
import { percent, status } from "../native/reading.ts";
import { GitShelf } from "../native/GitShelf.ts";

test("rounding never moves partial books to unread or finished", () => {
  for (const [page, total, expected] of [
    [1, 500, 1],
    [199, 200, 99],
    [500, 500, 100],
    [0, 0, 0],
  ]) {
    const book = { progress: [page, total] };
    assert.equal(percent(book), expected);
    assert.equal(
      status(book),
      expected === 100 ? "finished" : expected ? "reading" : "unread",
    );
  }
});
test("explicit reading status wins over page estimates", () => {
  for (const readingStatus of ["unread", "reading", "abandoned", "finished"])
    assert.equal(status({ readingStatus, progress: [10, 20] }), readingStatus);
  assert.equal(percent({ readingStatus: "finished" }), 100);
});
test("failed downloads prevent a misleading success and subsequent index writes", async () => {
  const path = "/Margivo/Readest/books/abc/book.pdf";
  for (const size of [1, 49 * 1024 * 1024]) {
    let downloads = 0,
      writes = 0;
    const shelf = await new GitShelf(
      "me/books",
      "secret",
      async (url, opts) => {
        if (opts.method !== "GET") writes++;
        if (url.includes("/git/blobs/")) {
          downloads++;
          return new Response("secret", { status: 401 });
        }
        return Response.json({
          private: true,
          default_branch: "main",
          sha: "abc",
          commit: { tree: { sha: "base" } },
          tree: [
            {
              path: path.slice(1),
              type: "blob",
              mode: "100644",
              sha: "xyz",
              size,
            },
          ],
        });
      },
    ).connect();
    const error = size === 1 ? /401.*expired/ : /48 MiB/;
    await assert.rejects(shelf.readBinary(path), error);
    assert.throws(() => shelf.checkTransfer(), error);
    await assert.rejects(
      shelf.writeText("/Margivo/Readest/library.json", "{}"),
      error,
    );
    assert.equal(downloads, size === 1 ? 1 : 0);
    assert.equal(writes, 0);
  }
});
