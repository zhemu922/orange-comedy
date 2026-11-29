import { createRequire } from "node:module";
import Module from "node:module";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";

if (!Module._extensions[".ts"]) {
  Module._extensions[".ts"] = (module, filename) => {
    const source = readFileSync(filename, "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(compiled.outputText, filename);
  };
  const originalLoad = Module._load;
  Module._load = function loadWithoutServerOnlyStub(request, parent, isMain) {
    if (request === "server-only") return {};
    return originalLoad.call(this, request, parent, isMain);
  };
}

export async function loadTypeScriptModule(relativePath, dependencies = {}) {
  const filename = resolve(process.cwd(), relativePath);
  const source = await readFile(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
    reportDiagnostics: true,
  });
  const errors =
    compiled.diagnostics?.filter((item) => item.category === ts.DiagnosticCategory.Error) ?? [];
  if (errors.length)
    throw new Error(
      ts.formatDiagnostics(errors, {
        getCurrentDirectory: () => process.cwd(),
        getCanonicalFileName: (path) => path,
        getNewLine: () => "\n",
      }),
    );
  const compiledModule = { exports: {} };
  const localRequire = createRequire(filename);
  const requireDependency = (request) =>
    Object.hasOwn(dependencies, request) ? dependencies[request] : localRequire(request);
  new Function("require", "module", "exports", compiled.outputText)(
    requireDependency,
    compiledModule,
    compiledModule.exports,
  );
  return compiledModule.exports;
}
