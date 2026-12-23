import { createApi } from "./api.mjs";
export default {
  fetch(request, env, ctx) {
    const app = createApi(env.DB, env);
    app.get("*", (c) => env.ASSETS.fetch(c.req.raw));
    return app.fetch(request, env, ctx);
  },
};
