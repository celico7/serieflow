const ALLOWED_ROUTES = [/^\/search\/tv$/, /^\/tv\/\d+$/, /^\/tv\/\d+\/season\/\d+$/];
const ALLOWED_QUERY_PARAMS = new Set(["query", "language", "include_adult", "page", "append_to_response"]);
const ALLOWED_APPEND_TO_RESPONSE = new Set(["credits", "watch/providers"]);

export default async function handler(request, response) {
  const route = String(request.query.path || "");
  if (!ALLOWED_ROUTES.some((pattern) => pattern.test(route))) {
    response.status(400).json({ error: "Route TMDB non autorisée." });
    return;
  }

  const token = process.env.TMDB_TOKEN || process.env.TMDB_READ_TOKEN || "";
  const apiKey = process.env.TMDB_API_KEY || "";
  if (!token && !apiKey) {
    response.status(500).json({ error: "TMDB_TOKEN n'est pas configuré côté serveur." });
    return;
  }

  const url = new URL(`https://api.themoviedb.org/3${route}`);
  Object.entries(request.query).forEach(([key, value]) => {
    if (key === "path" || value == null) return;
    if (!ALLOWED_QUERY_PARAMS.has(key)) return;
    const queryValue = Array.isArray(value) ? value[0] : value;
    if (key === "append_to_response") {
      const safeAppend = String(queryValue)
        .split(",")
        .map((item) => item.trim())
        .filter((item) => ALLOWED_APPEND_TO_RESPONSE.has(item))
        .join(",");
      if (safeAppend) url.searchParams.set(key, safeAppend);
      return;
    }
    url.searchParams.set(key, queryValue);
  });
  if (apiKey && !token) url.searchParams.set("api_key", apiKey);

  const tmdbResponse = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const payload = await tmdbResponse.json().catch(() => ({}));
  response.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
  response.status(tmdbResponse.status).json(payload);
}
