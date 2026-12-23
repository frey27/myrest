// Corre ANTES de `playwright test` (hook `pretest` de npm): arranca un
// Postgres efímero propio (igual que cada prueba del resto del proyecto,
// `ensurePostgres`), siembra una sede real con un usuario, una categoría y
// dos productos, y deja todo en un archivo (`.seed.json`) que
// `playwright.config.ts` lee de forma síncrona al cargar — evita depender
// del orden exacto en que Playwright arranca sus `webServer` frente a
// `globalSetup`, que no está garantizado entre versiones.
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations, ensurePostgres } from '@myrest/db';
import { crearRol, crearUsuario, asignarPin, autorizarTerminal } from '@myrest/identidad';
import { crearCategoria, crearProducto } from '@myrest/carta';
import { consultarPorSede } from '@myrest/outbox';
import { aplicarProductoCreado } from '@myrest/pedidos';
import { crearEstacion, definirRuta, aplicarProductoCreadoOActualizado, crearMotivoIncidencia } from '@myrest/cocina';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const dbPkg = path.join(root, 'packages', 'db');

const pg = await ensurePostgres('myrest-e2e');
const conexion = { host: pg.host, port: pg.port, database: 'myrest_test' };

const superPool = new Pool({ ...conexion, user: 'postgres', password: 'postgres' });
await superPool.query(readFileSync(path.join(dbPkg, 'sql', 'bootstrap.sql'), 'utf8'));
await superPool.end();

const migratorPool = createPool({ ...conexion, user: 'myrest_migrator', password: 'myrest_migrator_local' });
for (const pkg of ['outbox', 'idempotency']) {
  await runMigrations(migratorPool, path.join(root, 'packages', pkg, 'migrations'));
}
for (const pkg of ['identidad', 'carta', 'cocina', 'pedidos']) {
  await runMigrations(migratorPool, path.join(root, 'modules', pkg, 'migrations'));
}
await migratorPool.end();

const appPool = createPool({ ...conexion, user: 'myrest_app', password: 'myrest_app_local' });
const workerPool = createPool({ ...conexion, user: 'myrest_worker', password: 'myrest_worker_local' });

const sedeId = randomUUID();
await withSede(appPool, sedeId, (client) =>
  client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [sedeId, 'Sede e2e', 'America/Lima']),
);
const { id: idRol } = await crearRol(appPool, { sedeId, nombre: 'cajero', permisos: ['editar_carta', 'tomar_pedido', 'preparar_cocina'] });
const { id: idUsuario } = await crearUsuario(appPool, { sedeId, alias: 'Mozo e2e', idProveedorIdentidad: 'e2e', idRol });
const { id: idCategoria } = await crearCategoria(appPool, { sedeId, nombre: 'Pollo a la brasa' });
const { id: idProducto } = await crearProducto(appPool, { sedeId, idUsuario, nombre: '1 pollo', precio: 7100, idCategoria });
await crearProducto(appPool, { sedeId, idUsuario, nombre: 'Gaseosa 1.5L', precio: 1000, idCategoria });

const { id: idEstacion } = await crearEstacion(appPool, { sedeId, nombre: 'Cocina', esDefault: true });
await definirRuta(appPool, { sedeId, idUsuario, idEstacion });

const PIN = '1234';
const idTerminal = randomUUID();
await asignarPin(appPool, { sedeId, idUsuario, pin: PIN });
await autorizarTerminal(appPool, { sedeId, idTerminal });

const { id: idMotivo } = await crearMotivoIncidencia(appPool, { sedeId, texto: 'Pollo frío' });

// Sin un consumidor real de Pub/Sub todavía (pendiente conocido, ver
// bitácora), Pedidos/Cocina nunca se enteran de los productos que Carta
// publica — sin este relevo manual del evento real, `agregarItem`
// rechazaría cualquier producto como "no disponible" en las pruebas de la
// pantalla de toma de pedidos (ticket 29), y Cocina no tendría productos
// en su propio espejo para rutear (ticket 36).
const eventos = await consultarPorSede(workerPool, sedeId);
for (const evento of eventos.filter((e) => e.tipo === 'producto.creado')) {
  await aplicarProductoCreado(workerPool, evento);
  await aplicarProductoCreadoOActualizado(workerPool, evento);
}

await appPool.end();
await workerPool.end();

const { ARCHIVO_SEMILLA } = await import('./seed-file.mjs');
writeFileSync(
  ARCHIVO_SEMILLA,
  JSON.stringify({
    pgHost: pg.host,
    pgPort: pg.port,
    pgDatabase: 'myrest_test',
    sedeId,
    idUsuario,
    idCategoria,
    idProducto,
    idEstacion,
    idTerminal,
    pin: PIN,
    idMotivo,
    apiPort: 3101,
    webPort: 3100,
    apiBaseUrl: 'http://localhost:3101',
    webBaseUrl: 'http://localhost:3100',
  }),
);

console.log(`Postgres e2e listo en ${pg.host}:${pg.port}, sede ${sedeId}.`);
