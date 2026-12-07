import { expect, test, type Page } from "@playwright/test";
import type { JobRecord, ProjectBundle } from "../../src/lib/types";

const projectId = "11111111-1111-4111-8111-111111111111";
const firstEpisodeId = "22222222-2222-4222-8222-222222222222";
const secondEpisodeId = "33333333-3333-4333-8333-333333333333";
const checkpointId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const taskId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function createJob(patch: Partial<JobRecord> = {}): JobRecord {
  return {
    id: checkpointId,
    projectId,
    kind: "creative",
    status: "completed",
    stage: "awaiting_first_episode_review",
    progress: 100,
    error: null,
    payload: { guided: true, stopAfter: "first_episode" },
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
    events: [],
    ...patch,
  };
}

function createProject(): ProjectBundle {
  return {
    id: projectId,
    title: "创作流程测试项目",
    direction: "用于验证本地交互的虚构测试故事",
    genre: "轻喜剧",
    tone: "机智",
    visualStyle: "古风漫剧",
    aspectRatio: "9:16",
    episodeCount: 2,
    targetDuration: 60,
    creativeBrief: null,
    status: "draft",
    generationMode: "ai",
    finalVideoPath: null,
    storyBible: {
      logline: "小书吏调查一封失踪的信。",
      world: "虚构古代县城",
      seasonArc: "寻找失信，发现误会，解决危机。",
      visualContract: "浅色古风",
      audience: "轻喜剧观众",
    },
    review: null,
    deletedAt: null,
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
    episodes: [firstEpisodeId, secondEpisodeId].map((id, index) => ({
      id,
      projectId,
      number: index + 1,
      title: index ? "找到线索" : "失踪的信",
      hook: "信件不见了",
      outline: "书吏发现线索并展开调查。",
      foreshadowing: "信封上的印记",
      cliffhanger: "门外传来脚步声",
      script: index ? "" : "【0–60秒】书吏发现信件不见了。",
      status: index ? "outlined" : "scripted",
      finalVideoPath: null,
    })),
    characters: [],
    shots: [firstEpisodeId, firstEpisodeId, secondEpisodeId].map((episodeId, index) => ({
      id: `44444444-4444-4444-8444-44444444444${index}`,
      projectId,
      episodeId,
      number: index === 2 ? 1 : index + 1,
      sceneTitle: `测试镜头 ${index + 1}`,
      description: "书吏检查信封",
      action: "拿起信封",
      composition: "近景",
      camera: "固定镜头",
      dialogue: "信在哪里？",
      sound: "纸张声",
      imagePrompt: "虚构古代县城",
      videoPrompt: "书吏拿起信封",
      duration: 5,
      imagePath: null,
      videoPath: index === 1 ? null : `test-only/clip-${index}.mp4`,
      status: "ready",
    })),
    jobs: [createJob()],
    chatMessages: [],
  };
}

async function openProject(page: Page, project: ProjectBundle) {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === `/api/projects/${projectId}`) {
      await route.fulfill({ json: project });
    } else if (url.pathname === "/api/projects") {
      await route.fulfill({ json: { projects: url.searchParams.has("view") ? [] : [project] } });
    } else if (url.pathname === "/api/health") {
      await route.fulfill({
        json: {
          providers: {
            text: true,
            image: false,
            video: true,
            ffmpeg: true,
            videoEngines: { comfyui: false, model: true },
          },
        },
      });
    } else if (url.pathname === "/api/creative-chat/sessions") {
      await route.fulfill({ json: { sessions: [] } });
    } else if (url.pathname === "/api/skills") {
      await route.fulfill({ json: { skills: [] } });
    } else if (url.pathname === `/api/jobs/${taskId}`) {
      const job = project.jobs[0];
      const progress = Object.fromEntries(
        Object.entries(job).filter(([key]) => !["payload", "events", "workerId"].includes(key)),
      );
      await route.fulfill({ json: { ...progress, latestEvent: null } });
    } else await route.continue();
  });
  await page.goto(`/projects/${projectId}`);
  await page.getByLabel("用户名").fill("owner");
  await page.getByLabel("密码").fill("orange-comedy-playwright-test-password");
  await page.getByRole("button", { name: "进入工作区" }).click();
  await expect(page.getByRole("heading", { name: project.title, exact: true })).toBeVisible();
}

test("recovers script drafts and saves them before advancing the confirmed creative stage", async ({
  page,
}) => {
  const project = createProject();
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  await openProject(page, project);
  await page.route(`**/api/episodes/${firstEpisodeId}`, async (route) => {
    const body = route.request().postDataJSON();
    requests.push({ path: "save", body });
    project.episodes[0].script = body.script;
    await route.fulfill({ json: { episode: project.episodes[0] } });
  });
  await page.route(`**/api/projects/${projectId}/generate`, async (route) => {
    requests.push({ path: "generate", body: route.request().postDataJSON() });
    project.episodes[1].script = "【0–60秒】书吏找到信封上的线索。";
    project.jobs.unshift(
      createJob({
        id: taskId,
        stage: "awaiting_scripts_review",
        payload: { stopAfter: "scripts" },
      }),
    );
    await route.fulfill({ status: 202, json: { jobId: taskId, resumedFrom: "screenwriter" } });
  });
  const checkpoint = page.getByRole("region", { name: "创作阶段确认" });
  await checkpoint.getByRole("button", { name: "检查内容" }).click();
  const draft = "【0–60秒】这是我手动修改、还没有保存的首集。";
  await page.locator(".script-textarea").fill(draft);
  await expect
    .poll(() => page.evaluate(() => Object.values(localStorage).join("\n")))
    .toContain(draft);
  await page.reload();
  await checkpoint.getByRole("button", { name: "检查内容" }).click();
  await expect(page.locator(".script-textarea")).toHaveValue(draft);
  await checkpoint.getByRole("button", { name: "确认首集，续写全季" }).click();
  await expect(checkpoint.getByRole("button", { name: "确认剧本，生成分镜" })).toBeVisible();
  await expect(page.locator(".global-notification-success")).toContainText(
    "本阶段任务已完成，成果已保存",
  );
  expect(requests).toEqual([
    { path: "save", body: { script: draft } },
    { path: "generate", body: { resumeJobId: checkpointId } },
  ]);
  await expect(page.locator(".script-textarea")).toHaveValue(draft);
  await expect(page.locator(".episode-rail-item").nth(1)).not.toContainText("剧本生成中");
  await expect
    .poll(() => page.evaluate(() => Object.values(localStorage).join("\n")))
    .not.toContain(draft);
  await page
    .locator(".script-editor-card")
    .getByRole("button", { name: "AI 调整", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByLabel("对话用途")).toContainText("调整：第 1 集");
  await page.getByRole("dialog").getByLabel("对话用途").click();
  await page.getByRole("option", { name: "讨论建议", exact: true }).click();
  await expect(page.getByRole("dialog").getByText("正在调整", { exact: true })).toHaveCount(0);
});

test("video retries retain the original episode and assembly targets only the selected episode", async ({
  page,
}) => {
  const project = createProject();
  const renderRequests: Record<string, unknown>[] = [];
  await openProject(page, project);
  await page.route(`**/api/projects/${projectId}/render`, async (route) => {
    const payload = route.request().postDataJSON();
    renderRequests.push(payload);
    project.jobs = [
      createJob({
        id: taskId,
        kind: "video_render",
        status: "failed",
        stage: "video_render",
        error: "本地模拟的生成失败，未调用外部服务。",
        payload,
      }),
      ...project.jobs.filter((job) => job.id !== taskId),
    ];
    await route.fulfill({ status: 202, json: { jobId: taskId, shotCount: 1 } });
  });
  await page.getByRole("tab", { name: /视频生成/ }).click();
  await page.getByRole("button", { name: "生成本集缺失镜头（1）" }).click();
  await expect(page.getByRole("button", { name: "重试此任务", exact: true })).toBeEnabled();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "重试此任务", exact: true }).click();
  await expect.poll(() => renderRequests.length).toBe(2);
  expect(renderRequests[0]).toEqual({
    provider: "video-model",
    shotIds: project.shots.slice(0, 2).map((shot) => shot.id),
    episodeId: firstEpisodeId,
    skipExisting: true,
  });
  expect(renderRequests[1]).toEqual({ ...renderRequests[0], assembleOnly: false });
  await expect(page.getByRole("button", { name: "重试此任务", exact: true })).toBeEnabled();
  await page.getByLabel("预览分集").click();
  await page.getByRole("option", { name: "第 2 集 · 找到线索" }).click();
  await expect(page.getByRole("button", { name: "生成本集缺失镜头（0）" })).toBeDisabled();
  await page.getByRole("button", { name: "合成本集 MP4" }).click();
  await expect.poll(() => renderRequests.length).toBe(3);
  expect(renderRequests[2]).toEqual({
    provider: "video-model",
    shotIds: [project.shots[2].id],
    episodeId: secondEpisodeId,
    assembleOnly: true,
  });
});

function createSeasonProject(): ProjectBundle {
  const project = createProject();
  const template = project.episodes[0];
  project.jobs = [];
  project.shots = [];
  project.episodeCount = 24;
  project.episodes = Array.from({ length: 24 }, (_, index) => ({
    ...template,
    id: `55555555-5555-4555-8555-${String(index + 1).padStart(12, "0")}`,
    number: index + 1,
    title: index === 23 ? "信件归来，所有线索终于指向同一个真相" : `调查的第 ${index + 1} 条线索`,
    outline: `书吏追查第 ${index + 1} 条线索。\n她从信封上的印记找到目击者，却发现对方隐瞒了送信人的身份。反复核对证词后，她决定亲自去旧驿站寻找真相。`,
    hook: `第 ${index + 1} 个证人突然改口。`,
    script: index === 23 ? "【0–60秒】书吏将信件归还，误会终于解除。" : template.script,
  }));
  return project;
}

test("episode titles open details with keyboard, restore focus and target AI to the viewed content", async ({
  page,
}) => {
  const project = createSeasonProject();
  await openProject(page, project);
  await page.getByRole("tab", { name: "分集大纲", exact: true }).click();
  const outlines = page.getByRole("region", { name: "分集大纲", exact: true });
  const items = outlines.getByRole("listitem");
  await expect(items).toHaveCount(24);
  await expect(outlines.getByText(project.episodes[0].outline, { exact: true })).toHaveCount(0);
  await items.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/orangecomedy-outline-desktop.png" });

  const search = outlines.getByRole("searchbox", { name: "搜索分集大纲" });
  await search.fill("第24集");
  await expect(items).toHaveCount(1);
  await expect(outlines.getByRole("status")).toContainText("找到 1 集");
  const trigger = items.getByRole("button");
  await trigger.focus();
  await page.keyboard.press("Enter");
  const title = `第 24 集 · ${project.episodes[23].title}`;
  const detail = page.getByRole("dialog", { name: title, exact: true });
  await expect(detail.getByText(project.episodes[23].script, { exact: true })).toBeVisible();
  await expect(detail.getByRole("tab", { name: "剧本正文" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.screenshot({ path: "/tmp/orangecomedy-episode-drawer-desktop.png" });
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(search).toHaveValue("第24集");

  await trigger.click();
  await detail.getByRole("tab", { name: "分集大纲", exact: true }).click();
  await expect(detail.getByText(project.episodes[23].outline, { exact: true })).toBeVisible();
  await expect(detail.getByText(project.episodes[23].hook, { exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "AI 调整大纲" }).click();
  const ai = page.getByRole("dialog");
  await expect(ai).toHaveCount(1);
  await expect(ai.getByLabel("对话用途")).toContainText("调整：第 24 集");
  await expect(ai.getByLabel("具体内容")).toContainText("分集大纲");
  await ai.getByRole("button", { name: "查看当前内容" }).click();
  await expect(ai.getByText(project.episodes[23].outline, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await trigger.click();
  await detail.getByRole("tab", { name: "剧本正文" }).click();
  await detail.getByRole("button", { name: "AI 调整剧本" }).click();
  await expect(ai).toHaveCount(1);
  await expect(ai.getByLabel("具体内容")).toContainText("完整剧本");
  await ai.getByRole("button", { name: "查看当前内容" }).click();
  await expect(ai.getByText(project.episodes[23].script, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await search.fill("不存在的剧情线索");
  await expect(items).toHaveCount(0);
  await expect(outlines.getByText("没有找到相关分集，试试其他关键词。")).toBeVisible();
  await outlines.getByRole("button", { name: "清除搜索" }).click();
  await expect(items).toHaveCount(24);
  await items.last().getByRole("button").click();
  await detail.getByRole("button", { name: "手动编辑" }).click();
  await expect(detail).toHaveCount(0);
  await expect(page.getByRole("tab", { name: /分集剧本/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.locator(".script-textarea")).toHaveValue(project.episodes[23].script);
  await expect(page.locator(".episode-selected")).toContainText(project.episodes[23].title);
});

test("episode drawers scroll long scripts internally on mobile and keep actions reachable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const project = createSeasonProject();
  project.episodes[23].script = Array.from(
    { length: 60 },
    (_, index) =>
      `第 ${index + 1} 场：书吏来到旧驿站，逐一核对信封和证词。\n书吏：这封信终于可以送到收信人手中了。`,
  ).join("\n\n");
  await openProject(page, project);
  await page.getByRole("tab", { name: "分集大纲", exact: true }).click();
  const outlines = page.getByRole("region", { name: "分集大纲", exact: true });
  const trigger = outlines.getByRole("listitem").last().getByRole("button");
  await trigger.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/orangecomedy-outline-mobile.png" });
  await trigger.click();
  const detail = page.getByRole("dialog", { name: `第 24 集 · ${project.episodes[23].title}` });
  const scroll = detail.locator(".episode-detail-scroll");
  expect(await scroll.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
    true,
  );
  await scroll.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  expect(await scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(detail.getByRole("button", { name: "手动编辑" })).toBeInViewport();
  await expect(detail.getByRole("button", { name: "AI 调整剧本" })).toBeInViewport();
  expect(await detail.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: "/tmp/orangecomedy-episode-drawer-mobile.png" });
  await detail.getByRole("button", { name: "关闭", exact: true }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await detail.getByRole("button", { name: "手动编辑" }).click();
  await expect(page.locator(".script-textarea")).toHaveValue(project.episodes[23].script);
});

test("episode drawers show missing scripts and share unsaved drafts with AI without replacing them", async ({
  page,
}) => {
  const project = createProject();
  project.jobs = [];
  await openProject(page, project);
  const draft = "【0–60秒】这是尚未保存的本地剧本草稿。";
  await page.getByRole("tab", { name: /分集剧本/ }).click();
  await page.locator(".script-textarea").fill(draft);
  await page.getByRole("tab", { name: "分集大纲", exact: true }).click();
  const outlines = page.getByRole("region", { name: "分集大纲", exact: true });
  const detail = page.getByRole("dialog");
  await outlines.getByRole("listitem").first().getByRole("button").click();
  await expect(detail.getByText(draft, { exact: true })).toBeVisible();
  await expect(detail.getByText("当前显示尚未保存的剧本草稿，可进入编辑后保存。")).toBeVisible();
  await detail.getByRole("button", { name: "AI 调整剧本" }).click();
  await expect(detail).toHaveCount(1);
  await expect(detail.getByLabel("具体内容")).toContainText("完整剧本");
  await detail.getByRole("button", { name: "查看当前内容" }).click();
  await expect(detail.getByText(draft, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await outlines.getByRole("listitem").last().getByRole("button").click();
  await expect(detail.getByRole("tab", { name: "分集大纲", exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await detail.getByRole("tab", { name: "剧本正文" }).click();
  await expect(detail.getByText("本集还没有剧本正文", { exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "AI 起草剧本" }).click();
  await expect(detail.getByLabel("对话用途")).toContainText("调整：第 2 集");
  await expect(detail.getByLabel("具体内容")).toContainText("完整剧本");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /分集剧本/ }).click();
  await expect(page.locator(".script-textarea")).toHaveValue(draft);
  expect(project.episodes[0].script).not.toBe(draft);
});
