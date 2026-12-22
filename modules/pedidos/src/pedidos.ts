import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { pedidoCreado } from './eventos.js';
import { obtenerProductoEspejo } from './espejoProductos.js';

export class PedidoInvalidoError extends Error {}
export class ProductoAgotadoError extends Error {}

export type Canal = 'salon' | 'llevar' | 'delivery';

export interface DatosNuevoPedido {
  sedeId: string;
  canal: Canal;
  idUsuario: string;
  claveIdempotencia: string;
  mesa?: string;
  idCliente?: string;
  direccion?: string;
  zona?: string;
  telefono?: string;
}

function esViolacionDeUnicidad(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23505';
}

/** Abre un pedido por canal; publica `pedido.creado`. Idempotente por `claveIdempotencia`. */
export async function crearPedido(pool: Pool, datos: DatosNuevoPedido): Promise<{ id: string; numero: number }> {
  if (datos.canal === 'delivery' && (!datos.direccion || !datos.zona || !datos.telefono)) {
    throw new PedidoInvalidoError('un pedido de delivery exige dirección, zona y teléfono');
  }

  return withSede(pool, datos.sedeId, async (client) => {
    const existente = await client.query<{ id: string; numero: number }>(
      'SELECT id, numero FROM pedidos WHERE clave_idempotencia = $1',
      [datos.claveIdempotencia],
    );
    if (existente.rows[0]) return existente.rows[0];

    const fecha = new Date().toISOString().slice(0, 10);
    const { rows: contador } = await client.query<{ numero: number }>(
      `INSERT INTO pedido_contadores (sede_id, fecha, siguiente_numero) VALUES ($1, $2, 2)
       ON CONFLICT (sede_id, fecha) DO UPDATE SET siguiente_numero = pedido_contadores.siguiente_numero + 1
       RETURNING siguiente_numero - 1 AS numero`,
      [datos.sedeId, fecha],
    );
    const numero = contador[0]!.numero;
    const id = randomUUID();

    try {
      await client.query(
        `INSERT INTO pedidos (id, sede_id, numero, fecha, canal, mesa, id_cliente, id_usuario, direccion, zona, telefono, clave_idempotencia)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          id,
          datos.sedeId,
          numero,
          fecha,
          datos.canal,
          datos.mesa ?? null,
          datos.idCliente ?? null,
          datos.idUsuario,
          datos.direccion ?? null,
          datos.zona ?? null,
          datos.telefono ?? null,
          datos.claveIdempotencia,
        ],
      );
    } catch (error) {
      if (esViolacionDeUnicidad(error)) {
        // Dos solicitudes con la misma clave de idempotencia llegaron a la
        // vez: la otra ganó la carrera y ya insertó su fila; se devuelve esa.
        const { rows } = await client.query<{ id: string; numero: number }>(
          'SELECT id, numero FROM pedidos WHERE clave_idempotencia = $1',
          [datos.claveIdempotencia],
        );
        return rows[0]!;
      }
      throw error;
    }

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: pedidoCreado.tipo,
      version: pedidoCreado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: id,
      id_correlacion: randomUUID(),
      actor: 'sistema-pedidos',
      contenido: {
        id_pedido: id,
        canal: datos.canal,
        mesa: datos.mesa,
        id_cliente: datos.idCliente,
        id_usuario: datos.idUsuario,
      },
    });

    return { id, numero };
  });
}

/**
 * Agrega un ítem a un pedido en borrador: copia nombre y precio del espejo
 * local de productos (nunca de Carta directamente) en este momento, así que
 * un cambio de precio posterior no los altera. Un producto no disponible
 * (agotado, oculto, o que Pedidos nunca llegó a conocer) se rechaza.
 */
export async function agregarItem(
  pool: Pool,
  datos: { sedeId: string; pedidoId: string; idProducto: string; cantidad: number; nota?: string },
): Promise<{ id: string }> {
  return withSede(pool, datos.sedeId, async (client) => {
    const producto = await obtenerProductoEspejo(client, { sedeId: datos.sedeId, idProducto: datos.idProducto });
    if (!producto || !producto.disponible) {
      throw new ProductoAgotadoError('el producto no está disponible para agregarlo a un pedido');
    }

    const id = randomUUID();
    await client.query(
      `INSERT INTO pedido_items (id, sede_id, pedido_id, id_producto, nombre, precio, cantidad, nota)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, datos.sedeId, datos.pedidoId, datos.idProducto, producto.nombre, producto.precio, datos.cantidad, datos.nota ?? null],
    );
    return { id };
  });
}

export interface PedidoDetalle {
  id: string;
  numero: number;
  canal: Canal;
  mesa?: string;
  items: { id: string; idProducto: string; nombre: string; precio: number; cantidad: number; nota?: string }[];
}

/** Lee un pedido con sus ítems, o `undefined` si no existe en la sede. */
export async function obtenerPedido(pool: Pool, datos: { sedeId: string; id: string }): Promise<PedidoDetalle | undefined> {
  return withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ id: string; numero: number; canal: Canal; mesa: string | null }>(
      'SELECT id, numero, canal, mesa FROM pedidos WHERE id = $1',
      [datos.id],
    );
    const pedido = rows[0];
    if (!pedido) return undefined;

    const { rows: items } = await client.query<{
      id: string;
      id_producto: string;
      nombre: string;
      precio: number;
      cantidad: number;
      nota: string | null;
    }>('SELECT id, id_producto, nombre, precio, cantidad, nota FROM pedido_items WHERE pedido_id = $1', [datos.id]);

    return {
      id: pedido.id,
      numero: pedido.numero,
      canal: pedido.canal,
      mesa: pedido.mesa ?? undefined,
      items: items.map((i) => ({
        id: i.id,
        idProducto: i.id_producto,
        nombre: i.nombre,
        precio: i.precio,
        cantidad: i.cantidad,
        nota: i.nota ?? undefined,
      })),
    };
  });
}
