export type ManualStatus = "" | "À voir" | "En pause" | "Abandonnée";

export type DisplayStatus = "À voir" | "En cours" | "À jour" | "Terminée" | "En pause" | "Abandonnée";

export interface WatchProvider {
  type: "flatrate" | "free" | "ads" | "rent" | "buy" | string;
  name: string;
  logoUrl?: string;
  priority?: number;
}

export interface Episode {
  id: string;
  season: number;
  number: number;
  title: string;
  summary?: string;
  airDate?: string;
  runtime?: number;
  watched: boolean;
  watchedAt?: string;
  special?: boolean;
}

export interface Season {
  number: number;
  title: string;
  episodes: Episode[];
}

export interface Show {
  id: string;
  title: string;
  originalTitle?: string;
  status?: DisplayStatus;
  manualStatus?: ManualStatus;
  sourceStatus?: string;
  tmdbStatus?: string;
  favorite?: boolean;
  posterUrl?: string;
  backdropUrl?: string;
  summary?: string;
  genres?: string[];
  cast?: Array<{ actor: string; character?: string; profileUrl?: string }>;
  watchProviders?: WatchProvider[];
  watchProviderLink?: string;
  listNames?: string[];
  seasons: Season[];
}

export interface SerieflowBootstrap {
  source: string;
  generatedAt: string;
  totals: {
    shows: number;
    seasons: number;
    episodes: number;
    watched: number;
  };
  shows: Show[];
}
