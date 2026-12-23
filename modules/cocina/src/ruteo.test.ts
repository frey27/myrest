import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { createPool, runMigrations, ensurePostgres, type EphemeralPostgres } from '@myrest/db';
import { crearEstacion } from './estaciones.js';
import { definirRuta, desactivarRuta, resolverEstacion } from './ruteo.js';

const PGDATABASE = process.env.PGDATABASE ?? 'myrest_test';
const dbPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'db');
const outboxPkgDir = path.join(import.meta.dirname, '..', '..', '..', 'packages', 'outbox');

let pg: EphemeralPostgres;
let superPool: Pool;
let migratorPool: Pool;
let appPool: Pool;
let workerPool: Pool;

before(async () => {
  pg = await ensurePostgres('myrest-cocina-ruteo-test');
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

test('el pollo rutea al horno y su papa (acompañamiento) a la zona de freidoras, aunque se vendan en la misma línea', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  const { id: freidoras } = await crearEstacion(appPool, { sedeId, nombre: 'Zona de freidoras' });
  const idPollo = randomUUID();
  const idPapa = randomUUID();
  const idCategoria = randomUUID();

  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: freidoras, idProducto: idPapa });

  const estacionPollo = await resolverEstacion(appPool, { sedeId, idProducto: idPollo, idCategoria, tipoLinea: 'principal', canal: 'salon' });
  const estacionPapa = await resolverEstacion(appPool, { sedeId, idProducto: idPapa, idCategoria, tipoLinea: 'acompanamiento', canal: 'salon' });

  assert.equal(estacionPollo, horno);
  assert.equal(estacionPapa, freidoras);
});

test('la ensalada rutea distinto según el canal: cocina en salón, despacho para llevar', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const { id: cocina } = await crearEstacion(appPool, { sedeId, nombre: 'Cocina' });
  const { id: despacho } = await crearEstacion(appPool, { sedeId, nombre: 'Despacho', esDespacho: true });
  const idEnsalada = randomUUID();
  const idCategoria = randomUUID();

  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: cocina, idProducto: idEnsalada, canal: 'salon' });
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: despacho, idProducto: idEnsalada, canal: 'llevar' });

  const enSalon = await resolverEstacion(appPool, { sedeId, idProducto: idEnsalada, idCategoria, tipoLinea: 'principal', canal: 'salon' });
  const paraLlevar = await resolverEstacion(appPool, { sedeId, idProducto: idEnsalada, idCategoria, tipoLinea: 'principal', canal: 'llevar' });

  assert.equal(enSalon, cocina);
  assert.equal(paraLlevar, despacho);
});

test('un acompañamiento sin regla propia sigue a la regla de su producto principal (por defecto, no fija)', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  const idPollo = randomUUID();
  const idCategoria = randomUUID();

  // Sin regla específica para "acompanamiento": la única regla (por
  // producto, sin tipo_linea) aplica a cualquier tipo de línea de ese
  // producto, principal o acompañamiento.
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });

  const comoPrincipal = await resolverEstacion(appPool, { sedeId, idProducto: idPollo, idCategoria, tipoLinea: 'principal', canal: 'salon' });
  const comoAcompanamiento = await resolverEstacion(appPool, { sedeId, idProducto: idPollo, idCategoria, tipoLinea: 'acompanamiento', canal: 'salon' });

  assert.equal(comoPrincipal, horno);
  assert.equal(comoAcompanamiento, horno);
});

test('la regla más específica gana sobre una más genérica', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const { id: cocina } = await crearEstacion(appPool, { sedeId, nombre: 'Cocina' });
  const { id: despacho } = await crearEstacion(appPool, { sedeId, nombre: 'Despacho' });
  const idGaseosa = randomUUID();
  const idCategoriaBebidas = randomUUID();

  // Regla genérica por categoría: toda bebida va a cocina.
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: cocina, idCategoria: idCategoriaBebidas });
  // Regla específica por producto + canal: esta gaseosa, para llevar, va a despacho.
  await definirRuta(appPool, { sedeId, idUsuario, idEstacion: despacho, idProducto: idGaseosa, canal: 'llevar' });

  const otraBebidaEnSalon = await resolverEstacion(appPool, {
    sedeId,
    idProducto: randomUUID(),
    idCategoria: idCategoriaBebidas,
    tipoLinea: 'principal',
    canal: 'salon',
  });
  const estaGaseosaParaLlevar = await resolverEstacion(appPool, {
    sedeId,
    idProducto: idGaseosa,
    idCategoria: idCategoriaBebidas,
    tipoLinea: 'principal',
    canal: 'llevar',
  });

  assert.equal(otraBebidaEnSalon, cocina); // solo coincide la regla genérica
  assert.equal(estaGaseosaParaLlevar, despacho); // coinciden ambas; gana la más específica
});

test('sin ninguna regla aplicable, una línea va a la estación por defecto de la sede', async () => {
  const sedeId = randomUUID();
  await crearEstacion(appPool, { sedeId, nombre: 'Despacho', esDefault: true });

  const estacion = await resolverEstacion(appPool, {
    sedeId,
    idProducto: randomUUID(),
    idCategoria: randomUUID(),
    tipoLinea: 'principal',
    canal: 'salon',
  });

  const [despacho] = await (await import('./estaciones.js')).listarEstaciones(appPool, sedeId);
  assert.equal(estacion, despacho?.id);
});

test('cambiar una ruta publica ruta_cocina.actualizada y desactivarla no borra la regla, solo la apaga', async () => {
  const sedeId = randomUUID();
  const idUsuario = randomUUID();
  const { id: horno } = await crearEstacion(appPool, { sedeId, nombre: 'Horno' });
  const idPollo = randomUUID();

  const { id: idRuta } = await definirRuta(appPool, { sedeId, idUsuario, idEstacion: horno, idProducto: idPollo });

  const { rows: creada } = await workerPool.query<{ actor: string; contenido: { id_estacion: string; activa: boolean; id_producto?: string } }>(
    "SELECT actor, contenido FROM outbox_eventos WHERE tipo = 'ruta_cocina.actualizada' AND id_entidad = $1",
    [idRuta],
  );
  assert.equal(creada.length, 1);
  assert.equal(creada[0]?.actor, idUsuario);
  assert.equal(creada[0]?.contenido.activa, true);
  assert.equal(creada[0]?.contenido.id_producto, idPollo);

  await desactivarRuta(appPool, { sedeId, id: idRuta, idUsuario });

  const { rows: eventos } = await workerPool.query<{ contenido: { activa: boolean } }>(
    "SELECT contenido FROM outbox_eventos WHERE tipo = 'ruta_cocina.actualizada' AND id_entidad = $1 ORDER BY ocurrido_en",
    [idRuta],
  );
  assert.equal(eventos.length, 2);
  assert.equal(eventos[1]?.contenido.activa, false);

  const idCategoria = randomUUID();
  const estacionTrasDesactivar = await resolverEstacion(appPool, { sedeId, idProducto: idPollo, idCategoria, tipoLinea: 'principal', canal: 'salon' });
  assert.notEqual(estacionTrasDesactivar, horno); // la regla desactivada ya no aplica
});
