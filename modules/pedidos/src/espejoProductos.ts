import type { Pool, PoolClient } from 'pg';
import { consumeOnce } from '@myrest/idempotency';

const CONSUMIDOR = 'pedidos.espejo-productos';

export interface EventoProductoCreadoOActualizado {
  id_evento: string;
  id_local: string;
  contenido: { id_producto: string; nombre: string; precio: number; activo: boolean };
}

export interface EventoProductoAgotadoORepuesto {
  id_evento: string;
  id_local: string;
  contenido: { id_producto: string };
}

/**
 * Corre `fn` dentro de una transacción propia (sin `withSede`: este espejo
 * lo mantiene el trabajador de eventos con el rol `myrest_worker`, cuyas
 * políticas RLS son `USING (true)` — no dependen de `app.sede_id`, a
 * diferencia de las tablas que la aplicación lee por sede). Mismo patrón
 * que `publishPending` (`packages/outbox/src/publisher.ts`).
 */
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

async function upsertEspejo(
  client: PoolClient,
  datos: { sedeId: string; idProducto: string; nombre: string; precio: number; activo: boolean },
): Promise<void> {
  // "agotado" no se toca aquí: producto.creado/actualizado no lo conocen
  // (Carta solo distingue oculto de agotado en sus eventos dedicados
  // producto.agotado/producto.repuesto). En el alta queda en su valor por
  // defecto (false); en una actualización, conserva lo que ya tenía.
  await client.query(
    `INSERT INTO productos_espejo (sede_id, id_producto, nombre, precio, activo, actualizado_en)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (sede_id, id_producto)
     DO UPDATE SET nombre = $3, precio = $4, activo = $5, actualizado_en = now()`,
    [datos.sedeId, datos.idProducto, datos.nombre, datos.precio, datos.activo],
  );
}

/** Aplica `producto.creado`: dado de alta en el espejo, activo según el evento. */
export async function aplicarProductoCreado(pool: Pool, evento: EventoProductoCreadoOActualizado): Promise<void> {
  await enTransaccion(pool, (client) =>
    consumeOnce(client, CONSUMIDOR, evento.id_evento, () =>
      upsertEspejo(client, {
        sedeId: evento.id_local,
        idProducto: evento.contenido.id_producto,
        nombre: evento.contenido.nombre,
        precio: evento.contenido.precio,
        activo: evento.contenido.activo,
      }),
    ),
  );
}

/** Aplica `producto.actualizado`: refresca nombre, precio y si sigue activo (visible en la carta). */
export async function aplicarProductoActualizado(pool: Pool, evento: EventoProductoCreadoOActualizado): Promise<void> {
  await enTransaccion(pool, (client) =>
    consumeOnce(client, CONSUMIDOR, evento.id_evento, () =>
      upsertEspejo(client, {
        sedeId: evento.id_local,
        idProducto: evento.contenido.id_producto,
        nombre: evento.contenido.nombre,
        precio: evento.contenido.precio,
        activo: evento.contenido.activo,
      }),
    ),
  );
}

/** Aplica `producto.agotado`: el producto se queda sin stock (distinto de estar oculto). */
export async function aplicarProductoAgotado(pool: Pool, evento: EventoProductoAgotadoORepuesto): Promise<void> {
  await enTransaccion(pool, (client) =>
    consumeOnce(client, CONSUMIDOR, evento.id_evento, () =>
      client.query('UPDATE productos_espejo SET agotado = true, actualizado_en = now() WHERE sede_id = $1 AND id_producto = $2', [
        evento.id_local,
        evento.contenido.id_producto,
      ]),
    ),
  );
}

/** Aplica `producto.repuesto`: el producto vuelve a tener stock. */
export async function aplicarProductoRepuesto(pool: Pool, evento: EventoProductoAgotadoORepuesto): Promise<void> {
  await enTransaccion(pool, (client) =>
    consumeOnce(client, CONSUMIDOR, evento.id_evento, () =>
      client.query('UPDATE productos_espejo SET agotado = false, actualizado_en = now() WHERE sede_id = $1 AND id_producto = $2', [
        evento.id_local,
        evento.contenido.id_producto,
      ]),
    ),
  );
}

export interface ProductoEspejo {
  nombre: string;
  precio: number;
  /** Visible en la carta (no oculto). Un producto inactivo nunca se vende, ni siquiera forzado. */
  activo: boolean;
  /** Sin stock por ahora. Independiente de `activo`: un producto puede estar activo Y agotado. */
  agotado: boolean;
  /** `activo && !agotado` — lo que necesita `agregarItem` para su chequeo normal. */
  disponible: boolean;
}

/**
 * Lee el espejo local de un producto; `undefined` si Pedidos nunca recibió
 * su `producto.creado`. Acepta un `Pool` (el trabajador, rol myrest_worker,
 * sin contexto de sede) o el `client` de una transacción `withSede` ya
 * abierta (la aplicación, rol myrest_app: su política RLS si depende de
 * `app.sede_id`, así que debe ser el mismo `client`, no una conexión nueva
 * del pool).
 */
export async function obtenerProductoEspejo(
  pool: Pool | PoolClient,
  datos: { sedeId: string; idProducto: string },
): Promise<ProductoEspejo | undefined> {
  const { rows } = await pool.query<{ nombre: string; precio: number; activo: boolean; agotado: boolean }>(
    'SELECT nombre, precio, activo, agotado FROM productos_espejo WHERE sede_id = $1 AND id_producto = $2',
    [datos.sedeId, datos.idProducto],
  );
  const fila = rows[0];
  if (!fila) return undefined;
  return { ...fila, disponible: fila.activo && !fila.agotado };
}
