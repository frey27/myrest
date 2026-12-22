import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import WebSocket from 'ws';
import { PubSub } from '@google-cloud/pubsub';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { ensurePubSubEmulator, publishPending, type EphemeralPubSub } from '@myrest/outbox';
import { desactivarUsuario } from '@myrest/identidad';
import { crearServidorTiempoReal } from './servidor.js';
import { enrutarEventosASalas } from './enrutador.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');
const identidadPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'modules', 'identidad');

let pg: EphemeralPostgres;
let pubsubEmu: EphemeralPubSub;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;
let pubsub: PubSub;

async function crearSedeConUsuario(): Promise<{ sedeId: string; idUsuario: string }> {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede', 'America/Lima']),
  );
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO usuarios (id, sede_id, alias, id_proveedor_identidad) VALUES ($1, $2, $3, $4)', [
      idUsuario,
      sedeId,
      'usuario-prueba',
      'proveedor-x',
    ]),
  );
  return { sedeId, idUsuario };
}

function conectar(puerto: number): WebSocket {
  return new WebSocket(`ws://127.0.0.1:${puerto}`);
}

function esperarMensaje(socket: WebSocket, timeoutMs = 5000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('no llegó ningún mensaje a tiempo')), timeoutMs);
    socket.once('message', (data: Buffer) => {
      clearTimeout(timeout);
      resolve(JSON.parse(data.toString()));
    });
  });
}

function esperarAbierto(socket: WebSocket): Promise<void> {
  return new Promise((resolve) => socket.once('open', () => resolve()));
}

before(async () => {
  pg = await ensurePostgres('myrest-realtime-test');
  pubsubEmu = await ensurePubSubEmulator('myrest-realtime-pubsub-test');
  pubsub = new PubSub({ projectId: 'myrest-local' });

  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
  await runMigrations(migratorPool, path.join(outboxPkgDir, 'migrations'));
  await runMigrations(migratorPool, path.join(identidadPkgDir, 'migrations'));

  appPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_app', password: 'myrest_app_local' });
  workerPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_worker', password: 'myrest_worker_local' });
});

after(async () => {
  await migratorPool?.end();
  await appPool?.end();
  await workerPool?.end();
  await superPool?.end();
  await pubsub?.close();
  pg?.stop();
  pubsubEmu?.stop();
});

test('una pantalla de la sede A no recibe avisos de la sede B', async () => {
  const { sedeId: sedeA, idUsuario: usuarioA } = await crearSedeConUsuario();
  const { sedeId: sedeB, idUsuario: usuarioB } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  try {
    const socketA = conectar(servidor.puerto);
    const socketB = conectar(servidor.puerto);
    await Promise.all([esperarAbierto(socketA), esperarAbierto(socketB)]);

    socketA.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeA, idUsuario: usuarioA }));
    socketB.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeB, idUsuario: usuarioB }));
    await Promise.all([esperarMensaje(socketA), esperarMensaje(socketB)]);

    const mensajeRecibidoPorB = esperarMensaje(socketB);
    servidor.difundir(sedeA, { tipo: 'pedido.listo' });

    const recibidoPorA = await esperarMensaje(socketA);
    assert.equal(recibidoPorA['tipo'], 'pedido.listo');

    await assert.rejects(
      Promise.race([mensajeRecibidoPorB, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout esperado')), 300))]),
    );

    socketA.close();
    socketB.close();
  } finally {
    await servidor.cerrar();
  }
});

test('al conectarse, la pantalla revalida su sesión contra Identidad: un usuario de otra sede es rechazado', async () => {
  const { sedeId: sedeA } = await crearSedeConUsuario();
  const { idUsuario: usuarioDeOtraSede } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  try {
    const socket = conectar(servidor.puerto);
    await esperarAbierto(socket);
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeA, idUsuario: usuarioDeOtraSede }));

    const respuesta = await esperarMensaje(socket);
    assert.equal(respuesta['tipo'], 'rechazado');
  } finally {
    await servidor.cerrar();
  }
});

test('reconectar no reutiliza la membresía anterior: cada conexión nueva revalida desde cero', async () => {
  const { sedeId, idUsuario } = await crearSedeConUsuario();
  const { idUsuario: usuarioInvalido } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  try {
    const primeraConexion = conectar(servidor.puerto);
    await esperarAbierto(primeraConexion);
    primeraConexion.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario }));
    assert.equal((await esperarMensaje(primeraConexion))['tipo'], 'unido');
    primeraConexion.close();

    // La reconexión es una conexión nueva: si "unirse" con un usuario que no
    // pertenece a la sede fuera aceptado, significaría que algo quedó
    // reutilizando el estado de la conexión anterior.
    const reconexion = conectar(servidor.puerto);
    await esperarAbierto(reconexion);
    reconexion.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario: usuarioInvalido }));
    assert.equal((await esperarMensaje(reconexion))['tipo'], 'rechazado');
  } finally {
    await servidor.cerrar();
  }
});

test('tras una desconexión, lo publicado mientras tanto no se reproduce: hay que pedirlo a la API, no esperarlo del socket', async () => {
  const { sedeId, idUsuario } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  try {
    const socket = conectar(servidor.puerto);
    await esperarAbierto(socket);
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario }));
    await esperarMensaje(socket);
    socket.close();
    await new Promise((resolve) => socket.once('close', resolve));

    // Se publica algo mientras nadie está conectado: no hay buffer ni replay.
    servidor.difundir(sedeId, { tipo: 'mensaje-perdido' });

    const reconexion = conectar(servidor.puerto);
    await esperarAbierto(reconexion);
    reconexion.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario }));
    const primerMensajeTrasReconectar = await esperarMensaje(reconexion);
    assert.equal(primerMensajeTrasReconectar['tipo'], 'unido', 'no debe llegar el mensaje perdido, solo la confirmación de unión');

    const mensajeNuevo = esperarMensaje(reconexion);
    servidor.difundir(sedeId, { tipo: 'mensaje-nuevo' });
    assert.equal((await mensajeNuevo)['tipo'], 'mensaje-nuevo', 'un mensaje publicado después de reunirse sí debe llegar');
    reconexion.close();
  } finally {
    await servidor.cerrar();
  }
});

test('un mensaje mal formado no tumba el servicio: la conexión sigue respondiendo normalmente', async () => {
  const { sedeId, idUsuario } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  try {
    const socket = conectar(servidor.puerto);
    await esperarAbierto(socket);

    socket.send('esto no es JSON');
    socket.send(JSON.stringify({ tipo: 'otra-cosa' }));
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId: 42, idUsuario: null }));

    // Tras los mensajes inválidos, un "unirse" correcto debe seguir
    // funcionando — ni el socket ni el servicio quedaron en mal estado.
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario }));
    assert.equal((await esperarMensaje(socket))['tipo'], 'unido');

    socket.close();
  } finally {
    await servidor.cerrar();
  }
});

test('un id en una forma no canónica (sin guiones, con llaves) se rechaza como mensaje inválido', async () => {
  const { sedeId, idUsuario } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  try {
    const socket = conectar(servidor.puerto);
    await esperarAbierto(socket);

    // Postgres acepta estas formas como el mismo UUID, pero no deben
    // aceptarse aquí: si se registraran en los mapas en memoria tal cual,
    // nunca machearían con la forma canónica que llega luego en un evento.
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario: idUsuario.replace(/-/g, '') }));
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario: `{${idUsuario}}` }));

    const sinRespuesta = esperarMensaje(socket, 300).catch(() => null);
    assert.equal(await sinRespuesta, null, 'ninguna de las dos formas no canónicas debe producir respuesta');

    // La conexión no quedó en mal estado: un "unirse" canónico sigue sirviendo.
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario }));
    assert.equal((await esperarMensaje(socket))['tipo'], 'unido');

    socket.close();
  } finally {
    await servidor.cerrar();
  }
});

test('un segundo "unirse" en la misma conexión no cambia de sala en silencio', async () => {
  const { sedeId: sedeA, idUsuario: usuarioA } = await crearSedeConUsuario();
  const { sedeId: sedeB, idUsuario: usuarioB } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  try {
    const socket = conectar(servidor.puerto);
    await esperarAbierto(socket);
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeA, idUsuario: usuarioA }));
    assert.equal((await esperarMensaje(socket))['tipo'], 'unido');

    // Este segundo intento se ignora: la conexión ya está unida a sedeA.
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeB, idUsuario: usuarioB }));

    const noDebeLlegarNada = esperarMensaje(socket, 300).catch(() => null);
    assert.equal(await noDebeLlegarNada, null);

    const mensajeDeA = esperarMensaje(socket);
    servidor.difundir(sedeA, { tipo: 'aviso' });
    assert.equal((await mensajeDeA)['tipo'], 'aviso', 'sigue perteneciendo a sedeA, no a sedeB');

    socket.close();
  } finally {
    await servidor.cerrar();
  }
});

test('dos "unirse" mandados sin esperar respuesta no unen la conexión a ambas salas (TOCTOU)', async () => {
  const { sedeId: sedeA, idUsuario: usuarioA } = await crearSedeConUsuario();
  const { sedeId: sedeB, idUsuario: usuarioB } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  try {
    const socket = conectar(servidor.puerto);
    await esperarAbierto(socket);

    // Sin esperar la respuesta del primero: si la unión no se reclamara
    // antes del await a Identidad, ambos mensajes pasarían el chequeo y la
    // conexión quedaría en las dos salas a la vez.
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeA, idUsuario: usuarioA }));
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeB, idUsuario: usuarioB }));

    const primeraRespuesta = await esperarMensaje(socket);
    assert.equal(primeraRespuesta['tipo'], 'unido');
    assert.equal(primeraRespuesta['sedeId'], sedeA, 'el primer "unirse" en llegar es el que se procesa');

    const segundaRespuesta = esperarMensaje(socket, 300).catch(() => null);
    assert.equal(await segundaRespuesta, null, 'el segundo "unirse" no produce ninguna respuesta');

    const mensajeDeB = esperarMensaje(socket, 300).catch(() => null);
    servidor.difundir(sedeB, { tipo: 'no debe llegar' });
    assert.equal(await mensajeDeB, null, 'la conexión no quedó unida a sedeB');

    socket.close();
  } finally {
    await servidor.cerrar();
  }
});

test('un evento real de Pub/Sub se enruta solo a la sala de su propia sede', async () => {
  const { sedeId: sedeA, idUsuario: usuarioA } = await crearSedeConUsuario();
  const { sedeId: sedeB, idUsuario: usuarioB } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  const topicName = `realtime-${randomUUID()}`;
  const [topic] = await pubsub.topic(topicName).get({ autoCreate: true });
  const [subscription] = await topic.subscription(`${topicName}-sub`).get({ autoCreate: true });
  enrutarEventosASalas(subscription, servidor);

  try {
    const socketA = conectar(servidor.puerto);
    const socketB = conectar(servidor.puerto);
    await Promise.all([esperarAbierto(socketA), esperarAbierto(socketB)]);
    socketA.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeA, idUsuario: usuarioA }));
    socketB.send(JSON.stringify({ tipo: 'unirse', sedeId: sedeB, idUsuario: usuarioB }));
    await Promise.all([esperarMensaje(socketA), esperarMensaje(socketB)]);

    const mensajeDeA = esperarMensaje(socketA);
    const mensajeDeBQueNoDebeLlegar = esperarMensaje(socketB, 500).catch(() => null);

    await topic.publishMessage({ data: Buffer.from(JSON.stringify({ id_local: sedeA, tipo: 'producto.agotado' })) });

    const recibido = await mensajeDeA;
    assert.equal(recibido['tipo'], 'producto.agotado');
    assert.equal(await mensajeDeBQueNoDebeLlegar, null);

    socketA.close();
    socketB.close();
  } finally {
    // Sin cerrar la suscripción, su stream de pull queda abierto y el
    // proceso nunca termina aunque todas las pruebas ya hayan pasado.
    await subscription.close();
    await servidor.cerrar();
  }
});

test('al desactivar un usuario conectado, su sesión se cierra de inmediato; la del otro usuario sigue viva', async () => {
  const { sedeId, idUsuario: usuarioDesactivado } = await crearSedeConUsuario();
  const otroUsuario = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO usuarios (id, sede_id, alias, id_proveedor_identidad) VALUES ($1, $2, $3, $4)', [
      otroUsuario,
      sedeId,
      'usuario-prueba-2',
      'proveedor-x',
    ]),
  );
  const servidor = await crearServidorTiempoReal(appPool);

  const topicName = `realtime-desactivacion-${randomUUID()}`;
  const [topic] = await pubsub.topic(topicName).get({ autoCreate: true });
  const [subscription] = await topic.subscription(`${topicName}-sub`).get({ autoCreate: true });
  enrutarEventosASalas(subscription, servidor);

  try {
    const socketDesactivado = conectar(servidor.puerto);
    const socketOtro = conectar(servidor.puerto);
    await Promise.all([esperarAbierto(socketDesactivado), esperarAbierto(socketOtro)]);
    socketDesactivado.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario: usuarioDesactivado }));
    socketOtro.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario: otroUsuario }));
    await Promise.all([esperarMensaje(socketDesactivado), esperarMensaje(socketOtro)]);

    const cierreDelDesactivado = new Promise<void>((resolve) => socketDesactivado.once('close', resolve));

    await desactivarUsuario(appPool, { sedeId, idUsuario: usuarioDesactivado, motivo: 'prueba' });
    await publishPending(workerPool, pubsub, topicName);

    await Promise.race([
      cierreDelDesactivado,
      new Promise((_, reject) => setTimeout(() => reject(new Error('el socket desactivado no se cerró a tiempo')), 5000)),
    ]);

    // La del otro usuario sigue viva: un "aviso" dirigido a la sede debe llegarle.
    const mensajeParaElOtro = esperarMensaje(socketOtro);
    servidor.difundir(sedeId, { tipo: 'aviso' });
    assert.equal((await mensajeParaElOtro)['tipo'], 'aviso');

    socketOtro.close();
  } finally {
    await subscription.close();
    await servidor.cerrar();
  }
});

test('desconectarUsuario encuentra al usuario aunque se haya unido con el id en otra combinación de mayúsculas', async () => {
  const { sedeId, idUsuario } = await crearSedeConUsuario();
  const servidor = await crearServidorTiempoReal(appPool);

  const topicName = `realtime-desactivacion-mayusculas-${randomUUID()}`;
  const [topic] = await pubsub.topic(topicName).get({ autoCreate: true });
  const [subscription] = await topic.subscription(`${topicName}-sub`).get({ autoCreate: true });
  enrutarEventosASalas(subscription, servidor);

  try {
    const socket = conectar(servidor.puerto);
    await esperarAbierto(socket);
    // Postgres compara UUID sin importar mayúsculas: Identidad acepta esto
    // igual que la forma canónica en minúsculas.
    socket.send(JSON.stringify({ tipo: 'unirse', sedeId, idUsuario: idUsuario.toUpperCase() }));
    assert.equal((await esperarMensaje(socket))['tipo'], 'unido');

    const cierre = new Promise<void>((resolve) => socket.once('close', resolve));
    // El evento de desactivación trae el id en su forma canónica (minúsculas),
    // tal cual quedó guardado en la base.
    await desactivarUsuario(appPool, { sedeId, idUsuario });
    await publishPending(workerPool, pubsub, topicName);

    await Promise.race([
      cierre,
      new Promise((_, reject) => setTimeout(() => reject(new Error('el socket no se cerró a tiempo')), 5000)),
    ]);
  } finally {
    await subscription.close();
    await servidor.cerrar();
  }
});
