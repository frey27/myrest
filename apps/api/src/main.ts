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
// Solo loopback por defecto: la sesión es {sedeId, idUsuario} sin firmar
// (ticket 15/30), así que este servicio no debe quedar alcanzable desde
// otra máquina salvo que alguien lo pida explícitamente con HOST.
const host = process.env.HOST ?? '127.0.0.1';
await app.listen({ port: puerto, host });
console.log(`apps/api escuchando en ${host}:${puerto}`);
