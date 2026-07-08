# Serieflow Stack

App React privée pour suivre les séries, synchronisée via Supabase.

## Stack

- React + Vite + TypeScript
- Supabase Auth + Postgres
- Capacitor Android
- Proxy TMDB côté serveur avec `/api/tmdb`

## Variables

En local, créer `.env` à la racine :

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
TMDB_TOKEN=
TMDB_API_KEY=
```

`TMDB_TOKEN` reste côté serveur. Ne jamais créer de variable `VITE_TMDB_TOKEN`.

## Démarrage

```bash
npm install
npm run dev
```

Après modification de `.env`, arrêter puis relancer `npm run dev`.

## Supabase

1. Créer un projet Supabase.
2. Aller dans `SQL Editor`.
3. Pour une nouvelle base, exécuter `supabase/schema.sql`.
4. Si l'ancien schéma existe déjà, exécuter seulement `supabase/account_v1.sql`.
5. Aller dans `Authentication > URL Configuration`.
6. Mettre le `Site URL` de production, par exemple `https://ton-site.vercel.app`.
7. Ajouter ces Redirect URLs :

```text
http://localhost:5173/**
https://ton-site.vercel.app/**
```

8. Aller dans `Project Settings > API` et copier :
   - `Project URL` vers `VITE_SUPABASE_URL`
   - `anon public key` vers `VITE_SUPABASE_ANON_KEY`

Ne jamais utiliser la clé `service_role` dans l'app web.

## Import privé

Le fichier `serieflow-data.js` ne doit pas être dans `public/`.

Après connexion dans l'app :

1. Ouvrir `Profil`.
2. Cliquer `Importer un export`.
3. Choisir `serieflow-data.js`, ou sélectionner les fichiers bruts TV Time Liberator avec `shows.json`.

`serieflow-data.js` est l'import recommandé parce qu'il contient les affiches, résumés et données TMDB déjà enrichies.
Si tu importes directement les fichiers Liberator, `shows.json` est obligatoire pour récupérer les saisons et épisodes.
`shows.csv` seul ne contient pas assez d'informations pour reconstruire correctement le suivi.

Chaque série est sauvegardée dans `public.user_library_shows` avec RLS : un utilisateur ne lit que ses propres lignes.

## Vercel

Variables à créer dans Vercel :

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
TMDB_TOKEN=
```

Puis redeploy.

## Android

```bash
npm run build
npm run cap:add:android
npm run cap:sync
npm run cap:open:android
```

`cap:add:android` demande Android Studio.
