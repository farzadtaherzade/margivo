import { readdirSync, writeFileSync } from "node:fs";
writeFileSync(
  "dist/assets.json",
  JSON.stringify(readdirSync("dist/assets").map((s) => "/assets/" + s)),
);
