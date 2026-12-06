import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { resolveWorkspaceRoute, workspacePaths } = await loadTypeScriptModule(
  "src/lib/workspace-routes.ts",
);
const { loadWorkspaceRoute } = await loadTypeScriptModule(
  "src/components/workspace/workspace-route-loader.ts",
);

test("each sidebar destination maps to one module, and logs never select models", () => {
  for (const [path, module] of [
    ["/sessions", "sessions"],
    ["/projects", "projects"],
    ["/skills", "skills"],
    ["/trash", "trash"],
    ["/settings/models/vendors", "models"],
  ]) {
    assert.equal(resolveWorkspaceRoute(path).module, module);
  }
  assert.equal(resolveWorkspaceRoute("/settings/logs").modelTab, "logs");
  assert.equal(resolveWorkspaceRoute("/settings/models/vendors").modelTab, "vendors");
});

test("legacy model links retain the requested category and assignment role", () => {
  const route = resolveWorkspaceRoute("/settings/models", "tab=assignments&kind=video");
  assert.equal(route.modelTab, "assignments");
  assert.equal(route.modelRole, "video");
  assert.equal(route.redirectTo, "/settings/models/assignments?kind=video");
  const alias = resolveWorkspaceRoute("/settings/models/image");
  assert.equal(alias.modelRole, "image");
  assert.equal(alias.redirectTo, "/settings/models/assignments?kind=image");
  assert.equal(resolveWorkspaceRoute("/settings/models", "tab=logs").redirectTo, "/settings/logs");
  assert.equal(
    resolveWorkspaceRoute(route.redirectTo.split("?")[0], "kind=video").redirectTo,
    undefined,
  );
});

test("model settings open the purpose overview and retain explicit management destinations", () => {
  assert.equal(workspacePaths.models("overview"), "/settings/models");
  const home = resolveWorkspaceRoute("/settings/models");
  assert.equal(home.modelTab, "overview");
  assert.equal(home.redirectTo, undefined);
  assert.equal(resolveWorkspaceRoute("/settings/models/overview").redirectTo, "/settings/models");
  assert.equal(resolveWorkspaceRoute("/settings/models/vendors").modelTab, "vendors");
  assert.equal(resolveWorkspaceRoute("/settings/models/comfyui").modelTab, "comfyui");
});

test("vendor editor intent survives category navigation and page reloads", () => {
  const path = workspacePaths.vendor("new");
  const route = resolveWorkspaceRoute(path.split("?")[0], path.split("?")[1]);
  assert.equal(route.modelTab, "vendors");
  assert.equal(route.modelVendorId, "new");
  assert.equal(route.redirectTo, undefined);
  const existing = resolveWorkspaceRoute("/settings/models/vendors", "vendor=vendor%2Fone");
  assert.equal(existing.modelVendorId, "vendor/one");
  assert.equal(existing.redirectTo, undefined);
  assert.equal(
    resolveWorkspaceRoute("/settings/models/catalog", "vendor=new").modelVendorId,
    undefined,
  );
});

test("path builders encode identifiers and resolvers decode them once", () => {
  const path = workspacePaths.discussion("project/a", "session name");
  const route = resolveWorkspaceRoute(path);
  assert.equal(route.projectId, "project/a");
  assert.equal(route.sessionId, "session name");
  assert.equal(resolveWorkspaceRoute("/sessions/%broken").redirectTo, "/sessions");
  assert.equal(resolveWorkspaceRoute("/settings/models/unknown").redirectTo, "/settings/models");
});

test("discussion data is committed only when the session belongs to the project", async () => {
  const route = resolveWorkspaceRoute("/projects/project-a/discussions/session-a");
  const controller = new AbortController();
  const calls = [];
  const request = async (url, init) => {
    calls.push(url);
    assert.equal(init.signal, controller.signal);
    if (url.startsWith("/api/projects/")) return { id: "project-a" };
    return { session: { id: "session-a", projectId: "project-b", status: "created" } };
  };
  await assert.rejects(loadWorkspaceRoute(route, request, controller.signal), /不匹配/);
  assert.equal(calls.length, 2);
});

test("missing discussion transcripts cannot fall back to another project history", async () => {
  const route = resolveWorkspaceRoute("/projects/project-a/discussions/session-a");
  await assert.rejects(
    loadWorkspaceRoute(
      route,
      async (url) => (url.startsWith("/api/projects/") ? { id: "project-a" } : { session: null }),
      new AbortController().signal,
    ),
    /会话不存在/,
  );
});

test("a cancelled navigation cannot return data even if a request ignores abort", async () => {
  const controller = new AbortController();
  let resolve;
  const pending = new Promise((done) => {
    resolve = done;
  });
  const load = loadWorkspaceRoute(
    resolveWorkspaceRoute("/projects/old-project"),
    async () => pending,
    controller.signal,
  );
  controller.abort();
  resolve({ id: "old-project" });
  await assert.rejects(load, { name: "AbortError" });
});

test("legacy project sessions open the shared project dialogue", async () => {
  const data = await loadWorkspaceRoute(
    resolveWorkspaceRoute("/sessions/session-a"),
    async () => ({
      session: {
        id: "session-a",
        projectId: "project-a",
        status: "created",
        conversationType: "project",
      },
    }),
    new AbortController().signal,
  );
  assert.equal(data.redirectTo, "/projects/project-a?assistant=open");
  assert.equal(data.project, undefined);
});

test("confirmed creation sessions open the project workbench", async () => {
  const data = await loadWorkspaceRoute(
    resolveWorkspaceRoute("/sessions/session-a"),
    async () => ({
      session: {
        id: "session-a",
        projectId: "project-a",
        status: "created",
        conversationType: "creation",
      },
    }),
    new AbortController().signal,
  );
  assert.equal(data.redirectTo, "/projects/project-a");
});
