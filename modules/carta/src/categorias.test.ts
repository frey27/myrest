import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearCategoria, editarCategoria, desactivarCategoria, listarCategorias } from './categorias.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-carta-categorias-test');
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

test('una categoría creada en una sede no aparece en otra', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  await crearCategoria(appPool, { sedeId: sedeA, nombre: 'Pollo a la brasa' });

  const categoriasA = await listarCategorias(appPool, sedeA);
  const categoriasB = await listarCategorias(appPool, sedeB);

  assert.equal(categoriasA.length, 1);
  assert.equal(categoriasA[0]?.nombre, 'Pollo a la brasa');
  assert.equal(categoriasB.length, 0);
});

test('editar una categoría cambia su nombre y orden', async () => {
  const sedeId = randomUUID();
  const { id } = await crearCategoria(appPool, { sedeId, nombre: 'Bebidas', orden: 1 });

  await editarCategoria(appPool, { sedeId, id, nombre: 'Bebidas frías', orden: 2 });

  const [categoria] = await listarCategorias(appPool, sedeId);
  assert.equal(categoria?.nombre, 'Bebidas frías');
  assert.equal(categoria?.orden, 2);
});

test('desactivar una categoría la deja fuera de la lista activa', async () => {
  const sedeId = randomUUID();
  const { id } = await crearCategoria(appPool, { sedeId, nombre: 'Promociones' });

  await desactivarCategoria(appPool, { sedeId, id });

  const categorias = await listarCategorias(appPool, sedeId);
  assert.equal(categorias.length, 0);
});
