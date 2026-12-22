import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, withSede, type EphemeralPostgres } from '@myrest/db';
import { aplicarProductoCreado, aplicarProductoActualizado, aplicarProductoAgotado } from './espejoProductos.js';
import { crearPedido, agregarItem, agregarItemForzado, ProductoAgotadoError, PedidoInvalidoError } from './pedidos.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');
const idempotencyPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'idempotency');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-pedidos-venta-forzada-test');
  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
  await runMigrations(migratorPool, path.join(outboxPkgDir, 'migrations'));
  await runMigrations(migratorPool, path.join(idempotencyPkgDir, 'migrations'));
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

async function pedidoConProductoAgotado(sedeId: string) {
  const idUsuario = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });
  await aplicarProductoAgotado(workerPool, { id_evento: randomUUID(), id_local: sedeId, contenido: { id_producto: idProducto } });
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });
  return { idPedido, idProducto };
}

test('sin PIN, un producto agotado se sigue rechazando con el flujo real de agregarItem', async () => {
  const sedeId = randomUUID();
  const { idPedido, idProducto } = await pedidoConProductoAgotado(sedeId);

  await assert.rejects(
    () => agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 }),
    ProductoAgotadoError,
  );
});

test('sin PIN, agregarItemForzado también se rechaza', async () => {
  const sedeId = randomUUID();
  const idMesero = randomUUID();
  const { idPedido, idProducto } = await pedidoConProductoAgotado(sedeId);

  await assert.rejects(
    () =>
      agregarItemForzado(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1, idUsuario: idMesero, autorizadoPorEncargado: '' }),
    PedidoInvalidoError,
  );
});

test('un producto que no está agotado no se puede "forzar": se dirige a agregarItem', async () => {
  const sedeId = randomUUID();
  const idMesero = randomUUID();
  const idEncargado = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario: idMesero, claveIdempotencia: randomUUID() });

  await assert.rejects(
    () =>
      agregarItemForzado(appPool, {
        sedeId,
        pedidoId: idPedido,
        idProducto,
        cantidad: 1,
        idUsuario: idMesero,
        autorizadoPorEncargado: idEncargado,
      }),
    PedidoInvalidoError,
  );
});

test('un producto oculto (no agotado) no se puede "forzar": el dueño lo retiró por otra razón', async () => {
  const sedeId = randomUUID();
  const idMesero = randomUUID();
  const idEncargado = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });
  // Carta no publica producto.agotado para esto: ocultar un producto es
  // producto.actualizado con activo:false, la misma señal binaria que
  // usaría cualquier otro "no disponible". Si agregarItemForzado solo
  // mirara esa señal mezclada, confundiría oculto con agotado.
  await aplicarProductoActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: false },
  });
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario: idMesero, claveIdempotencia: randomUUID() });

  await assert.rejects(
    () =>
      agregarItemForzado(appPool, {
        sedeId,
        pedidoId: idPedido,
        idProducto,
        cantidad: 1,
        idUsuario: idMesero,
        autorizadoPorEncargado: idEncargado,
      }),
    PedidoInvalidoError,
  );
});

test('con PIN de encargado, el producto agotado se agrega y el pedido queda marcado como venta forzada', async () => {
  const sedeId = randomUUID();
  const idMesero = randomUUID();
  const idEncargado = randomUUID();
  const { idPedido, idProducto } = await pedidoConProductoAgotado(sedeId);

  await agregarItemForzado(appPool, {
    sedeId,
    pedidoId: idPedido,
    idProducto,
    cantidad: 1,
    idUsuario: idMesero,
    autorizadoPorEncargado: idEncargado,
  });

  const rows = await withSede(appPool, sedeId, (client) =>
    client
      .query<{ tiene_venta_forzada: boolean }>('SELECT tiene_venta_forzada FROM pedidos WHERE id = $1', [idPedido])
      .then((r) => r.rows),
  );
  assert.equal(rows[0]?.tiene_venta_forzada, true);
});

test('se publica venta_forzada.registrada con el responsable y el producto, y conserva quién lo pidió', async () => {
  const sedeId = randomUUID();
  const idMesero = randomUUID();
  const idEncargado = randomUUID();
  const { idPedido, idProducto } = await pedidoConProductoAgotado(sedeId);

  await agregarItemForzado(appPool, {
    sedeId,
    pedidoId: idPedido,
    idProducto,
    cantidad: 1,
    idUsuario: idMesero,
    autorizadoPorEncargado: idEncargado,
  });

  const { rows } = await workerPool.query<{
    actor: string;
    contenido: { id_pedido: string; id_producto: string; autorizado_por: string };
  }>("SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'venta_forzada.registrada' AND id_entidad = $1", [idPedido]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.contenido.id_producto, idProducto);
  assert.equal(rows[0]?.contenido.autorizado_por, idEncargado);
  assert.equal(rows[0]?.actor, idMesero);
});
