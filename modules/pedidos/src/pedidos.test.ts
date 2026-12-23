import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { aplicarProductoCreado, aplicarProductoActualizado, aplicarProductoAgotado } from './espejoProductos.js';
import { crearPedido, agregarItem, obtenerPedido, confirmarPedido, PedidoInvalidoError, ProductoAgotadoError } from './pedidos.js';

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
  pg = await ensurePostgres('myrest-pedidos-pedidos-test');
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

async function sembrarProducto(sedeId: string, nombre: string, precio: number): Promise<string> {
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre, precio, activo: true },
  });
  return idProducto;
}

test('crear un pedido de salón publica pedido.creado con el responsable', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();

  const { id } = await crearPedido(appPool, { sedeId, canal: 'salon', mesa: '4', idUsuario, claveIdempotencia: randomUUID() });

  const { rows } = await workerPool.query<{ actor: string; contenido: { id_pedido: string; canal: string; id_usuario: string } }>(
    "SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'pedido.creado' AND id_entidad = $1",
    [id],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.actor, idUsuario); // el responsable real, no un valor genérico
  assert.equal(rows[0]?.contenido.id_pedido, id);
  assert.equal(rows[0]?.contenido.canal, 'salon');
  assert.equal(rows[0]?.contenido.id_usuario, idUsuario);
});

test('un pedido de delivery exige dirección, zona y teléfono', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();

  await assert.rejects(
    () => crearPedido(appPool, { sedeId, canal: 'delivery', idUsuario, claveIdempotencia: randomUUID() }),
    PedidoInvalidoError,
  );

  const { id } = await crearPedido(appPool, {
    sedeId,
    canal: 'delivery',
    idUsuario,
    claveIdempotencia: randomUUID(),
    direccion: 'Av. Los Álamos 231',
    zona: 'Zona 3',
    telefono: '987654321',
  });
  assert.ok(id);
});

test('el número de pedido es correlativo por sede y por día, no global', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  const idUsuario = randomUUID();

  const p1 = await crearPedido(appPool, { sedeId: sedeA, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });
  const p2 = await crearPedido(appPool, { sedeId: sedeA, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });
  const p3 = await crearPedido(appPool, { sedeId: sedeB, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });

  assert.equal(p1.numero, 1);
  assert.equal(p2.numero, 2);
  assert.equal(p3.numero, 1);
});

test('repetir la creación con la misma clave de idempotencia devuelve el mismo pedido sin duplicar', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const claveIdempotencia = randomUUID();

  const primero = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia });
  const segundo = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia });

  assert.equal(primero.id, segundo.id);
  assert.equal(primero.numero, segundo.numero);

  const { rows } = await workerPool.query('SELECT 1 FROM outbox_eventos WHERE tipo = $1 AND id_entidad = $2', [
    'pedido.creado',
    primero.id,
  ]);
  assert.equal(rows.length, 1); // no se publicó un segundo pedido.creado
});

test('agregar un ítem copia el nombre y el precio del producto en ese momento', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });

  await agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 });

  const pedido = await obtenerPedido(appPool, { sedeId, id: idPedido });
  assert.equal(pedido?.items.length, 1);
  assert.equal(pedido?.items[0]?.nombre, '1 pollo');
  assert.equal(pedido?.items[0]?.precio, 7100);
});

test('una cantidad de cero se rechaza con un error de dominio, no un 500 crudo', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });

  await assert.rejects(() => agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 0 }), PedidoInvalidoError);
});

test('cambiar el precio en la carta después de crear el pedido no altera las líneas ya copiadas', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });
  await agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 });

  await aplicarProductoActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre: '1 pollo', precio: 9900, activo: true },
  });

  const pedido = await obtenerPedido(appPool, { sedeId, id: idPedido });
  assert.equal(pedido?.items[0]?.precio, 7100);
});

test('un producto marcado agotado se rechaza al intentar agregarlo', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  await aplicarProductoAgotado(workerPool, { id_evento: randomUUID(), id_local: sedeId, contenido: { id_producto: idProducto } });
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });

  await assert.rejects(() => agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 }), ProductoAgotadoError);
});

test('agregar un ítem a un pedido que ya no está en borrador se rechaza', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const { id: idPedido } = await crearPedido(appPool, { sedeId, canal: 'salon', idUsuario, claveIdempotencia: randomUUID() });
  await agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 });
  await confirmarPedido(appPool, { sedeId, id: idPedido, motivo: 'ordenar', idUsuario });

  await assert.rejects(
    () => agregarItem(appPool, { sedeId, pedidoId: idPedido, idProducto, cantidad: 1 }),
    PedidoInvalidoError,
  );
});
