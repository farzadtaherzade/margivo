import { build } from "esbuild";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { GitShelf } from "../native/GitShelf.ts";

// Exercise the pinned upstream engine offline. Replace platform-specific dependencies only.
const src = resolve(
  process.argv[2] || "../Margivo-Native",
  "apps/readest-app/src",
);
const mocks = {
  "@/libs/document": "export const EXTS={PDF:'pdf'}",
  "@/utils/misc": "export const makeSafeFilename=s=>s",
  "@/utils/book":
    "export const pickFresherGroup=b=>b,bookGroupDiffers=()=>false",
  "@/utils/ttsPacks": "export const mergeTTSPacks=(a,b)=>a||b",
  "@/utils/progress": "export const resolveReferencePageCount=(a,b)=>a||b",
};
const bundle = await build({
  entryPoints: [src + "/services/sync/file/engine.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
  plugins: [
    {
      name: "fixture",
      setup(b) {
        b.onResolve({ filter: /^@\// }, ({ path }) =>
          path in mocks
            ? { path, namespace: "fixture" }
            : { path: src + path.slice(1) + ".ts" },
        );
        b.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: mocks[path],
        }));
      },
    },
  ],
});
const { FileSyncEngine } = await import(
  "data:text/javascript;base64," +
    Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);
const files = new Map(),
  blobs = new Map();
let rev = 1;
async function send(url, opts) {
  const body = opts.body && JSON.parse(opts.body);
  if (url.endsWith("/git/blobs")) {
    const sha = String(blobs.size + 1);
    blobs.set(sha, body.content);
    return Response.json({ sha });
  }
  if (url.includes("/git/blobs/")) {
    const sha = url.split("/").pop();
    return Response.json({ encoding: "base64", sha, content: blobs.get(sha) });
  }
  if (url.endsWith("?recursive=1"))
    return Response.json({
      tree: [...files].map(([path, sha]) => ({
        path,
        sha,
        type: "blob",
        mode: "100644",
        size: Buffer.from(blobs.get(sha), "base64").length,
      })),
    });
  if (url.endsWith("/git/trees"))
    for (const item of body.tree) files.set(item.path, item.sha);
  if (url.endsWith("/git/commits"))
    return Response.json({ sha: String(rev + 1) });
  if (opts.method === "PATCH") rev++;
  return Response.json({
    private: true,
    default_branch: "main",
    sha: String(rev),
    commit: { tree: { sha: "base" } },
  });
}
const bytes = Uint8Array.from(readFileSync("public/samples/0.pdf")).buffer;
const book = {
  hash: "abc123",
  format: "PDF",
  title: "Sample",
  author: "Studio",
  updatedAt: 100,
  createdAt: 100,
  downloadedAt: 100,
};
const remote = () => new GitShelf("me/test", "test", send).connect();
const writer = new FileSyncEngine(await remote(), {
  loadBookFile: async () => ({ bytes, size: bytes.byteLength }),
  loadBookCover: async () => null,
  loadConfig: async () => ({ progress: [2, 4], updatedAt: 100, booknotes: [] }),
  markBooksUploaded: async () => {},
});
const result = await writer.syncLibrary([book], {
  deviceId: "desktop",
  syncBooks: true,
  concurrency: 1,
});
assert.equal(result.failures, 0);
assert.equal(result.filesUploaded, 1);
assert.ok(!result.indexPushFailed);
let added, saved, position;
const reader = new FileSyncEngine(await remote(), {
  addBookToLibrary: async (b) => {
    added = b;
  },
  saveBookConfig: async (_, c) => {
    position = c.progress;
  },
  loadConfig: async () => null,
  saveBookFile: async (_, data) => {
    saved = data;
  },
});
const pulled = await reader.syncLibrary([], {
  deviceId: "phone",
  syncBooks: true,
  concurrency: 1,
});
assert.equal(pulled.failures, 0);
assert.equal(added.title, book.title);
assert.equal(saved, undefined);
assert.equal(await reader.downloadBookFile(added), true);
assert.deepEqual(saved, bytes);
assert.deepEqual(position, [2, 4]);
console.log(
  "Passed: upstream index, progress, on-demand PDF download and byte equality.",
);
