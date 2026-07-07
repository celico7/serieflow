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
    plugins: [react(), localTmdbProxy(tmdbToken, tmdbApiKey)],
    server: {
      host: "127.0.0.1",
      port: 5173,
    },
  };
});

function localTmdbProxy(tmdbToken: string, tmdbApiKey: string) {
  return {
    name: "serieflow-local-tmdb-proxy",
    configureServer(server) {
      server.middlewares.use("/api/tmdb", async (request, response) => {
        const requestUrl = new URL(request.url || "", "http://serieflow.local");
        const route = requestUrl.searchParams.get("path") || "";
        if (!allowedTmdbRoutes.some((pattern) => pattern.test(route))) {
          sendJson(response, 400, { error: "Route TMDB non autorisée." });
          return;
        }

        if (!tmdbToken && !tmdbApiKey) {
          sendJson(response, 500, { error: "TMDB_TOKEN n'est pas configuré côté serveur local. Ajoute-le dans .env puis redémarre npm run dev." });
          return;
        }

        const tmdbUrl = new URL(`https://api.themoviedb.org/3${route}`);
        requestUrl.searchParams.forEach((value, key) => {
          if (key === "path" || !allowedTmdbQueryParams.has(key)) return;
          if (key === "append_to_response") {
            const safeAppend = value
              .split(",")
              .map((item) => item.trim())
              .filter((item) => allowedAppendToResponse.has(item))
              .join(",");
            if (safeAppend) tmdbUrl.searchParams.set(key, safeAppend);
            return;
          }
          tmdbUrl.searchParams.set(key, value);
        });
        if (tmdbApiKey && !tmdbToken) tmdbUrl.searchParams.set("api_key", tmdbApiKey);

        try {
          const tmdbResponse = await fetch(tmdbUrl, {
            headers: tmdbToken ? { Authorization: `Bearer ${tmdbToken}` } : {},
          });
          const payload = await tmdbResponse.json().catch(() => ({}));
          sendJson(response, tmdbResponse.status, payload);
        } catch {
          sendJson(response, 502, { error: "Impossible de joindre TMDB depuis le serveur local." });
        }
      });
    },
  };
}

function sendJson(response, status: number, payload: unknown) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(payload));
}
