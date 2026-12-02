import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { procesarEnOrdenPorEntidad, type EventoConEntidad } from './procesarEnOrden.js';
import { procesarConReintentos } from './reintentos.js';
import { guardarEnColaErrores } from './colaErrores.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', 'db');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let workerPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-consumer-test');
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

test('eventos desordenados de una misma entidad se procesan en el orden correcto', async () => {
  const idEntidad = 'pedido-1';
  const orden: string[] = [];
  const eventos: (EventoConEntidad & { nombre: string })[] = [
    { id_entidad: idEntidad, ocurrido_en: '2026-01-01T00:00:03Z', nombre: 'tercero' },
    { id_entidad: idEntidad, ocurrido_en: '2026-01-01T00:00:01Z', nombre: 'primero' },
    { id_entidad: idEntidad, ocurrido_en: '2026-01-01T00:00:02Z', nombre: 'segundo' },
  ];

  await procesarEnOrdenPorEntidad(eventos, async (evento) => {
    orden.push(evento.nombre);
  });

  assert.deepEqual(orden, ['primero', 'segundo', 'tercero']);
});

test('un receptor que siempre falla reintenta con espera creciente y termina en la cola de errores', async () => {
  const esperas: number[] = [];
  let intentosDelManejador = 0;
  const agotados: Array<{ error: unknown; intentos: number }> = [];

  await procesarConReintentos(
    { valor: 1 },
    async () => {
      intentosDelManejador += 1;
      throw new Error('falla siempre a propósito');
    },
    { maxIntentos: 4, backoffBaseMs: 100, esperar: async (ms) => { esperas.push(ms); } },
    async (_evento, error, intentos) => {
      agotados.push({ error, intentos });
    },
  );

  assert.equal(intentosDelManejador, 4, 'debe intentar exactamente maxIntentos veces');
  assert.deepEqual(esperas, [100, 200, 400], 'la espera entre intentos debe crecer geométricamente');
  assert.equal(agotados.length, 1, 'debe llamarse a alAgotarIntentos tras agotar los reintentos');
  const agotado = agotados[0]!;
  assert.equal(agotado.intentos, 4);

  const evento = {
    id_evento: randomUUID(),
    id_local: randomUUID(),
    id_entidad: 'pedido-fallido-1',
    tipo: 'prueba.siempre_falla',
  };
  await guardarEnColaErrores(workerPool, evento, agotado.error, agotado.intentos);

  const { rows } = await workerPool.query('SELECT intentos, error FROM cola_errores WHERE id_evento = $1', [evento.id_evento]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].intentos, 4);
  assert.match(rows[0].error, /falla siempre a propósito/);
});

test('un evento atascado de una entidad no bloquea el procesamiento de eventos de otras entidades', async () => {
  const orden: string[] = [];

  const eventoAtascado: EventoConEntidad = { id_entidad: 'entidad-atascada', ocurrido_en: '2026-01-01T00:00:00Z' };
  const eventoLibre: EventoConEntidad = { id_entidad: 'entidad-libre', ocurrido_en: '2026-01-01T00:00:00Z' };

  await procesarEnOrdenPorEntidad([eventoAtascado, eventoLibre], async (evento) => {
    if (evento.id_entidad === 'entidad-atascada') {
      await procesarConReintentos(
        evento,
        async () => {
          throw new Error('siempre falla');
        },
        { maxIntentos: 3, backoffBaseMs: 50, esperar: async (ms) => new Promise((r) => setTimeout(r, ms)) },
        async () => {
          orden.push('atascada-terminó');
        },
      );
      return;
    }
    orden.push('libre-procesada');
  });

  // La entidad libre debe completarse sin esperar a que la atascada agote
  // sus reintentos (que sí tardan, por el backoff real de esta prueba).
  assert.equal(orden[0], 'libre-procesada');
  assert.equal(orden[1], 'atascada-terminó');
});
