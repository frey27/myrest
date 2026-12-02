// Un solo comando (`npm run dev:up`) levanta Postgres + el emulador de
// Pub/Sub y deja la base lista con datos de ejemplo de dos sedes
// (docs/tickets/06-entorno-local-de-desarrollo.md).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { createPool, withSede, runMigrations } from '@myrest/db';

const here = path.dirname(fileURLToPath(import.meta.url));
const dbPkg = path.join(here, '..', 'packages', 'db');

const HOST = 'localhost';
const PORT = 5433;
const DATABASE = 'myrest_dev';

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
const applied = await runMigrations(migratorPool, path.join(dbPkg, 'test-fixtures', 'migrations'));
await migratorPool.end();

const appPool = createPool({
  host: HOST,
  port: PORT,
  database: DATABASE,
  user: 'myrest_app',
  password: 'myrest_app_local',
});

// Dos sedes de ejemplo. No hay todavía una tabla real de "sedes" (la crea
// el ticket 13); estas son filas de la tabla de prueba del patrón RLS del
// ticket 03, para poder desarrollar y probar aislamiento multi-sede ya.
const sedes = [
  { id: '11111111-1111-1111-1111-111111111111', nombre: 'Las Nieves (piloto)' },
  { id: '22222222-2222-2222-2222-222222222222', nombre: 'Sede de ejemplo 2' },
];

for (const sede of sedes) {
  await withSede(appPool, sede.id, (client) =>
    client.query(
      'INSERT INTO smoke.items (sede_id, valor) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [sede.id, sede.nombre],
    ),
  );
}
await appPool.end();

console.log(`Migraciones aplicadas: ${applied.length ? applied.join(', ') : '(ninguna nueva)'}`);
console.log('Sedes de ejemplo:');
for (const sede of sedes) console.log(`  ${sede.id}  ${sede.nombre}`);
console.log(`Postgres listo en ${HOST}:${PORT}/${DATABASE} (usuarios: myrest_app / myrest_migrator).`);
