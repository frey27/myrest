// Un solo comando (`npm run dev:up`) levanta Postgres + el emulador de
// Pub/Sub y deja la base lista con la sede piloto real: categorías,
// productos y dos usuarios (para la pantalla "quién soy", ticket 32).
// Idempotente: si la sede piloto ya existe, no vuelve a sembrar nada.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations } from '@myrest/db';
import { crearRol, crearUsuario, listarUsuariosActivos } from '@myrest/identidad';
import { crearCategoria, crearProducto, listarProductos } from '@myrest/carta';
import { consultarPorSede } from '@myrest/outbox';
import { aplicarProductoCreado } from '@myrest/pedidos';
import { crearEstacion, definirRuta, aplicarProductoCreadoOActualizado } from '@myrest/cocina';

const here = path.dirname(fileURLToPath(import.meta.url));
const dbPkg = path.join(here, '..', 'packages', 'db');
const outboxPkg = path.join(here, '..', 'packages', 'outbox');
const idempotencyPkg = path.join(here, '..', 'packages', 'idempotency');
const identidadPkg = path.join(here, '..', 'modules', 'identidad');
const cartaPkg = path.join(here, '..', 'modules', 'carta');
const cocinaPkg = path.join(here, '..', 'modules', 'cocina');
const pedidosPkg = path.join(here, '..', 'modules', 'pedidos');

const HOST = 'localhost';
const PORT = 5433;
const DATABASE = 'myrest_dev';

// Id fijo: así `dev:up` es idempotente y `apps/web` puede apuntar a esta
// misma sede por variable de entorno mientras no exista login real.
const SEDE_ID = '11111111-1111-1111-1111-111111111111';

const superPool = new Pool({ host: HOST, port: PORT, database: DATABASE, user: 'postgres', password: 'postgres' });
await superPool.query(readFileSync(path.join(dbPkg, 'sql', 'bootstrap.sql'), 'utf8'));
await superPool.end();

const migratorPool = createPool({
  host: HOST,
  port: PORT,
  database: DATABASE,
  user: 'myrest_migrator',
  password: 'myrest_migrator_local',
});
const applied = (
  await Promise.all(
    [outboxPkg, idempotencyPkg, identidadPkg, cartaPkg, cocinaPkg, pedidosPkg].map((pkg) =>
      runMigrations(migratorPool, path.join(pkg, 'migrations')),
    ),
  )
).flat();
await migratorPool.end();

const appPool = createPool({ host: HOST, port: PORT, database: DATABASE, user: 'myrest_app', password: 'myrest_app_local' });
const workerPool = createPool({ host: HOST, port: PORT, database: DATABASE, user: 'myrest_worker', password: 'myrest_worker_local' });

const { rows: existente } = await withSede(appPool, SEDE_ID, (client) => client.query('SELECT 1 FROM sedes WHERE id = $1', [SEDE_ID]));

if (existente.length > 0) {
  console.log('La sede piloto ya existía, no se vuelve a sembrar.');
} else {
  await withSede(appPool, SEDE_ID, (client) =>
    client.query('INSERT INTO sedes (id, nombre, zona_horaria) VALUES ($1, $2, $3)', [SEDE_ID, 'Las Nieves (piloto)', 'America/Lima']),
  );

  const { id: idRol } = await crearRol(appPool, { sedeId: SEDE_ID, nombre: 'cajero', permisos: ['editar_carta', 'tomar_pedido', 'preparar_cocina'] });
  let idUsuarioSemilla;
  for (const alias of ['Mozo 1', 'Cajera']) {
    const { id } = await crearUsuario(appPool, { sedeId: SEDE_ID, alias, idProveedorIdentidad: `dev-seed-${alias}`, idRol });
    idUsuarioSemilla ??= id;
  }

  const { id: idCategoria } = await crearCategoria(appPool, { sedeId: SEDE_ID, nombre: 'Pollo a la brasa' });
  const productos = [
    { nombre: '1 pollo', precio: 7100 },
    { nombre: '½ pollo', precio: 4100 },
    { nombre: '¼ de pollo', precio: 2100 },
    { nombre: 'Gaseosa 1.5L', precio: 1000 },
  ];
  for (const producto of productos) {
    await crearProducto(appPool, { sedeId: SEDE_ID, idUsuario: idUsuarioSemilla, idCategoria, ...producto });
  }

  // Una sola estación por ahora, marcada por defecto: cualquier línea sin
  // regla propia de todas formas tiene dónde aparecer (ticket 35).
  const { id: idEstacionCocina } = await crearEstacion(appPool, { sedeId: SEDE_ID, nombre: 'Cocina', esDefault: true });
  await definirRuta(appPool, { sedeId: SEDE_ID, idUsuario: idUsuarioSemilla, idEstacion: idEstacionCocina });

  // Sin un consumidor real de Pub/Sub todavía (pendiente conocido, ver
  // bitácora), Pedidos/Cocina nunca se enteran de los productos que Carta
  // publica. Mismo relevo manual que ya hacen las pruebas
  // (`aplicarProductoCreado`/`aplicarProductoCreadoOActualizado`), pero
  // aquí a partir del evento real que `crearProducto` dejó en el outbox,
  // no uno reconstruido a mano.
  const eventos = await consultarPorSede(workerPool, SEDE_ID);
  for (const evento of eventos.filter((e) => e.tipo === 'producto.creado')) {
    await aplicarProductoCreado(workerPool, evento);
    await aplicarProductoCreadoOActualizado(workerPool, evento);
  }
}

const usuarios = await listarUsuariosActivos(appPool, SEDE_ID);
const totalProductos = (await listarProductos(appPool, { sedeId: SEDE_ID })).length;
await appPool.end();
await workerPool.end();

console.log(`Migraciones aplicadas: ${applied.length ? applied.join(', ') : '(ninguna nueva)'}`);
console.log(`Sede piloto: ${SEDE_ID} (Las Nieves) — ${totalProductos} productos`);
console.log('Usuarios (pantalla "quién soy"):');
for (const usuario of usuarios) console.log(`  ${usuario.id}  ${usuario.alias}`);
console.log(`Postgres listo en ${HOST}:${PORT}/${DATABASE} (usuarios: myrest_app / myrest_migrator).`);
console.log(`\napps/web necesita NEXT_PUBLIC_SEDE_ID=${SEDE_ID} y apps/api apuntando a este mismo Postgres.`);
