import {
  fetchVideoModelCatalog,
  getSavedVideoModelApiKey,
  getVideoProviderSettings,
  saveVideoModelSettings,
  testVideoModelEndpoint,
} from "@/lib/model-settings";
import type { VideoCommand } from "@/lib/settings-validation";
import "server-only";
import { SettingsOperationError } from "./settings-error";

export async function executeVideoCommand(input: VideoCommand) {
  switch (input.action) {
    case "test-video": {
      const baseUrl = (input.baseUrl ?? getVideoProviderSettings().baseUrl).replace(/\/+$/, "");
      let url: URL;
      try {
        url = new URL(baseUrl);
      } catch {
        throw new SettingsOperationError("请输入有效的 ComfyUI 地址。");
      }
      if (!["http:", "https:"].includes(url.protocol))
        throw new SettingsOperationError("ComfyUI 地址只支持 HTTP 或 HTTPS。");
      if (url.username || url.password || url.search || url.hash)
        throw new SettingsOperationError("ComfyUI 地址中不能嵌入用户名、密码、查询参数或片段。");
      const response = await fetch(`${baseUrl}/system_stats`, {
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) throw new SettingsOperationError(`ComfyUI 返回 ${response.status}`, 502);
      return { ok: true, message: "ComfyUI 可访问；此测试不会提交生成任务。" };
    }
    case "test-video-model":
      return testVideoModelEndpoint(input.baseUrl);
    case "list-video-models": {
      const apiKey = input.apiKey?.trim() || getSavedVideoModelApiKey(input.baseUrl);
      if (!apiKey)
        throw new SettingsOperationError(
          "请填写 API Key；如要复用已保存密钥，服务地址需与已保存配置一致。",
        );
      return {
        models: await fetchVideoModelCatalog(
          input.baseUrl,
          apiKey,
          input.authHeader ?? "Authorization",
          input.authPrefix ?? "Bearer ",
          input.modelsPath ?? "/v1/models",
        ),
      };
    }
    case "save-video-model":
      return { videoModel: saveVideoModelSettings(input) };
  }
}
