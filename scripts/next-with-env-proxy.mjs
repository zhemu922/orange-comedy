import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("用法：node scripts/next-with-env-proxy.mjs <next-command> [options]");
  process.exit(1);
}

const env = { ...process.env };
const hasProxySetting = ["HTTP_PROXY", "HTTPS_PROXY", "http_proxy", "https_proxy"].some((key) =>
  Boolean(env[key]?.trim()),
);
const supportsEnvProxy = process.allowedNodeEnvironmentFlags?.has("--use-env-proxy") ?? false;

if (command === "dev") env.WATCHPACK_POLLING ??= "true";

if (hasProxySetting && supportsEnvProxy) {
  const nodeOptions = env.NODE_OPTIONS?.trim() ?? "";
  const alreadyEnabled = nodeOptions.split(/\s+/).includes("--use-env-proxy");
  if (!alreadyEnabled)
    env.NODE_OPTIONS = [nodeOptions, "--use-env-proxy"].filter(Boolean).join(" ");
}

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const nextCli = resolve(scriptDirectory, "../node_modules/next/dist/bin/next");
const child = spawn(process.execPath, [nextCli, command, ...args], { env, stdio: "inherit" });

child.on("error", (error) => {
  console.error(`无法启动 Next.js：${error.message}`);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exitCode = code ?? 1;
});
