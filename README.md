# Serieflow Stack

Socle React pour transformer le prototype local en app synchronisée web + Android.

## Stack

- React + Vite + TypeScript
- Supabase Auth + Postgres
- Capacitor Android
- Proxy TMDB côté serveur avec `/api/tmdb`

## Démarrage

```bash
npm install
npm run dev
```

Variables utiles dans `.env` ou dans Vercel :

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_TMDB_PROXY_URL=/api/tmdb
TMDB_TOKEN=
TMDB_API_KEY=
```

Le jeton TMDB reste côté serveur. En production Vercel, renseigner `TMDB_TOKEN` ou `TMDB_API_KEY` dans les variables d'environnement du projet.

## Données

Le snapshot local est chargé depuis `public/data/serieflow-data.js`. Les ajouts depuis la recherche TMDB et les cochages locaux sont conservés en `localStorage` en attendant la connexion Supabase.

Le schéma initial est dans `supabase/schema.sql`.

## Android

```bash
npm run build
npm run cap:add:android
npm run cap:sync
npm run cap:open:android
```

`cap:add:android` demande Android Studio installé localement.
