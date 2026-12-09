import { purgeExpiredTrash } from "@/lib/database";
import { ensureTeamBootstrap, syncSuperadminCredentialsFromEnv } from "@/lib/database-team";
import { startPersistentTaskQueue } from "@/lib/task-queue";
import "server-only";
type MaintenanceGlobal = typeof globalThis & {
  __orangeComedyTrashCleanup?: ReturnType<typeof setInterval>;
};
export function startWorkspaceServices() {
  try {
    ensureTeamBootstrap();
    syncSuperadminCredentialsFromEnv();
  } catch (error) {
    console.error("[orange-comedy] ensureTeamBootstrap failed", error);
  }
  const workspace = globalThis as MaintenanceGlobal;
  if (!workspace.__orangeComedyTrashCleanup) {
    const timer = setInterval(() => purgeExpiredTrash(), 15 * 60 * 1000);
    timer.unref?.();
    workspace.__orangeComedyTrashCleanup = timer;
  }
  startPersistentTaskQueue();
}
