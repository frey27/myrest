import type { Pool } from 'pg';
import type { PubSub } from '@google-cloud/pubsub';

interface FilaOutbox {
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

export interface ResultadoPublicacion {
  publicados: number;
  pendientes: number;
}

/**
 * Publica los eventos del outbox que todavía no tienen `publicado_en`.
 * Cada evento se publica y se marca en la MISMA transacción: si Pub/Sub
 * rechaza o no responde, la transacción se revierte y el evento sigue
 * pendiente — queda listo para que la próxima llamada (el trabajador real
 * corre esto en un bucle) lo reintente sin intervención manual.
 */
export async function publishPending(pool: Pool, pubsub: PubSub, topicName: string): Promise<ResultadoPublicacion> {
  const topic = pubsub.topic(topicName);
  const { rows: pendientes } = await pool.query<{ id_evento: string }>(
    'SELECT id_evento FROM outbox_eventos WHERE publicado_en IS NULL ORDER BY creado_en',
  );

  let publicados = 0;
  for (const { id_evento } of pendientes) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<FilaOutbox>(
        'SELECT * FROM outbox_eventos WHERE id_evento = $1 AND publicado_en IS NULL FOR UPDATE SKIP LOCKED',
        [id_evento],
      );
      const fila = rows[0];
      if (!fila) {
        await client.query('ROLLBACK');
        continue;
      }

      // Se espera la confirmación del broker (el id del mensaje) antes de
      // marcar nada: nunca se marca "publicado" antes de enviarlo.
      await topic.publishMessage({ json: fila });
      await client.query('UPDATE outbox_eventos SET publicado_en = now() WHERE id_evento = $1', [id_evento]);
      await client.query('COMMIT');
      publicados += 1;
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
    } finally {
      client.release();
    }
  }

  const { rows: restantes } = await pool.query<{ total: string }>(
    'SELECT count(*)::text AS total FROM outbox_eventos WHERE publicado_en IS NULL',
  );
  return { publicados, pendientes: Number(restantes[0]?.total ?? 0) };
}
