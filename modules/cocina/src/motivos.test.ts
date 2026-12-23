import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearMotivoIncidencia, listarMotivosIncidencia, obtenerMotivoIncidencia } from './motivos.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-cocina-motivos-test');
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

test('se crean y listan motivos de incidencia de una sede, en orden alfabético', async () => {
  const sedeId = randomUUID();
  await crearMotivoIncidencia(appPool, { sedeId, texto: 'Pollo frío' });
  await crearMotivoIncidencia(appPool, { sedeId, texto: 'Demora' });

  const motivos = await listarMotivosIncidencia(appPool, sedeId);
  assert.deepEqual(motivos.map((m) => m.texto), ['Demora', 'Pollo frío']);
});

test('un motivo de la sede A no aparece en la sede B', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  await crearMotivoIncidencia(appPool, { sedeId: sedeA, texto: 'Pollo frío' });

  const motivosDeB = await listarMotivosIncidencia(appPool, sedeB);
  assert.equal(motivosDeB.length, 0);
});

test('obtener un motivo que no existe en la sede devuelve undefined', async () => {
  const sedeId = randomUUID();
  const motivo = await obtenerMotivoIncidencia(appPool, { sedeId, id: randomUUID() });
  assert.equal(motivo, undefined);
});
