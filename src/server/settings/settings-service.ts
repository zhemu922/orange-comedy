import {
  getModelAssignments,
  getVideoModelSettings,
  getVideoProviderSettings,
  listModelProfiles,
  listModelVendors,
} from "@/lib/model-settings";
import type { SettingsCommand } from "@/lib/settings-validation";
import "server-only";
import { executeProfileCommand } from "./profile-actions";
import { executeVendorCommand } from "./vendor-actions";
import { executeVideoCommand } from "./video-actions";

export function readSettings() {
  return {
    models: listModelProfiles(),
    vendors: listModelVendors(),
    assignments: getModelAssignments(),
    video: getVideoProviderSettings(),
    videoModel: getVideoModelSettings(),
  };
}
export function executeSettingsCommand(input: SettingsCommand) {
  switch (input.action) {
    case "test":
    case "save":
    case "activate":
    case "delete":
      return executeProfileCommand(input);
    case "save-vendor":
    case "save-vendor-model-catalogs":
    case "test-vendor":
    case "fetch-vendor-models":
    case "delete-vendor":
    case "assign-model":
    case "configure-purpose-model":
    case "test-vendor-model":
      return executeVendorCommand(input);
    case "test-video":
    case "test-video-model":
    case "list-video-models":
    case "save-video-model":
      return executeVideoCommand(input);
  }
}
