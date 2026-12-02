import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { Pool, Client } from 'pg';
import { createPool } from './pool.js';
import { withSede } from './sedeContext.js';
import { runMigrations } from './migrate.js';

// Si el entorno ya trae PGPORT (CI, o un Postgres propio del desarrollador),
// se usa tal cual. Si no, esta prueba levanta y apaga su propio contenedor
// efímero, para que `npm run test` funcione sin pasos manuales (el ticket 06
// formalizará esto como "un comando" para todo el entorno local).
function tryExecFileSync(cmd: string, args: string[]): void {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' });
  } catch {
    // ignorado a propósito (p. ej. "docker rm" de un contenedor que no existe)
  }
}

function startEphemeralPostgres(): string {
  const containerName = `myrest-db-test-${process.pid}`;
  tryExecFileSync('docker', ['rm', '-f', containerName]);
  execFileSync('docker', [
    'run',
    '-d',
    '--name',
    containerName,
    '-p',
    '127.0.0.1::5432',
    '-e',
    'POSTGRES_PASSWORD=postgres',
    '-e',
    'POSTGRES_DB=myrest_test',
    'postgres:18-alpine',
  ]);
  return containerName;
}

function getMappedPort(containerName: string): number {
  const output = execFileSync('docker', ['port', containerName, '5432']).toString().trim();
  const match = output.split('\n')[0]?.match(/:(\d+)$/);
  if (!match) throw new Error(`no se pudo leer el puerto publicado de ${containerName}: "${output}"`);
  return Number(match[1]);
}

async function waitForPostgres(host: string, port: number, timeoutMs = 30000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const client = new Client({
      host,
      port,
      database: 'postgres',
      user: 'postgres',
      password: 'postgres',
      connectionTimeoutMillis: 1000,
    });
    try {
      await client.connect();
      await client.end();
      return;
    } catch {
      await client.end().catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`Postgres no respondió en ${host}:${port} tras ${timeoutMs}ms`);
}

const PGHOST = process.env.PGHOST ?? '127.0.0.1';
let PGPORT = process.env.PGPORT ? Number(process.env.PGPORT) : null;
const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';

let ephemeralContainer: string | null = null;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

const sedeA = randomUUID();
const sedeB = randomUUID();

before(async () => {
  if (PGPORT === null) {
    ephemeralContainer = startEphemeralPostgres();
    PGPORT = getMappedPort(ephemeralContainer);
    await waitForPostgres(PGHOST, PGPORT);
  }

  superPool = new Pool({ host: PGHOST, port: PGPORT, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(import.meta.dirname, '..', 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({
    host: PGHOST,
    port: PGPORT,
    database: PGDATABASE,
    user: 'myrest_migrator',
    password: 'myrest_migrator_local',
  });
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'test-fixtures', 'migrations'));

  appPool = createPool({
    host: PGHOST,
    port: PGPORT,
    database: PGDATABASE,
    user: 'myrest_app',
    password: 'myrest_app_local',
  });

  await withSede(appPool, sedeA, (client) =>
    client.query('INSERT INTO smoke.items (sede_id, valor) VALUES ($1, $2)', [sedeA, 'de A']),
  );
  await withSede(appPool, sedeB, (client) =>
    client.query('INSERT INTO smoke.items (sede_id, valor) VALUES ($1, $2)', [sedeB, 'de B']),
  );
});

after(async () => {
  await migratorPool?.end();
  await appPool?.end();
  await superPool?.end();
  if (ephemeralContainer) tryExecFileSync('docker', ['rm', '-f', ephemeralContainer]);
});

test('la sede A no lee filas de la sede B', async () => {
  const { rows } = await withSede(appPool, sedeA, (client) => client.query('SELECT valor FROM smoke.items'));
  assert.deepEqual(rows.map((r) => r.valor), ['de A']);
});

test('la sede A no puede actualizar ni borrar filas de la sede B', async () => {
  const updated = await withSede(appPool, sedeA, (client) =>
    client.query('UPDATE smoke.items SET valor = $1 WHERE sede_id = $2', ['hackeado', sedeB]),
  );
  assert.equal(updated.rowCount, 0, 'el UPDATE no debió afectar ninguna fila de la sede B');

  const deleted = await withSede(appPool, sedeA, (client) =>
    client.query('DELETE FROM smoke.items WHERE sede_id = $1', [sedeB]),
  );
  assert.equal(deleted.rowCount, 0, 'el DELETE no debió afectar ninguna fila de la sede B');

  const stillThere = await withSede(appPool, sedeB, (client) => client.query('SELECT valor FROM smoke.items'));
  assert.deepEqual(stillThere.rows.map((r) => r.valor), ['de B']);
});

test('sin sede_id fijado, la consulta devuelve cero filas', async () => {
  const { rows } = await withSede(appPool, null, (client) => client.query('SELECT valor FROM smoke.items'));
  assert.deepEqual(rows, []);
});

test('una conexión reciclada del pool no hereda la sede de la solicitud anterior', async () => {
  const singleConnPool = createPool({
    host: PGHOST,
    port: PGPORT!,
    database: PGDATABASE,
    user: 'myrest_app',
    password: 'myrest_app_local',
    max: 1,
  });
  try {
    const asA = await withSede(singleConnPool, sedeA, (client) => client.query('SELECT valor FROM smoke.items'));
    assert.deepEqual(asA.rows.map((r) => r.valor), ['de A']);

    // Misma conexión física (pool de tamaño 1) reutilizada para otra sede:
    // SET LOCAL expira al terminar la transacción anterior, así que esta
    // consulta no debe heredar nada de la transacción de sedeA.
    const asB = await withSede(singleConnPool, sedeB, (client) => client.query('SELECT valor FROM smoke.items'));
    assert.deepEqual(asB.rows.map((r) => r.valor), ['de B']);
  } finally {
    await singleConnPool.end();
  }
});

test('el rol de aplicación no tiene permiso de saltarse RLS; el de migraciones sí', async () => {
  const { rows } = await superPool.query<{ rolname: string; rolbypassrls: boolean }>(
    "SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname IN ('myrest_app', 'myrest_migrator')",
  );
  const byName = Object.fromEntries(rows.map((r) => [r.rolname, r.rolbypassrls]));
  assert.equal(byName.myrest_app, false);
  assert.equal(byName.myrest_migrator, true);
});
