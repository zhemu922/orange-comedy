import {
  activateModelProfile,
  deleteModelProfile,
  getModelProfileById,
  listModelProfiles,
  markModelTested,
  saveModelProfile,
  testModelProfile,
} from "@/lib/model-settings";
import type { ProfileCommand } from "@/lib/settings-validation";
import "server-only";
import { SettingsOperationError } from "./settings-error";

export async function executeProfileCommand(input: ProfileCommand) {
  switch (input.action) {
    case "test": {
      const saved = input.id ? getModelProfileById(input.kind, input.id) : null;
      const apiKey = input.apiKey?.trim() || saved?.apiKey || "";
      const baseUrl = input.baseUrl ?? saved?.baseUrl ?? "";
      const model = input.model ?? saved?.model ?? "";
      if (!apiKey || !baseUrl || !model)
        throw new SettingsOperationError("请先填写服务地址、模型名称和 API Key。");
      const result = await testModelProfile({
        kind: input.kind,
        apiKey,
        baseUrl,
        model,
        authHeader: input.authHeader ?? saved?.authHeader,
        authPrefix: input.authPrefix ?? saved?.authPrefix,
        endpointPath: input.endpointPath,
      });
      if (saved) markModelTested(input.kind, saved.id);
      return result;
    }
    case "save": {
      const profile = saveModelProfile(input);
      return { profile, models: listModelProfiles() };
    }
    case "activate":
      activateModelProfile(input.kind, input.id);
      return { models: listModelProfiles() };
    case "delete":
      deleteModelProfile(input.kind, input.id);
      return { models: listModelProfiles() };
  }
}
