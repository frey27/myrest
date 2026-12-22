import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, withSede, type EphemeralPostgres } from '@myrest/db';
import { crearUsuario } from '@myrest/identidad';
import { aplicarProductoCreado } from '@myrest/pedidos';
import { crearServidorApi } from './servidor.js';
import type { FastifyInstance } from 'fastify';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');
const idempotencyPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'idempotency');
const identidadDir = path.join(import.meta.dirname, '..', '..', '..', 'modules', 'identidad');
const cartaDir = path.join(import.meta.dirname, '..', '..', '..', 'modules', 'carta');
const pedidosDir = path.join(import.meta.dirname, '..', '..', '..', 'modules', 'pedidos');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;
let app: FastifyInstance;

before(async () => {
  pg = await ensurePostgres('myrest-api-servidor-test');
  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
  await runMigrations(migratorPool, path.join(outboxPkgDir, 'migrations'));
  await runMigrations(migratorPool, path.join(idempotencyPkgDir, 'migrations'));
  await runMigrations(migratorPool, path.join(identidadDir, 'migrations'));
  await runMigrations(migratorPool, path.join(cartaDir, 'migrations'));
  await runMigrations(migratorPool, path.join(pedidosDir, 'migrations'));

  appPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_app', password: 'myrest_app_local' });
  workerPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_worker', password: 'myrest_worker_local' });
  app = crearServidorApi(appPool);
});

after(async () => {
  await app?.close();
  await migratorPool?.end();
  await appPool?.end();
  await workerPool?.end();
  await superPool?.end();
  pg?.stop();
});

async function crearSede(): Promise<string> {
  const sedeId = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede de prueba', 'America/Lima']),
  );
  return sedeId;
}

async function crearUsuarioActivo(sedeId: string): Promise<string> {
  const { id } = await crearUsuario(appPool, { sedeId, alias: 'Cajero', idProveedorIdentidad: randomUUID() });
  return id;
}

async function sembrarProducto(sedeId: string, nombre: string, precio: number): Promise<string> {
  const idProducto = randomUUID();
  await aplicarProductoCreado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idProducto, nombre, precio, activo: true },
  });
  return idProducto;
}

test('GET /salud responde sin necesitar sesión', async () => {
  const respuesta = await app.inject({ method: 'GET', url: '/salud' });
  assert.equal(respuesta.statusCode, 200);
  assert.deepEqual(respuesta.json(), { estado: 'ok' });
});

test('una petición sin x-sede-id / x-usuario-id se rechaza (401)', async () => {
  const respuesta = await app.inject({ method: 'POST', url: '/pedidos', payload: { canal: 'salon', claveIdempotencia: randomUUID() } });
  assert.equal(respuesta.statusCode, 401);
});

test('idUsuario que no pertenece a sedeId se rechaza (403)', async () => {
  const sedeId = await crearSede();

  const respuesta = await app.inject({
    method: 'POST',
    url: '/pedidos',
    headers: { 'x-sede-id': sedeId, 'x-usuario-id': randomUUID() },
    payload: { canal: 'salon', claveIdempotencia: randomUUID() },
  });

  assert.equal(respuesta.statusCode, 403);
});

test('un error de dominio real nunca es un 500 crudo', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);

  const respuesta = await app.inject({
    method: 'POST',
    url: '/pedidos',
    headers: { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario },
    // canal delivery sin dirección/zona/teléfono: PedidoInvalidoError
    payload: { canal: 'delivery', claveIdempotencia: randomUUID() },
  });

  assert.equal(respuesta.statusCode, 400);
  assert.ok(respuesta.json().error);
});

test('un pedido de salón completo, de extremo a extremo por HTTP: crear, agregar ítem y confirmar', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const creado = await app.inject({
    method: 'POST',
    url: '/pedidos',
    headers,
    payload: { canal: 'salon', mesa: '4', claveIdempotencia: randomUUID() },
  });
  assert.equal(creado.statusCode, 201);
  const { id: idPedido } = creado.json();

  const itemAgregado = await app.inject({
    method: 'POST',
    url: `/pedidos/${idPedido}/items`,
    headers,
    payload: { idProducto, cantidad: 1 },
  });
  assert.equal(itemAgregado.statusCode, 201);

  const confirmado = await app.inject({
    method: 'POST',
    url: `/pedidos/${idPedido}/confirmar`,
    headers,
    payload: { motivo: 'ordenar' },
  });
  assert.equal(confirmado.statusCode, 200);
  assert.equal(confirmado.json().total, 7100);
});

test('editar el precio de un producto por HTTP', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  // actualizarProducto vive en Carta; el producto sembrado arriba es el
  // espejo de Pedidos, con otro id — se crea uno real de Carta para esta
  // prueba en particular.
  const { crearProducto, listarCategorias, crearCategoria } = await import('@myrest/carta');
  await crearCategoria(appPool, { sedeId, nombre: 'Pollo a la brasa' });
  const [categoria] = await listarCategorias(appPool, sedeId);
  const { id: idProductoCarta } = await crearProducto(appPool, {
    sedeId,
    nombre: '1 pollo',
    precio: 7100,
    idCategoria: categoria!.id,
  });
  void idProducto;

  const respuesta = await app.inject({
    method: 'PATCH',
    url: `/productos/${idProductoCarta}`,
    headers,
    payload: { precio: 7500 },
  });

  assert.equal(respuesta.statusCode, 204);
});

test('marcar agotado y reponer un producto por HTTP', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const { crearProducto, crearCategoria, listarCategorias } = await import('@myrest/carta');
  await crearCategoria(appPool, { sedeId, nombre: 'Pollo a la brasa' });
  const [categoria] = await listarCategorias(appPool, sedeId);
  const { id: idProductoCarta } = await crearProducto(appPool, {
    sedeId,
    nombre: '1 pollo',
    precio: 7100,
    idCategoria: categoria!.id,
  });

  const agotado = await app.inject({ method: 'POST', url: `/productos/${idProductoCarta}/agotado`, headers, payload: {} });
  assert.equal(agotado.statusCode, 204);

  const repuesto = await app.inject({ method: 'POST', url: `/productos/${idProductoCarta}/reponer`, headers, payload: {} });
  assert.equal(repuesto.statusCode, 204);
});
