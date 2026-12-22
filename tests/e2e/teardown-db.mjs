// Corre DESPUÉS de `playwright test` (hook `posttest` de npm): el
// contenedor efímero de `setup-db.mjs` vive en otro proceso — se para por
// nombre, igual a como `ensurePostgres` nombra sus contenedores
// (`myrest-e2e-<pid>`), no por un `stop()` en memoria que no sobrevive
// entre procesos.
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { ARCHIVO_SEMILLA } from './seed-file.mjs';

try {
  const ids = execFileSync('docker', ['ps', '-aq', '--filter', 'name=myrest-e2e-'], { encoding: 'utf8' }).trim();
  if (ids) execFileSync('docker', ['rm', '-f', ...ids.split('\n')]);
} catch {
  // ignorado a propósito: limpieza best-effort
}
if (existsSync(ARCHIVO_SEMILLA)) rmSync(ARCHIVO_SEMILLA);
