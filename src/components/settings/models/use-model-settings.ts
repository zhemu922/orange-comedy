"use client";
import type { ModelSettingsOptions } from "./model-settings-config";
import { useAssignmentActions } from "./use-assignment-actions";
import { useCatalogActions } from "./use-catalog-actions";
import { useModelSettingsState } from "./use-model-settings-state";
import { useVendorActions } from "./use-vendor-actions";
export function useModelSettings(options: ModelSettingsOptions) {
  const state = useModelSettingsState(options);
  const catalog = useCatalogActions(state);
  const vendor = useVendorActions(state, catalog.syncVendorCatalog);
  const assignment = useAssignmentActions(state);
  return { ...state, ...vendor, ...catalog, ...assignment };
}
export type ModelSettingsController = ReturnType<typeof useModelSettings>;
