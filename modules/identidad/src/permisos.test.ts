import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearRol, actualizarPermisosDeRol, asignarRol } from './roles.js';
import { verificarPermiso, SinPermisoError } from './permisos.js';
import { contenidoRolActualizado } from './eventos.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;

async function crearSede(): Promise<string> {
  const sedeId = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede de prueba', 'America/Lima']),
  );
  return sedeId;
}

async function crearUsuario(sedeId: string): Promise<string> {
  const idUsuario = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO usuarios (id, sede_id, alias, id_proveedor_identidad) VALUES ($1, $2, $3, $4)', [
      idUsuario,
      sedeId,
      'usuario-prueba',
      'proveedor-x',
    ]),
  );
  return idUsuario;
}

before(async () => {
  pg = await ensurePostgres('myrest-identidad-roles-test');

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

test('asignar a un usuario un rol de otra sede falla: la llave foránea es compuesta por sede', async () => {
  const sedeA = await crearSede();
  const sedeB = await crearSede();
  const { id: idRolDeB } = await crearRol(appPool, { sedeId: sedeB, nombre: 'cajero', permisos: ['cobrar'] });
  const idUsuarioDeA = await crearUsuario(sedeA);

  await assert.rejects(() => asignarRol(appPool, { sedeId: sedeA, idUsuario: idUsuarioDeA, idRol: idRolDeB }));
});

test('un cajero sin permiso de anular recibe rechazo al verificar el permiso en el servidor', async () => {
  const sedeId = await crearSede();
  const { id: idRolCajero } = await crearRol(appPool, { sedeId, nombre: 'cajero', permisos: ['cobrar'] });
  const idUsuario = await crearUsuario(sedeId);
  await asignarRol(appPool, { sedeId, idUsuario, idRol: idRolCajero });

  await assert.rejects(
    () => verificarPermiso(appPool, { sedeId, idUsuario, permiso: 'anular_pedido' }),
    SinPermisoError,
    'un permiso que el rol no tiene debe rechazarse, sin importar qué muestre la pantalla',
  );
  await assert.doesNotReject(() => verificarPermiso(appPool, { sedeId, idUsuario, permiso: 'cobrar' }));
});

test('un usuario sin rol asignado no tiene ningún permiso', async () => {
  const sedeId = await crearSede();
  const idUsuario = await crearUsuario(sedeId);

  await assert.rejects(() => verificarPermiso(appPool, { sedeId, idUsuario, permiso: 'cobrar' }), SinPermisoError);
});

test('cada verificación consulta el permiso vigente, no uno cacheado: revocar un permiso lo rechaza de inmediato', async () => {
  const sedeId = await crearSede();
  const { id: idRol } = await crearRol(appPool, { sedeId, nombre: 'cajero', permisos: ['cobrar', 'anular_pedido'] });
  const idUsuario = await crearUsuario(sedeId);
  await asignarRol(appPool, { sedeId, idUsuario, idRol });

  await assert.doesNotReject(() => verificarPermiso(appPool, { sedeId, idUsuario, permiso: 'anular_pedido' }));

  await actualizarPermisosDeRol(appPool, { sedeId, idRol, permisos: ['cobrar'] });

  await assert.rejects(() => verificarPermiso(appPool, { sedeId, idUsuario, permiso: 'anular_pedido' }), SinPermisoError);
});

test('crear y actualizar un rol publica rol.actualizado con su ficha del catálogo', async () => {
  const sedeId = await crearSede();
  const { id: idRol } = await crearRol(appPool, { sedeId, nombre: 'mozo', permisos: ['tomar_pedido'] });

  const { rows: creadoRows } = await workerPool.query<{ contenido: unknown }>(
    'SELECT contenido FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2 ORDER BY creado_en',
    [idRol, 'rol.actualizado'],
  );
  assert.equal(creadoRows.length, 1);
  assert.doesNotThrow(() => contenidoRolActualizado.parse(creadoRows[0]!.contenido));

  await actualizarPermisosDeRol(appPool, { sedeId, idRol, permisos: ['tomar_pedido', 'aplicar_descuento'] });

  const { rows: actualizadoRows } = await workerPool.query<{ contenido: { permisos: string[] } }>(
    'SELECT contenido FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2 ORDER BY creado_en',
    [idRol, 'rol.actualizado'],
  );
  assert.equal(actualizadoRows.length, 2, 'crear y actualizar publican cada uno su propio evento');
  assert.deepEqual(actualizadoRows[1]!.contenido.permisos, ['tomar_pedido', 'aplicar_descuento']);
});
