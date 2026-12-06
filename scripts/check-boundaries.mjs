import { builtinModules } from "node:module";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const sourceRoot = path.join(root, "src");
const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));
const config = ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile);
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, root);

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const filename = path.join(directory, entry.name);
      return entry.isDirectory()
        ? sourceFiles(filename)
        : /(?<!\.d)\.tsx?$/.test(filename)
          ? [filename]
          : [];
    }),
  );
  return nested.flat();
}

function isTypeOnlyImportDeclaration(node) {
  if (
    !ts.isImportDeclaration(node) ||
    !node.moduleSpecifier ||
    !ts.isStringLiteral(node.moduleSpecifier)
  )
    return null;
  if (node.importClause?.isTypeOnly) return node.moduleSpecifier.text;
  const named = node.importClause?.namedBindings;
  if (named && ts.isNamedImports(named) && named.elements.length > 0) {
    if (named.elements.every((element) => element.isTypeOnly)) return node.moduleSpecifier.text;
  }
  return null;
}

function isTypeOnlyServerEdge(specifier, resolved) {
  if (specifier === "server-only" || specifier === "better-sqlite3") return true;
  return Boolean(resolved?.startsWith("src/server/"));
}

const relative = (filename) => path.relative(root, filename).split(path.sep).join("/");

// Inspect emitted imports so type-only dependencies do not become false runtime edges.
const modules = new Map();
const typeOnlyWarnings = new Set();
for (const filename of await sourceFiles(sourceRoot)) {
  const source = await readFile(filename, "utf8");
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const client = ast.statements.some(
    (node) =>
      ts.isExpressionStatement(node) &&
      ts.isStringLiteral(node.expression) &&
      node.expression.text === "use client",
  );
  const emitted = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: { ...options, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const runtime = ts.createSourceFile(
    filename,
    emitted,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  );
  const imports = [];
  function visit(node) {
    let specifier;
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      specifier = node.moduleSpecifier.text;
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require")) &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0])
    )
      specifier = node.arguments[0].text;
    if (specifier) {
      const resolved = ts.resolveModuleName(specifier, filename, options, ts.sys).resolvedModule
        ?.resolvedFileName;
      imports.push({
        specifier,
        resolved: resolved?.startsWith(sourceRoot + path.sep) ? resolved : undefined,
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(runtime);

  if (client) {
    function visitTypeOnly(node) {
      const specifier = isTypeOnlyImportDeclaration(node);
      if (specifier) {
        const resolvedFile = ts.resolveModuleName(specifier, filename, options, ts.sys)
          .resolvedModule?.resolvedFileName;
        const resolved = resolvedFile?.startsWith(sourceRoot + path.sep)
          ? relative(resolvedFile)
          : undefined;
        if (isTypeOnlyServerEdge(specifier, resolved)) {
          typeOnlyWarnings.add(
            `Type-only client/server edge: ${relative(filename)} -> ${specifier}`,
          );
        }
      }
      ts.forEachChild(node, visitTypeOnly);
    }
    visitTypeOnly(ast);
  }

  modules.set(filename, { client, imports });
}

const errors = new Set();
for (const [filename, module] of modules) {
  const local = relative(filename);
  for (const edge of module.imports) {
    const destination = edge.resolved && relative(edge.resolved);
    if (
      (local.startsWith("src/server/") || local.startsWith("src/app/api/")) &&
      destination?.startsWith("src/components/")
    )
      errors.add(`${local} imports browser UI: ${destination}`);
    if (
      local.startsWith("src/components/ui/") &&
      destination?.startsWith("src/components/") &&
      !destination.startsWith("src/components/ui/")
    )
      errors.add(`${local} imports feature UI: ${destination}`);
    if (
      /^src\/app\/.*layout\.tsx$/.test(local) &&
      destination?.startsWith("src/components/") &&
      !destination.startsWith("src/components/workspace/") &&
      !destination.startsWith("src/components/ui/")
    )
      errors.add(`${local} mounts feature UI directly: ${destination}`);
  }
  if (!module.client) continue;
  const visited = new Set();
  function inspect(current, chain) {
    if (visited.has(current)) return;
    visited.add(current);
    for (const edge of modules.get(current)?.imports ?? []) {
      if (
        edge.specifier === "server-only" ||
        builtins.has(edge.specifier) ||
        (edge.resolved && relative(edge.resolved).startsWith("src/server/"))
      ) {
        errors.add(
          `Client/server boundary: ${[...chain, relative(current), edge.specifier].join(" -> ")}`,
        );
      } else if (edge.resolved) inspect(edge.resolved, [...chain, relative(current)]);
    }
  }
  inspect(filename, []);
}

if (typeOnlyWarnings.size) {
  process.stderr.write(
    [...typeOnlyWarnings]
      .sort()
      .map((line) => `warning: ${line}`)
      .join("\n") + "\n",
  );
}

if (errors.size) {
  process.stderr.write([...errors].sort().join("\n") + "\n");
  process.exitCode = 1;
} else {
  process.stdout.write(`Architecture boundaries passed (${modules.size} source modules).\n`);
}
