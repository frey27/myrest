import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import {
  aplicarProductoCreado,
  aplicarProductoActualizado,
  aplicarProductoAgotado,
  aplicarProductoRepuesto,
  obtenerProductoEspejo,
} from './espejoProductos.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const idempotencyPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'idempotency');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let workerPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-pedidos-espejo-test');
  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
  await runMigrations(migratorPool, path.join(idempotencyPkgDir, 'migrations'));
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'migrations'));

  workerPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_worker', password: 'myrest_worker_local' });
});

after(async () => {
  await migratorPool?.end();
  await workerPool?.end();
  await superPool?.end();
  pg?.stop();
});

test('producto.creado deja el producto disponible en el espejo con su nombre y precio', async () => {
  const sedeId = randomUUID();
  const idProducto = randomUUID();

  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });

  const espejo = await obtenerProductoEspejo(workerPool, { sedeId, idProducto });
  assert.deepEqual(espejo, { nombre: '1 pollo', precio: 7100, activo: true, agotado: false, disponible: true });
});

test('producto.actualizado refresca el nombre y el precio del espejo', async () => {
  const sedeId = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });

  await aplicarProductoActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo entero', precio: 7500, activo: true },
  });

  const espejo = await obtenerProductoEspejo(workerPool, { sedeId, idProducto });
  assert.equal(espejo?.nombre, '1 pollo entero');
  assert.equal(espejo?.precio, 7500);
});

test('producto.agotado y producto.repuesto cambian la disponibilidad en el espejo', async () => {
  const sedeId = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });

  await aplicarProductoAgotado(workerPool, { id_evento: randomUUID(), id_local: sedeId, contenido: { id_producto: idProducto } });
  assert.equal((await obtenerProductoEspejo(workerPool, { sedeId, idProducto }))?.disponible, false);

  await aplicarProductoRepuesto(workerPool, { id_evento: randomUUID(), id_local: sedeId, contenido: { id_producto: idProducto } });
  assert.equal((await obtenerProductoEspejo(workerPool, { sedeId, idProducto }))?.disponible, true);
});

test('agotado -> oculto -> activo no deja "agotado" pegado: Carta solo manda activo:true si de verdad salió de agotado', async () => {
  const sedeId = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });
  await aplicarProductoAgotado(workerPool, { id_evento: randomUUID(), id_local: sedeId, contenido: { id_producto: idProducto } });

  // Carta permite pasar de agotado a oculto directamente (actualizarProducto
  // solo bloquea agotado -> activo, no agotado -> oculto); nunca pasa por
  // reponerProducto, así que nunca llega producto.repuesto en esta ruta.
  await aplicarProductoActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: false },
  });
  // Y de oculto a activo sí es un salto permitido (el guardado de Carta solo
  // bloquea viniendo de agotado): activo:true aquí significa, por el propio
  // modelo de Carta (un solo estado), que ya no está agotado tampoco.
  await aplicarProductoActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });

  const espejo = await obtenerProductoEspejo(workerPool, { sedeId, idProducto });
  assert.equal(espejo?.agotado, false);
  assert.equal(espejo?.disponible, true);
});

test('recibir el mismo id_evento dos veces no vuelve a aplicar el efecto (idempotente)', async () => {
  const sedeId = randomUUID();
  const idProducto = randomUUID();
  const idEvento = randomUUID();
  const primeraEntrega = { id_evento: idEvento, id_local: sedeId, contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true } };
  await aplicarProductoCreado(workerPool, primeraEntrega);

  // Mismo id_evento, pero con datos distintos: si no fuera idempotente, el
  // espejo quedaría con estos valores nuevos en vez de los originales.
  const reentrega = { id_evento: idEvento, id_local: sedeId, contenido: { id_producto: idProducto, nombre: 'otro nombre', precio: 1, activo: true } };
  await aplicarProductoCreado(workerPool, reentrega);

  const espejo = await obtenerProductoEspejo(workerPool, { sedeId, idProducto });
  assert.equal(espejo?.nombre, '1 pollo');
  assert.equal(espejo?.precio, 7100);
});
