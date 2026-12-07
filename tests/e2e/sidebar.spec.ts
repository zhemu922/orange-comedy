import { expect, test } from "@playwright/test";

test("collapsed sidebar distinguishes static icons and explains navigation on hover and focus", async ({
  page,
}) => {
  await page.goto("/projects");
  await page.getByLabel("用户名").fill("owner");
  await page.getByLabel("密码").fill("orange-comedy-playwright-test-password");
  await page.getByRole("button", { name: "进入工作区" }).click();
  await expect(page).toHaveURL(/\/projects$/);

  const sidebar = page.getByRole("complementary", { name: "主导航" });
  const tooltip = page.getByRole("tooltip");
  const projectConversations = sidebar.getByRole("button", { name: "项目与对话", exact: true });

  await projectConversations.hover();
  await expect(tooltip).toHaveText("项目与对话");
  await page.screenshot({
    path: test.info().outputPath("collapsed-sidebar-hint.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);
  await page.mouse.move(300, 100);
  await projectConversations.focus();
  await expect(tooltip).toHaveText("项目与对话");
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);
  await expect(page).toHaveURL(/\/projects$/);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/projects$/);

  for (const [selector, hint] of [
    [".side-project-empty-icon", "创建项目或开始创作后，历史对话会显示在这里"],
    [".brand-mark", "OrangeComedy · 品牌标识"],
    [".avatar-small", "Orange Studio · 本地创作空间"],
  ]) {
    const icon = sidebar.locator(selector);
    await icon.hover();
    await expect(tooltip).toHaveText(hint);
    await expect(icon).toHaveCSS("cursor", "default");
    expect(await icon.evaluate((element) => (element as HTMLElement).tabIndex)).toBe(-1);
    await icon.click();
    await expect(page).toHaveURL(/\/projects$/);
    await page.mouse.move(300, 100);
    await expect(tooltip).toHaveCount(0);
  }
  await expect(sidebar.locator(".side-project-empty-icon")).toHaveCSS("opacity", "0.45");

  const workspaceMenu = sidebar.getByRole("button", { name: "打开工作空间菜单" });
  await workspaceMenu.hover();
  await expect(tooltip).toHaveText("工作空间设置");
  await workspaceMenu.click();
  await expect(page.getByRole("menu", { name: "打开工作空间菜单" })).toBeVisible();
  await expect(tooltip).toHaveCount(0);
  await page.keyboard.press("Escape");

  await sidebar.getByRole("button", { name: "展开侧边栏" }).click();
  await expect(sidebar.getByRole("button", { name: "收起侧边栏" })).toBeVisible();
  await projectConversations.hover();
  await expect(tooltip).toHaveCount(0);
  await expect(sidebar.getByText("暂无项目或对话", { exact: true })).toBeVisible();
  await sidebar.getByRole("button", { name: "新建创作" }).click();
  await expect(page).toHaveURL(/\/sessions$/);
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/projects$/);
  await page.screenshot({
    path: test.info().outputPath("expanded-sidebar.png"),
    animations: "disabled",
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "打开菜单", exact: true }).click();
  await expect(projectConversations).toBeInViewport();
  await sidebar.getByRole("button", { name: "项目与对话", exact: true }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("button", { name: "打开菜单", exact: true })).toBeVisible();
});
