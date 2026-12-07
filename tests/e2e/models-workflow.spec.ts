import { expect, test } from "@playwright/test";

const testPassword = "orange-comedy-playwright-test-password";

test("separates read-only catalog, provider connections, and creation drawers", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto("/settings/models");
  await page.getByLabel("用户名").fill("owner");
  await page.getByLabel("密码").fill(testPassword);
  await page.getByRole("button", { name: "进入工作区" }).click();

  await expect(page).toHaveURL(/\/settings\/models$/);
  await expect(page.getByRole("heading", { name: "创作配置", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "创作用途配置" }).getByRole("article")).toHaveCount(
    3,
  );
  await page
    .getByRole("article", { name: "剧本创作配置" })
    .getByRole("button", { name: "选择模型" })
    .click();
  await expect(page.getByRole("dialog")).toContainText("先接入一家模型厂商");
  await page.keyboard.press("Escape");
  const modelNavigation = page.getByRole("navigation", { name: "模型中心页面" });
  await modelNavigation.getByRole("button", { name: "厂商设置" }).click();
  await expect(page.getByRole("heading", { name: "厂商设置", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "模型接入步骤" })).toHaveCount(0);
  await expect(page.getByText("还没有接入模型厂商")).toBeVisible();
  await expect(modelNavigation.getByRole("button", { name: "错误日志" })).toHaveCount(0);

  await modelNavigation.getByRole("button", { name: /模型目录/ }).click();
  await expect(page).toHaveURL(/\/settings\/models\/catalog$/);
  await expect(page.getByRole("heading", { name: "模型目录" })).toBeVisible();
  await expect(page.getByText("暂无模型", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "厂商设置" }).click();
  await expect(page).toHaveURL(/\/settings\/models\/vendors$/);
  await page.getByRole("button", { name: "添加厂商" }).first().click();
  await expect(page.getByRole("heading", { name: "添加模型厂商 / 中转站" })).toBeVisible();
  await expect(page).toHaveURL(/vendor=new/);
  await page.getByLabel("显示名称").fill("本地测试厂商");
  await page.getByLabel("API 根地址").fill("https://api.example.test/v1");
  await page.getByLabel("API Key").fill("test-only-api-key");
  await expect(page.getByLabel("显示名称")).toHaveValue("本地测试厂商");
  await expect(page.getByLabel("API 根地址")).toHaveValue("https://api.example.test/v1");
  await page.getByRole("button", { name: "保存连接" }).click();

  await expect(page.getByRole("heading", { name: "厂商连接" })).toBeVisible();
  await page.getByRole("button", { name: "所有厂商" }).click();
  await expect(page.getByText("密钥已保存")).toBeVisible();
  await expect(page.getByText("已连接")).toHaveCount(0);

  const settingsResponse = await page.request.get("/api/settings");
  expect(settingsResponse.ok()).toBeTruthy();
  const settings = await settingsResponse.json();
  const vendorId = settings.vendors[0].id;
  const models = Array.from({ length: 40 }, (_, index) => {
    const suffix = String(index + 1).padStart(2, "0");
    return {
      id: `test-model-${suffix}`,
      name: `测试模型 ${suffix}`,
      capabilities:
        index === 0 || index === 3
          ? ["text"]
          : index === 1
            ? ["image"]
            : index === 2
              ? ["video"]
              : [],
    };
  });
  const catalogResponse = await page.request.post("/api/settings", {
    data: {
      action: "save-vendor-model-catalogs",
      catalogs: [{ vendorId, models }],
    },
  });
  expect(catalogResponse.ok()).toBeTruthy();

  await page
    .getByRole("navigation", { name: "模型中心页面" })
    .getByRole("button", {
      name: /模型目录/,
    })
    .click();
  await expect(page.getByRole("heading", { name: "模型清单" })).toBeVisible();
  const modelList = page.getByRole("region", { name: "模型列表" });
  const lastModel = modelList.getByRole("article").last();
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1280, height: 600 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    if (viewport.width <= 780) {
      await expect
        .poll(() =>
          page
            .getByRole("complementary", { name: "主导航" })
            .evaluate((element) => element.getBoundingClientRect().right),
        )
        .toBeLessThanOrEqual(0);
    }
    const catalogHeading = page.getByRole("heading", { name: "模型目录", exact: true });
    const initialHeadingBounds = await catalogHeading.boundingBox();
    const listBounds = await modelList.boundingBox();
    expect(listBounds).not.toBeNull();
    expect(listBounds!.height).toBeGreaterThan(100);
    expect(listBounds!.y + listBounds!.height).toBeLessThanOrEqual(viewport.height);
    await modelList.evaluate((element) => {
      element.scrollTop = 0;
    });
    // Wheel input must scroll only the list, with the page heading and filters fixed.
    await page.mouse.move(
      listBounds!.x + listBounds!.width / 2,
      listBounds!.y + listBounds!.height / 2,
    );
    await expect(modelList.getByRole("article").first()).toBeInViewport({ ratio: 1 });
    await page.mouse.wheel(0, 20_000);
    await expect.poll(() => modelList.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect(lastModel).toContainText("test-model-40");
    await expect(lastModel).toBeInViewport({ ratio: 1 });
    expect(await catalogHeading.boundingBox()).toEqual(initialHeadingBounds);
    expect(
      await page.locator(".content-scroll-models").evaluate((element) => element.scrollTop),
    ).toBe(0);
    await expect(page.getByLabel("搜索模型名称或 ID")).toBeInViewport({ ratio: 1 });
    // Exhausting the list must not chain scrolling to the surrounding page.
    await page.mouse.wheel(0, 20_000);
    await modelList.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(await catalogHeading.boundingBox()).toEqual(initialHeadingBounds);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
    await page.screenshot({
      path: test.info().outputPath(`model-catalog-bottom-${viewport.width}x${viewport.height}.png`),
      animations: "disabled",
    });
    // The focused catalog also needs to scroll with the keyboard.
    await modelList.focus();
    await expect(modelList).toBeFocused();
    const bottomScrollTop = await modelList.evaluate((element) => element.scrollTop);
    await page.keyboard.press("PageUp");
    await expect
      .poll(() => modelList.evaluate((element) => element.scrollTop))
      .toBeLessThan(bottomScrollTop);
    await page.keyboard.press("PageDown");
    await expect(lastModel).toBeInViewport({ ratio: 1 });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.mouse.move(1200, 120);
  await page.mouse.wheel(0, -20_000);

  await modelNavigation.getByRole("button", { name: "创作配置", exact: true }).click();
  await expect(page).toHaveURL(/\/settings\/models$/);
  const scriptCard = page.getByRole("article", { name: "剧本创作配置" });
  await scriptCard.getByRole("button", { name: "选择模型" }).click();
  const picker = page.getByRole("dialog");
  await expect(picker.getByRole("button", { name: "用于剧本创作" })).toBeDisabled();
  await picker.getByLabel("搜索可选模型").fill("test-model-01");
  await picker.getByRole("button", { name: /测试模型 01/ }).click();
  await page.route("**/api/settings", async (route) => {
    const request = route.request();
    if (
      request.method() === "POST" &&
      request.postDataJSON()?.action === "configure-purpose-model"
    ) {
      await route.fulfill({ status: 400, json: { error: "测试：模型分配未保存，请重试" } });
    } else {
      await route.continue();
    }
  });
  const pickerBoundsBeforeError = await picker.boundingBox();
  await picker.getByRole("button", { name: "用于剧本创作" }).click();
  const errorNotification = page.locator(".global-notification-error");
  await expect(errorNotification).toContainText("模型分配未保存");
  expect(await picker.boundingBox()).toEqual(pickerBoundsBeforeError);
  expect(
    await errorNotification.evaluate(
      (element) => getComputedStyle(element.parentElement!).position,
    ),
  ).toBe("fixed");
  await page.screenshot({ path: test.info().outputPath("global-error-in-drawer.png") });
  // Errors remain readable for eight seconds, then disappear without a user action.
  await page.mouse.move(20, 100);
  await expect(errorNotification).not.toBeVisible({ timeout: 11_000 });
  const failedSettings = await (await page.request.get("/api/settings")).json();
  expect(failedSettings.assignments.text).toBeNull();
  await page.unroute("**/api/settings");
  await picker.getByRole("button", { name: "用于剧本创作" }).click();
  await expect(picker).not.toBeVisible();
  await expect(scriptCard).toContainText("本地测试厂商 · 测试模型 01");
  await expect(page).toHaveURL(/\/settings\/models$/);
  await page.reload();
  await expect(scriptCard).toContainText("本地测试厂商 · 测试模型 01");
  await scriptCard.getByRole("button", { name: "更换模型" }).click();
  await picker.getByRole("button", { name: /测试模型 04/ }).click();
  await picker.getByRole("button", { name: "取消", exact: true }).click();
  await expect(scriptCard.getByRole("button", { name: "更换模型" })).toBeFocused();
  await expect(scriptCard).toContainText("本地测试厂商 · 测试模型 01");
  const savedSettings = await (await page.request.get("/api/settings")).json();
  expect(savedSettings.assignments.text).toEqual({ vendorId, modelId: "test-model-01" });
  // Unmarked models can be configured here without editing the catalog first.
  await scriptCard.getByRole("button", { name: "更换模型" }).click();
  await picker.getByRole("button", { name: /测试模型 05/ }).click();
  await picker.getByRole("button", { name: "用于剧本创作" }).click();
  await expect(picker).not.toBeVisible();
  await expect(scriptCard).toContainText("本地测试厂商 · 测试模型 05");
  await page
    .getByRole("article", { name: "图片生成配置" })
    .getByRole("button", { name: "选择模型" })
    .click();
  await picker.getByRole("button", { name: "手动填写模型 ID" }).click();
  await picker.getByLabel("模型 ID", { exact: true }).fill("custom-image-id");
  await picker.getByRole("button", { name: "用于图片生成" }).click();
  await expect(picker).not.toBeVisible();
  const configured = await (await page.request.get("/api/settings")).json();
  expect(configured.assignments.image).toEqual({ vendorId, modelId: "custom-image-id" });
  expect(
    configured.vendors[0].models.find((model: { id: string }) => model.id === "test-model-05")
      .capabilities,
  ).toContain("text");
  await page.screenshot({
    path: test.info().outputPath("model-overview-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() =>
      page
        .getByRole("complementary", { name: "主导航" })
        .evaluate((element) => element.getBoundingClientRect().right),
    )
    .toBeLessThanOrEqual(0);
  await expect(scriptCard.getByRole("button", { name: "更换模型" })).toBeVisible();
  const mobileBounds = await scriptCard.boundingBox();
  expect(mobileBounds).not.toBeNull();
  expect(mobileBounds!.x + mobileBounds!.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: test.info().outputPath("model-overview-mobile.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: "选择生成方式" }).click();
  await expect(picker.getByRole("button", { name: /ComfyUI 工作流/ })).toBeVisible();
  await picker.getByRole("button", { name: /ComfyUI 工作流/ }).click();
  await expect(page).toHaveURL(/\/settings\/models$/);
  await picker.getByLabel("ComfyUI 地址").fill("http://127.0.0.1:9999");
  await picker.getByRole("button", { name: "取消", exact: true }).click();
  await expect(picker).not.toBeVisible();
  await page.getByRole("button", { name: "选择生成方式" }).click();
  await picker.getByRole("button", { name: /ComfyUI 工作流/ }).click();
  await expect(picker.getByLabel("ComfyUI 地址")).not.toHaveValue("http://127.0.0.1:9999");
  await picker.getByLabel("提示词节点 ID", { exact: true }).fill("6");
  await picker
    .getByLabel("工作流内容")
    .fill(JSON.stringify({ "6": { class_type: "CLIPTextEncode", inputs: { text: "test" } } }));
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.keyboard.press("Escape");
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: "保存工作流" }).click();
  const comfySuccessNotification = page
    .locator(".global-notification-success")
    .filter({ hasText: "ComfyUI 工作流已保存" });
  await expect(comfySuccessNotification).toBeVisible();
  await page.mouse.move(20, 100);
  await expect(comfySuccessNotification).not.toBeVisible({ timeout: 8_000 });
  await picker.getByRole("button", { name: "厂商模型", exact: true }).click();
  await picker.getByRole("button", { name: /测试模型 03/ }).click();
  await picker.getByRole("button", { name: "用于视频生成" }).click();
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: /视频接口映射/ }).click();
  await expect(picker.getByLabel("提交任务路径")).toBeVisible();
  await picker.getByLabel("提交任务路径").fill("/v1/custom-videos");
  await picker.getByRole("button", { name: "保存厂商视频映射" }).click();
  const videoSuccessNotification = page
    .locator(".global-notification-success")
    .filter({ hasText: "视频服务级接口映射已保存" });
  await expect(videoSuccessNotification).toBeVisible();
  await videoSuccessNotification.locator(".global-notification-close").click();
  await expect(videoSuccessNotification).not.toBeVisible();
  await page.screenshot({ path: test.info().outputPath("video-drawer-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(picker.getByRole("button", { name: "取消", exact: true })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await picker.getByLabel("提交任务路径").scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("video-drawer-mobile.png") });
  await picker.getByRole("button", { name: "取消", exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  await expect(page.getByRole("article", { name: "视频生成配置" })).toContainText(
    "ComfyUI · 已保存工作流",
  );
  const videoSettings = await (await page.request.get("/api/settings")).json();
  expect(videoSettings.videoModel.submitPath).toBe("/v1/custom-videos");
  expect(videoSettings.assignments.video).toEqual({ vendorId, modelId: "test-model-03" });

  // Provider discovery cannot wipe manually configured IDs or purposes.
  await modelNavigation.getByRole("button", { name: "厂商设置" }).click();
  await page.route("**/api/settings", async (route) => {
    if (
      route.request().method() === "POST" &&
      route.request().postDataJSON()?.action === "fetch-vendor-models"
    ) {
      await route.fulfill({
        json: { models: [{ id: "test-model-05", name: "更新模型 05", capabilities: [] }] },
      });
    } else await route.continue();
  });
  await page.getByRole("button", { name: "同步模型", exact: true }).click();
  await expect(
    page.locator(".global-notification-success").filter({ hasText: "已保存的模型与用途已保留" }),
  ).toBeVisible();
  await page.unroute("**/api/settings");
  await modelNavigation.getByRole("button", { name: /模型目录/ }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /保存|添加模型|同步模型|用于/ })).toHaveCount(0);
  await page.getByLabel("搜索模型名称或 ID", { exact: true }).fill("custom-image-id");
  await expect(page.getByRole("region", { name: "模型列表" })).toContainText("custom-image-id");
  const afterDiscovery = await (await page.request.get("/api/settings")).json();
  expect(afterDiscovery.assignments).toEqual({
    text: { vendorId, modelId: "test-model-05" },
    image: { vendorId, modelId: "custom-image-id" },
    video: { vendorId, modelId: "test-model-03" },
  });
  await page
    .getByRole("complementary", { name: "主导航" })
    .getByRole("button", { name: "错误日志", exact: true })
    .click();
  await expect(page).toHaveURL(/\/settings\/logs$/);
  await expect(page.getByRole("heading", { name: "错误日志", exact: true })).toBeVisible();
});
