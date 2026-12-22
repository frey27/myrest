import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';

export interface DatosNuevaCategoria {
  sedeId: string;
  nombre: string;
  orden?: number;
}

export interface Categoria {
  id: string;
  nombre: string;
  orden: number;
}

/** Crea una categoría de la carta de una sede. */
export async function crearCategoria(pool: Pool, datos: DatosNuevaCategoria): Promise<{ id: string }> {
  const id = randomUUID();
  await withSede(pool, datos.sedeId, (client) =>
    client.query('INSERT INTO categorias (id, sede_id, nombre, orden) VALUES ($1, $2, $3, $4)', [
      id,
      datos.sedeId,
      datos.nombre,
      datos.orden ?? 0,
    ]),
  );
  return { id };
}

/** Edita el nombre y/o el orden de una categoría existente. */
export async function editarCategoria(
  pool: Pool,
  datos: { sedeId: string; id: string; nombre?: string; orden?: number },
): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query(
      'UPDATE categorias SET nombre = COALESCE($1, nombre), orden = COALESCE($2, orden) WHERE id = $3',
      [datos.nombre ?? null, datos.orden ?? null, datos.id],
    ),
  );
}

/** Desactiva una categoría; no se borra, solo deja de listarse como activa. */
export async function desactivarCategoria(pool: Pool, datos: { sedeId: string; id: string }): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query('UPDATE categorias SET activa = false WHERE id = $1', [datos.id]),
  );
}

/** Lista las categorías activas de una sede, en su orden de aparición. */
export async function listarCategorias(pool: Pool, sedeId: string): Promise<Categoria[]> {
  return withSede(pool, sedeId, async (client) => {
    const { rows } = await client.query<{ id: string; nombre: string; orden: number }>(
      'SELECT id, nombre, orden FROM categorias WHERE activa = true ORDER BY orden',
    );
    return rows;
  });
}
