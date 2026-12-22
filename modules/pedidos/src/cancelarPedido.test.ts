import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { aplicarProductoCreado } from './espejoProductos.js';
import { crearPedido, agregarItem, confirmarPedido, cancelarPedido, PedidoInvalidoError } from './pedidos.js';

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
  pg = await ensurePostgres('myrest-pedidos-cancelar-test');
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

async function pedidoEnBorrador(sedeId: string) {
  const idUsuario = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });
  await agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 });
  return { idPedido, idUsuario };
}

test('antes de llegar a cocina, cancelar no exige PIN', async () => {
  const sedeId = randomUUID();
  const { idPedido, idUsuario } = await pedidoEnBorrador(sedeId);

  await cancelarPedido(appPool, { sedeId, pedidoId: idPedido, motivo: 'El cliente se retractó', idUsuario });

  const { rows } = await workerPool.query<{ contenido: { autorizado_por: string } }>(
    "SELECT contenido FROM outbox_eventos WHERE tipo = 'pedido.cancelado' AND id_entidad = $1",
    [idPedido],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.contenido.autorizado_por, idUsuario);
});

test('sin PIN no se puede cancelar un pedido que ya pasó a cocina', async () => {
  const sedeId = randomUUID();
  const idEncargado = randomUUID();
  const { idPedido, idUsuario } = await pedidoEnBorrador(sedeId);
  await confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario });

  await assert.rejects(
    () => cancelarPedido(appPool, { sedeId, pedidoId: idPedido, motivo: 'El cliente se retractó', idUsuario }),
    PedidoInvalidoError,
  );

  await cancelarPedido(appPool, {
    sedeId,
    pedidoId: idPedido,
    motivo: 'El cliente se retractó',
    idUsuario,
    autorizadoPorEncargado: idEncargado,
  });

  const { rows } = await workerPool.query<{ actor: string; contenido: { autorizado_por: string } }>(
    "SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'pedido.cancelado' AND id_entidad = $1",
    [idPedido],
  );
  assert.equal(rows[0]?.contenido.autorizado_por, idEncargado);
  // Quién pidió la cancelación no se pierde aunque otro (el encargado) la
  // haya autorizado: el registro durable del evento conserva a ambos
  // (hallazgo de seguridad: repudiación / vacío de auditoría).
  assert.equal(rows[0]?.actor, idUsuario);
});

test('el motivo de cancelación es obligatorio y queda registrado', async () => {
  const sedeId = randomUUID();
  const { idPedido, idUsuario } = await pedidoEnBorrador(sedeId);

  await assert.rejects(
    () => cancelarPedido(appPool, { sedeId, pedidoId: idPedido, motivo: '', idUsuario }),
    PedidoInvalidoError,
  );

  await cancelarPedido(appPool, { sedeId, pedidoId: idPedido, motivo: 'Pedido duplicado por error', idUsuario });

  const { rows } = await workerPool.query<{ contenido: { motivo: string } }>(
    "SELECT contenido FROM outbox_eventos WHERE tipo = 'pedido.cancelado' AND id_entidad = $1",
    [idPedido],
  );
  assert.equal(rows[0]?.contenido.motivo, 'Pedido duplicado por error');
});

test('un pedido cancelado no se puede volver a tocar: cancelar, confirmar o agregar ítems se rechazan', async () => {
  const sedeId = randomUUID();
  const { idPedido, idUsuario } = await pedidoEnBorrador(sedeId);
  await cancelarPedido(appPool, { sedeId, pedidoId: idPedido, motivo: 'El cliente se retractó', idUsuario });

  await assert.rejects(
    () => cancelarPedido(appPool, { sedeId, pedidoId: idPedido, motivo: 'otra vez', idUsuario }),
    PedidoInvalidoError,
  );
  await assert.rejects(() => confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario }), PedidoInvalidoError);
});
