import { createPool } from '@myrest/db';
import { crearServidorApi } from './servidor.js';

const pool = createPool({
  host: process.env.PGHOST ?? 'localhost',
  port: Number(process.env.PGPORT ?? 5433),
  database: process.env.PGDATABASE ?? 'myrest_dev',
  user: process.env.PGUSER ?? 'myrest_app',
  password: process.env.PGPASSWORD ?? 'myrest_app_local',
});

const app = crearServidorApi(pool);
const puerto = Number(process.env.PORT ?? 3001);
await app.listen({ port: puerto, host: '0.0.0.0' });
console.log(`apps/api escuchando en :${puerto}`);
