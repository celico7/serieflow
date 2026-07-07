import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const allowedTmdbRoutes = [/^\/search\/tv$/, /^\/tv\/\d+$/, /^\/tv\/\d+\/season\/\d+$/];
const allowedTmdbQueryParams = new Set(["query", "language", "include_adult", "page", "append_to_response"]);
const allowedAppendToResponse = new Set(["credits", "watch/providers"]);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const tmdbToken = env.TMDB_TOKEN || env.TMDB_READ_TOKEN || "";
  const tmdbApiKey = env.TMDB_API_KEY || "";

  return {
    plugins: [react()],
    server: {
      host: "127.0.0.1",
      port: 5173,
      proxy: {
        "/api/tmdb": {
          target: "https://api.themoviedb.org/3",
          changeOrigin: true,
          configure(proxy) {
            proxy.on("proxyReq", (proxyReq) => {
              if (tmdbToken) proxyReq.setHeader("Authorization", `Bearer ${tmdbToken}`);
            });
          },
          rewrite(path) {
            const requestUrl = new URL(path, "http://serieflow.local");
            const route = requestUrl.searchParams.get("path") || "";
            if (!allowedTmdbRoutes.some((pattern) => pattern.test(route))) return "/serieflow-blocked";
            const queryParams = new URLSearchParams();
            requestUrl.searchParams.forEach((value, key) => {
              if (key === "path" || !allowedTmdbQueryParams.has(key)) return;
              if (key === "append_to_response") {
                const safeAppend = value
                  .split(",")
                  .map((item) => item.trim())
                  .filter((item) => allowedAppendToResponse.has(item))
                  .join(",");
                if (safeAppend) queryParams.set(key, safeAppend);
                return;
              }
              queryParams.set(key, value);
            });
            if (tmdbApiKey && !tmdbToken) queryParams.set("api_key", tmdbApiKey);
            const query = queryParams.toString();
            return `${route}${query ? `?${query}` : ""}`;
          },
        },
      },
    },
  };
});
