import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { establecerModuloActivo, moduloActivo } from './modulos.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

async function crearSede(): Promise<string> {
  const sedeId = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede', 'America/Lima']),
  );
  return sedeId;
}

before(async () => {
  pg = await ensurePostgres('myrest-identidad-modulos-test');
  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'migrations'));

  appPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_app', password: 'myrest_app_local' });
});

after(async () => {
  await migratorPool?.end();
  await appPool?.end();
  await superPool?.end();
  pg?.stop();
});

test('un módulo sin configurar se considera activo', async () => {
  const sedeId = await crearSede();
  assert.equal(await moduloActivo(appPool, { sedeId, modulo: 'delivery' }), true);
});

test('apagar un módulo en una sede lo deja inactivo para esa sede, sin alterar otra', async () => {
  const sedeA = await crearSede();
  const sedeB = await crearSede();

  await establecerModuloActivo(appPool, { sedeId: sedeA, modulo: 'delivery', activo: false });

  assert.equal(await moduloActivo(appPool, { sedeId: sedeA, modulo: 'delivery' }), false);
  assert.equal(await moduloActivo(appPool, { sedeId: sedeB, modulo: 'delivery' }), true);
});

test('reactivar un módulo apagado lo vuelve a dejar activo', async () => {
  const sedeId = await crearSede();
  await establecerModuloActivo(appPool, { sedeId, modulo: 'delivery', activo: false });
  assert.equal(await moduloActivo(appPool, { sedeId, modulo: 'delivery' }), false);

  await establecerModuloActivo(appPool, { sedeId, modulo: 'delivery', activo: true });
  assert.equal(await moduloActivo(appPool, { sedeId, modulo: 'delivery' }), true);
});

test('apagar un módulo no afecta a otro módulo de la misma sede', async () => {
  const sedeId = await crearSede();
  await establecerModuloActivo(appPool, { sedeId, modulo: 'delivery', activo: false });

  assert.equal(await moduloActivo(appPool, { sedeId, modulo: 'reclamos' }), true);
});
