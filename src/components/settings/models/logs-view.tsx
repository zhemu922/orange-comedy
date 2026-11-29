import { ErrorLogsPanel } from "@/components/settings/error-logs-panel";
import type { ModelSettingsController } from "./use-model-settings";
type ViewSettings = Pick<
  ModelSettingsController,
  "logs" | "logsLoading" | "logQuery" | "setLogQuery" | "refreshErrorLogs" | "clearErrorHistory"
>;
export function LogsView({ settings }: { settings: ViewSettings }) {
  const { logs, logsLoading, logQuery, setLogQuery, refreshErrorLogs, clearErrorHistory } =
    settings;
  return (
    <ErrorLogsPanel
      logs={logs}
      loading={logsLoading}
      query={logQuery}
      onQueryChange={setLogQuery}
      onRefresh={() => void refreshErrorLogs()}
      onClear={() => void clearErrorHistory()}
    />
  );
}
