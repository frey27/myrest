import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { consumeOnce } from '@myrest/idempotency';
import { obtenerProductoEspejoCocina } from './espejoProductos.js';
import { resolverEstacion } from './ruteo.js';
import { obtenerMotivoIncidencia } from './motivos.js';
import {
  itemCocinaEnPreparacion,
  contenidoItemCocinaEnPreparacion,
  itemCocinaListo,
  contenidoItemCocinaListo,
  itemCocinaDevuelto,
  contenidoItemCocinaDevuelto,
} from './eventos.js';

export class ItemCocinaInvalidoError extends Error {}

const CONSUMIDOR = 'cocina.items';

export interface EventoPedidoConfirmado {
  id_evento: string;
  id_local: string;
  contenido: {
    id_pedido: string;
    canal: 'salon' | 'llevar' | 'delivery';
    items: { id_producto: string; cantidad: number }[];
  };
}

async function enTransaccion<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function crearItem(
  client: PoolClient,
  datos: { sedeId: string; idPedido: string; idProducto: string; nombre: string; cantidad: number; idEstacion: string },
): Promise<void> {
  await client.query(
    `INSERT INTO items_cocina (id, sede_id, id_pedido, id_producto, nombre, cantidad, id_estacion)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [randomUUID(), datos.sedeId, datos.idPedido, datos.idProducto, datos.nombre, datos.cantidad, datos.idEstacion],
  );
}

interface ItemPorCrear {
  idProducto: string;
  nombre: string;
  cantidad: number;
  idEstacion: string;
}

/** No se puede rutear una línea del pedido: falta el espejo del producto o no hay estación (ni regla ni por defecto). */
export class ItemCocinaSinRutaError extends Error {}

async function resolverLinea(
  pool: Pool,
  datos: { sedeId: string; idProducto: string; cantidad: number; canal: 'salon' | 'llevar' | 'delivery' },
): Promise<ItemPorCrear[]> {
  const producto = await obtenerProductoEspejoCocina(pool, { sedeId: datos.sedeId, idProducto: datos.idProducto });
  if (!producto) {
    throw new ItemCocinaSinRutaError(`Cocina todavía no conoce el producto ${datos.idProducto} (espejo no sincronizado)`);
  }

  if (producto.esCombo && producto.componentes.length > 0) {
    const items: ItemPorCrear[] = [];
    for (const componente of producto.componentes) {
      const infoComponente = await obtenerProductoEspejoCocina(pool, { sedeId: datos.sedeId, idProducto: componente.id_producto });
      if (!infoComponente) {
        throw new ItemCocinaSinRutaError(`Cocina todavía no conoce el componente ${componente.id_producto} del combo ${datos.idProducto}`);
      }
      const idEstacion = await resolverEstacion(pool, {
        sedeId: datos.sedeId,
        idProducto: componente.id_producto,
        idCategoria: infoComponente.idCategoria,
        tipoLinea: 'principal',
        canal: datos.canal,
      });
      if (!idEstacion) {
        throw new ItemCocinaSinRutaError(`sin estación resuelta para el componente ${componente.id_producto} (ni regla ni estación por defecto)`);
      }
      items.push({ idProducto: componente.id_producto, nombre: infoComponente.nombre, cantidad: componente.cantidad * datos.cantidad, idEstacion });
    }
    return items;
  }

  const idEstacion = await resolverEstacion(pool, {
    sedeId: datos.sedeId,
    idProducto: datos.idProducto,
    idCategoria: producto.idCategoria,
    tipoLinea: 'principal',
    canal: datos.canal,
  });
  if (!idEstacion) {
    throw new ItemCocinaSinRutaError(`sin estación resuelta para el producto ${datos.idProducto} (ni regla ni estación por defecto)`);
  }
  return [{ idProducto: datos.idProducto, nombre: producto.nombre, cantidad: datos.cantidad, idEstacion }];
}

/**
 * Aplica `pedido.confirmado`: crea un ítem de cocina por línea, en la
 * estación que le toca. Un combo se divide en un ítem por componente, cada
 * uno resolviendo su propia estación — el componente se trata como línea
 * "principal" (no hay todavía reparto de acompañamientos de un producto
 * simple en ítems separados, ver traspaso del ticket 36). Idempotente:
 * recibir el mismo evento dos veces no duplica ítems.
 *
 * Si una línea no se puede rutear (espejo todavía no sincronizado, o sin
 * ninguna estación resuelta), esto lanza en vez de omitir la línea en
 * silencio — un pedido nunca debe desaparecer de cocina sin que nadie se
 * entere (hallazgo de seguridad/operación). Quien llame a este consumidor
 * debe reintentarlo o enviarlo a una cola de errores (`@myrest/consumer`),
 * no marcarlo como procesado si falla.
 *
 * Resuelve TODAS las líneas antes de abrir la transacción de escritura,
 * para no mantener una conexión reservada mientras se piden otras del
 * mismo pool (hallazgo de seguridad: con un pool pequeño, eso puede
 * bloquearse a sí mismo).
 */
export async function aplicarPedidoConfirmado(pool: Pool, evento: EventoPedidoConfirmado): Promise<void> {
  const itemsPorCrear: ItemPorCrear[] = [];
  for (const item of evento.contenido.items) {
    const resueltos = await resolverLinea(pool, {
      sedeId: evento.id_local,
      idProducto: item.id_producto,
      cantidad: item.cantidad,
      canal: evento.contenido.canal,
    });
    itemsPorCrear.push(...resueltos);
  }

  await enTransaccion(pool, (client) =>
    consumeOnce(client, CONSUMIDOR, evento.id_evento, async () => {
      for (const item of itemsPorCrear) {
        await crearItem(client, { sedeId: evento.id_local, idPedido: evento.contenido.id_pedido, ...item });
      }
    }),
  );
}

export interface ItemCocina {
  id: string;
  idPedido: string;
  idProducto: string;
  nombre: string;
  cantidad: number;
  idEstacion: string;
  estado: 'nuevo' | 'en_preparacion' | 'listo' | 'retirado';
  creadoEn: string;
}

/** Ítems de una estación, para su pantalla (ticket 37). */
export async function listarItemsDeEstacion(pool: Pool, datos: { sedeId: string; idEstacion: string }): Promise<ItemCocina[]> {
  return withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{
      id: string;
      id_pedido: string;
      id_producto: string;
      nombre: string;
      cantidad: number;
      id_estacion: string;
      estado: 'nuevo' | 'en_preparacion' | 'listo' | 'retirado';
      creado_en: Date;
    }>(
      `SELECT id, id_pedido, id_producto, nombre, cantidad, id_estacion, estado, creado_en
       FROM items_cocina WHERE id_estacion = $1 ORDER BY creado_en`,
      [datos.idEstacion],
    );
    return rows.map((r) => ({
      id: r.id,
      idPedido: r.id_pedido,
      idProducto: r.id_producto,
      nombre: r.nombre,
      cantidad: r.cantidad,
      idEstacion: r.id_estacion,
      estado: r.estado,
      creadoEn: r.creado_en.toISOString(),
    }));
  });
}

/** El cocinero toma el ítem: pasa a "en preparación", sin PIN (acción de baja fricción, ticket 38). */
export async function tomarItem(pool: Pool, datos: { sedeId: string; idItem: string; idUsuario: string }): Promise<void> {
  await withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ id_pedido: string; id_estacion: string }>(
      "UPDATE items_cocina SET estado = 'en_preparacion', tomado_por = $1, tomado_en = now() WHERE id = $2 AND estado = 'nuevo' RETURNING id_pedido, id_estacion",
      [datos.idUsuario, datos.idItem],
    );
    const item = rows[0];
    if (!item) throw new ItemCocinaInvalidoError('el ítem no existe en esta sede o no está en estado "nuevo"');

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: itemCocinaEnPreparacion.tipo,
      version: itemCocinaEnPreparacion.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.idItem,
      id_correlacion: randomUUID(),
      actor: datos.idUsuario,
      contenido: contenidoItemCocinaEnPreparacion.parse({
        id_item: datos.idItem,
        id_pedido: item.id_pedido,
        id_estacion: item.id_estacion,
        tomado_por: datos.idUsuario,
      }),
    });
  });
}

/**
 * El cocinero marca el ítem listo. Quien llama (`apps/api`) debe verificar
 * el PIN con `iniciarSesionConPin` ANTES de llamar esto — esta función ya
 * asume que `idUsuario` quedó confirmado; no vuelve a pedir el PIN (eso
 * viviría en `modules/identidad`, que `modules/cocina` no puede importar,
 * CLAUDE.md regla 2).
 */
export async function marcarListo(pool: Pool, datos: { sedeId: string; idItem: string; idUsuario: string }): Promise<void> {
  await withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ id_pedido: string; id_estacion: string; tomado_en: Date | null }>(
      "SELECT id_pedido, id_estacion, tomado_en FROM items_cocina WHERE id = $1 AND estado = 'en_preparacion' FOR UPDATE",
      [datos.idItem],
    );
    const item = rows[0];
    if (!item) throw new ItemCocinaInvalidoError('el ítem no existe en esta sede o no está "en preparación"');

    const listoEn = new Date();
    const minutosPreparacion = item.tomado_en ? (listoEn.getTime() - item.tomado_en.getTime()) / 60000 : 0;

    await client.query("UPDATE items_cocina SET estado = 'listo', listo_por = $1, listo_en = $2 WHERE id = $3", [
      datos.idUsuario,
      listoEn.toISOString(),
      datos.idItem,
    ]);

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: itemCocinaListo.tipo,
      version: itemCocinaListo.version,
      ocurrido_en: listoEn.toISOString(),
      id_entidad: datos.idItem,
      id_correlacion: randomUUID(),
      actor: datos.idUsuario,
      contenido: contenidoItemCocinaListo.parse({
        id_item: datos.idItem,
        id_pedido: item.id_pedido,
        id_estacion: item.id_estacion,
        listo_por: datos.idUsuario,
        minutos_preparacion: minutosPreparacion,
      }),
    });
  });
}

/**
 * Despacho devuelve un ítem ya "listo" a su estación de origen, con un
 * motivo del catálogo (ticket 39): vuelve a "nuevo" (se rehace desde cero,
 * no sigue atribuido a quien lo preparó la primera vez) y publica
 * `item_cocina.devuelto`. El motivo se resuelve ANTES de abrir la
 * transacción de escritura, mismo criterio que `aplicarPedidoConfirmado`
 * (evita pedir una segunda conexión del pool mientras hay una reservada).
 */
export async function devolverItem(pool: Pool, datos: { sedeId: string; idItem: string; idMotivo: string; idUsuario: string }): Promise<void> {
  const motivo = await obtenerMotivoIncidencia(pool, { sedeId: datos.sedeId, id: datos.idMotivo });
  if (!motivo) throw new ItemCocinaInvalidoError('el motivo de incidencia no existe en esta sede o no está activo');

  await withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ id_pedido: string }>(
      "UPDATE items_cocina SET estado = 'nuevo', tomado_por = NULL, tomado_en = NULL, listo_por = NULL, listo_en = NULL WHERE id = $1 AND estado = 'listo' RETURNING id_pedido",
      [datos.idItem],
    );
    const item = rows[0];
    if (!item) throw new ItemCocinaInvalidoError('el ítem no existe en esta sede o no está "listo"');

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: itemCocinaDevuelto.tipo,
      version: itemCocinaDevuelto.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.idItem,
      id_correlacion: randomUUID(),
      actor: datos.idUsuario,
      contenido: contenidoItemCocinaDevuelto.parse({
        id_item: datos.idItem,
        id_pedido: item.id_pedido,
        motivo: motivo.texto,
        devuelto_por: datos.idUsuario,
      }),
    });
  });
}

export interface EventoPedidoModificado {
  id_evento: string;
  id_local: string;
  contenido: {
    id_pedido: string;
    canal: 'salon' | 'llevar' | 'delivery';
    cambios: { tipo: 'agregado' | 'quitado' | 'cantidad_cambiada'; id_producto: string; cantidad?: number }[];
  };
}

/**
 * Ticket 40: agrega/quita/cambia los ítems de cocina de un pedido ya
 * enviado. Un ítem "quitado" no se borra (deja de sonar, pero queda
 * visible como "retirado" para la estación, aun si ya estaba "listo").
 * Las líneas "agregadas" se resuelven ANTES de abrir la transacción,
 * mismo criterio que aplicarPedidoConfirmado.
 */
export async function aplicarPedidoModificado(pool: Pool, evento: EventoPedidoModificado): Promise<void> {
  const itemsPorCrear: ItemPorCrear[] = [];
  for (const cambio of evento.contenido.cambios) {
    if (cambio.tipo === 'agregado') {
      const resueltos = await resolverLinea(pool, {
        sedeId: evento.id_local,
        idProducto: cambio.id_producto,
        cantidad: cambio.cantidad ?? 1,
        canal: evento.contenido.canal,
      });
      itemsPorCrear.push(...resueltos);
    }
  }

  await enTransaccion(pool, (client) =>
    consumeOnce(client, 'cocina.pedido-modificado', evento.id_evento, async () => {
      for (const item of itemsPorCrear) {
        await crearItem(client, { sedeId: evento.id_local, idPedido: evento.contenido.id_pedido, ...item });
      }

      for (const cambio of evento.contenido.cambios) {
        if (cambio.tipo === 'quitado') {
          await client.query(
            "UPDATE items_cocina SET estado = 'retirado' WHERE sede_id = $1 AND id_pedido = $2 AND id_producto = $3 AND estado != 'retirado'",
            [evento.id_local, evento.contenido.id_pedido, cambio.id_producto],
          );
        }
        if (cambio.tipo === 'cantidad_cambiada' && cambio.cantidad !== undefined) {
          await client.query(
            "UPDATE items_cocina SET cantidad = $1 WHERE sede_id = $2 AND id_pedido = $3 AND id_producto = $4 AND estado != 'retirado'",
            [cambio.cantidad, evento.id_local, evento.contenido.id_pedido, cambio.id_producto],
          );
        }
      }
    }),
  );
}

export interface EventoPedidoCancelado {
  id_evento: string;
  id_local: string;
  contenido: { id_pedido: string };
}

/** Ticket 40: cancelar retira todos los ítems del pedido, sin que vuelvan a sonar. */
export async function aplicarPedidoCancelado(pool: Pool, evento: EventoPedidoCancelado): Promise<void> {
  await enTransaccion(pool, (client) =>
    consumeOnce(client, 'cocina.pedido-cancelado', evento.id_evento, () =>
      client.query("UPDATE items_cocina SET estado = 'retirado' WHERE sede_id = $1 AND id_pedido = $2 AND estado != 'retirado'", [
        evento.id_local,
        evento.contenido.id_pedido,
      ]),
    ),
  );
}
