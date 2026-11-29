import "server-only";

import { randomUUID } from "node:crypto";
import type {
  AssetRevisionRecord,
  AssetRevisionType,
  CharacterRecord,
  EpisodeRecord,
  ShotRecord,
} from "./types";
import { db } from "./database-connection";
import { updateProject } from "./database-projects";

export function replaceEpisodes(
  projectId: string,
  episodes: Array<Omit<EpisodeRecord, "id" | "projectId" | "status">>,
): void {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM shots WHERE project_id = ?").run(projectId);
    db.prepare("DELETE FROM episodes WHERE project_id = ?").run(projectId);
    const insert =
      db.prepare(`INSERT INTO episodes (id, project_id, number, title, hook, outline, foreshadowing, cliffhanger, script, status)
      VALUES (@id, @projectId, @number, @title, @hook, @outline, @foreshadowing, @cliffhanger, @script, 'ready')`);
    for (const episode of episodes)
      insert.run({
        id: randomUUID(),
        projectId,
        ...episode,
        foreshadowing: episode.foreshadowing ?? "",
      });
  });
  tx();
}

export function saveEpisodeOutline(
  projectId: string,
  episode: Pick<
    EpisodeRecord,
    "number" | "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger"
  >,
): void {
  const existing = db
    .prepare("SELECT id FROM episodes WHERE project_id = ? AND number = ?")
    .get(projectId, episode.number) as { id: string } | undefined;
  if (existing) {
    db.prepare(
      `UPDATE episodes SET title = ?, hook = ?, outline = ?, foreshadowing = ?, cliffhanger = ?, status = 'ready' WHERE id = ?`,
    ).run(
      episode.title,
      episode.hook,
      episode.outline,
      episode.foreshadowing ?? "",
      episode.cliffhanger,
      existing.id,
    );
  } else {
    db.prepare(
      `INSERT INTO episodes (id, project_id, number, title, hook, outline, foreshadowing, cliffhanger, script, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'ready')`,
    ).run(
      randomUUID(),
      projectId,
      episode.number,
      episode.title,
      episode.hook,
      episode.outline,
      episode.foreshadowing ?? "",
      episode.cliffhanger,
    );
  }
  updateProject(projectId, { review: null, finalVideoPath: null });
}

export function replaceCharacters(
  projectId: string,
  characters: Array<Omit<CharacterRecord, "id" | "projectId" | "imagePath">>,
): void {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM characters WHERE project_id = ?").run(projectId);
    const insert =
      db.prepare(`INSERT INTO characters (id, project_id, name, role, age, description, personality, motivation,
      visual_description, turnaround_prompt, voice, palette, costume, negative_prompt)
      VALUES (@id, @projectId, @name, @role, @age, @description, @personality, @motivation,
      @visualDescription, @turnaroundPrompt, @voice, @palette, @costume, @negativePrompt)`);
    for (const character of characters) insert.run({ id: randomUUID(), projectId, ...character });
  });
  tx();
}

export function replaceShots(
  projectId: string,
  shots: Array<
    Pick<
      ShotRecord,
      | "number"
      | "sceneTitle"
      | "description"
      | "action"
      | "composition"
      | "camera"
      | "dialogue"
      | "sound"
      | "imagePrompt"
      | "videoPrompt"
      | "duration"
    > & { episodeNumber: number }
  >,
): void {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM shots WHERE project_id = ?").run(projectId);
    db.prepare("UPDATE episodes SET final_video_path = NULL WHERE project_id = ?").run(projectId);
    const episodes = db
      .prepare("SELECT id, number FROM episodes WHERE project_id = ?")
      .all(projectId) as Array<{ id: string; number: number }>;
    const episodeIds = new Map(episodes.map((episode) => [episode.number, episode.id]));
    const insert =
      db.prepare(`INSERT INTO shots (id, episode_id, project_id, number, scene_title, description, action,
      composition, camera, dialogue, sound, image_prompt, video_prompt, duration, status)
      VALUES (@id, @episodeId, @projectId, @number, @sceneTitle, @description, @action, @composition, @camera,
      @dialogue, @sound, @imagePrompt, @videoPrompt, @duration, 'prompt_ready')`);
    for (const shot of shots) {
      const episodeId = episodeIds.get(shot.episodeNumber);
      if (!episodeId) continue;
      const { episodeNumber, ...fields } = shot;
      if (episodeNumber < 1) continue;
      insert.run({ id: randomUUID(), episodeId, projectId, ...fields });
    }
    updateProject(projectId, { review: null, finalVideoPath: null });
  });
  tx();
}

export function saveStoryboardBatch(
  projectId: string,
  jobId: string,
  shots: Array<
    Pick<
      ShotRecord,
      | "number"
      | "sceneTitle"
      | "description"
      | "action"
      | "composition"
      | "camera"
      | "dialogue"
      | "sound"
      | "imagePrompt"
      | "videoPrompt"
      | "duration"
    > & { episodeNumber: number }
  >,
  progress: {
    progress: number;
    message: string;
    agentName?: string;
    skillId?: string;
    toolName?: string;
    provider?: string;
    detail?: string;
  },
): void {
  const episodes = db
    .prepare("SELECT id, number FROM episodes WHERE project_id = ?")
    .all(projectId) as Array<{ id: string; number: number }>;
  const episodeIds = new Map(episodes.map((episode) => [episode.number, episode.id]));
  const insertShot =
    db.prepare(`INSERT INTO shots (id, episode_id, project_id, number, scene_title, description, action,
    composition, camera, dialogue, sound, image_prompt, video_prompt, duration, status)
    VALUES (@id, @episodeId, @projectId, @number, @sceneTitle, @description, @action, @composition, @camera,
    @dialogue, @sound, @imagePrompt, @videoPrompt, @duration, 'prompt_ready')`);
  const now = new Date().toISOString();
  const save = db.transaction(() => {
    for (const shot of shots) {
      const episodeId = episodeIds.get(shot.episodeNumber);
      const { episodeNumber, ...fields } = shot;
      if (!episodeId || episodeNumber < 1) continue;
      insertShot.run({ id: randomUUID(), episodeId, projectId, ...fields });
      invalidateEpisodeVideo(episodeId);
    }
    updateProject(projectId, { review: null, finalVideoPath: null });
    db.prepare(
      "UPDATE jobs SET status = 'running', stage = 'storyboard_director', progress = ?, error = NULL, updated_at = ? WHERE id = ?",
    ).run(progress.progress, now, jobId);
    db.prepare(
      "INSERT INTO job_events (id, job_id, stage, status, progress, message, agent_name, skill_id, tool_name, provider, detail, created_at) VALUES (?, ?, 'storyboard_director', 'running', ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      randomUUID(),
      jobId,
      progress.progress,
      progress.message,
      progress.agentName ?? null,
      progress.skillId ?? null,
      progress.toolName ?? null,
      progress.provider ?? null,
      progress.detail ?? null,
      now,
    );
  });
  save.immediate();
}

export function updateEpisodeVideo(id: string, finalVideoPath: string): void {
  db.prepare("UPDATE episodes SET final_video_path = ? WHERE id = ?").run(finalVideoPath, id);
}

function invalidateEpisodeVideo(id: string): void {
  db.prepare("UPDATE episodes SET final_video_path = NULL WHERE id = ?").run(id);
}

export function updateEpisodeScript(id: string, script: string): void {
  updateEpisode(id, { script });
}

export function updateEpisode(
  id: string,
  patch: Partial<
    Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger" | "script">
  >,
): void {
  const episode = db.prepare("SELECT * FROM episodes WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!episode) return;
  const fields: Record<string, string> = {
    title: "title",
    hook: "hook",
    outline: "outline",
    foreshadowing: "foreshadowing",
    cliffhanger: "cliffhanger",
    script: "script",
  };
  const entries = Object.entries(patch).filter(
    ([key, value]) => fields[key] && typeof value === "string",
  );
  if (!entries.length) return;
  const changed = entries.some(
    ([key, value]) => String(episode[fields[key]] ?? "") !== String(value),
  );
  if (!changed) return;
  const save = db.transaction(() => {
    recordAssetRevision(
      String(episode.project_id),
      "episode",
      id,
      {
        number: Number(episode.number),
        title: String(episode.title),
        hook: String(episode.hook),
        outline: String(episode.outline),
        foreshadowing: String(episode.foreshadowing ?? ""),
        cliffhanger: String(episode.cliffhanger),
        script: String(episode.script),
      },
      "保存分集内容前的版本",
    );
    db.prepare(
      `UPDATE episodes SET ${entries.map(([key]) => `${fields[key]} = @${key}`).join(", ")} WHERE id = @id`,
    ).run(Object.fromEntries([...entries, ["id", id]]));
    invalidateEpisodeVideo(id);
    if (entries.some(([key]) => ["script", "outline", "hook", "cliffhanger"].includes(key)))
      db.prepare("UPDATE shots SET status = 'needs_review' WHERE episode_id = ?").run(id);
    updateProject(String(episode.project_id), { review: null, finalVideoPath: null });
  });
  save.immediate();
}

export function updateCharacter(
  id: string,
  patch: Partial<
    Pick<
      CharacterRecord,
      | "name"
      | "role"
      | "age"
      | "description"
      | "personality"
      | "motivation"
      | "visualDescription"
      | "turnaroundPrompt"
      | "voice"
      | "palette"
      | "costume"
      | "negativePrompt"
    >
  >,
): void {
  const fields: Record<string, string> = {
    name: "name",
    role: "role",
    age: "age",
    description: "description",
    personality: "personality",
    motivation: "motivation",
    visualDescription: "visual_description",
    turnaroundPrompt: "turnaround_prompt",
    voice: "voice",
    palette: "palette",
    costume: "costume",
    negativePrompt: "negative_prompt",
  };
  const entries = Object.entries(patch).filter(
    ([key, value]) => fields[key] && typeof value === "string",
  );
  if (!entries.length) return;
  const character = db.prepare("SELECT * FROM characters WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (character) {
    const before = Object.fromEntries(
      Object.keys(fields).map((key) => [key, String(character[fields[key]] ?? "")]),
    );
    if (entries.some(([key, value]) => String(character[fields[key]] ?? "") !== String(value)))
      recordAssetRevision(
        String(character.project_id),
        "character",
        id,
        before,
        "保存人物前的版本",
      );
  }
  db.prepare(
    `UPDATE characters SET ${entries.map(([key]) => `${fields[key]} = @${key}`).join(", ")} WHERE id = @id`,
  ).run(Object.fromEntries([...entries, ["id", id]]));
  if (character)
    updateProject(String(character.project_id), { review: null, finalVideoPath: null });
}

export function updateShot(
  id: string,
  patch: Partial<
    Pick<
      ShotRecord,
      | "sceneTitle"
      | "description"
      | "action"
      | "composition"
      | "camera"
      | "dialogue"
      | "sound"
      | "imagePrompt"
      | "videoPrompt"
      | "duration"
    >
  >,
): void {
  const fields: Record<string, string> = {
    sceneTitle: "scene_title",
    description: "description",
    action: "action",
    composition: "composition",
    camera: "camera",
    dialogue: "dialogue",
    sound: "sound",
    imagePrompt: "image_prompt",
    videoPrompt: "video_prompt",
    duration: "duration",
  };
  const entries = Object.entries(patch).filter(
    ([key, value]) =>
      fields[key] &&
      (typeof value === "string" || (key === "duration" && typeof value === "number")),
  );
  if (!entries.length) return;
  const shot = db.prepare("SELECT * FROM shots WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!shot || !entries.some(([key, value]) => String(shot[fields[key]] ?? "") !== String(value)))
    return;
  const save = db.transaction(() => {
    const before = Object.fromEntries(
      Object.keys(fields).map((key) => [
        key,
        key === "duration" ? Number(shot[fields[key]]) : String(shot[fields[key]] ?? ""),
      ]),
    );
    recordAssetRevision(String(shot.project_id), "shot", id, before, "保存分镜前的版本");
    db.prepare(
      `UPDATE shots SET ${entries.map(([key]) => `${fields[key]} = @${key}`).join(", ")} WHERE id = @id`,
    ).run(Object.fromEntries([...entries, ["id", id]]));
    invalidateEpisodeVideo(String(shot.episode_id));
    updateProject(String(shot.project_id), { review: null, finalVideoPath: null });
  });
  save.immediate();
}

export function updateCharacterImage(id: string, imagePath: string): void {
  const character = db.prepare("SELECT project_id FROM characters WHERE id = ?").get(id) as
    | { project_id: string }
    | undefined;
  db.prepare("UPDATE characters SET image_path = ? WHERE id = ?").run(imagePath, id);
  if (character) updateProject(character.project_id, { finalVideoPath: null });
}

export function updateShotMedia(id: string, kind: "image" | "video", mediaPath: string): void {
  const column = kind === "image" ? "image_path" : "video_path";
  const shot = db.prepare("SELECT project_id, episode_id FROM shots WHERE id = ?").get(id) as
    | { project_id: string; episode_id: string }
    | undefined;
  const save = db.transaction(() => {
    db.prepare(`UPDATE shots SET ${column} = ? WHERE id = ?`).run(mediaPath, id);
    if (shot && kind === "video") {
      invalidateEpisodeVideo(shot.episode_id);
      updateProject(shot.project_id, { finalVideoPath: null });
    }
  });
  save.immediate();
}

export function recordAssetRevision(
  projectId: string,
  assetType: AssetRevisionType,
  assetId: string,
  payload: Record<string, unknown>,
  summary: string,
): string {
  const id = randomUUID();
  db.prepare(
    "INSERT INTO asset_revisions (id, project_id, asset_type, asset_id, summary, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    id,
    projectId,
    assetType,
    assetId,
    summary.slice(0, 200),
    JSON.stringify(payload),
    new Date().toISOString(),
  );
  return id;
}

export function listAssetRevisions(
  projectId: string,
  assetType: AssetRevisionType,
  assetId: string,
): AssetRevisionRecord[] {
  return (
    db
      .prepare(
        "SELECT * FROM asset_revisions WHERE project_id = ? AND asset_type = ? AND asset_id = ? ORDER BY created_at DESC LIMIT 50",
      )
      .all(projectId, assetType, assetId) as Array<Record<string, unknown>>
  ).map((row) => ({
    id: String(row.id),
    projectId: String(row.project_id),
    assetType: row.asset_type as AssetRevisionType,
    assetId: String(row.asset_id),
    summary: String(row.summary),
    payload: JSON.parse(String(row.payload_json)) as Record<string, unknown>,
    createdAt: String(row.created_at),
  }));
}

export function restoreAssetRevision(
  projectId: string,
  revisionId: string,
): AssetRevisionRecord | null {
  const revision = db
    .prepare("SELECT * FROM asset_revisions WHERE id = ? AND project_id = ?")
    .get(revisionId, projectId) as Record<string, unknown> | undefined;
  if (!revision) return null;
  const payload = JSON.parse(String(revision.payload_json)) as Record<string, unknown>;
  const assetId = String(revision.asset_id);
  const assetType = String(revision.asset_type) as AssetRevisionType;
  if (assetType === "episode") {
    if (
      !db.prepare("SELECT 1 FROM episodes WHERE id = ? AND project_id = ?").get(assetId, projectId)
    )
      return null;
    if (typeof payload.script !== "string") return null;
    updateEpisode(assetId, payload as Parameters<typeof updateEpisode>[1]);
  } else if (assetType === "character") {
    if (
      !db
        .prepare("SELECT 1 FROM characters WHERE id = ? AND project_id = ?")
        .get(assetId, projectId)
    )
      return null;
    updateCharacter(assetId, payload as Parameters<typeof updateCharacter>[1]);
  } else if (assetType === "shot") {
    if (!db.prepare("SELECT 1 FROM shots WHERE id = ? AND project_id = ?").get(assetId, projectId))
      return null;
    updateShot(assetId, payload as Parameters<typeof updateShot>[1]);
  } else return null;
  return {
    id: String(revision.id),
    projectId,
    assetType,
    assetId,
    summary: String(revision.summary),
    payload,
    createdAt: String(revision.created_at),
  };
}
