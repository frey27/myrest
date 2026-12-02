import type { Pool } from 'pg';

export interface EventoFallido {
  id_evento: string;
  id_local: string;
  id_entidad: string;
  tipo: string;
}

/**
 * Guarda un evento que agotó sus reintentos en la cola de errores. Insertar
 * esta fila ES la alerta (una métrica/alerta real sobre "edad de la fila
 * más vieja de cola_errores" se configura en Cloud Monitoring con el
 * ticket 05; aquí se prueba el guardado, que es lo que esta capa controla).
 */
export async function guardarEnColaErrores(pool: Pool, evento: EventoFallido, error: unknown, intentos: number): Promise<void> {
  await pool.query(
    `INSERT INTO cola_errores (id_evento, id_local, id_entidad, tipo, intentos, error)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [evento.id_evento, evento.id_local, evento.id_entidad, evento.tipo, intentos, String(error instanceof Error ? error.message : error)],
  );
}
