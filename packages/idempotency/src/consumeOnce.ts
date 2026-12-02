import type { PoolClient } from 'pg';

export const YA_PROCESADO = Symbol('ya_procesado');

/**
 * Ayudante compartido para receptores idempotentes (ticket 09). Se llama
 * con el `client` de una transacción ya abierta: intenta registrar
 * (`consumidor`, `id_evento`) primero; si ya estaba registrado, no corre
 * `efecto` y devuelve `YA_PROCESADO`. El registro y el efecto de negocio
 * quedan en la MISMA transacción — si `efecto` falla y se revierte, el
 * registro también se revierte, así que un reintento real sí vuelve a
 * intentar el efecto (no queda marcado como procesado sin haberlo hecho).
 *
 * Todo receptor nuevo usa esto, nunca su propia tabla de deduplicación.
 */
export async function consumeOnce<T>(
  client: PoolClient,
  consumidor: string,
  idEvento: string,
  efecto: () => Promise<T>,
): Promise<T | typeof YA_PROCESADO> {
  const registro = await client.query(
    'INSERT INTO eventos_procesados (consumidor, id_evento) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [consumidor, idEvento],
  );
  if (registro.rowCount === 0) {
    return YA_PROCESADO;
  }
  return efecto();
}
