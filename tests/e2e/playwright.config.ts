import { defineConfig } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ARCHIVO_SEMILLA } from './seed-file.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');

// `setup-db.mjs` ya corrió (hook `pretest`) y escribió esto antes de que
// Playwright evalúe esta configuración — por eso puede leerse de forma
// síncrona aquí, sin depender del orden entre `globalSetup` y `webServer`
// que Playwright no garantiza entre versiones.
const semilla = JSON.parse(readFileSync(ARCHIVO_SEMILLA, 'utf8'));

export default defineConfig({
  testDir: './specs',
  timeout: 30_000,
  retries: 0,
  // Una sola siembra compartida por archivo (no una base de datos aislada
  // por prueba, a diferencia del resto del proyecto): en paralelo, una
  // prueba puede leer el estado que otra todavía no terminó de escribir.
  workers: 1,
  use: { baseURL: semilla.webBaseUrl },
  webServer: [
    {
      command: 'npm run build --workspace=@myrest/api && npm run start --workspace=@myrest/api',
      cwd: root,
      port: semilla.apiPort,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        PGHOST: semilla.pgHost,
        PGPORT: String(semilla.pgPort),
        PGDATABASE: semilla.pgDatabase,
        PGUSER: 'myrest_app',
        PGPASSWORD: 'myrest_app_local',
        PORT: String(semilla.apiPort),
        CORS_ORIGIN: semilla.webBaseUrl,
      },
    },
    {
      command: `npm run dev --workspace=@myrest/web -- -p ${semilla.webPort}`,
      cwd: root,
      port: semilla.webPort,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        NEXT_PUBLIC_SEDE_ID: semilla.sedeId,
        NEXT_PUBLIC_API_BASE_URL: semilla.apiBaseUrl,
      },
    },
  ],
});
