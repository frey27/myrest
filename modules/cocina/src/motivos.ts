import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';

export interface MotivoIncidencia {
  id: string;
  texto: string;
}

/** Catálogo editable de motivos (error, demora, devolución — docs/referencia sección 7). */
export async function crearMotivoIncidencia(pool: Pool, datos: { sedeId: string; texto: string }): Promise<{ id: string }> {
  const id = randomUUID();
  await withSede(pool, datos.sedeId, (client) =>
    client.query('INSERT INTO motivos_incidencia (id, sede_id, texto) VALUES ($1, $2, $3)', [id, datos.sedeId, datos.texto]),
  );
  return { id };
}

export async function listarMotivosIncidencia(pool: Pool, sedeId: string): Promise<MotivoIncidencia[]> {
  return withSede(pool, sedeId, async (client) => {
    const { rows } = await client.query<{ id: string; texto: string }>(
      'SELECT id, texto FROM motivos_incidencia WHERE activo = true ORDER BY texto',
    );
    return rows;
  });
}

export async function obtenerMotivoIncidencia(pool: Pool, datos: { sedeId: string; id: string }): Promise<MotivoIncidencia | undefined> {
  return withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ id: string; texto: string }>(
      'SELECT id, texto FROM motivos_incidencia WHERE id = $1 AND activo = true',
      [datos.id],
    );
    return rows[0];
  });
}
