import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { productoAgotado, contenidoProductoAgotado, productoRepuesto, contenidoProductoRepuesto } from './eventos.js';

export interface DatosMarcarAgotado {
  sedeId: string;
  id: string;
  marcadoPor: string;
  horaReposicion?: string;
}

/** Marca un producto como agotado; publica `producto.agotado` en la misma transacción. */
export async function marcarAgotado(pool: Pool, datos: DatosMarcarAgotado): Promise<void> {
  await withSede(pool, datos.sedeId, async (client) => {
    // Solo 'activo' -> 'agotado': un producto 'oculto' es un estado
    // distinto (lo decidió un administrador a propósito) y no debe
    // confundirse con "agotado temporalmente"; si se permitiera, reponer
    // lo reactivaría como 'activo' y deshacía el ocultamiento deliberado.
    const { rowCount } = await client.query(
      "UPDATE productos SET estado = 'agotado', hora_reposicion = $2 WHERE id = $1 AND estado = 'activo'",
      [datos.id, datos.horaReposicion ?? null],
    );
    if (rowCount === 0) return; // no existe en esta sede, no estaba activo, o ya estaba agotado: nada que publicar

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: productoAgotado.tipo,
      version: productoAgotado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.id,
      id_correlacion: randomUUID(),
      actor: datos.marcadoPor,
      contenido: contenidoProductoAgotado.parse({ id_producto: datos.id, marcado_por: datos.marcadoPor, hasta: datos.horaReposicion }),
    });
  });
}

/** Repone un producto agotado (a mano, en cualquier momento); publica `producto.repuesto`. */
export async function reponerProducto(pool: Pool, datos: { sedeId: string; id: string; marcadoPor: string }): Promise<void> {
  await withSede(pool, datos.sedeId, async (client) => {
    const { rowCount } = await client.query(
      "UPDATE productos SET estado = 'activo', hora_reposicion = NULL WHERE id = $1 AND estado = 'agotado'",
      [datos.id],
    );
    if (rowCount === 0) return; // no existe en esta sede, o no estaba agotado: nada que publicar

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: productoRepuesto.tipo,
      version: productoRepuesto.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.id,
      id_correlacion: randomUUID(),
      actor: datos.marcadoPor,
      contenido: contenidoProductoRepuesto.parse({ id_producto: datos.id, marcado_por: datos.marcadoPor }),
    });
  });
}
