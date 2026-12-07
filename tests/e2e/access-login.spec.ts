import { expect, test } from "@playwright/test";

const testPassword = "orange-comedy-playwright-test-password";

test("protects workspace pages and data APIs before login", async ({ page, request }) => {
  const projectsResponse = await request.get("/api/projects");
  expect(projectsResponse.status()).toBe(401);

  await page.goto("/projects");
  await expect(page).toHaveURL(/\/login\?next=%2Fprojects$/);
  await expect(page.getByRole("heading", { name: "登录创作空间" })).toBeVisible();
});

test("returns to the requested workspace after successful login", async ({ page, context }) => {
  await page.goto("/projects");
  await page.getByLabel("用户名").fill("owner");
  await page.getByLabel("密码").fill(testPassword);
  await page.getByRole("button", { name: "进入工作区" }).click();

  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.locator(".studio-shell")).toBeVisible();

  const sessionCookie = (await context.cookies()).find(
    (cookie) => cookie.name === "orange_comedy_session",
  );
  expect(sessionCookie).toMatchObject({ httpOnly: true, sameSite: "Strict" });
});

test("shows an error and creates no session for an invalid password", async ({ page, context }) => {
  await page.goto("/login");
  await page.getByLabel("用户名").fill("owner");
  await page.getByLabel("密码").fill("invalid-password-for-e2e-test");
  await page.getByRole("button", { name: "进入工作区" }).click();

  await expect(
    page.locator(".access-login-error").filter({ hasText: "用户名或密码不正确" }),
  ).toBeVisible();
  expect((await context.cookies()).some((cookie) => cookie.name === "orange_comedy_session")).toBe(
    false,
  );
});
