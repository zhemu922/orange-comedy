export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startPersistentTaskQueue } = await import("@/lib/task-queue");
    startPersistentTaskQueue();
  }
}
