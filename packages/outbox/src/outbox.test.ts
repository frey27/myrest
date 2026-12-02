import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { PubSub, type Subscription } from '@google-cloud/pubsub';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { appendToOutbox } from './appendToOutbox.js';
import { publishPending } from './publisher.js';
import { ensurePubSubEmulator, type EphemeralPubSub } from './ephemeralPubSub.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
// Paquetes hermanos bajo packages/: no hace falta resolver @myrest/db como
// módulo, solo su carpeta (sql/ y test-fixtures/ no se publican en dist/).
const dbPkgDir = path.join(import.meta.dirname, '..', '..', 'db');

let pg: EphemeralPostgres;
let pubsubEmu: EphemeralPubSub;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;
let pubsub: PubSub;

const sedeA = randomUUID();

// publishPending publica TODO lo pendiente, no solo el evento de esta
// prueba (es lo correcto); otras pruebas pueden dejar eventos propios sin
// publicar todavía, así que hay que esperar el id exacto, no "el primero
// que llegue" — y reconocer (ack) lo demás para no dejarlo atascado.
function esperarMensaje(subscription: Subscription, idEsperado: string, timeoutMs = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      subscription.removeAllListeners('message');
      reject(new Error(`no llegó el mensaje ${idEsperado} a tiempo`));
    }, timeoutMs);
    subscription.on('message', (message) => {
      message.ack();
      const id = JSON.parse(message.data.toString()).id_evento as string;
      if (id === idEsperado) {
        clearTimeout(timeout);
        subscription.removeAllListeners('message');
        resolve();
      }
    });
  });
}

function nuevoEvento(overrides: Partial<Parameters<typeof appendToOutbox>[1]> = {}) {
  return {
    id_evento: randomUUID(),
    id_local: sedeA,
    tipo: 'prueba.outbox',
    version: 1,
    ocurrido_en: new Date().toISOString(),
    id_entidad: 'prueba-1',
    id_correlacion: randomUUID(),
    actor: 'prueba',
    contenido: { nota: 'evento de prueba' },
    ...overrides,
  };
}

before(async () => {
  pg = await ensurePostgres('myrest-outbox-test');
  pubsubEmu = await ensurePubSubEmulator('myrest-outbox-pubsub-test');
  pubsub = new PubSub({ projectId: 'myrest-local' });

  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({
    host: pg.host,
    port: pg.port,
    database: PGDATABASE,
    user: 'myrest_migrator',
    password: 'myrest_migrator_local',
  });
  await runMigrations(migratorPool, path.join(dbPkgDir, 'test-fixtures', 'migrations'));
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'migrations'));

  appPool = createPool({
    host: pg.host,
    port: pg.port,
    database: PGDATABASE,
    user: 'myrest_app',
    password: 'myrest_app_local',
  });
  workerPool = createPool({
    host: pg.host,
    port: pg.port,
    database: PGDATABASE,
    user: 'myrest_worker',
    password: 'myrest_worker_local',
  });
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

test('si la transacción de negocio falla, no queda evento en el outbox', async () => {
  const evento = nuevoEvento();
  await withSede(appPool, sedeA, async (client: PoolClient) => {
    await client.query('INSERT INTO smoke.items (sede_id, valor) VALUES ($1, $2)', [sedeA, 'con-evento-que-no-debe-quedar']);
    await appendToOutbox(client, evento);
    throw new Error('fallo deliberado para forzar ROLLBACK');
  }).catch(() => undefined);

  const { rows: itemRows } = await withSede(appPool, sedeA, (client: PoolClient) =>
    client.query('SELECT 1 FROM smoke.items WHERE valor = $1', ['con-evento-que-no-debe-quedar']),
  );
  assert.equal(itemRows.length, 0, 'el cambio de negocio tampoco debió quedar');

  const { rows: outboxRows } = await workerPool.query('SELECT 1 FROM outbox_eventos WHERE id_evento = $1', [evento.id_evento]);
  assert.equal(outboxRows.length, 0, 'el evento no debió quedar en el outbox si su transacción falló');
});

test('un evento exitoso queda en el outbox pendiente de publicar', async () => {
  const evento = nuevoEvento();
  await withSede(appPool, sedeA, (client: PoolClient) => appendToOutbox(client, evento));

  const { rows } = await workerPool.query<{ publicado_en: string | null }>(
    'SELECT publicado_en FROM outbox_eventos WHERE id_evento = $1',
    [evento.id_evento],
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.publicado_en, null);
});

test('publishPending marca publicado_en solo después de confirmar la publicación, y el mensaje llega de verdad', async () => {
  const topicName = 'outbox-ok';
  const [topic] = await pubsub.topic(topicName).get({ autoCreate: true });
  const [subscription] = await topic.subscription('outbox-ok-sub').get({ autoCreate: true });

  const evento = nuevoEvento();
  await withSede(appPool, sedeA, (client: PoolClient) => appendToOutbox(client, evento));

  const resultado = await publishPending(workerPool, pubsub, topicName);
  assert.equal(resultado.publicados >= 1, true);

  const { rows } = await workerPool.query<{ publicado_en: string | null }>(
    'SELECT publicado_en FROM outbox_eventos WHERE id_evento = $1',
    [evento.id_evento],
  );
  assert.notEqual(rows[0]!.publicado_en, null, 'debe quedar marcado como publicado');

  await esperarMensaje(subscription, evento.id_evento);
});

test('si Pub/Sub no responde (tópico inexistente), el evento queda pendiente y se publica al recuperarse', async () => {
  const topicQueNoExisteAun = `outbox-caido-${randomUUID()}`;
  const evento = nuevoEvento();
  await withSede(appPool, sedeA, (client: PoolClient) => appendToOutbox(client, evento));

  const primerIntento = await publishPending(workerPool, pubsub, topicQueNoExisteAun);
  assert.equal(primerIntento.publicados, 0, 'no debe publicar nada si el tópico no existe');

  const { rows: antesDeRecuperar } = await workerPool.query<{ publicado_en: string | null }>(
    'SELECT publicado_en FROM outbox_eventos WHERE id_evento = $1',
    [evento.id_evento],
  );
  assert.equal(antesDeRecuperar[0]!.publicado_en, null, 'sigue pendiente mientras el tópico no existe');

  // "Se recupera": el tópico empieza a existir, y se reintenta sin tocar
  // nada a mano más que volver a llamar al publicador (lo que un trabajador
  // real hace en un bucle).
  await pubsub.topic(topicQueNoExisteAun).get({ autoCreate: true });
  const segundoIntento = await publishPending(workerPool, pubsub, topicQueNoExisteAun);
  assert.equal(segundoIntento.publicados, 1, 'debe publicar el pendiente ahora que el tópico existe');

  const { rows: despuesDeRecuperar } = await workerPool.query<{ publicado_en: string | null }>(
    'SELECT publicado_en FROM outbox_eventos WHERE id_evento = $1',
    [evento.id_evento],
  );
  assert.notEqual(despuesDeRecuperar[0]!.publicado_en, null);
});

test('el rol de aplicación solo puede insertar en el outbox; no puede leerlo ni actualizarlo', async () => {
  const evento = nuevoEvento();
  await withSede(appPool, sedeA, (client: PoolClient) => appendToOutbox(client, evento));

  await assert.rejects(() => appPool.query('SELECT * FROM outbox_eventos WHERE id_evento = $1', [evento.id_evento]));
  await assert.rejects(() =>
    appPool.query('UPDATE outbox_eventos SET publicado_en = now() WHERE id_evento = $1', [evento.id_evento]),
  );
});
