import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearEstacion } from './estaciones.js';
import { definirRuta } from './ruteo.js';
import { aplicarProductoCreadoOActualizado } from './espejoProductos.js';
import { aplicarPedidoConfirmado, listarItemsDeEstacion, ItemCocinaSinRutaError } from './items.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const idempotencyPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'idempotency');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-cocina-items-test');
  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
  await runMigrations(migratorPool, path.join(idempotencyPkgDir, 'migrations'));
  await runMigrations(migratorPool, path.join(outboxPkgDir, 'migrations'));
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'migrations'));

  appPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_app', password: 'myrest_app_local' });
  workerPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_worker', password: 'myrest_worker_local' });
});

after(async () => {
  await migratorPool?.end();
  await appPool?.end();
  await workerPool?.end();
  await superPool?.end();
  pg?.stop();
});

test('una línea no-combo crea un ítem de cocina en la estación resuelta', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idCategoria = randomUUID();
  const idPollo = randomUUID();
  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idPollo, nombre: '1 pollo', id_categoria: idCategoria },
  });

  const idPedido = randomUUID();
  await aplicarPedidoConfirmado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: idPedido, canal: 'salon', items: [{ id_producto: idPollo, cantidad: 2 }] },
  });

  const items = await listarItemsDeEstacion(appPool, { sedeId, idEstacion: horno });
  assert.equal(items.length, 1);
  assert.equal(items[0]?.idPedido, idPedido);
  assert.equal(items[0]?.nombre, '1 pollo');
  assert.equal(items[0]?.cantidad, 2);
  assert.equal(items[0]?.estado, 'nuevo');
});

test('un combo se divide en un ítem por componente, cada uno en su propia estación', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idCategoria = randomUUID();
  const idPollo = randomUUID();
  const idGaseosa = randomUUID();
  const idCombo = randomUUID();
  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  const { id: despacho } = await crearEstacion(appPool, { sedeId, nombre: 'Despacho' });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: despacho, idProducto: idGaseosa });

  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idPollo, nombre: '1 pollo', id_categoria: idCategoria },
  });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idGaseosa, nombre: 'Gaseosa', id_categoria: idCategoria },
  });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: {
      id_producto: idCombo,
      nombre: 'Combo pollo + gaseosa',
      id_categoria: idCategoria,
      es_combo: true,
      componentes: [{ id_producto: idPollo, cantidad: 1 }, { id_producto: idGaseosa, cantidad: 1 }],
    },
  });

  const idPedido = randomUUID();
  await aplicarPedidoConfirmado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: idPedido, canal: 'salon', items: [{ id_producto: idCombo, cantidad: 1 }] },
  });

  const itemsHorno = await listarItemsDeEstacion(appPool, { sedeId, idEstacion: horno });
  const itemsDespacho = await listarItemsDeEstacion(appPool, { sedeId, idEstacion: despacho });
  assert.equal(itemsHorno.length, 1);
  assert.equal(itemsHorno[0]?.nombre, '1 pollo');
  assert.equal(itemsDespacho.length, 1);
  assert.equal(itemsDespacho[0]?.nombre, 'Gaseosa');
});

test('recibir el mismo pedido.confirmado dos veces no duplica ítems', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idCategoria = randomUUID();
  const idPollo = randomUUID();
  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idPollo, nombre: '1 pollo', id_categoria: idCategoria },
  });

  const idEvento = randomUUID();
  const evento = { id_evento: idEvento, id_local: sedeId, contenido: { id_pedido: randomUUID(), canal: 'salon' as const, items: [{ id_producto: idPollo, cantidad: 1 }] } };
  await aplicarPedidoConfirmado(workerPool, evento);
  await aplicarPedidoConfirmado(workerPool, evento);

  const items = await listarItemsDeEstacion(appPool, { sedeId, idEstacion: horno });
  assert.equal(items.length, 1);
});

test('una línea de un producto que Cocina todavía no conoce lanza, nunca desaparece en silencio', async () => {
  const sedeId = randomUUID();
  const idProductoDesconocido = randomUUID();

  await assert.rejects(
    () =>
      aplicarPedidoConfirmado(workerPool, {
        id_evento: randomUUID(),
        id_local: sedeId,
        contenido: { id_pedido: randomUUID(), canal: 'salon', items: [{ id_producto: idProductoDesconocido, cantidad: 1 }] },
      }),
    ItemCocinaSinRutaError,
  );
});

test('una línea sin ninguna estación resuelta (ni regla ni por defecto) lanza, nunca desaparece en silencio', async () => {
  const sedeId = randomUUID();
  const idCategoria = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: 'Producto sin ruta', id_categoria: idCategoria },
  });

  await assert.rejects(
    () =>
      aplicarPedidoConfirmado(workerPool, {
        id_evento: randomUUID(),
        id_local: sedeId,
        contenido: { id_pedido: randomUUID(), canal: 'salon', items: [{ id_producto: idProducto, cantidad: 1 }] },
      }),
    ItemCocinaSinRutaError,
  );
});
