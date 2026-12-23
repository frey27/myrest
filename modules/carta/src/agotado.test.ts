import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearCategoria } from './categorias.js';
import { crearProducto, actualizarProducto, obtenerProducto, ProductoInvalidoError } from './productos.js';
import { marcarAgotado, reponerProducto } from './agotado.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-carta-agotado-test');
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

async function crearProductoDePrueba(sedeId: string): Promise<string> {
  const { id: idCategoria } = await crearCategoria(appPool, { sedeId, nombre: 'Pollo a la brasa' });
  const { id } = await crearProducto(appPool, { idUsuario: randomUUID(), sedeId, nombre: '1 pollo', precio: 7100, idCategoria });
  return id;
}

/** Doble mínimo de "Pedidos" (ticket 23 aún no existe): simula su única regla relevante aquí. */
function intentarAgregarAPedido(detalle: { estado: string }): void {
  if (detalle.estado === 'agotado') {
    throw new Error('producto agotado');
  }
}

test('un producto agotado no se puede agregar a un pedido', async () => {
  const sedeId = randomUUID();
  const id = await crearProductoDePrueba(sedeId);
  const marcadoPor = randomUUID();

  await marcarAgotado(appPool, { sedeId, id, marcadoPor });

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.equal(detalle?.estado, 'agotado');
  assert.throws(() => intentarAgregarAPedido(detalle!), /producto agotado/);
});

test('la hora de reposición es opcional; sin ella el producto queda agotado hasta reponerlo a mano', async () => {
  const sedeId = randomUUID();
  const id = await crearProductoDePrueba(sedeId);
  const marcadoPor = randomUUID();

  await marcarAgotado(appPool, { sedeId, id, marcadoPor });

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.equal(detalle?.estado, 'agotado');
  assert.equal(detalle?.horaReposicion, undefined);
});

test('reponer un producto antes de su hora programada lo reactiva de inmediato', async () => {
  const sedeId = randomUUID();
  const id = await crearProductoDePrueba(sedeId);
  const marcadoPor = randomUUID();
  const enUnaHora = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  await marcarAgotado(appPool, { sedeId, id, marcadoPor, horaReposicion: enUnaHora });
  await reponerProducto(appPool, { sedeId, id, marcadoPor });

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.equal(detalle?.estado, 'activo');
  assert.equal(detalle?.horaReposicion, undefined);
});

test('se publican producto.agotado y producto.repuesto con el responsable y la hora', async () => {
  const sedeId = randomUUID();
  const id = await crearProductoDePrueba(sedeId);
  const marcadoPor = randomUUID();
  const hasta = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  await marcarAgotado(appPool, { sedeId, id, marcadoPor, horaReposicion: hasta });
  await reponerProducto(appPool, { sedeId, id, marcadoPor });

  const { rows: agotadoRows } = await workerPool.query<{ actor: string; contenido: { marcado_por: string; hasta?: string } }>(
    "SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'producto.agotado' AND id_entidad = $1",
    [id],
  );
  assert.equal(agotadoRows.length, 1);
  assert.equal(agotadoRows[0]?.actor, marcadoPor); // el responsable real, no un valor genérico
  assert.equal(agotadoRows[0]?.contenido.marcado_por, marcadoPor);
  assert.equal(agotadoRows[0]?.contenido.hasta, hasta);

  const { rows: repuestoRows } = await workerPool.query<{ actor: string; contenido: { marcado_por: string } }>(
    "SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'producto.repuesto' AND id_entidad = $1",
    [id],
  );
  assert.equal(repuestoRows.length, 1);
  assert.equal(repuestoRows[0]?.actor, marcadoPor);
  assert.equal(repuestoRows[0]?.contenido.marcado_por, marcadoPor);
});

test('marcar agotado no afecta a un producto oculto (agotado y oculto son estados distintos)', async () => {
  const sedeId = randomUUID();
  const id = await crearProductoDePrueba(sedeId);
  const marcadoPor = randomUUID();
  await actualizarProducto(appPool, { idUsuario: randomUUID(), sedeId, id, estado: 'oculto' });

  await marcarAgotado(appPool, { sedeId, id, marcadoPor });

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.equal(detalle?.estado, 'oculto'); // no debería haber cambiado a "agotado"
});

test('reactivar un producto agotado exige reponerProducto, no actualizarProducto', async () => {
  const sedeId = randomUUID();
  const id = await crearProductoDePrueba(sedeId);
  const marcadoPor = randomUUID();
  await marcarAgotado(appPool, { sedeId, id, marcadoPor });

  await assert.rejects(
    () => actualizarProducto(appPool, { idUsuario: randomUUID(), sedeId, id, estado: 'activo' }),
    ProductoInvalidoError,
  );

  const detalle = await obtenerProducto(appPool, { sedeId, id });
  assert.equal(detalle?.estado, 'agotado'); // sigue agotado: actualizarProducto no lo reactivó
});
