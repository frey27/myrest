import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { consumeOnce, YA_PROCESADO } from './consumeOnce.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', 'db');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let workerPool: Pool;

async function enTransaccion<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await workerPool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

before(async () => {
  pg = await ensurePostgres('myrest-idempotency-test');

  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({
    host: pg.host,
    port: pg.port,
    database: PGDATABASE,
    user: 'myrest_migrator',
    password: 'myrest_migrator_local',
  });
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'migrations'));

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
  await workerPool?.end();
  await superPool?.end();
  pg?.stop();
});

test('entregar el mismo evento diez veces deja el mismo estado final que entregarlo una vez', async () => {
  const idEvento = randomUUID();
  let vecesEjecutado = 0;
  const resultados: Array<number | typeof YA_PROCESADO> = [];

  for (let intento = 0; intento < 10; intento += 1) {
    const resultado = await enTransaccion((client) =>
      consumeOnce(client, 'consumidor-prueba', idEvento, async () => {
        vecesEjecutado += 1;
        return vecesEjecutado;
      }),
    );
    resultados.push(resultado);
  }

  assert.equal(vecesEjecutado, 1, 'el efecto de negocio solo debió correr una vez');
  assert.equal(resultados[0], 1, 'la primera entrega corre el efecto');
  assert.ok(
    resultados.slice(1).every((r) => r === YA_PROCESADO),
    'las otras nueve entregas deben descartarse como ya procesadas',
  );
});

test('el registro de procesado y el efecto se guardan en la misma transacción', async () => {
  const idEvento = randomUUID();

  await assert.rejects(() =>
    enTransaccion((client) =>
      consumeOnce(client, 'consumidor-atomico', idEvento, async () => {
        throw new Error('el efecto de negocio falla');
      }),
    ),
  );

  // Como la transacción se revirtió, el registro de "procesado" tampoco
  // debió quedar: un reintento real debe volver a intentar el efecto.
  let corrioLaSegundaVez = false;
  const resultado = await enTransaccion((client) =>
    consumeOnce(client, 'consumidor-atomico', idEvento, async () => {
      corrioLaSegundaVez = true;
      return 'ok';
    }),
  );

  assert.equal(corrioLaSegundaVez, true, 'el reintento sí debe correr el efecto, no quedó marcado como procesado');
  assert.equal(resultado, 'ok');
});

test('dos consumidores distintos procesan el mismo evento de forma independiente', async () => {
  const idEvento = randomUUID();

  const resultadoA = await enTransaccion((client) => consumeOnce(client, 'consumidor-a', idEvento, async () => 'efecto-a'));
  const resultadoB = await enTransaccion((client) => consumeOnce(client, 'consumidor-b', idEvento, async () => 'efecto-b'));

  assert.equal(resultadoA, 'efecto-a');
  assert.equal(resultadoB, 'efecto-b');
});
