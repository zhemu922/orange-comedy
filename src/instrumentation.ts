export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startWorkspaceServices } = await import("@/server/startup");
    startWorkspaceServices();
  }
}
