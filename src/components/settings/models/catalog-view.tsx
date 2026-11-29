import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Search, Server } from "lucide-react";
import { roles } from "./model-settings-config";
import type { ModelSettingsController } from "./use-model-settings";
type ViewSettings = Pick<
  ModelSettingsController,
  | "catalogRows"
  | "configuredVendors"
  | "catalogQuery"
  | "setCatalogQuery"
  | "catalogVendorFilter"
  | "setCatalogVendorFilter"
  | "catalogRoleFilter"
  | "setCatalogRoleFilter"
>;
export function CatalogView({ settings }: { settings: ViewSettings }) {
  const {
    catalogRows,
    configuredVendors,
    catalogQuery,
    setCatalogQuery,
    catalogVendorFilter,
    setCatalogVendorFilter,
    catalogRoleFilter,
    setCatalogRoleFilter,
  } = settings;
  const modelsByRole = roles.map(({ id, label }) => ({
    id,
    label,
    count: catalogRows.filter(({ model }) => model.capabilities.includes(id)).length,
  }));
  const filteredRows = catalogRows.filter(({ vendor, model }) => {
    const matchesQuery = `${vendor.name} ${model.name} ${model.id}`
      .toLowerCase()
      .includes(catalogQuery.trim().toLowerCase());
    const matchesVendor = catalogVendorFilter === "all" || vendor.id === catalogVendorFilter;
    const matchesRole =
      catalogRoleFilter === "all" || model.capabilities.includes(catalogRoleFilter);
    return matchesQuery && matchesVendor && matchesRole;
  });
  return (
    <section className="model-catalog-page">
      <div className="catalog-role-summary" role="group" aria-label="按用途筛选模型">
        <Button
          unstyled
          variant="default"
          size="default"
          className={catalogRoleFilter === "all" ? "selected" : ""}
          aria-pressed={catalogRoleFilter === "all"}
          onClick={() => setCatalogRoleFilter("all")}
        >
          <span>全部用途</span>
          <b>{catalogRows.length}</b>
        </Button>
        {modelsByRole.map(({ id, label, count }) => (
          <Button
            key={id}
            unstyled
            variant="default"
            size="default"
            className={catalogRoleFilter === id ? "selected" : ""}
            aria-pressed={catalogRoleFilter === id}
            onClick={() => setCatalogRoleFilter(id)}
          >
            <span>{label}</span>
            <b>{count}</b>
          </Button>
        ))}
      </div>
      <div className="catalog-filter-bar">
        <Label className="catalog-search-control">
          <Search size={15} />
          <Input
            aria-label="搜索模型名称或 ID"
            value={catalogQuery}
            onChange={(event) => setCatalogQuery(event.target.value)}
            placeholder="搜索模型名称或 ID"
          />
          <span>
            {filteredRows.length} / {catalogRows.length}
          </span>
        </Label>
        <Label className="catalog-select">
          <span>厂商</span>
          <Select value={catalogVendorFilter} onValueChange={setCatalogVendorFilter}>
            <SelectTrigger aria-label="按厂商筛选">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部厂商</SelectItem>
              {configuredVendors.map((vendor) => (
                <SelectItem key={vendor.id} value={vendor.id}>
                  {vendor.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Label>
      </div>
      {catalogRows.length > 0 && (
        <section className="catalog-list-section" aria-labelledby="catalog-list-heading">
          <div className="catalog-list-heading" id="catalog-list-heading">
            <h2>模型清单</h2>
            <span>
              显示 {filteredRows.length} / {catalogRows.length} 个模型
            </span>
          </div>
          {filteredRows.length > 0 ? (
            <div className="catalog-model-list" role="region" aria-label="模型列表" tabIndex={0}>
              <div className="catalog-model-list-head" aria-hidden="true">
                <span>模型 / 厂商</span>
                <span>用途参考</span>
              </div>
              {filteredRows.map(({ vendor, model }) => {
                const capabilities = model.capabilities;
                return (
                  <article className="catalog-model-row" key={`${vendor.id}:${model.id}`}>
                    <div className="catalog-model-main">
                      <span className="model-dot" />
                      <div>
                        <b>{model.name}</b>
                        <code>{model.id}</code>
                      </div>
                      <span className="catalog-vendor-name">{vendor.name}</span>
                    </div>
                    <div className="catalog-capability-field">
                      <span>用途参考</span>
                      <div className="catalog-capabilities">
                        {capabilities.length ? (
                          roles
                            .filter(({ id }) => capabilities.includes(id))
                            .map(({ id, label }) => <span key={id}>{label}</span>)
                        ) : (
                          <span>未标注用途</span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="catalog-empty compact">
              <b>没有符合筛选条件的模型</b>
              <span>试试更短的名称、其他厂商或不同用途。</span>
            </div>
          )}
        </section>
      )}
      {!catalogRows.length && (
        <div className="catalog-empty">
          <Server size={20} />
          <b>暂无模型</b>
          <span>厂商设置中读取的模型，以及创作配置中手动填写的模型，会出现在这里。</span>
        </div>
      )}
    </section>
  );
}
