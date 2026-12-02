import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { appendToOutbox } from './appendToOutbox.js';
import { consultarPorEntidad, consultarPorSede, consultarPorFecha } from './consultas.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', 'db');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;

const sedeA = randomUUID();
const sedeB = randomUUID();

function evento(overrides: Partial<Parameters<typeof appendToOutbox>[1]>) {
  return {
    id_evento: randomUUID(),
    id_local: sedeA,
    tipo: 'prueba.bitacora',
    version: 1,
    ocurrido_en: new Date().toISOString(),
    id_entidad: 'pedido-bitacora-1',
    id_correlacion: randomUUID(),
    actor: 'prueba',
    contenido: {},
    ...overrides,
  };
}

before(async () => {
  pg = await ensurePostgres('myrest-bitacora-test');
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

  appPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_app', password: 'myrest_app_local' });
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
  pg?.stop();
});

test('un evento guardado se puede consultar por entidad, por sede y por fecha', async () => {
  const fechaVieja = new Date('2026-01-01T00:00:00Z');
  const fechaNueva = new Date('2026-06-01T00:00:00Z');

  const eventoEntidad = evento({ id_entidad: 'pedido-bitacora-unico', ocurrido_en: fechaVieja.toISOString() });
  const eventoSedeB = evento({ id_local: sedeB, ocurrido_en: fechaNueva.toISOString() });

  await withSede(appPool, sedeA, (client) => appendToOutbox(client, eventoEntidad));
  await withSede(appPool, sedeB, (client) => appendToOutbox(client, eventoSedeB));

  const porEntidad = await consultarPorEntidad(workerPool, 'pedido-bitacora-unico');
  assert.equal(porEntidad.length, 1);
  assert.equal(porEntidad[0]!.id_evento, eventoEntidad.id_evento);

  const porSede = await consultarPorSede(workerPool, sedeB);
  assert.equal(porSede.length, 1);
  assert.equal(porSede[0]!.id_evento, eventoSedeB.id_evento);

  const porFecha = await consultarPorFecha(
    workerPool,
    new Date('2025-12-31T00:00:00Z'),
    new Date('2026-01-02T00:00:00Z'),
  );
  assert.ok(
    porFecha.some((e) => e.id_evento === eventoEntidad.id_evento),
    'el rango de fecha debe incluir el evento viejo',
  );
  assert.ok(
    !porFecha.some((e) => e.id_evento === eventoSedeB.id_evento),
    'el rango de fecha no debe incluir el evento nuevo, fuera de rango',
  );
});

test('un intento de modificar o borrar un evento guardado falla para el rol de aplicación', async () => {
  const unEvento = evento({});
  await withSede(appPool, sedeA, (client) => appendToOutbox(client, unEvento));

  await assert.rejects(
    () => appPool.query('UPDATE outbox_eventos SET tipo = $1 WHERE id_evento = $2', ['hackeado', unEvento.id_evento]),
    'UPDATE debe fallar para el rol de aplicación',
  );
  await assert.rejects(
    () => appPool.query('DELETE FROM outbox_eventos WHERE id_evento = $1', [unEvento.id_evento]),
    'DELETE debe fallar para el rol de aplicación',
  );

  // Sigue intacto: el intento fallido no alcanzó a cambiar ni borrar nada.
  const { rows } = await workerPool.query('SELECT tipo FROM outbox_eventos WHERE id_evento = $1', [unEvento.id_evento]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tipo, 'prueba.bitacora');
});
