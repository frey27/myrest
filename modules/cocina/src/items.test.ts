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
import {
  aplicarPedidoConfirmado,
  listarItemsDeEstacion,
  tomarItem,
  marcarListo,
  devolverItem,
  aplicarPedidoModificado,
  aplicarPedidoCancelado,
  ItemCocinaSinRutaError,
  ItemCocinaInvalidoError,
} from './items.js';
import { crearMotivoIncidencia } from './motivos.js';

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

async function crearPedidoConfirmadoDePrueba(
  sedeId: string,
): Promise<{ idEstacion: string; idItem: string; idPedido: string; idProducto: string }> {
  const idUsuario = randomUUID();
  const idCategoria = randomUUID();
  const idPollo = randomUUID();
  const idPedido = randomUUID();
  const { id: idEstacion } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion, idProducto: idPollo });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idPollo, nombre: '1 pollo', id_categoria: idCategoria },
  });
  await aplicarPedidoConfirmado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: idPedido, canal: 'salon', items: [{ id_producto: idPollo, cantidad: 1 }] },
  });
  const [item] = await listarItemsDeEstacion(appPool, { sedeId, idEstacion });
  return { idEstacion, idItem: item!.id, idPedido, idProducto: idPollo };
}

test('tomar un ítem lo pasa a "en preparación", registra quién y cuándo, y publica item_cocina.en_preparacion', async () => {
  const sedeId = randomUUID();
  const idCocinero = randomUUID();
  const { idEstacion, idItem } = await crearPedidoConfirmadoDePrueba(sedeId);

  await tomarItem(appPool, { sedeId, idItem, idUsuario: idCocinero });

  const [item] = await listarItemsDeEstacion(appPool, { sedeId, idEstacion });
  assert.equal(item?.estado, 'en_preparacion');

  const { rows } = await workerPool.query<{ actor: string; contenido: { tomado_por: string } }>(
    "SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'item_cocina.en_preparacion' AND id_entidad = $1",
    [idItem],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.actor, idCocinero);
  assert.equal(rows[0]?.contenido.tomado_por, idCocinero);
});

test('tomar un ítem que no está "nuevo" se rechaza', async () => {
  const sedeId = randomUUID();
  const { idItem } = await crearPedidoConfirmadoDePrueba(sedeId);
  await tomarItem(appPool, { sedeId, idItem, idUsuario: randomUUID() });

  await assert.rejects(() => tomarItem(appPool, { sedeId, idItem, idUsuario: randomUUID() }), ItemCocinaInvalidoError);
});

test('marcar listo exige que el ítem esté "en preparación"; calcula el tiempo de preparación y publica item_cocina.listo', async () => {
  const sedeId = randomUUID();
  const idCocinero = randomUUID();
  const { idEstacion, idItem } = await crearPedidoConfirmadoDePrueba(sedeId);

  await assert.rejects(() => marcarListo(appPool, { sedeId, idItem, idUsuario: idCocinero }), ItemCocinaInvalidoError);

  await tomarItem(appPool, { sedeId, idItem, idUsuario: idCocinero });
  await marcarListo(appPool, { sedeId, idItem, idUsuario: idCocinero });

  const [item] = await listarItemsDeEstacion(appPool, { sedeId, idEstacion });
  assert.equal(item?.estado, 'listo');

  const { rows } = await workerPool.query<{ actor: string; contenido: { listo_por: string; minutos_preparacion: number } }>(
    "SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'item_cocina.listo' AND id_entidad = $1",
    [idItem],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.actor, idCocinero);
  assert.equal(rows[0]?.contenido.listo_por, idCocinero);
  assert.ok(rows[0]!.contenido.minutos_preparacion >= 0);
});

test('despacho devuelve un ítem "listo" a su estación: vuelve a "nuevo" y publica item_cocina.devuelto', async () => {
  const sedeId = randomUUID();
  const idCocinero = randomUUID();
  const idDespacho = randomUUID();
  const { idEstacion, idItem } = await crearPedidoConfirmadoDePrueba(sedeId);
  const { id: idMotivo } = await crearMotivoIncidencia(appPool, { sedeId, texto: 'Pollo frío' });

  await tomarItem(appPool, { sedeId, idItem, idUsuario: idCocinero });
  await marcarListo(appPool, { sedeId, idItem, idUsuario: idCocinero });

  await devolverItem(appPool, { sedeId, idItem, idMotivo, idUsuario: idDespacho });

  const [item] = await listarItemsDeEstacion(appPool, { sedeId, idEstacion });
  assert.equal(item?.estado, 'nuevo'); // deja de contar como "listo"

  const { rows } = await workerPool.query<{ actor: string; contenido: { motivo: string; devuelto_por: string } }>(
    "SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'item_cocina.devuelto' AND id_entidad = $1",
    [idItem],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.actor, idDespacho);
  assert.equal(rows[0]?.contenido.motivo, 'Pollo frío');
  assert.equal(rows[0]?.contenido.devuelto_por, idDespacho);
});

test('devolver un ítem que no está "listo" se rechaza', async () => {
  const sedeId = randomUUID();
  const { idItem } = await crearPedidoConfirmadoDePrueba(sedeId);
  const { id: idMotivo } = await crearMotivoIncidencia(appPool, { sedeId, texto: 'Demora' });

  await assert.rejects(
    () => devolverItem(appPool, { sedeId, idItem, idMotivo, idUsuario: randomUUID() }),
    ItemCocinaInvalidoError,
  );
});

test('devolver un ítem con un motivo que no existe en la sede se rechaza', async () => {
  const sedeId = randomUUID();
  const idCocinero = randomUUID();
  const { idItem } = await crearPedidoConfirmadoDePrueba(sedeId);

  await tomarItem(appPool, { sedeId, idItem, idUsuario: idCocinero });
  await marcarListo(appPool, { sedeId, idItem, idUsuario: idCocinero });

  await assert.rejects(
    () => devolverItem(appPool, { sedeId, idItem, idMotivo: randomUUID(), idUsuario: randomUUID() }),
    ItemCocinaInvalidoError,
  );
});

test('pedido.modificado "agregado" crea un ítem nuevo, resolviendo su estación con la tabla de ruteo', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const idGaseosa = randomUUID();
  const idCategoria = randomUUID();
  const { idEstacion, idPedido } = await crearPedidoConfirmadoDePrueba(sedeId);
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion, idProducto: idGaseosa });
  await aplicarProductoCreadoOActualizado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_producto: idGaseosa, nombre: 'Gaseosa 1L', id_categoria: idCategoria },
  });

  await aplicarPedidoModificado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: idPedido, canal: 'salon', cambios: [{ tipo: 'agregado', id_producto: idGaseosa, cantidad: 2 }] },
  });

  const items = await listarItemsDeEstacion(appPool, { sedeId, idEstacion });
  const nuevo = items.find((i) => i.idProducto === idGaseosa);
  assert.equal(nuevo?.cantidad, 2);
  assert.equal(nuevo?.estado, 'nuevo');
});

test('pedido.modificado "quitado" retira el ítem sin borrarlo, aunque ya esté "listo"', async () => {
  const sedeId = randomUUID();
  const idCocinero = randomUUID();
  const { idEstacion, idItem, idPedido, idProducto } = await crearPedidoConfirmadoDePrueba(sedeId);
  await tomarItem(appPool, { sedeId, idItem, idUsuario: idCocinero });
  await marcarListo(appPool, { sedeId, idItem, idUsuario: idCocinero });

  await aplicarPedidoModificado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: idPedido, canal: 'salon', cambios: [{ tipo: 'quitado', id_producto: idProducto }] },
  });

  const [item] = await listarItemsDeEstacion(appPool, { sedeId, idEstacion });
  assert.equal(item?.estado, 'retirado'); // no desaparece, ni vuelve a "nuevo"
});

test('pedido.modificado "cantidad_cambiada" actualiza la cantidad del ítem', async () => {
  const sedeId = randomUUID();
  const { idEstacion, idPedido, idProducto } = await crearPedidoConfirmadoDePrueba(sedeId);

  await aplicarPedidoModificado(workerPool, {
    id_evento: randomUUID(),
    id_local: sedeId,
    contenido: { id_pedido: idPedido, canal: 'salon', cambios: [{ tipo: 'cantidad_cambiada', id_producto: idProducto, cantidad: 3 }] },
  });

  const [item] = await listarItemsDeEstacion(appPool, { sedeId, idEstacion });
  assert.equal(item?.cantidad, 3);
});

test('pedido.cancelado retira todos los ítems del pedido, sin sonar de nuevo', async () => {
  const sedeId = randomUUID();
  const { idEstacion, idPedido } = await crearPedidoConfirmadoDePrueba(sedeId);

  await aplicarPedidoCancelado(workerPool, { id_evento: randomUUID(), id_local: sedeId, contenido: { id_pedido: idPedido } });

  const items = await listarItemsDeEstacion(appPool, { sedeId, idEstacion });
  assert.ok(items.every((i) => i.estado === 'retirado'));
  assert.ok(items.length > 0);
});
