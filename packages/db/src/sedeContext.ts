import type { Pool, PoolClient } from 'pg';

/**
 * Corre `fn` dentro de una transacción con el contexto de sede fijado para
 * esa transacción únicamente (`set_config(..., is_local = true)`, el
 * equivalente parametrizable de `SET LOCAL`). Nunca usa `SET` de sesión:
 * así una conexión reciclada del pool no puede heredar la sede de la
 * solicitud anterior (ver docs/tickets/03-base-de-datos-migraciones-y-aislamiento-por-sede.md).
 *
 * `sedeId` en `null` corre la transacción sin contexto de sede: las
 * políticas RLS deben devolver cero filas en ese caso.
 */
export async function withSede<T>(
  pool: Pool,
  sedeId: string | null,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (sedeId !== null) {
      await client.query('SELECT set_config($1, $2, true)', ['app.sede_id', sedeId]);
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
