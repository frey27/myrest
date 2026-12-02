import type { Pool } from 'pg';

export interface EventoGuardado {
  id_evento: string;
  id_local: string;
  tipo: string;
  version: number;
  ocurrido_en: string;
  id_entidad: string;
  id_correlacion: string;
  actor: string;
  contenido: unknown;
  creado_en: string;
  publicado_en: string | null;
}

/**
 * La bitácora de eventos (ticket 11) es la misma tabla del outbox (ticket
 * 08): no se duplica la escritura (docs/referencia/02-arquitectura.md,
 * sección 4, "los eventos también son el historial"). Estas son las tres
 * formas de consultarla que pide el ticket.
 */
export async function consultarPorEntidad(pool: Pool, idEntidad: string): Promise<EventoGuardado[]> {
  const { rows } = await pool.query<EventoGuardado>(
    'SELECT * FROM outbox_eventos WHERE id_entidad = $1 ORDER BY ocurrido_en',
    [idEntidad],
  );
  return rows;
}

export async function consultarPorSede(pool: Pool, idLocal: string): Promise<EventoGuardado[]> {
  const { rows } = await pool.query<EventoGuardado>(
    'SELECT * FROM outbox_eventos WHERE id_local = $1 ORDER BY ocurrido_en',
    [idLocal],
  );
  return rows;
}

export async function consultarPorFecha(pool: Pool, desde: Date, hasta: Date): Promise<EventoGuardado[]> {
  const { rows } = await pool.query<EventoGuardado>(
    'SELECT * FROM outbox_eventos WHERE ocurrido_en BETWEEN $1 AND $2 ORDER BY ocurrido_en',
    [desde.toISOString(), hasta.toISOString()],
  );
  return rows;
}
