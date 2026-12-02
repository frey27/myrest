import type { PoolClient } from 'pg';

export interface EventoParaOutbox {
  id_evento: string;
  id_local: string;
  tipo: string;
  version: number;
  ocurrido_en: string;
  id_entidad: string;
  id_correlacion: string;
  actor: string;
  contenido: unknown;
}

/**
 * Guarda el evento en el outbox. Se llama con el `client` de la MISMA
 * transacción del cambio de negocio (p. ej. dentro de `withSede`): si esa
 * transacción falla y se revierte, el evento tampoco queda guardado — nunca
 * hay un evento sin su cambio, ni un cambio sin su evento.
 */
export async function appendToOutbox(client: PoolClient, evento: EventoParaOutbox): Promise<void> {
  await client.query(
    `INSERT INTO outbox_eventos
      (id_evento, id_local, tipo, version, ocurrido_en, id_entidad, id_correlacion, actor, contenido)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      evento.id_evento,
      evento.id_local,
      evento.tipo,
      evento.version,
      evento.ocurrido_en,
      evento.id_entidad,
      evento.id_correlacion,
      evento.actor,
      JSON.stringify(evento.contenido),
    ],
  );
}
