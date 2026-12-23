import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { aplicarProductoCreado } from './espejoProductos.js';
import { crearPedido, agregarItem, confirmarPedido, PedidoInvalidoError } from './pedidos.js';
import { establecerCuandoPasaACocina } from './parametros.js';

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
  pg = await ensurePostgres('myrest-pedidos-confirmar-test');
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

async function pedidoConDosItems(sedeId: string) {
  const idUsuario = randomUUID();
  const idProducto1 = randomUUID();
  const idProducto2 = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto1, nombre: '1 pollo', precio: 7100, activo: true },
  });
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto2, nombre: 'Gaseosa 1L', precio: 1000, activo: true },
  });
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });
  await agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto: idProducto1, cantidad: 1 });
  await agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto: idProducto2, cantidad: 2 });
  return { idPedido, idProducto1, idProducto2, idUsuario };
}

test('el total se calcula en el servidor a partir de las líneas reales', async () => {
  const sedeId = randomUUID();
  const { idPedido, idUsuario } = await pedidoConDosItems(sedeId);

  const resultado = await confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario });

  assert.equal(resultado.subtotal, 7100 + 1000 * 2);
  assert.equal(resultado.descuento, 0);
  assert.equal(resultado.total, 7100 + 1000 * 2);
});

test('pedido.confirmado trae todos los datos de cada línea, sin que el receptor deba consultar a Pedidos, y queda el responsable', async () => {
  const sedeId = randomUUID();
  const { idPedido, idProducto1, idUsuario } = await pedidoConDosItems(sedeId);

  await confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario });

  const { rows } = await workerPool.query<{
    actor: string;
    contenido: { items: { id_producto: string; nombre: string; cantidad: number; precio_unitario: number }[]; total: number; canal: string };
  }>("SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'pedido.confirmado' AND id_entidad = $1", [idPedido]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.actor, idUsuario);
  const { items, total, canal } = rows[0]!.contenido;
  assert.equal(items.length, 2);
  const pollo = items.find((i) => i.id_producto === idProducto1);
  assert.equal(pollo?.nombre, '1 pollo');
  assert.equal(pollo?.cantidad, 1);
  assert.equal(pollo?.precio_unitario, 7100);
  assert.equal(total, 9100);
  // Cocina (ticket 36) necesita el canal para resolver la estación de cada
  // línea (ej. ensalada rutea distinto en salón que para llevar).
  assert.equal(canal, 'salon');
});

test('el pedido pasa a cocina según el parámetro configurado: rechaza un motivo que no corresponde', async () => {
  const sedeId = randomUUID();
  const { idPedido, idUsuario } = await pedidoConDosItems(sedeId);
  await establecerCuandoPasaACocina(appPool, { sedeId, valor: 'manual' });

  await assert.rejects(() => confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario }), PedidoInvalidoError);

  const resultado = await confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'manual', idUsuario });
  assert.ok(resultado.total > 0);
});

test('confirmar un pedido que ya no está en borrador se rechaza', async () => {
  const sedeId = randomUUID();
  const { idPedido, idUsuario } = await pedidoConDosItems(sedeId);
  await confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario });

  await assert.rejects(() => confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario }), PedidoInvalidoError);
});

test('confirmar con motivo "pagar" se rechaza siempre: Pagos no existe todavía para verificarlo de verdad', async () => {
  const sedeId = randomUUID();
  const { idPedido, idUsuario } = await pedidoConDosItems(sedeId);
  await establecerCuandoPasaACocina(appPool, { sedeId, valor: 'al_pagar' });

  // "motivo" es un dato que manda quien llama, no una prueba de que el
  // pago ocurrió de verdad — aceptarlo tal cual sería confiar en la
  // palabra del llamador para una condición que debería venir de un pago
  // real (hallazgo de seguridad: bypass del motivo de pago).
  await assert.rejects(() => confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'pagar', idUsuario }), PedidoInvalidoError);
});

test('confirmar un pedido sin ítems se rechaza', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });

  await assert.rejects(() => confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario }), PedidoInvalidoError);
});
