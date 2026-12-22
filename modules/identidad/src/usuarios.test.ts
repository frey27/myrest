import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearUsuario, desactivarUsuario, listarUsuariosActivos } from './usuarios.js';
import { crearRol } from './roles.js';
import { perteneceASede } from './sesion.js';
import { verificarPermiso, SinPermisoError } from './permisos.js';
import { contenidoUsuarioCreado, contenidoUsuarioDesactivado } from './eventos.js';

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
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede', 'America/Lima']),
  );
  return sedeId;
}

before(async () => {
  pg = await ensurePostgres('myrest-identidad-usuarios-test');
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

test('crear un usuario publica usuario.creado con su ficha del catálogo', async () => {
  const sedeId = await crearSede();
  const { id } = await crearUsuario(appPool, { sedeId, alias: 'mozo-1', idProveedorIdentidad: 'proveedor-x' });

  const { rows } = await workerPool.query<{ contenido: unknown }>(
    'SELECT contenido FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2',
    [id, 'usuario.creado'],
  );
  assert.equal(rows.length, 1);
  assert.doesNotThrow(() => contenidoUsuarioCreado.parse(rows[0]!.contenido));
});

test('un usuario desactivado no puede ejecutar ninguna acción, aunque tenga el permiso', async () => {
  const sedeId = await crearSede();
  const { id: idRol } = await crearRol(appPool, { sedeId, nombre: 'cajero', permisos: ['cobrar'] });
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x', idRol });

  await assert.doesNotReject(() => verificarPermiso(appPool, { sedeId, idUsuario, permiso: 'cobrar' }));

  await desactivarUsuario(appPool, { sedeId, idUsuario });

  await assert.rejects(() => verificarPermiso(appPool, { sedeId, idUsuario, permiso: 'cobrar' }), SinPermisoError);
});

test('desactivar invalida de inmediato la pertenencia a la sede, no solo logins futuros', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'mozo-1', idProveedorIdentidad: 'proveedor-x' });

  assert.equal(await perteneceASede(appPool, { sedeId, idUsuario }), true);

  await desactivarUsuario(appPool, { sedeId, idUsuario });

  assert.equal(await perteneceASede(appPool, { sedeId, idUsuario }), false);
});

test('desactivar publica usuario.desactivado con su ficha del catálogo', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'mozo-1', idProveedorIdentidad: 'proveedor-x' });

  await desactivarUsuario(appPool, { sedeId, idUsuario, motivo: 'se va del negocio' });

  const { rows } = await workerPool.query<{ contenido: unknown }>(
    'SELECT contenido FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2',
    [idUsuario, 'usuario.desactivado'],
  );
  assert.equal(rows.length, 1);
  assert.doesNotThrow(() => contenidoUsuarioDesactivado.parse(rows[0]!.contenido));
});

test('desactivar dos veces al mismo usuario no publica un segundo evento', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'mozo-1', idProveedorIdentidad: 'proveedor-x' });

  await desactivarUsuario(appPool, { sedeId, idUsuario });
  await desactivarUsuario(appPool, { sedeId, idUsuario });

  const { rows } = await workerPool.query('SELECT 1 FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2', [
    idUsuario,
    'usuario.desactivado',
  ]);
  assert.equal(rows.length, 1);
});

test('desactivar a un usuario no afecta a otro de la misma sede', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario1 } = await crearUsuario(appPool, { sedeId, alias: 'mozo-1', idProveedorIdentidad: 'proveedor-x' });
  const { id: idUsuario2 } = await crearUsuario(appPool, { sedeId, alias: 'mozo-2', idProveedorIdentidad: 'proveedor-y' });

  await desactivarUsuario(appPool, { sedeId, idUsuario: idUsuario1 });

  assert.equal(await perteneceASede(appPool, { sedeId, idUsuario: idUsuario2 }), true);
});

test('listar usuarios activos no incluye a los desactivados ni a los de otra sede', async () => {
  const sedeId = await crearSede();
  const otraSede = await crearSede();
  const { id: idUsuario1 } = await crearUsuario(appPool, { sedeId, alias: 'mozo-1', idProveedorIdentidad: 'proveedor-x' });
  const { id: idUsuario2 } = await crearUsuario(appPool, { sedeId, alias: 'mozo-2', idProveedorIdentidad: 'proveedor-y' });
  await crearUsuario(appPool, { sedeId: otraSede, alias: 'de-otra-sede', idProveedorIdentidad: 'proveedor-z' });
  await desactivarUsuario(appPool, { sedeId, idUsuario: idUsuario2 });

  const usuarios = await listarUsuariosActivos(appPool, sedeId);

  assert.deepEqual(
    usuarios.map((u) => u.id).sort(),
    [idUsuario1].sort(),
  );
  assert.equal(usuarios[0]?.alias, 'mozo-1');
});
