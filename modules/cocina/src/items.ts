import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withSede } from '@myrest/db';
import { consumeOnce } from '@myrest/idempotency';
import { obtenerProductoEspejoCocina } from './espejoProductos.js';
import { resolverEstacion } from './ruteo.js';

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
  estado: 'nuevo' | 'en_preparacion' | 'listo';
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
      estado: 'nuevo' | 'en_preparacion' | 'listo';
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
