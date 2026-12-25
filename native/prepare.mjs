import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

export const base = "cefdc9eddc68f7d47cb32d0dd6df387fe5f6e2ca";

export function prepare(input) {
  const c = structuredClone(input);
  if (c.identifier !== "com.bilingify.readest" || !c.plugins?.updater ||
      !c.plugins["deep-link"] || !c.bundle || !c.build)
    throw Error("Unexpected upstream configuration");
  c.productName = "Margivo";
  c.mainBinaryName = "margivo";
  c.identifier = "io.github.farzadtaherzade.margivo";
  c.build.beforeBuildCommand = "pnpm build";
  c.bundle.createUpdaterArtifacts = false;
  delete c.plugins.updater;
  c.plugins["deep-link"] = {
    desktop: { schemes: ["margivo"] },
    mobile: [{ scheme: ["margivo"], appLink: false }],
  };
  return c;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw Error("Supply a Readest checkout");
  const root = resolve(process.argv[2]);
  const git = (...args) => execFileSync("git", ["-C", root, ...args], {encoding:"utf8"}).trim();
  const path = "apps/readest-app/src-tauri/tauri.conf.json";
  if (git("rev-parse","HEAD") !== base || git("status","--porcelain","--",path))
    throw Error("Expected unchanged Readest v0.12.26 configuration");
  const config = prepare(JSON.parse(readFileSync(join(root,path),"utf8")));
  const output = new URL("./tauri.review.json",import.meta.url);
  writeFileSync(output,JSON.stringify(config,null,2)+"\n",{flag:"wx"});
  console.log("Created native/tauri.review.json for inspection only.");
}
