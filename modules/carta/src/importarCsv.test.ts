import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { previsualizarImportacionCsv, confirmarImportacionCsv, ImportacionCsvInvalidaError } from './importarCsv.js';
import { listarCategorias } from './categorias.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-carta-importar-csv-test');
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

const csvValido = [
  'categoria;producto;precio',
  'Pollo a la brasa;1 pollo;71',
  'Pollo a la brasa;½ pollo;41',
  'Bebidas;Agua 1 L;3,5',
].join('\n');

test('la vista previa muestra el estado de cada fila antes de confirmar', () => {
  const filas = previsualizarImportacionCsv(csvValido);

  assert.equal(filas.length, 3);
  assert.deepEqual(filas[0], { fila: 2, estado: 'lista', categoria: 'Pollo a la brasa', producto: '1 pollo', precio: 7100 });
  assert.deepEqual(filas[2], { fila: 4, estado: 'lista', categoria: 'Bebidas', producto: 'Agua 1 L', precio: 350 });
});

test('un CSV con una fila errónea no carga ningún producto y dice cuál es la fila y el error', async () => {
  const sedeId = randomUUID();
  const csvConError = ['categoria;producto;precio', 'Pollo a la brasa;1 pollo;71', 'Bebidas;Agua 1 L;no-es-un-precio'].join('\n');

  const filas = previsualizarImportacionCsv(csvConError);
  assert.equal(filas[0]?.estado, 'lista');
  assert.equal(filas[1]?.estado, 'error');
  assert.equal(filas[1]?.fila, 3);

  await assert.rejects(
    () => confirmarImportacionCsv(appPool, { idUsuario: randomUUID(), sedeId, contenidoCsv: csvConError }),
    (error: unknown) => {
      assert.ok(error instanceof ImportacionCsvInvalidaError);
      assert.equal(error.filas.length, 1);
      assert.equal(error.filas[0]?.fila, 3);
      return true;
    },
  );

  const categorias = await listarCategorias(appPool, sedeId);
  assert.equal(categorias.length, 0); // nada se cargó, ni siquiera la fila válida
});

test('confirmar con todas las filas válidas crea las categorías y productos nuevos', async () => {
  const sedeId = randomUUID();

  const resultado = await confirmarImportacionCsv(appPool, { idUsuario: randomUUID(), sedeId, contenidoCsv: csvValido });

  assert.equal(resultado.categoriasCreadas, 2); // Pollo a la brasa, Bebidas
  assert.equal(resultado.productosCreados, 3);

  const categorias = await listarCategorias(appPool, sedeId);
  assert.equal(categorias.length, 2);
});

test('repetir la misma importación no duplica categorías ni productos', async () => {
  const sedeId = randomUUID();

  await confirmarImportacionCsv(appPool, { idUsuario: randomUUID(), sedeId, contenidoCsv: csvValido });
  const segunda = await confirmarImportacionCsv(appPool, { idUsuario: randomUUID(), sedeId, contenidoCsv: csvValido });

  assert.equal(segunda.categoriasCreadas, 0);
  assert.equal(segunda.productosCreados, 0);

  const categorias = await listarCategorias(appPool, sedeId);
  assert.equal(categorias.length, 2);
});
