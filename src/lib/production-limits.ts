export const MAX_EPISODE_DURATION_SECONDS = 60;
export const MIN_EPISODE_DURATION_SECONDS = 15;
export const MIN_SHOT_DURATION_SECONDS = 2;

export function clampEpisodeDuration(
  seconds: number,
  fallback = MAX_EPISODE_DURATION_SECONDS,
): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return fallback;
  return Math.min(
    MAX_EPISODE_DURATION_SECONDS,
    Math.max(MIN_EPISODE_DURATION_SECONDS, Math.round(seconds)),
  );
}

export function maxShotsForEpisode(seconds: number): number {
  const duration = clampEpisodeDuration(seconds);
  return Math.floor(duration / MIN_SHOT_DURATION_SECONDS);
}
