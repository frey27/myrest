import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { ESLint } from 'eslint';
import ts from 'typescript';

// npm coloca el cwd de este paquete en tests/architecture al correr su script "test".
const repoRoot = path.resolve(process.cwd(), '..', '..');

function ruleIds(results: Awaited<ReturnType<ESLint['lintFiles']>>): (string | null)[] {
  return results.flatMap((result) => result.messages.map((message) => message.ruleId));
}

async function lintFixtures(relativePaths: string[]) {
  const eslint = new ESLint({ cwd: repoRoot });
  return eslint.lintFiles(relativePaths.map((p) => path.join(repoRoot, p)));
}

test('un import entre módulos rompe el build (import/no-restricted-paths)', async () => {
  const fixture = 'modules/pedidos/src/__arch_fixture_bad_import.ts';
  const abs = path.join(repoRoot, fixture);
  writeFileSync(
    abs,
    "import { nombre } from '../../carta/src/index.js';\nexport const resultado = nombre;\n",
  );
  try {
    const results = await lintFixtures([fixture]);
    assert.ok(
      ruleIds(results).includes('import/no-restricted-paths'),
      'se esperaba que import/no-restricted-paths fallara con un import entre módulos',
    );
  } finally {
    rmSync(abs, { force: true });
  }
});

test('el mismo caso corregido (import dentro del propio módulo) pasa', async () => {
  const fixture = 'modules/pedidos/src/__arch_fixture_fixed_import.ts';
  const abs = path.join(repoRoot, fixture);
  writeFileSync(abs, "import { nombre } from './index.js';\nexport const resultado = nombre;\n");
  try {
    const results = await lintFixtures([fixture]);
    assert.ok(
      !ruleIds(results).includes('import/no-restricted-paths'),
      'un import dentro del propio módulo no debería violar los límites',
    );
  } finally {
    rmSync(abs, { force: true });
  }
});

test('una app sí puede importar un módulo de negocio (apps ensamblan módulos, ticket 15)', async () => {
  const fixture = 'apps/realtime/src/__arch_fixture_app_importa_modulo.ts';
  const abs = path.join(repoRoot, fixture);
  writeFileSync(
    abs,
    "import { crearDobleProveedorIdentidad } from '../../../modules/identidad/src/index.js';\nexport const resultado = crearDobleProveedorIdentidad;\n",
  );
  try {
    const results = await lintFixtures([fixture]);
    assert.ok(
      !ruleIds(results).includes('import/no-restricted-paths'),
      'una app debe poder importar un módulo de negocio',
    );
  } finally {
    rmSync(abs, { force: true });
  }
});

function importSpecifiers(filePath: string): string[] {
  const source = ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true);
  const specifiers: string[] = [];
  source.forEachChild((node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    }
  });
  return specifiers;
}

function resolveRelativeImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const withoutExt = specifier.replace(/\.(js|ts)$/, '');
  const candidate = `${path.resolve(path.dirname(fromFile), withoutExt)}.ts`;
  return existsSync(candidate) ? candidate : null;
}

// DFS con pila de visita: una arista de vuelta a un archivo ya en la pila es un ciclo.
function hasCycleFrom(startFile: string): boolean {
  const onStack = new Set<string>();
  function visit(file: string): boolean {
    if (onStack.has(file)) return true;
    onStack.add(file);
    for (const specifier of importSpecifiers(file)) {
      const resolved = resolveRelativeImport(file, specifier);
      if (resolved && visit(resolved)) return true;
    }
    onStack.delete(file);
    return false;
  }
  return visit(startFile);
}

test('una dependencia circular entre archivos rompe el build', () => {
  const fixtureA = 'modules/pedidos/src/__arch_fixture_cycle_a.ts';
  const fixtureB = 'modules/pedidos/src/__arch_fixture_cycle_b.ts';
  const absA = path.join(repoRoot, fixtureA);
  const absB = path.join(repoRoot, fixtureB);
  writeFileSync(absA, "import './__arch_fixture_cycle_b.js';\nexport const a = 1;\n");
  writeFileSync(absB, "import './__arch_fixture_cycle_a.js';\nexport const b = 1;\n");
  try {
    assert.ok(hasCycleFrom(absA), 'se esperaba detectar el ciclo entre los dos archivos');
  } finally {
    rmSync(absA, { force: true });
    rmSync(absB, { force: true });
  }
});

test('el mismo caso corregido (sin import de vuelta) no tiene ciclo', () => {
  const fixtureA = 'modules/pedidos/src/__arch_fixture_cycle_a.ts';
  const fixtureB = 'modules/pedidos/src/__arch_fixture_cycle_b.ts';
  const absA = path.join(repoRoot, fixtureA);
  const absB = path.join(repoRoot, fixtureB);
  writeFileSync(absA, "import './__arch_fixture_cycle_b.js';\nexport const a = 1;\n");
  writeFileSync(absB, 'export const b = 1;\n');
  try {
    assert.ok(!hasCycleFrom(absA), 'sin import de vuelta no debería haber ciclo');
  } finally {
    rmSync(absA, { force: true });
    rmSync(absB, { force: true });
  }
});
