import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, withSede, type EphemeralPostgres } from '@myrest/db';
import { crearUsuario, crearRol, asignarPin, autorizarTerminal } from '@myrest/identidad';
import { crearCategoria as crearCategoriaCarta, crearProducto as crearProductoCarta } from '@myrest/carta';
import { aplicarProductoCreado } from '@myrest/pedidos';
import { crearEstacion, definirRuta, aplicarProductoCreadoOActualizado, aplicarPedidoConfirmado, crearMotivoIncidencia, marcarListo } from '@myrest/cocina';
import { crearServidorApi } from './servidor.js';
import type { FastifyInstance } from 'fastify';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');
const idempotencyPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'idempotency');
const identidadDir = path.join(import.meta.dirname, '..', '..', '..', 'modules', 'identidad');
const cartaDir = path.join(import.meta.dirname, '..', '..', '..', 'modules', 'carta');
const cocinaDir = path.join(import.meta.dirname, '..', '..', '..', 'modules', 'cocina');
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
  await runMigrations(migratorPool, path.join(cocinaDir, 'migrations'));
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

/** Usuario con un rol que tiene todos los permisos que las rutas de este ticket exigen. */
async function crearUsuarioActivo(sedeId: string): Promise<string> {
  // nombre único: el rol es (sede_id, nombre) único, y algunas pruebas
  // crean más de un usuario activo en la misma sede.
  const { id: idRol } = await crearRol(appPool, { sedeId, nombre: `cajero-${randomUUID()}`, permisos: ['editar_carta', 'tomar_pedido', 'preparar_cocina'] });
  const { id } = await crearUsuario(appPool, { sedeId, alias: 'Cajero', idProveedorIdentidad: randomUUID(), idRol });
  return id;
}

/** Usuario válido en la sede pero sin ningún permiso (rol vacío). */
async function crearUsuarioSinPermisos(sedeId: string): Promise<string> {
  const { id: idRol } = await crearRol(appPool, { sedeId, nombre: 'sin_permisos', permisos: [] });
  const { id } = await crearUsuario(appPool, { sedeId, alias: 'Invitado', idProveedorIdentidad: randomUUID(), idRol });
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

test('un usuario sin el permiso que la ruta exige se rechaza (403)', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioSinPermisos(sedeId);

  const respuesta = await app.inject({
    method: 'POST',
    url: '/pedidos',
    headers: { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario },
    payload: { canal: 'salon', claveIdempotencia: randomUUID() },
  });

  assert.equal(respuesta.statusCode, 403);
});

test('el cuerpo de la petición no puede sobrescribir sedeId/idUsuario/pedidoId de la sesión (mass assignment)', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const otraSede = await crearSede();
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  // Intenta redirigir el pedido a otra sede y atribuirlo a otro usuario
  // mandando esos campos en el cuerpo — ninguno debe ganarle a la sesión.
  const creado = await app.inject({
    method: 'POST',
    url: '/pedidos',
    headers,
    payload: { canal: 'salon', claveIdempotencia: randomUUID(), sedeId: otraSede, idUsuario: randomUUID() },
  });
  assert.equal(creado.statusCode, 201);

  const pedidosDeOtraSede = await withSede(appPool, otraSede, (client) => client.query('SELECT 1 FROM pedidos').then((r) => r.rows));
  assert.equal(pedidosDeOtraSede.length, 0); // nada se coló en la otra sede

  const pedidosDeLaSedeReal = await withSede(appPool, sedeId, (client) => client.query('SELECT 1 FROM pedidos').then((r) => r.rows));
  assert.equal(pedidosDeLaSedeReal.length, 1); // el pedido quedó en la sede real de la sesión
});

test('el cuerpo de /pedidos/:id/items no puede redirigir el ítem a otro pedido con pedidoId en el body', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const creado = await app.inject({ method: 'POST', url: '/pedidos', headers, payload: { canal: 'salon', claveIdempotencia: randomUUID() } });
  const { id: idPedidoReal } = creado.json();

  const otroIdPedido = randomUUID();
  const respuesta = await app.inject({
    method: 'POST',
    url: `/pedidos/${idPedidoReal}/items`,
    headers,
    payload: { idProducto, cantidad: 1, pedidoId: otroIdPedido },
  });

  assert.equal(respuesta.statusCode, 201);
  const items = await withSede(appPool, sedeId, (client) =>
    client.query('SELECT pedido_id FROM pedido_items WHERE id_producto = $1', [idProducto]).then((r) => r.rows),
  );
  assert.equal(items.length, 1);
  assert.equal(items[0]?.pedido_id, idPedidoReal); // nunca otroIdPedido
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

  const { rows } = await workerPool.query<{ actor: string }>(
    "SELECT actor FROM outbox_eventos WHERE tipo = 'pedido.confirmado' AND id_entidad = $1",
    [idPedido],
  );
  assert.equal(rows[0]?.actor, idUsuario); // responsable real, no un valor genérico
});

test('motivo "pagar" nunca se acepta desde el cliente HTTP al confirmar un pedido', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const creado = await app.inject({ method: 'POST', url: '/pedidos', headers, payload: { canal: 'salon', claveIdempotencia: randomUUID() } });
  const { id: idPedido } = creado.json();

  const respuesta = await app.inject({
    method: 'POST',
    url: `/pedidos/${idPedido}/confirmar`,
    headers,
    payload: { motivo: 'pagar' },
  });

  assert.equal(respuesta.statusCode, 400);
});

test('modificar un pedido confirmado por HTTP agrega un ítem y devuelve el nuevo total', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const idProducto2 = await sembrarProducto(sedeId, 'Gaseosa 1L', 1000);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const creado = await app.inject({ method: 'POST', url: '/pedidos', headers, payload: { canal: 'salon', claveIdempotencia: randomUUID() } });
  const { id: idPedido } = creado.json();
  await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/items`, headers, payload: { idProducto, cantidad: 1 } });
  await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/confirmar`, headers, payload: { motivo: 'ordenar' } });

  const respuesta = await app.inject({
    method: 'POST',
    url: `/pedidos/${idPedido}/modificar`,
    headers,
    payload: { autorizadoPor: randomUUID(), agregar: [{ idProducto: idProducto2, cantidad: 1 }] },
  });

  assert.equal(respuesta.statusCode, 200);
  assert.equal(respuesta.json().totalNuevo, 8100);

  const { rows } = await workerPool.query<{ actor: string }>(
    "SELECT actor FROM outbox_eventos WHERE tipo = 'pedido.modificado' AND id_entidad = $1",
    [idPedido],
  );
  assert.equal(rows[0]?.actor, idUsuario); // quien pidió la edición (la sesión real), no el autorizadoPor del body
});

test('modificar sin autorizadoPor se rechaza (400)', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const creado = await app.inject({ method: 'POST', url: '/pedidos', headers, payload: { canal: 'salon', claveIdempotencia: randomUUID() } });
  const { id: idPedido } = creado.json();
  await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/items`, headers, payload: { idProducto, cantidad: 1 } });
  await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/confirmar`, headers, payload: { motivo: 'ordenar' } });

  const respuesta = await app.inject({
    method: 'POST',
    url: `/pedidos/${idPedido}/modificar`,
    headers,
    payload: { autorizadoPor: '' },
  });

  assert.equal(respuesta.statusCode, 400);
});

test('modificar con un autorizadoPor que no es un UUID se rechaza (400), nunca un 500 crudo', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const idProducto2 = await sembrarProducto(sedeId, 'Gaseosa 1L', 1000);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const creado = await app.inject({ method: 'POST', url: '/pedidos', headers, payload: { canal: 'salon', claveIdempotencia: randomUUID() } });
  const { id: idPedido } = creado.json();
  await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/items`, headers, payload: { idProducto, cantidad: 1 } });
  await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/confirmar`, headers, payload: { motivo: 'ordenar' } });

  const respuesta = await app.inject({
    method: 'POST',
    url: `/pedidos/${idPedido}/modificar`,
    headers,
    payload: { autorizadoPor: 'no-es-un-uuid', agregar: [{ idProducto: idProducto2, cantidad: 1 }] },
  });

  assert.equal(respuesta.statusCode, 400);
});

test('cancelar un pedido confirmado por HTTP', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const idProducto = await sembrarProducto(sedeId, '1 pollo', 7100);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const creado = await app.inject({ method: 'POST', url: '/pedidos', headers, payload: { canal: 'salon', claveIdempotencia: randomUUID() } });
  const { id: idPedido } = creado.json();
  await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/items`, headers, payload: { idProducto, cantidad: 1 } });
  await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/confirmar`, headers, payload: { motivo: 'ordenar' } });

  const respuesta = await app.inject({
    method: 'POST',
    url: `/pedidos/${idPedido}/cancelar`,
    headers,
    payload: { motivo: 'el cliente se retractó', autorizadoPorEncargado: randomUUID() },
  });

  assert.equal(respuesta.statusCode, 204);
});

test('cancelar sin motivo se rechaza (400)', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const creado = await app.inject({ method: 'POST', url: '/pedidos', headers, payload: { canal: 'salon', claveIdempotencia: randomUUID() } });
  const { id: idPedido } = creado.json();

  const respuesta = await app.inject({ method: 'POST', url: `/pedidos/${idPedido}/cancelar`, headers, payload: { motivo: '' } });

  assert.equal(respuesta.statusCode, 400);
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
  const { id: idProductoCarta } = await crearProducto(appPool, { idUsuario: randomUUID(),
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

  const { rows } = await workerPool.query<{ actor: string }>(
    "SELECT actor FROM outbox_eventos WHERE tipo = 'producto.actualizado' AND id_entidad = $1",
    [idProductoCarta],
  );
  assert.equal(rows[0]?.actor, idUsuario); // responsable real de la sesión, no un valor genérico
});

test('marcar agotado y reponer un producto por HTTP', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const { crearProducto, crearCategoria, listarCategorias } = await import('@myrest/carta');
  await crearCategoria(appPool, { sedeId, nombre: 'Pollo a la brasa' });
  const [categoria] = await listarCategorias(appPool, sedeId);
  const { id: idProductoCarta } = await crearProducto(appPool, { idUsuario: randomUUID(),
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

test('listar productos por HTTP, con búsqueda', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const { id: idCategoria } = await crearCategoriaCarta(appPool, { sedeId, nombre: 'Pollo a la brasa' });
  await crearProductoCarta(appPool, { sedeId, idUsuario, nombre: '1 pollo', precio: 7100, idCategoria });
  await crearProductoCarta(appPool, { sedeId, idUsuario, nombre: 'Gaseosa 1L', precio: 1000, idCategoria });

  const todos = await app.inject({ method: 'GET', url: '/productos', headers });
  assert.equal(todos.statusCode, 200);
  assert.equal(todos.json().length, 2);

  const filtrados = await app.inject({ method: 'GET', url: '/productos?buscar=pollo', headers });
  assert.equal(filtrados.statusCode, 200);
  assert.equal(filtrados.json().length, 1);
  assert.equal(filtrados.json()[0].nombre, '1 pollo');
});

test('listar estaciones e ítems de cocina por HTTP', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };
  const idCategoria = randomUUID();
  const idPollo = randomUUID();

  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idPollo, nombre: '1 pollo', id_categoria: idCategoria },
  });
  await aplicarPedidoConfirmado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: randomUUID(), canal: 'salon', items: [{ id_producto: idPollo, cantidad: 1 }] },
  });

  const estaciones = await app.inject({ method: 'GET', url: '/cocina/estaciones', headers });
  assert.equal(estaciones.statusCode, 200);
  assert.equal(estaciones.json().length, 1);
  assert.equal(estaciones.json()[0].nombre, 'Horno');

  const items = await app.inject({ method: 'GET', url: `/cocina/estaciones/${horno}/items`, headers });
  assert.equal(items.statusCode, 200);
  assert.equal(items.json().length, 1);
  assert.equal(items.json()[0].nombre, '1 pollo');
  assert.equal(items.json()[0].estado, 'nuevo');
});

test('tomar y marcar listo un ítem de cocina por HTTP, con PIN', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const idTerminal = randomUUID();
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };
  const idCategoria = randomUUID();
  const idPollo = randomUUID();

  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal });

  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idPollo, nombre: '1 pollo', id_categoria: idCategoria },
  });
  await aplicarPedidoConfirmado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: randomUUID(), canal: 'salon', items: [{ id_producto: idPollo, cantidad: 1 }] },
  });
  const [item] = await app.inject({ method: 'GET', url: `/cocina/estaciones/${horno}/items`, headers }).then((r) => r.json());

  const sinTerminal = await app.inject({ method: 'POST', url: `/cocina/items/${item.id}/listo`, headers, payload: { pin: '1234' } });
  assert.equal(sinTerminal.statusCode, 401);

  const pinIncorrecto = await app.inject({
    method: 'POST',
    url: `/cocina/items/${item.id}/listo`,
    headers: { ...headers, 'x-terminal-id': idTerminal },
    payload: { pin: '0000' },
  });
  assert.equal(pinIncorrecto.statusCode, 400);
  assert.ok(pinIncorrecto.json().error.length > 0); // nunca "" (hallazgo: PinIncorrectoError no trae mensaje propio)

  const tomar = await app.inject({ method: 'POST', url: `/cocina/items/${item.id}/tomar`, headers });
  assert.equal(tomar.statusCode, 204);

  const listo = await app.inject({
    method: 'POST',
    url: `/cocina/items/${item.id}/listo`,
    headers: { ...headers, 'x-terminal-id': idTerminal },
    payload: { pin: '1234' },
  });
  assert.equal(listo.statusCode, 204);

  const itemsFinal = await app.inject({ method: 'GET', url: `/cocina/estaciones/${horno}/items`, headers });
  assert.equal(itemsFinal.json()[0].estado, 'listo');
});

test('tomar o marcar listo un ítem de cocina sin el permiso "preparar_cocina" se rechaza (403)', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioSinPermisos(sedeId);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };

  const tomar = await app.inject({ method: 'POST', url: '/cocina/items/00000000-0000-0000-0000-000000000000/tomar', headers });
  assert.equal(tomar.statusCode, 403);

  const listo = await app.inject({
    method: 'POST',
    url: '/cocina/items/00000000-0000-0000-0000-000000000000/listo',
    headers: { ...headers, 'x-terminal-id': randomUUID() },
    payload: { pin: '1234' },
  });
  assert.equal(listo.statusCode, 403);
});

test('devolver un ítem de cocina por HTTP, con motivo del catálogo', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuarioActivo(sedeId);
  const headers = { 'x-sede-id': sedeId, 'x-usuario-id': idUsuario };
  const idCategoria = randomUUID();
  const idPollo = randomUUID();

  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idPollo, nombre: '1 pollo', id_categoria: idCategoria },
  });
  await aplicarPedidoConfirmado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: randomUUID(), canal: 'salon', items: [{ id_producto: idPollo, cantidad: 1 }] },
  });
  const [item] = await app.inject({ method: 'GET', url: `/cocina/estaciones/${horno}/items`, headers }).then((r) => r.json());
  await app.inject({ method: 'POST', url: `/cocina/items/${item.id}/tomar`, headers });

  const { id: idMotivo } = await crearMotivoIncidencia(appPool, { sedeId, texto: 'Pollo frío' });

  const motivos = await app.inject({ method: 'GET', url: '/cocina/motivos', headers });
  assert.equal(motivos.statusCode, 200);
  assert.equal(motivos.json()[0].texto, 'Pollo frío');

  // sin autorizarTerminal/PIN en esta prueba: marcar listo directamente por
  // el módulo, solo para dejar el ítem en el estado que devolverItem exige.
  await marcarListo(appPool, { sedeId, idItem: item.id, idUsuario });

  const devolver = await app.inject({ method: 'POST', url: `/cocina/items/${item.id}/devolver`, headers, payload: { idMotivo } });
  assert.equal(devolver.statusCode, 204);

  const itemsFinal = await app.inject({ method: 'GET', url: `/cocina/estaciones/${horno}/items`, headers });
  assert.equal(itemsFinal.json()[0].estado, 'nuevo');
});

test('listar usuarios por HTTP solo necesita x-sede-id (pantalla "quién soy")', async () => {
  const sedeId = await crearSede();
  await crearUsuarioActivo(sedeId);
  await crearUsuarioActivo(sedeId);

  const sinCabecera = await app.inject({ method: 'GET', url: '/usuarios' });
  assert.equal(sinCabecera.statusCode, 401);

  const respuesta = await app.inject({ method: 'GET', url: '/usuarios', headers: { 'x-sede-id': sedeId } });
  assert.equal(respuesta.statusCode, 200);
  assert.equal(respuesta.json().length, 2);
});

test('el preflight de CORS permite PATCH desde apps/web, no solo GET/POST', async () => {
  const respuesta = await app.inject({
    method: 'OPTIONS',
    url: '/productos/00000000-0000-0000-0000-000000000000',
    headers: {
      origin: 'http://localhost:3100',
      'access-control-request-method': 'PATCH',
      'access-control-request-headers': 'content-type,x-sede-id,x-usuario-id',
    },
  });

  assert.equal(respuesta.statusCode, 204);
  assert.match(respuesta.headers['access-control-allow-methods'] as string, /PATCH/);
});
