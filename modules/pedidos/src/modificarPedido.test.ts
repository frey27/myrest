import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, withSede, type EphemeralPostgres } from '@myrest/db';
import { aplicarProductoCreado } from './espejoProductos.js';
import { crearPedido, agregarItem, confirmarPedido, modificarPedido, PedidoInvalidoError } from './pedidos.js';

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
  pg = await ensurePostgres('myrest-pedidos-modificar-test');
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

async function pedidoConfirmadoConUnItem(sedeId: string) {
  const idUsuario = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });
  const { id: idItem } = await agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 });
  await confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario });
  return { idPedido, idItem, idProducto };
}

test('sin autorización no se puede modificar un pedido ya enviado a cocina', async () => {
  const sedeId = randomUUID();
  const { idPedido } = await pedidoConfirmadoConUnItem(sedeId);

  await assert.rejects(
    () => modificarPedido(appPool, { sedeId, pedidoId: idPedido, idUsuario: randomUUID(), autorizadoPor: '', cambiarCantidad: [] }),
    PedidoInvalidoError,
  );
});

test('el total se recalcula correctamente después de agregar un ítem', async () => {
  const sedeId = randomUUID();
  const idEncargado = randomUUID();
  const { idPedido } = await pedidoConfirmadoConUnItem(sedeId);
  const idGaseosa = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idGaseosa, nombre: 'Gaseosa 1L', precio: 1000, activo: true },
  });

  const resultado = await modificarPedido(appPool, {
    sedeId,
    pedidoId: idPedido,
    idUsuario: randomUUID(),
    autorizadoPor: idEncargado,
    agregar: [{ idProducto: idGaseosa, cantidad: 1 }],
  });

  assert.equal(resultado.totalNuevo, 7100 + 1000);
});

test('la edición no borra las líneas anteriores: queda una nueva versión y el historial se conserva', async () => {
  const sedeId = randomUUID();
  const idEncargado = randomUUID();
  const { idPedido, idItem } = await pedidoConfirmadoConUnItem(sedeId);

  await modificarPedido(appPool, {
    sedeId,
    pedidoId: idPedido,
    idUsuario: randomUUID(),
    autorizadoPor: idEncargado,
    cambiarCantidad: [{ itemId: idItem, cantidad: 3 }],
  });

  const rows = await withSede(appPool, sedeId, (client) =>
    client
      .query<{ version: number; vigente: boolean; cantidad: number }>(
        'SELECT version, vigente, cantidad FROM pedido_items WHERE pedido_id = $1 ORDER BY version',
        [idPedido],
      )
      .then((r) => r.rows),
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.version, 1);
  assert.equal(rows[0]?.vigente, false);
  assert.equal(rows[0]?.cantidad, 1);
  assert.equal(rows[1]?.version, 2);
  assert.equal(rows[1]?.vigente, true);
  assert.equal(rows[1]?.cantidad, 3);
});

test('pedido.modificado indica qué cambió y el nuevo total', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idEncargado = randomUUID();
  const { idPedido, idItem } = await pedidoConfirmadoConUnItem(sedeId);

  await modificarPedido(appPool, {
    sedeId,
    pedidoId: idPedido,
    idUsuario,
    autorizadoPor: idEncargado,
    quitar: [idItem],
  });

  const { rows } = await workerPool.query<{
    actor: string;
    contenido: { cambios: { tipo: string; nombre: string }[]; total_nuevo: number; autorizado_por?: string };
  }>("SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'pedido.modificado' AND id_entidad = $1", [idPedido]);
  assert.equal(rows.length, 1);
  const { cambios, total_nuevo, autorizado_por } = rows[0]!.contenido;
  assert.equal(cambios.length, 1);
  assert.equal(cambios[0]?.tipo, 'quitado');
  assert.equal(cambios[0]?.nombre, '1 pollo');
  assert.equal(total_nuevo, 0);
  assert.equal(autorizado_por, idEncargado);
  // "actor" es quien pidió la modificación (la sesión real); "autorizado_por"
  // es quien respondió por ella — pueden ser personas distintas, igual que
  // ya separa cancelarPedido (hallazgo de seguridad: repudiación).
  assert.equal(rows[0]?.actor, idUsuario);
});

test('antes de llegar a cocina, la edición se permite libremente sin autorización', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 7100, activo: true },
  });
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });

  // Un pedido en borrador (todavía no llegó a cocina) se sigue editando con
  // agregarItem (ticket 23), sin ninguna autorización.
  const { id } = await agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 });
  assert.ok(id);
});
