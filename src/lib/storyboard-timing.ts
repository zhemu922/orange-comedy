export const MIN_STORYBOARD_SHOT_SECONDS = 2;
export const MAX_STORYBOARD_SHOT_SECONDS = 15;

export type StoryboardScriptBatch = {
  script: string;
  contextBefore: string;
  contextAfter: string;
};

/** Merge only the ungenerated tail when saved shots leave too little time per batch. */
export function rebalancePendingStoryboardBatches(
  batches: ReadonlyArray<StoryboardScriptBatch>,
  startBatchIndex: number,
  remainingDuration: number,
): StoryboardScriptBatch[] {
  const prefix = batches.slice(0, startBatchIndex);
  const pending = batches.slice(startBatchIndex).map(({ script }) => script);
  if (
    pending.length === 0 ||
    !Number.isInteger(remainingDuration) ||
    remainingDuration < MIN_STORYBOARD_SHOT_SECONDS ||
    pending.length * MIN_STORYBOARD_SHOT_SECONDS <= remainingDuration
  ) {
    return batches.slice();
  }

  const scripts = [...prefix.map(({ script }) => script), pending.join("\n\n")];
  return scripts.map((script, index) => ({
    script,
    contextBefore: index > 0 ? scripts[index - 1].slice(-72) : "",
    contextAfter: index < scripts.length - 1 ? scripts[index + 1].slice(0, 72) : "",
  }));
}

/** Allocate from the remaining budget, reserving one legal shot per later batch. */
export function storyboardBatchDuration(
  batches: ReadonlyArray<{ script: string }>,
  batchIndex: number,
  episodeDuration: number,
  savedDuration: number,
  episodeNumber?: number,
): number {
  const remaining = episodeDuration - savedDuration;
  const pending = batches.slice(batchIndex);
  if (
    !pending.length ||
    !Number.isInteger(remaining) ||
    remaining < pending.length * MIN_STORYBOARD_SHOT_SECONDS
  ) {
    const minimumRequired = pending.length * MIN_STORYBOARD_SHOT_SECONDS;
    const shortage = Number.isInteger(remaining) ? Math.max(0, minimumRequired - remaining) : 0;
    const episodeLabel = episodeNumber ? `第 ${episodeNumber} 集` : "本集";
    throw new Error(
      `${episodeLabel}剩余 ${remaining} 秒，但有 ${pending.length} 个未完成分镜片段，至少需要 ${minimumRequired} 秒（还需释放 ${shortage} 秒）。已保存内容保持不变，请在分镜中减少已保存镜头时长后，再点击“从中断处继续”。`,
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
