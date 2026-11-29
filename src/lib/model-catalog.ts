import type { VendorModel } from "./types";

// Discovery can omit manually entered IDs. Keep saved models and their confirmed purposes.
export function mergeVendorCatalog(saved: VendorModel[], discovered: VendorModel[]): VendorModel[] {
  const models = new Map(saved.map((model) => [model.id, model]));
  for (const model of discovered) {
    const previous = models.get(model.id);
    if (!previous && models.size >= 200) continue;
    models.set(model.id, {
      ...model,
      capabilities: previous?.capabilities ?? model.capabilities,
    });
  }
  return [...models.values()];
}
