import type { Pool } from 'pg';
import { withSede } from '@myrest/db';

export type CuandoPasaACocina = 'al_ordenar' | 'al_pagar' | 'manual';

const POR_DEFECTO: CuandoPasaACocina = 'al_ordenar';

/** Lee el parámetro "cuándo pasa a cocina" de una sede; `'al_ordenar'` si no se configuró nada. */
export async function obtenerCuandoPasaACocina(pool: Pool, sedeId: string): Promise<CuandoPasaACocina> {
  return withSede(pool, sedeId, async (client) => {
    const { rows } = await client.query<{ cuando_pasa_a_cocina: CuandoPasaACocina }>(
      'SELECT cuando_pasa_a_cocina FROM pedidos_parametros WHERE sede_id = $1',
      [sedeId],
    );
    return rows[0]?.cuando_pasa_a_cocina ?? POR_DEFECTO;
  });
}

/** Configura el parámetro "cuándo pasa a cocina" de una sede. */
export async function establecerCuandoPasaACocina(pool: Pool, datos: { sedeId: string; valor: CuandoPasaACocina }): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query(
      `INSERT INTO pedidos_parametros (sede_id, cuando_pasa_a_cocina) VALUES ($1, $2)
       ON CONFLICT (sede_id) DO UPDATE SET cuando_pasa_a_cocina = $2`,
      [datos.sedeId, datos.valor],
    ),
  );
}
