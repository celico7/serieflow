import type { DisplayStatus, Episode, Show } from "./types";

export const DORMANT_AFTER_DAYS = 120;

export function flatEpisodes(show: Show): Episode[] {
  return show.seasons.flatMap((season) => season.episodes);
}

export function progressionEpisodes(show: Show): Episode[] {
  return flatEpisodes(show).filter((episode) => !episode.special);
}

export function watchedCount(show: Show): number {
  return flatEpisodes(show).filter((episode) => episode.watched).length;
}

export function watchedProgressCount(show: Show): number {
  return progressionEpisodes(show).filter((episode) => episode.watched && isEpisodeAvailable(episode)).length;
}

export function availableEpisodeCount(show: Show): number {
  return progressionEpisodes(show).filter(isEpisodeAvailable).length;
}

export function futureEpisodeCount(show: Show): number {
  return progressionEpisodes(show).filter((episode) => !episode.watched && isEpisodeFuture(episode)).length;
}

export function progressPercent(show: Show): number {
  const total = availableEpisodeCount(show);
  if (!total) return 0;
  return Math.min(100, Math.round((watchedProgressCount(show) / total) * 100));
}

export function displayStatus(show: Show): DisplayStatus {
  return show.manualStatus || displayAutoStatus(show);
}

export function displayAutoStatus(show: Show): DisplayStatus {
  const watched = watchedProgressCount(show);
  const available = availableEpisodeCount(show);
  if (watched === 0) return "À voir";
  if (available > 0 && watched >= available) {
    return futureEpisodeCount(show) > 0 ? "À jour" : "Terminée";
  }
  return "En cours";
}

export function latestWatchedAt(show: Show): number {
  return Math.max(
    0,
    ...flatEpisodes(show)
      .filter((episode) => episode.watchedAt)
      .map((episode) => new Date(episode.watchedAt as string).getTime()),
  );
}

export function isDormant(show: Show): boolean {
  if (["À voir", "En pause", "Abandonnée"].includes(show.manualStatus || "")) return false;
  if (!watchedCount(show) || progressPercent(show) >= 100) return false;
  const latest = latestWatchedAt(show);
  if (!latest) return false;
  return (Date.now() - latest) / 86400000 >= DORMANT_AFTER_DAYS;
}

export function isCalendarEligible(show: Show): boolean {
  const status = displayStatus(show);
  return !isDormant(show) && !["À voir", "En pause", "Abandonnée"].includes(status);
}

export function nextEpisodeForShow(show: Show, includeFuture = true): { episode: Episode; availability: "available" | "future" } | null {
  const episodes = progressionEpisodes(show).slice().sort(compareEpisodes);
  const watchedIndexes = episodes.map((episode, index) => (episode.watched ? index : -1)).filter((index) => index >= 0);
  const startIndex = watchedIndexes.length ? Math.max(...watchedIndexes) + 1 : 0;
  const candidates = episodes.slice(startIndex);
  const available = candidates.find((episode) => !episode.watched && isEpisodeAvailable(episode));
  if (available) return { episode: available, availability: "available" };

  if (!includeFuture) return null;
  const future = candidates.find((episode) => !episode.watched && isEpisodeFuture(episode));
  return future ? { episode: future, availability: "future" } : null;
}

export function isEpisodeAvailable(episode: Episode): boolean {
  if (episode.watched) return true;
  if (!episode.airDate) return true;
  return startOfDay(new Date(episode.airDate)).getTime() <= startOfDay(new Date()).getTime();
}

export function isEpisodeFuture(episode: Episode): boolean {
  return Boolean(episode.airDate) && startOfDay(new Date(episode.airDate as string)).getTime() > startOfDay(new Date()).getTime();
}

function compareEpisodes(a: Episode, b: Episode): number {
  return a.season - b.season || a.number - b.number;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
