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
TMDB_TOKEN=
TMDB_API_KEY=
```

Le jeton TMDB reste côté serveur. En production Vercel, renseigner `TMDB_TOKEN` ou `TMDB_API_KEY` dans les variables d'environnement du projet. Le client appelle toujours `/api/tmdb`, donc aucune variable `VITE_` n'est nécessaire pour TMDB.

En local, le fichier doit s'appeler `.env` à la racine du projet. Après ajout ou modification de `TMDB_TOKEN`, arrêter puis relancer `npm run dev`.

Test rapide du proxy local :

```text
http://127.0.0.1:5173/api/tmdb?path=/search/tv&query=killing%20eve&language=fr-FR
```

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
