export const MIN_STORYBOARD_SHOT_SECONDS = 2;
export const MAX_STORYBOARD_SHOT_SECONDS = 15;

/** Allocate from the remaining budget, reserving one legal shot per later batch. */
export function storyboardBatchDuration(
  batches: ReadonlyArray<{ script: string }>,
  batchIndex: number,
  episodeDuration: number,
  savedDuration: number,
): number {
  const remaining = episodeDuration - savedDuration;
  const pending = batches.slice(batchIndex);
  if (
    !pending.length ||
    !Number.isInteger(remaining) ||
    remaining < pending.length * MIN_STORYBOARD_SHOT_SECONDS
  ) {
    throw new Error(
      `本集剩余 ${remaining} 秒，无法容纳 ${pending.length} 个未完成分镜片段（每片段至少 2 秒）。已保存内容保持不变，请先调整已有分镜时长再继续。`,
    );
  }
  const totalWeight = pending.reduce((sum, batch) => sum + Math.max(1, batch.script.length), 0);
  const weighted = Math.round((remaining * Math.max(1, pending[0].script.length)) / totalWeight);
  return Math.max(
    MIN_STORYBOARD_SHOT_SECONDS,
    Math.min(weighted, remaining - (pending.length - 1) * MIN_STORYBOARD_SHOT_SECONDS),
  );
}

export function validateStoryboardTiming(
  shots: ReadonlyArray<{ duration: number }>,
  targetDuration: number,
): void {
  if (
    shots.some(
      ({ duration }) =>
        !Number.isInteger(duration) ||
        duration < MIN_STORYBOARD_SHOT_SECONDS ||
        duration > MAX_STORYBOARD_SHOT_SECONDS,
    )
  ) {
    throw new Error("每镜时长必须为 2–15 秒的整数，不得使用小数或超长镜头。");
  }
  const total = shots.reduce((sum, shot) => sum + shot.duration, 0);
  if (total !== targetDuration) {
    throw new Error(`本片段分镜合计 ${total} 秒，必须恰好为分配的 ${targetDuration} 秒。`);
  }
}
