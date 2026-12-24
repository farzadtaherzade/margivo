import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const out = await build({
  entryPoints: ["lite/app.tsx"],
  bundle: true,
  format: "esm",
  jsx: "automatic",
  target: "es2022",
  minify: true,
  write: false,
  outdir: "dist/lite",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "inline-worker",
      setup(b) {
        b.onResolve({ filter: /pdf\.worker\.min\.mjs\?url$/ }, (args) => ({
          path: args.path,
          namespace: "worker",
        }));
        b.onLoad({ filter: /.*/, namespace: "worker" }, () => ({
          contents:
            "export default URL.createObjectURL(new Blob([" +
            JSON.stringify(
              readFileSync(
                "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs",
                "utf8",
              ),
            ) +
            "],{type:'text/javascript'}))",
        }));
      },
    },
  ],
});
const part = (ext) => out.outputFiles.find((f) => f.path.endsWith(ext)).text;
const notices = [
  "react",
  "react-dom",
  "scheduler",
  "lucide-react",
  "pdfjs-dist",
]
  .map(
    (name) =>
      name + "\n" + readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
  )
  .join("\n\n");
const html =
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Margivo Lite</title><style>' +
  part(".css") +
  '</style><div id="app"></div><script type="module">' +
  part(".js").replace(/<\/script/gi, "<\\/script") +
  "</script><template id='licenses'>" +
  notices.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
  "</template></html>";
const size = Buffer.byteLength(html);
if (size > 6245886) throw Error("Over size budget");
mkdirSync("dist/lite", { recursive: true });
writeFileSync("dist/lite/Margivo-Lite.html", html);
console.log(size, "bytes");
