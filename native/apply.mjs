import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { base, prepare } from "./prepare.mjs";

if (!process.argv[2])
  throw Error("Provide a clean checkout of Readest v0.12.26");
const root = resolve(process.argv[2]);
const git = (...args) =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
if (git("rev-parse", "HEAD") !== base) throw Error("Unexpected base commit");
const prefix = "apps/readest-app/";
const file = (p) => join(root, prefix, p);
const load = (p) => readFileSync(file(p), "utf8").replace(/\r\n/g, "\n");
const page = "src/app/library/page.tsx",
  conf = "src-tauri/tauri.conf.json",
  rust = "src-tauri/src/lib.rs";
const win = "src-tauri/tauri.windows.conf.json";
const copies = ["Margivo.tsx", "GitShelf.ts", "reading.ts", "setup.ts", "margivo.css"];
if (
  git(
    "status",
    "--porcelain",
    "--",
    ...[page, conf, rust, win, "package.json"].map((p) => prefix + p),
  ) ||
  copies.some((p) => existsSync(file("src/app/library/" + p)))
)
  throw Error("Use an unmodified checkout. No changes written.");
let source = load(page);
function replace(a, b) {
  if (source.split(a).length !== 2)
    throw Error("Missing or ambiguous library insertion point: " + a);
  source = source.replace(a, b);
}
replace(
  "import LibraryHeader from",
  "import Margivo from './Margivo';\nimport LibraryHeader from",
);
replace(
  "  const showBookshelf = libraryLoaded || libraryBooks.length > 0;",
  "  const showBookshelf = libraryLoaded || libraryBooks.length > 0;",
);
replace(
  "  const { token, user } = useAuth();",
  "  const [advanced, setAdvanced] = useState(false);\n  const { token, user } = useAuth();",
);
replace(
  "      {currentVirtualGroup && (\n        <GroupHeader",
  "      {advanced && currentVirtualGroup && (\n        <GroupHeader",
);
replace(
  "      {showBookshelf && (",
  `      {advanced && <button className="btn btn-sm" onClick={()=>setAdvanced(false)}>Back to Margivo</button>}
      {!advanced && showBookshelf && <Margivo
        books={libraryBooks}
        open={book=>setPendingNavigationBookIds([book.hash])}
        details={handleShowDetailsBook}
        importFiles={handleImportBooksFromFiles}
        preferences={()=>setSettingsDialogOpen(true)}
        advanced={()=>setAdvanced(true)}
      />}
      {advanced && showBookshelf && (`,
);
const config = prepare(JSON.parse(load(conf)));
config.version = "0.1.2-alpha";
delete config.bundle.windows.nsis.installerHooks;
config.bundle.windows.nsis.installMode = "currentUser";
const windows = JSON.parse(load(win));
delete windows.bundle.resources;
const pkg=JSON.parse(load("package.json"));
pkg.version=config.version;
for (const name of Object.keys(pkg.scripts)) {
  pkg.scripts[name]=pkg.scripts[name].replace("npx postcss ", "node ./node_modules/postcss-cli/index.js ");
}
const lib = load(rust).replaceAll("com.bilingify.readest",config.identifier)
  .replace(
    'let env_disable = std::env::var("READEST_DISABLE_UPDATER").is_ok();',
    "let env_disable = true;",
  )
  .replace(
    /#\[cfg\(desktop\)\]\s+let builder = builder\.plugin\(tauri_plugin_updater::Builder::new\(\).build\(\)\);/,
    "// Margivo alpha uses manual updates.",
  );
if (
  lib.includes("builder.plugin(tauri_plugin_updater") ||
  !lib.includes("let env_disable = true;")
)
  throw Error("Check updater integration");
for (const p of copies)
  writeFileSync(
    file("src/app/library/" + p),
    readFileSync(new URL(p, import.meta.url)),
    { flag: "wx" },
  );
for (const [p, data] of [
  ["package.json", pkg],
  [conf, config],
  [win, windows],
  [rust, lib],
  [page, source],
])
  writeFileSync(
    file(p),
    typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n",
  );
console.log("Margivo alpha applied. Reader route unchanged.");
