import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { createPool } from './pool.js';
import { withSede } from './sedeContext.js';
import { runMigrations } from './migrate.js';
import { ensurePostgres, type EphemeralPostgres } from './ephemeralPostgres.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

const sedeA = randomUUID();
const sedeB = randomUUID();

before(async () => {
  pg = await ensurePostgres('myrest-db-test');

  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(import.meta.dirname, '..', 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({
    host: pg.host,
    port: pg.port,
    database: PGDATABASE,
    user: 'myrest_migrator',
    password: 'myrest_migrator_local',
  });
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'test-fixtures', 'migrations'));

  appPool = createPool({
    host: pg.host,
    port: pg.port,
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
  pg?.stop();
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
    host: pg.host,
    port: pg.port,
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
