import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { mkdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { sqlite } from "./sqlite.mjs";
import { createApi } from "./api.mjs";
const env = process.env,
  port = Number(env.PORT || 8787),
  hostname = env.HOST || "127.0.0.1";
if (!env.MARGIVO_PASSWORD) {
  if (hostname !== "127.0.0.1")
    throw Error("Set MARGIVO_PASSWORD before exposing a network listener");
  env.MARGIVO_PASSWORD = randomBytes(16).toString("hex");
  console.log("Temporary password:", env.MARGIVO_PASSWORD);
}
if (env.MARGIVO_PASSWORD.length < 16) throw Error("Use 16+ characters");
mkdirSync("data", { recursive: true });
const app = createApi(sqlite("data/margivo.sqlite"), env);
app.use("*", serveStatic({ root: "./dist" }));
serve({ fetch: app.fetch, port, hostname }, () =>
  console.log("Margivo http://" + hostname + ":" + port + "  username: reader"),
);
