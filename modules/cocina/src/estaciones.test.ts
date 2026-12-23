import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearEstacion, editarEstacion, listarEstaciones, obtenerEstacionDefault } from './estaciones.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-cocina-estaciones-test');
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

test('se crean y editan estaciones de una sede', async () => {
  const sedeId = randomUUID();
  const { id } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });

  await editarEstacion(appPool, { sedeId, id, orden: 3, esDespacho: true });

  const estaciones = await listarEstaciones(appPool, sedeId);
  assert.equal(estaciones.length, 1);
  assert.equal(estaciones[0]?.nombre, 'Horno');
  assert.equal(estaciones[0]?.orden, 3);
  assert.equal(estaciones[0]?.esDespacho, true);
});

test('una estación de la sede A no aparece en la sede B', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  await crearEstacion(appPool, { sedeId: sedeA, nombre: 'Horno' });
  await crearEstacion(appPool, { sedeId: sedeB, nombre: 'Cocina' });

  const estacionesDeA = await listarEstaciones(appPool, sedeA);
  assert.equal(estacionesDeA.length, 1);
  assert.equal(estacionesDeA[0]?.nombre, 'Horno');
});

test('la estación por defecto es la marcada esDefault; sin ninguna, no hay estación por defecto', async () => {
  const sedeId = randomUUID();
  assert.equal(await obtenerEstacionDefault(appPool, sedeId), undefined);

  await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  await crearEstacion(appPool, { sedeId, nombre: 'Despacho', esDefault: true });

  const estacionDefault = await obtenerEstacionDefault(appPool, sedeId);
  assert.equal(estacionDefault?.nombre, 'Despacho');
});

test('los umbrales de color se configuran por estación', async () => {
  const sedeId = randomUUID();
  const { id } = await crearEstacion(appPool, { sedeId, nombre: 'Horno', umbralAmarilloSegundos: 120, umbralRojoSegundos: 300 });

  const [estacion] = await listarEstaciones(appPool, sedeId);
  assert.equal(estacion?.umbralAmarilloSegundos, 120);
  assert.equal(estacion?.umbralRojoSegundos, 300);

  await editarEstacion(appPool, { sedeId, id, umbralRojoSegundos: 600 });
  const [actualizada] = await listarEstaciones(appPool, sedeId);
  assert.equal(actualizada?.umbralAmarilloSegundos, 120); // sin cambios
  assert.equal(actualizada?.umbralRojoSegundos, 600);
});
