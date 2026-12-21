import { handleApi } from "./api.js";
import { handleComment } from "./comments.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/comment" || url.pathname === "/api/comment/") {
      return handleComment(request, env);
    }
    if (url.pathname.startsWith("/api/")) {
      const api = await handleApi(request, env);
      if (api) return api;
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },
};
