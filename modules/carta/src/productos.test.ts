import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearCategoria } from './categorias.js';
import { crearProducto, actualizarProducto, obtenerProducto, listarProductos, ProductoInvalidoError } from './productos.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-carta-productos-test');
  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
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

async function crearCategoriaDePrueba(sedeId: string): Promise<string> {
  const { id } = await crearCategoria(appPool, { sedeId, nombre: 'Pollo a la brasa' });
  return id;
}

test('un producto no puede quedar asignado a una categoría de otra sede', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  const categoriaDeB = await crearCategoriaDePrueba(sedeB);

  await assert.rejects(
    () => crearProducto(appPool, { idUsuario: randomUUID(), sedeId: sedeA, nombre: '1 pollo', precio: 7100, idCategoria: categoriaDeB }),
    ProductoInvalidoError,
  );
});

test('un producto no puede llevar como acompañamiento un producto de otra sede', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  const categoriaA = await crearCategoriaDePrueba(sedeA);
  const categoriaB = await crearCategoriaDePrueba(sedeB);
  const papasDeB = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId: sedeB, nombre: 'Papas fritas', precio: 1000, idCategoria: categoriaB });

  await assert.rejects(
    () =>
      crearProducto(appPool, { idUsuario: randomUUID(),
        sedeId: sedeA,
        nombre: '1 pollo',
        precio: 7100,
        idCategoria: categoriaA,
        acompanamientoIds: [papasDeB.id],
      }),
    ProductoInvalidoError,
  );
});

test('un combo no puede llevar como componente un producto de otra sede', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  const categoriaA = await crearCategoriaDePrueba(sedeA);
  const categoriaB = await crearCategoriaDePrueba(sedeB);
  const gaseosaDeB = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId: sedeB, nombre: 'Gaseosa', precio: 1000, idCategoria: categoriaB });

  await assert.rejects(
    () =>
      crearProducto(appPool, { idUsuario: randomUUID(),
        sedeId: sedeA,
        nombre: 'Combo',
        precio: 7700,
        idCategoria: categoriaA,
        esCombo: true,
        componentes: [{ productoId: gaseosaDeB.id }],
      }),
    ProductoInvalidoError,
  );
});

test('un producto de la sede A no aparece en la sede B', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeA);
  const { id } = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId: sedeA, nombre: '1 pollo', precio: 7100, idCategoria });

  assert.ok(await obtenerProducto(appPool, { sedeId: sedeA, id }));
  assert.equal(await obtenerProducto(appPool, { sedeId: sedeB, id }), undefined);
});

test('el código de producto se genera solo, secuencial por sede', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);

  const primero = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria });
  const segundo = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '½ pollo', precio: 4100, idCategoria });

  assert.equal(primero.codigo, 1);
  assert.equal(segundo.codigo, 2);
});

test('el código de producto es secuencial por sede, no global', async () => {
  const sedeA = randomUUID();
  const sedeB = randomUUID();
  const categoriaA = await crearCategoriaDePrueba(sedeA);
  const categoriaB = await crearCategoriaDePrueba(sedeB);

  await crearProducto(appPool, { idUsuario: randomUUID(), sedeId: sedeA, nombre: '1 pollo', precio: 7100, idCategoria: categoriaA });
  const primeroDeB = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId: sedeB, nombre: '1 pollo', precio: 7100, idCategoria: categoriaB });

  assert.equal(primeroDeB.codigo, 1);
});

test('cambiar el precio publica producto.actualizado con el precio anterior', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  const { id } = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria });

  await actualizarProducto(appPool, { idUsuario: randomUUID(), sedeId, id, precio: 7500 });

  const { rows } = await workerPool.query<{ contenido: { precio: number; precio_anterior?: number } }>(
    "SELECT contenido FROM outbox_eventos WHERE tipo = 'producto.actualizado' AND id_entidad = $1",
    [id],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.contenido.precio, 7500);
  assert.equal(rows[0]?.contenido.precio_anterior, 7100);
});

test('crearProducto y actualizarProducto publican sus eventos con el responsable real, no uno genérico', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  const idUsuarioCreador = randomUUID();
  const { id } = await crearProducto(appPool, { idUsuario: idUsuarioCreador, sedeId, nombre: '1 pollo', precio: 7100, idCategoria });

  const { rows: creadoRows } = await workerPool.query<{ actor: string }>(
    "SELECT actor FROM outbox_eventos WHERE tipo = 'producto.creado' AND id_entidad = $1",
    [id],
  );
  assert.equal(creadoRows[0]?.actor, idUsuarioCreador);

  const idUsuarioEditor = randomUUID();
  await actualizarProducto(appPool, { idUsuario: idUsuarioEditor, sedeId, id, precio: 7500 });

  const { rows: actualizadoRows } = await workerPool.query<{ actor: string }>(
    "SELECT actor FROM outbox_eventos WHERE tipo = 'producto.actualizado' AND id_entidad = $1",
    [id],
  );
  assert.equal(actualizadoRows[0]?.actor, idUsuarioEditor);
});

test('cambiar el IGV publica producto.actualizado con afecta_igv_anterior', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  const { id } = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria, afectaIgv: true });

  await actualizarProducto(appPool, { idUsuario: randomUUID(), sedeId, id, afectaIgv: false });

  const { rows } = await workerPool.query<{ contenido: { afecta_igv: boolean; afecta_igv_anterior?: boolean } }>(
    "SELECT contenido FROM outbox_eventos WHERE tipo = 'producto.actualizado' AND id_entidad = $1",
    [id],
  );
  assert.equal(rows[0]?.contenido.afecta_igv, false);
  assert.equal(rows[0]?.contenido.afecta_igv_anterior, true);
});

test('un precio negativo se rechaza con un error de dominio, no un 500 crudo', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);

  await assert.rejects(
    () => crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: -100, idCategoria }),
    ProductoInvalidoError,
  );
});

test('dos ediciones concurrentes sobre campos distintos del mismo producto no se pisan entre sí', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  const { id } = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria });

  // Si el SELECT-luego-UPDATE no se serializa por fila, cada edición puede
  // leer el estado anterior a la otra y sobrescribirla con su propia
  // instantánea (lost update): una de las dos ediciones desaparecería.
  await Promise.all([
    actualizarProducto(appPool, { idUsuario: randomUUID(), sedeId, id, nombre: '1 pollo entero' }),
    actualizarProducto(appPool, { idUsuario: randomUUID(), sedeId, id, precio: 7500 }),
  ]);

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.equal(detalle?.nombre, '1 pollo entero');
  assert.equal(detalle?.precio, 7500);
});

test('un combo guarda sus componentes con la estación de cada uno', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  const pollo = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: 'Pollo (horno)', precio: 7100, idCategoria, estacion: 'horno' });
  const gaseosa = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: 'Gaseosa (despacho)', precio: 1000, idCategoria, estacion: 'despacho' });

  const combo = await crearProducto(appPool, { idUsuario: randomUUID(),
    sedeId,
    nombre: 'Combo pollo + gaseosa',
    precio: 7700,
    idCategoria,
    esCombo: true,
    componentes: [{ productoId: pollo.id }, { productoId: gaseosa.id }],
  });

  const detalle = await obtenerProducto(appPool, { sedeId, id: combo.id });
  assert.equal(detalle?.componentes?.length, 2);
  const estaciones = detalle?.componentes?.map((c) => c.estacion).sort();
  assert.deepEqual(estaciones, ['despacho', 'horno']);
});

test('producto.creado y producto.actualizado publican la estructura del combo para que Cocina la pueda dividir', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  const pollo = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: 'Pollo', precio: 7100, idCategoria });
  const gaseosa = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: 'Gaseosa', precio: 1000, idCategoria });

  const combo = await crearProducto(appPool, {
    idUsuario: randomUUID(),
    sedeId,
    nombre: 'Combo pollo + gaseosa',
    precio: 7700,
    idCategoria,
    esCombo: true,
    componentes: [{ productoId: pollo.id }, { productoId: gaseosa.id }],
  });

  const { rows: creadoRows } = await workerPool.query<{ contenido: { es_combo?: boolean; componentes?: { id_producto: string; cantidad: number }[] } }>(
    "SELECT contenido FROM outbox_eventos WHERE tipo = 'producto.creado' AND id_entidad = $1",
    [combo.id],
  );
  assert.equal(creadoRows[0]?.contenido.es_combo, true);
  const idsCreado = creadoRows[0]?.contenido.componentes?.map((c) => c.id_producto).sort();
  assert.deepEqual(idsCreado, [pollo.id, gaseosa.id].sort());

  // Un producto normal (no combo) también lleva es_combo: false, para que
  // el espejo de Cocina sepa que no hay nada que dividir.
  const { rows: polloRows } = await workerPool.query<{ contenido: { es_combo?: boolean } }>(
    "SELECT contenido FROM outbox_eventos WHERE tipo = 'producto.creado' AND id_entidad = $1",
    [pollo.id],
  );
  assert.equal(polloRows[0]?.contenido.es_combo, false);

  // actualizarProducto siempre reenvía la estructura del combo, aunque la
  // edición en sí no la toque (aquí solo cambia el precio).
  await actualizarProducto(appPool, { idUsuario: randomUUID(), sedeId, id: combo.id, precio: 8000 });
  const { rows: actualizadoRows } = await workerPool.query<{ contenido: { es_combo?: boolean; componentes?: { id_producto: string }[] } }>(
    "SELECT contenido FROM outbox_eventos WHERE tipo = 'producto.actualizado' AND id_entidad = $1",
    [combo.id],
  );
  assert.equal(actualizadoRows[0]?.contenido.es_combo, true);
  assert.equal(actualizadoRows[0]?.contenido.componentes?.length, 2);
});

test('marcar un producto en oferta exige un descuento', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);

  await assert.rejects(
    () => crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria, enOferta: true }),
    ProductoInvalidoError,
  );
});

test('un descuento de tipo porcentaje mayor a 100 se rechaza', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);

  await assert.rejects(
    () =>
      crearProducto(appPool, { idUsuario: randomUUID(),
        sedeId,
        nombre: '1 pollo',
        precio: 7100,
        idCategoria,
        enOferta: true,
        descuento: { tipo: 'porcentaje', valor: 150 },
      }),
    ProductoInvalidoError,
  );
});

test('en oferta con un descuento válido se guarda sin error', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);

  const { id } = await crearProducto(appPool, { idUsuario: randomUUID(),
    sedeId,
    nombre: '1 pollo',
    precio: 7100,
    idCategoria,
    enOferta: true,
    descuento: { tipo: 'porcentaje', valor: 20 },
  });

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.equal(detalle?.enOferta, true);
  assert.deepEqual(detalle?.descuento, { tipo: 'porcentaje', valor: 20 });
});

test('las variantes y los extras con costo quedan en listas separadas', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);

  const { id } = await crearProducto(appPool, { idUsuario: randomUUID(),
    sedeId,
    nombre: '1 pollo',
    precio: 7100,
    idCategoria,
    variantes: [{ nombre: '1 pollo' }, { nombre: '½ pollo', ajustePrecio: -3000 }],
    extras: [{ nombre: '+ Queso', precio: 300 }, { nombre: '+ Papas extra', precio: 500 }],
  });

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.equal(detalle?.variantes?.length, 2);
  assert.equal(detalle?.extras?.length, 2);
});

test('los acompañamientos referencian otros productos de la misma sede', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  const papas = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: 'Papas fritas', precio: 1000, idCategoria });

  const { id } = await crearProducto(appPool, { idUsuario: randomUUID(),
    sedeId,
    nombre: '1 pollo',
    precio: 7100,
    idCategoria,
    acompanamientoIds: [papas.id],
  });

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.deepEqual(detalle?.acompanamientoIds, [papas.id]);
});

test('listar productos de otra sede no devuelve nada', async () => {
  const sedeId = randomUUID();
  const otraSede = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria });

  const productos = await listarProductos(appPool, { sedeId: otraSede });

  assert.deepEqual(productos, []);
});

test('buscar por nombre filtra la lista sin importar mayúsculas', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria });
  await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: 'Gaseosa 1L', precio: 1000, idCategoria });

  const productos = await listarProductos(appPool, { sedeId, buscar: 'POLLO' });

  assert.equal(productos.length, 1);
  assert.equal(productos[0]?.nombre, '1 pollo');
});

test('listar sin filtro trae todos los productos de la sede, ordenados por nombre', async () => {
  const sedeId = randomUUID();
  const idCategoria = await crearCategoriaDePrueba(sedeId);
  await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: 'Gaseosa 1L', precio: 1000, idCategoria });
  await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria });

  const productos = await listarProductos(appPool, { sedeId });

  assert.deepEqual(
    productos.map((p) => p.nombre),
    ['1 pollo', 'Gaseosa 1L'],
  );
  assert.equal(productos[0]?.precio, 7100);
  assert.equal(productos[0]?.estado, 'activo');
});
