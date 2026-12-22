import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearUsuario, desactivarUsuario } from './usuarios.js';
import {
  asignarPin,
  autorizarTerminal,
  desautorizarTerminal,
  iniciarSesionConPin,
  PinBloqueadoError,
  PinIncorrectoError,
  PinFormatoInvalidoError,
} from './pin.js';
import { establecerParametro } from './parametros.js';
import { contenidoSesionIniciada, contenidoPinBloqueado } from './eventos.js';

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
  pg = await ensurePostgres('myrest-identidad-pin-test');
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

test('un PIN correcto inicia sesión y publica sesion.iniciada con su ficha del catálogo', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });

  await iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '1234' });

  const { rows } = await workerPool.query<{ contenido: unknown }>(
    'SELECT contenido FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2',
    [idUsuario, 'sesion.iniciada'],
  );
  assert.equal(rows.length, 1);
  assert.doesNotThrow(() => contenidoSesionIniciada.parse(rows[0]!.contenido));
});

test('un PIN incorrecto rechaza sin bloquear, mientras no se alcance el máximo', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });

  await assert.rejects(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '0000' }), PinIncorrectoError);

  // Tras un solo intento fallido (máximo 5), el PIN correcto todavía funciona.
  await assert.doesNotReject(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '1234' }));
});

test('tras el máximo de intentos fallidos configurado, se bloquea y publica pin.bloqueado', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });
  await establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 2 });

  await assert.rejects(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '0000' }), PinIncorrectoError);
  await assert.rejects(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '0000' }), PinBloqueadoError);

  const { rows } = await workerPool.query<{ contenido: unknown }>(
    'SELECT contenido FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2',
    [idUsuario, 'pin.bloqueado'],
  );
  assert.equal(rows.length, 1);
  assert.doesNotThrow(() => contenidoPinBloqueado.parse(rows[0]!.contenido));
  assert.equal((rows[0]!.contenido as { intentos: number }).intentos, 2);
});

test('una vez bloqueado, ni siquiera el PIN correcto abre sesión', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });
  await establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 1 });

  await assert.rejects(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '0000' }), PinBloqueadoError);
  await assert.rejects(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '1234' }), PinBloqueadoError);
});

test('el bloqueo es por (usuario, terminal): otra terminal del mismo usuario sigue funcionando', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-2' });
  await establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 1 });

  await assert.rejects(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '0000' }), PinBloqueadoError);

  await assert.doesNotReject(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-2', idUsuario, pin: '1234' }));
});

test('el bloqueo es por (usuario, terminal): no se puede bloquear a otro usuario atacando su cuenta en la misma terminal', async () => {
  const sedeId = await crearSede();
  const { id: usuarioAtacado } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario: usuarioAtacado, pin: '1234' });
  const { id: otroUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-2', idProveedorIdentidad: 'proveedor-y' });
  await asignarPin(appPool, { sedeId, idUsuario: otroUsuario, pin: '5678' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });
  await establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 1 });

  await assert.rejects(
    () => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario: usuarioAtacado, pin: '0000' }),
    PinBloqueadoError,
  );

  // El usuario atacado queda bloqueado en esa terminal, pero el otro usuario
  // de la misma terminal no se ve afectado.
  await assert.doesNotReject(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario: otroUsuario, pin: '5678' }));
});

test('un PIN correcto no abre el usuario de otra sede', async () => {
  const sedeA = await crearSede();
  const sedeB = await crearSede();
  const { id: idUsuarioB } = await crearUsuario(appPool, { sedeId: sedeB, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId: sedeB, idUsuario: idUsuarioB, pin: '1234' });

  // Mismo id de usuario, pero se intenta dentro del contexto de la sede A:
  // RLS no deja ver la fila, así que no hay pin_hash que comparar.
  await assert.rejects(
    () => iniciarSesionConPin(appPool, { sedeId: sedeA, idTerminal: 'caja-1', idUsuario: idUsuarioB, pin: '1234' }),
    PinIncorrectoError,
  );
});

test('un usuario desactivado no puede iniciar sesión con su PIN aunque sea correcto', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await desactivarUsuario(appPool, { sedeId, idUsuario });

  await assert.rejects(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '1234' }), PinIncorrectoError);
});

test('rotar id_terminal en cada intento no evita el bloqueo: una terminal no autorizada nunca cuenta ni abre sesión', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });

  // Sin ninguna terminal autorizada, ni rotar el id en cada intento ni
  // mandar el PIN correcto abren sesión — no hay nada que "ganarle" al
  // contador porque nunca se llega a contar.
  for (let i = 0; i < 20; i++) {
    await assert.rejects(
      () => iniciarSesionConPin(appPool, { sedeId, idTerminal: `terminal-fantasma-${i}`, idUsuario, pin: '1234' }),
      PinIncorrectoError,
    );
  }
});

test('asignar un PIN con un formato inválido se rechaza antes de guardar nada', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });

  await assert.rejects(() => asignarPin(appPool, { sedeId, idUsuario, pin: 'abcd' }), PinFormatoInvalidoError);
  await assert.rejects(() => asignarPin(appPool, { sedeId, idUsuario, pin: '123' }), PinFormatoInvalidoError);
});

test('iniciar sesión con un PIN de formato inválido se rechaza sin contar como intento', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });

  await assert.rejects(
    () => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: 'abcd' }),
    PinFormatoInvalidoError,
  );
  // El PIN correcto todavía funciona: el intento de formato inválido no contó.
  await assert.doesNotReject(() => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '1234' }));
});

test('intentos concurrentes sobre la misma (usuario, terminal) no permiten "ganarle" al bloqueo', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });
  await establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 3 });

  // 5 intentos incorrectos a la vez con máximo 3: si no se serializaran por
  // fila, varios podrían leer "no bloqueado" antes de que cualquiera
  // confirmara el bloqueo, y el conteo final podría no reflejar los 5.
  const resultados = await Promise.allSettled(
    Array.from({ length: 5 }, () => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '0000' })),
  );
  assert.ok(resultados.every((r) => r.status === 'rejected'));

  const { rows } = await workerPool.query('SELECT 1 FROM outbox_eventos WHERE id_entidad = $1 AND tipo = $2', [
    idUsuario,
    'pin.bloqueado',
  ]);
  // Se publica exactamente una vez, aunque varias de las 5 llamadas hayan
  // cruzado el umbral en algún momento de la serialización.
  assert.equal(rows.length, 1);

  const { rows: filaRows } = await withSede(appPool, sedeId, (client) =>
    client.query<{ intentos_fallidos: number; bloqueado: boolean }>(
      'SELECT intentos_fallidos, bloqueado FROM pin_intentos WHERE id_usuario = $1 AND id_terminal = $2',
      [idUsuario, 'caja-1'],
    ),
  );
  // Una vez bloqueado (al llegar al máximo) los intentos restantes ya no
  // cuentan: el contador queda exactamente en el máximo, no en 5.
  assert.equal(filaRows[0]!.bloqueado, true);
  assert.equal(filaRows[0]!.intentos_fallidos, 3);
});

test('desautorizar una terminal la deja de funcionar de inmediato, aunque el PIN sea correcto', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });
  await autorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });
  await iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '1234' });

  await desautorizarTerminal(appPool, { sedeId, idTerminal: 'caja-1' });

  await assert.rejects(
    () => iniciarSesionConPin(appPool, { sedeId, idTerminal: 'caja-1', idUsuario, pin: '1234' }),
    PinIncorrectoError,
  );
});

test('el PIN se guarda con hash, nunca en texto plano', async () => {
  const sedeId = await crearSede();
  const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'cajero-1', idProveedorIdentidad: 'proveedor-x' });
  await asignarPin(appPool, { sedeId, idUsuario, pin: '1234' });

  const { rows } = await withSede(appPool, sedeId, (client) =>
    client.query<{ pin_hash: string }>('SELECT pin_hash FROM usuarios WHERE id = $1', [idUsuario]),
  );
  assert.notEqual(rows[0]!.pin_hash, '1234');
  assert.match(rows[0]!.pin_hash, /^[0-9a-f]+:[0-9a-f]+$/);
});
