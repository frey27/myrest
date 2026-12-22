import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { altaDeSedeYDueno } from './altaSede.js';
import { crearDobleProveedorIdentidad } from './dobleProveedorIdentidad.js';
import { localCreado, contenidoLocalCreado } from './eventos.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-identidad-test');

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

test('el dueño no puede completar el acceso sin 2FA activo: no queda sede, ni usuario, ni evento', async () => {
  const idLocal = randomUUID();
  const proveedor = crearDobleProveedorIdentidad({ estado: 'mfa_pendiente' });

  await assert.rejects(() => altaDeSedeYDueno(appPool, proveedor, {
    idLocal,
    nombreLocal: 'Sede sin 2FA',
    zonaHoraria: 'America/Lima',
    correoDueno: 'dueno@example.com',
  }));

  const { rows: sedeRows } = await withSede(appPool, idLocal, (client) => client.query('SELECT 1 FROM sedes WHERE id = $1', [idLocal]));
  assert.equal(sedeRows.length, 0, 'no debe quedar la sede si el dueño no activó 2FA');

  const { rows: eventoRows } = await workerPool.query('SELECT 1 FROM outbox_eventos WHERE id_entidad = $1', [idLocal]);
  assert.equal(eventoRows.length, 0, 'no debe quedar el evento local.creado si el alta falló');
});

test('token vencido o usuario deshabilitado tampoco completan el acceso', async () => {
  for (const estado of ['token_vencido', 'usuario_deshabilitado'] as const) {
    const proveedor = crearDobleProveedorIdentidad({ estado });
    await assert.rejects(() => altaDeSedeYDueno(appPool, proveedor, {
      idLocal: randomUUID(),
      nombreLocal: 'Sede rechazada',
      zonaHoraria: 'America/Lima',
      correoDueno: 'dueno@example.com',
    }));
  }
});

test('con 2FA activo, la sede y su dueño quedan creados y se publica local.creado', async () => {
  const idLocal = randomUUID();
  const proveedor = crearDobleProveedorIdentidad({ estado: 'activo', idProveedor: 'proveedor-1' });

  await altaDeSedeYDueno(appPool, proveedor, {
    idLocal,
    nombreLocal: 'Las Nieves',
    zonaHoraria: 'America/Lima',
    correoDueno: 'dueno@example.com',
  });

  const { rows: sedeRows } = await withSede(appPool, idLocal, (client) => client.query('SELECT nombre FROM sedes WHERE id = $1', [idLocal]));
  assert.equal(sedeRows.length, 1);
  assert.equal(sedeRows[0]!.nombre, 'Las Nieves');

  const { rows: usuarioRows } = await withSede(appPool, idLocal, (client) =>
    client.query('SELECT alias, mfa_activo FROM usuarios WHERE sede_id = $1', [idLocal]),
  );
  assert.equal(usuarioRows.length, 1);
  assert.equal(usuarioRows[0]!.alias, 'dueño');
  assert.equal(usuarioRows[0]!.mfa_activo, true);

  const { rows: eventoRows } = await workerPool.query<{ contenido: unknown }>(
    'SELECT contenido FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2',
    [idLocal, localCreado.tipo],
  );
  assert.equal(eventoRows.length, 1);
  assert.doesNotThrow(() => contenidoLocalCreado.parse(eventoRows[0]!.contenido), 'el contenido debe cumplir la ficha del catálogo');
});

test('una sede nueva queda aislada de las demás desde su creación', async () => {
  const idLocalA = randomUUID();
  const idLocalB = randomUUID();

  for (const [idLocal, nombre] of [[idLocalA, 'Sede A'], [idLocalB, 'Sede B']] as const) {
    await altaDeSedeYDueno(appPool, crearDobleProveedorIdentidad({ estado: 'activo', idProveedor: 'proveedor-x' }), {
      idLocal,
      nombreLocal: nombre,
      zonaHoraria: 'America/Lima',
      correoDueno: 'dueno@example.com',
    });
  }

  const { rows: vistaDesdeA } = await withSede(appPool, idLocalA, (client) => client.query('SELECT id FROM sedes'));
  assert.deepEqual(vistaDesdeA.map((r: { id: string }) => r.id), [idLocalA], 'desde la sede A solo debe verse la sede A');

  const { rows: usuariosDesdeA } = await withSede(appPool, idLocalA, (client) => client.query('SELECT sede_id FROM usuarios'));
  assert.deepEqual(usuariosDesdeA.map((r: { sede_id: string }) => r.sede_id), [idLocalA], 'desde la sede A solo debe verse su propio usuario');
});
