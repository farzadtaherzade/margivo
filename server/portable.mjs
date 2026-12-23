import { build } from "esbuild";
import { cpSync, writeFileSync, mkdirSync } from "node:fs";
mkdirSync("portable/server", { recursive: true });
for (const f of ["schema.sql", "dist", "README.md", "NOTICE.txt"])
  cpSync(f, "portable/" + f, { recursive: true });
await build({
  entryPoints: ["server/app.mjs", "server/restore.mjs"],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  outdir: "portable/server",
  outExtension: { ".js": ".mjs" },
  banner: {
    js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);",
  },
});
writeFileSync(
  "portable/Start.cmd",
  '@echo off\r\ncd /d "%~dp0"\r\nnode server/app.mjs\r\npause\r\n',
);
