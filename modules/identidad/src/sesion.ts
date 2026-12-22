import type { Pool } from 'pg';
import { withSede } from '@myrest/db';

/**
 * Contrato público que cualquier pieza (p. ej. Tiempo real, ticket 15) usa
 * para validar una sesión antes de unir a alguien a algo de una sede: ¿este
 * usuario pertenece a esta sede y sigue activo? No consulta `usuarios`
 * directamente desde fuera de Identidad — esta es la única puerta (regla 2
 * de CLAUDE.md). Un usuario desactivado (ticket 16) no pertenece a nada,
 * aunque siga existiendo la fila: así una reconexión lo rechaza de
 * inmediato, igual que a uno que nunca existió.
 */
export async function perteneceASede(pool: Pool, datos: { sedeId: string; idUsuario: string }): Promise<boolean> {
  const { rows } = await withSede(pool, datos.sedeId, (client) =>
    client.query('SELECT 1 FROM usuarios WHERE id = $1 AND activo = true', [datos.idUsuario]),
  );
  return rows.length > 0;
}
