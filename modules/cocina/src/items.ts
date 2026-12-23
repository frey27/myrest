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

/**
 * Aplica `pedido.confirmado`: crea un ítem de cocina por línea, en la
 * estación que le toca. Un combo se divide en un ítem por componente, cada
 * uno resolviendo su propia estación — el componente se trata como línea
 * "principal" (no hay todavía reparto de acompañamientos de un producto
 * simple en ítems separados, ver traspaso del ticket 36). Idempotente:
 * recibir el mismo evento dos veces no duplica ítems.
 */
export async function aplicarPedidoConfirmado(pool: Pool, evento: EventoPedidoConfirmado): Promise<void> {
  await enTransaccion(pool, (client) =>
    consumeOnce(client, CONSUMIDOR, evento.id_evento, async () => {
      for (const item of evento.contenido.items) {
        const producto = await obtenerProductoEspejoCocina(client, { sedeId: evento.id_local, idProducto: item.id_producto });
        if (!producto) continue; // Cocina todavía no se enteró de este producto: nada que rutear

        if (producto.esCombo && producto.componentes.length > 0) {
          for (const componente of producto.componentes) {
            const infoComponente = await obtenerProductoEspejoCocina(client, { sedeId: evento.id_local, idProducto: componente.id_producto });
            if (!infoComponente) continue;
            const idEstacion = await resolverEstacion(pool, {
              sedeId: evento.id_local,
              idProducto: componente.id_producto,
              idCategoria: infoComponente.idCategoria,
              tipoLinea: 'principal',
              canal: evento.contenido.canal,
            });
            if (!idEstacion) continue; // sin estación por defecto configurada: nada que crear
            await crearItem(client, {
              sedeId: evento.id_local,
              idPedido: evento.contenido.id_pedido,
              idProducto: componente.id_producto,
              nombre: infoComponente.nombre,
              cantidad: componente.cantidad * item.cantidad,
              idEstacion,
            });
          }
        } else {
          const idEstacion = await resolverEstacion(pool, {
            sedeId: evento.id_local,
            idProducto: item.id_producto,
            idCategoria: producto.idCategoria,
            tipoLinea: 'principal',
            canal: evento.contenido.canal,
          });
          if (!idEstacion) continue;
          await crearItem(client, {
            sedeId: evento.id_local,
            idPedido: evento.contenido.id_pedido,
            idProducto: item.id_producto,
            nombre: producto.nombre,
            cantidad: item.cantidad,
            idEstacion,
          });
        }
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
    }>(
      `SELECT id, id_pedido, id_producto, nombre, cantidad, id_estacion, estado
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
    }));
  });
}
