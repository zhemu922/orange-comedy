import { expect, test } from "@playwright/test";

const testPassword = "orange-comedy-playwright-test-password";

const protectedApis = [
  "/api/projects",
  "/api/settings",
  "/api/creative-chat/sessions",
  "/api/skills",
  "/api/health",
  "/api/errors",
] as const;

async function login(page: import("@playwright/test").Page) {
  await page.goto("/projects");
  await page.getByLabel("用户名").fill("owner");
  await page.getByLabel("密码").fill(testPassword);
  await page.getByRole("button", { name: "进入工作区" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.locator(".studio-shell")).toBeVisible();
}

test("rejects unauthenticated data APIs with 401", async ({ request }) => {
  for (const path of protectedApis) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(401);
  }
  expect((await request.post("/api/projects", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/creative-chat", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/skills", { data: {} })).status()).toBe(401);
});

test("workspace sidebar reaches projects, sessions, skills, and trash", async ({ page }) => {
  await login(page);
  const sidebar = page.getByRole("complementary", { name: "主导航" });

  await sidebar.getByRole("button", { name: "展开侧边栏" }).click();
  await expect(sidebar.getByRole("button", { name: "收起侧边栏" })).toBeVisible();

  await sidebar.getByRole("button", { name: "项目与对话", exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("heading", { name: "项目与对话" })).toBeVisible();

  await sidebar.getByRole("button", { name: "新建创作" }).click();
  await expect(page).toHaveURL(/^http:\/\/[^/]+\/$/);
  await expect(page.locator(".studio-shell")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /把一句灵感，\s*变成可制作的短剧。/ }),
  ).toBeVisible();

  await sidebar.getByRole("button", { name: "Skill 模块" }).click();
  await expect(page).toHaveURL(/\/skills$/);
  await expect(page.getByRole("heading", { name: "Skills 工作台" })).toBeVisible();

  await sidebar.getByRole("button", { name: "回收站" }).click();
  await expect(page).toHaveURL(/\/trash$/);
  await expect(page.getByRole("heading", { name: "回收站" })).toBeVisible();
});

test("clearing the session cookie returns the workspace to the login gate", async ({
  page,
  context,
}) => {
  await login(page);
  expect((await page.request.get("/api/projects")).status()).toBe(200);

  await context.clearCookies();

  expect((await page.request.get("/api/projects")).status()).toBe(401);

  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login\?next=%2Fprojects$/);
  await expect(page.getByRole("heading", { name: "登录创作空间" })).toBeVisible();
});
