import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, withSede, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import {
  establecerParametro,
  obtenerParametro,
  obtenerParametroIdentidad,
  PARAMETROS_IDENTIDAD_POR_DEFECTO,
  ParametroInvalidoError,
} from './parametros.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;

async function crearSede(): Promise<string> {
  const sedeId = randomUUID();
  await withSede(appPool, sedeId, (client) =>
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede', 'America/Lima']),
  );
  return sedeId;
}

before(async () => {
  pg = await ensurePostgres('myrest-identidad-parametros-test');
  superPool = new Pool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'postgres', password: 'postgres' });
  await superPool.query(readFileSync(path.join(dbPkgDir, 'sql', 'bootstrap.sql'), 'utf8'));

  migratorPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_migrator', password: 'myrest_migrator_local' });
  await runMigrations(migratorPool, path.join(import.meta.dirname, '..', 'migrations'));

  appPool = createPool({ host: pg.host, port: pg.port, database: PGDATABASE, user: 'myrest_app', password: 'myrest_app_local' });
});

after(async () => {
  await migratorPool?.end();
  await appPool?.end();
  await superPool?.end();
  pg?.stop();
});

test('un parámetro sin configurar devuelve undefined', async () => {
  const sedeId = await crearSede();
  assert.equal(await obtenerParametro(appPool, { sedeId, clave: 'inactividad_minutos' }), undefined);
});

test('establecer un parámetro lo deja disponible para leerlo', async () => {
  const sedeId = await crearSede();
  await establecerParametro(appPool, { sedeId, clave: 'inactividad_minutos', valor: 10 });
  assert.equal(await obtenerParametro(appPool, { sedeId, clave: 'inactividad_minutos' }), 10);
});

test('cambiar un parámetro en una sede no cambia otra', async () => {
  const sedeA = await crearSede();
  const sedeB = await crearSede();
  await establecerParametro(appPool, { sedeId: sedeA, clave: 'inactividad_minutos', valor: 10 });

  assert.equal(await obtenerParametro(appPool, { sedeId: sedeA, clave: 'inactividad_minutos' }), 10);
  assert.equal(await obtenerParametro(appPool, { sedeId: sedeB, clave: 'inactividad_minutos' }), undefined);
});

test('establecer el mismo parámetro dos veces reemplaza el valor, no lo duplica', async () => {
  const sedeId = await crearSede();
  await establecerParametro(appPool, { sedeId, clave: 'inactividad_minutos', valor: 10 });
  await establecerParametro(appPool, { sedeId, clave: 'inactividad_minutos', valor: 20 });

  assert.equal(await obtenerParametro(appPool, { sedeId, clave: 'inactividad_minutos' }), 20);
});

test('un parámetro acepta valores que no son números (listas, texto)', async () => {
  const sedeId = await crearSede();
  await establecerParametro(appPool, { sedeId, clave: 'motivos_cancelacion', valor: ['cliente desiste', 'error de caja'] });

  assert.deepEqual(await obtenerParametro(appPool, { sedeId, clave: 'motivos_cancelacion' }), ['cliente desiste', 'error de caja']);
});

test('un parámetro de Identidad sin configurar usa el valor por defecto de la tabla del MVP', async () => {
  const sedeId = await crearSede();
  assert.equal(await obtenerParametroIdentidad(appPool, sedeId, 'intentos_pin'), PARAMETROS_IDENTIDAD_POR_DEFECTO.intentos_pin);
  assert.equal(await obtenerParametroIdentidad(appPool, sedeId, 'largo_pin'), PARAMETROS_IDENTIDAD_POR_DEFECTO.largo_pin);
});

test('un parámetro de Identidad configurado por la sede reemplaza el valor por defecto', async () => {
  const sedeId = await crearSede();
  await establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 3 });

  assert.equal(await obtenerParametroIdentidad(appPool, sedeId, 'intentos_pin'), 3);
});

test('un valor absurdo para un parámetro de seguridad de Identidad se rechaza al guardarlo', async () => {
  const sedeId = await crearSede();

  // Un máximo de intentos altísimo desactivaría el bloqueo por PIN en la
  // práctica (fail-open); uno de cero o negativo tampoco tiene sentido.
  await assert.rejects(() => establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 999999 }), ParametroInvalidoError);
  await assert.rejects(() => establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 0 }), ParametroInvalidoError);
  await assert.rejects(() => establecerParametro(appPool, { sedeId, clave: 'largo_pin', valor: 1 }), ParametroInvalidoError);
  await assert.rejects(() => establecerParametro(appPool, { sedeId, clave: 'intentos_pin', valor: 'muchos' }), ParametroInvalidoError);

  // Ninguno de los intentos anteriores quedó guardado: sigue en el valor por defecto.
  assert.equal(await obtenerParametroIdentidad(appPool, sedeId, 'intentos_pin'), PARAMETROS_IDENTIDAD_POR_DEFECTO.intentos_pin);
});
