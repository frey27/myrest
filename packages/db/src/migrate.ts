import { readdirSync, readFileSync } from 'node:fs';
import type { Pool } from 'pg';

/**
 * Aplica, en orden alfabético, los archivos .sql de `dir` que todavía no
 * estén registrados en `_migrations`. Cada módulo tiene su propio
 * directorio de migraciones (docs/referencia/02-arquitectura.md, sección 12);
 * este runner es el núcleo compartido que todos usan igual.
 */
export async function runMigrations(pool: Pool, dir: string): Promise<string[]> {
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    // Serializa migraciones concurrentes: varios archivos de prueba pueden
    // correr runMigrations() a la vez contra el mismo Postgres (en CI,
    // donde todos comparten el servicio de Postgres del workflow). Sin este
    // lock, "CREATE TABLE IF NOT EXISTS" no es atómico entre sesiones y una
    // puede chocar con un objeto que la otra ya creó.
    await client.query('SELECT pg_advisory_lock(hashtext($1))', ['myrest_migrations']);
    await client.query(
      'CREATE TABLE IF NOT EXISTS _migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const already = new Set(
      (await client.query<{ filename: string }>('SELECT filename FROM _migrations')).rows.map(
        (row) => row.filename,
      ),
    );
    const files = readdirSync(dir)
      .filter((name) => name.endsWith('.sql'))
      .sort();
    for (const file of files) {
      if (already.has(file)) continue;
      const sql = readFileSync(`${dir}/${file}`, 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO _migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`migración ${file} falló: ${(error as Error).message}`);
      }
    }
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', ['myrest_migrations']).catch(() => undefined);
    client.release();
  }
}
