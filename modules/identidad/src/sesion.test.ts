import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { perteneceASede } from './sesion.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-identidad-sesion-test');
  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
  await runMigrations(migratorPool, path.join(outboxPkgDir, 'migrations'));
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'migrations'));

  appPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_app', password: 'myrest_app_local' });
});

after(async () => {
  await migratorPool?.end();
  await appPool?.end();
  await superPool?.end();
  pg?.stop();
});

test('un usuario pertenece a la sede donde fue creado', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede', 'America/Lima']),
  );
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO usuarios (id, sede_id, alias, id_proveedor_identidad) VALUES ($1, $2, $3, $4)', [
      idUsuario,
      sedeId,
      'usuario-prueba',
      'proveedor-x',
    ]),
  );

  assert.equal(await perteneceASede(appPool, { sedeId, idUsuario }), true);
});

test('un usuario no pertenece a una sede que no es la suya', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  const idUsuario = randomUUID();
  for (const sedeId of [sedeA, sedeB]) {
    await withSede(appPool, sedeId, (client) =>
      client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede', 'America/Lima']),
    );
  }
  await withSede(appPool, sedeA, (client) =>
    client.query('INSERT INTO usuarios (id, sede_id, alias, id_proveedor_identidad) VALUES ($1, $2, $3, $4)', [
      idUsuario,
      sedeA,
      'usuario-prueba',
      'proveedor-x',
    ]),
  );

  assert.equal(await perteneceASede(appPool, { sedeId: sedeB, idUsuario }), false);
});

test('un usuario inexistente no pertenece a ninguna sede', async () => {
  const sedeId = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede', 'America/Lima']),
  );

  assert.equal(await perteneceASede(appPool, { sedeId, idUsuario: randomUUID() }), false);
});
