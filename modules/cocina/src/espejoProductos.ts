import type { Pool, PoolClient } from 'pg';
import { consumeOnce } from '@myrest/idempotency';

const CONSUMIDOR = 'cocina.espejo-productos';

export interface ComponenteDeCombo {
  id_producto: string;
  cantidad: number;
}

export interface EventoProductoCreadoOActualizado {
  id_evento: string;
  id_local: string;
  contenido: { id_producto: string; nombre: string; id_categoria: string; es_combo?: boolean; componentes?: ComponenteDeCombo[] };
}

/** Mismo patrón que `espejoProductos` de Pedidos: una transacción propia, sin `withSede` (el trabajador no fija `app.sede_id`). */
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
  datos: { sedeId: string; idProducto: string; nombre: string; idCategoria: string; esCombo: boolean; componentes?: ComponenteDeCombo[] },
): Promise<void> {
  await client.query(
    `INSERT INTO productos_espejo_cocina (sede_id, id_producto, nombre, id_categoria, es_combo, componentes, actualizado_en)
     VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (sede_id, id_producto)
     DO UPDATE SET nombre = $3, id_categoria = $4, es_combo = $5, componentes = $6, actualizado_en = now()`,
    [
      datos.sedeId,
      datos.idProducto,
      datos.nombre,
      datos.idCategoria,
      datos.esCombo,
      datos.componentes ? JSON.stringify(datos.componentes) : null,
    ],
  );
}

/** Aplica `producto.creado`/`producto.actualizado`: refresca nombre, categoría y estructura del combo en el espejo de Cocina. */
export async function aplicarProductoCreadoOActualizado(pool: Pool, evento: EventoProductoCreadoOActualizado): Promise<void> {
  await enTransaccion(pool, (client) =>
    consumeOnce(client, CONSUMIDOR, evento.id_evento, () =>
      upsertEspejo(client, {
        sedeId: evento.id_local,
        idProducto: evento.contenido.id_producto,
        nombre: evento.contenido.nombre,
        idCategoria: evento.contenido.id_categoria,
        esCombo: evento.contenido.es_combo ?? false,
        componentes: evento.contenido.componentes,
      }),
    ),
  );
}

export interface ProductoEspejoCocina {
  nombre: string;
  idCategoria: string;
  esCombo: boolean;
  componentes: ComponenteDeCombo[];
}

/** El producto (o combo) tal como lo conoce Cocina, para dividirlo en ítems. */
export async function obtenerProductoEspejoCocina(
  pool: Pool | PoolClient,
  datos: { sedeId: string; idProducto: string },
): Promise<ProductoEspejoCocina | undefined> {
  const { rows } = await pool.query<{ nombre: string; id_categoria: string; es_combo: boolean; componentes: ComponenteDeCombo[] | null }>(
    'SELECT nombre, id_categoria, es_combo, componentes FROM productos_espejo_cocina WHERE sede_id = $1 AND id_producto = $2',
    [datos.sedeId, datos.idProducto],
  );
  const fila = rows[0];
  if (!fila) return undefined;
  return { nombre: fila.nombre, idCategoria: fila.id_categoria, esCombo: fila.es_combo, componentes: fila.componentes ?? [] };
}
