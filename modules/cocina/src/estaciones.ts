import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';

export interface DatosNuevaEstacion {
  sedeId: string;
  nombre: string;
  orden?: number;
  esDespacho?: boolean;
  esProductiva?: boolean;
  esDefault?: boolean;
  umbralAmarilloSegundos?: number;
  umbralRojoSegundos?: number;
}

export interface Estacion {
  id: string;
  nombre: string;
  orden: number;
  esDespacho: boolean;
  esProductiva: boolean;
  esDefault: boolean;
  umbralAmarilloSegundos: number;
  umbralRojoSegundos: number;
}

/** Crea una estación de cocina de una sede (horno, cocina, despacho, ...). */
export async function crearEstacion(pool: Pool, datos: DatosNuevaEstacion): Promise<{ id: string }> {
  const id = randomUUID();
  await withSede(pool, datos.sedeId, (client) =>
    client.query(
      `INSERT INTO estaciones
         (id, sede_id, nombre, orden, es_despacho, es_productiva, es_default, umbral_amarillo_segundos, umbral_rojo_segundos)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        id,
        datos.sedeId,
        datos.nombre,
        datos.orden ?? 0,
        datos.esDespacho ?? false,
        datos.esProductiva ?? true,
        datos.esDefault ?? false,
        datos.umbralAmarilloSegundos ?? 300,
        datos.umbralRojoSegundos ?? 600,
      ],
    ),
  );
  return { id };
}

/** Edita una estación existente; cualquier campo ausente queda sin cambios. */
export async function editarEstacion(
  pool: Pool,
  datos: Partial<Omit<DatosNuevaEstacion, 'sedeId'>> & { sedeId: string; id: string },
): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query(
      `UPDATE estaciones SET
         nombre = COALESCE($1, nombre),
         orden = COALESCE($2, orden),
         es_despacho = COALESCE($3, es_despacho),
         es_productiva = COALESCE($4, es_productiva),
         es_default = COALESCE($5, es_default),
         umbral_amarillo_segundos = COALESCE($6, umbral_amarillo_segundos),
         umbral_rojo_segundos = COALESCE($7, umbral_rojo_segundos)
       WHERE id = $8`,
      [
        datos.nombre ?? null,
        datos.orden ?? null,
        datos.esDespacho ?? null,
        datos.esProductiva ?? null,
        datos.esDefault ?? null,
        datos.umbralAmarilloSegundos ?? null,
        datos.umbralRojoSegundos ?? null,
        datos.id,
      ],
    ),
  );
}

/** Lista las estaciones de una sede, en su orden de aparición. */
export async function listarEstaciones(pool: Pool, sedeId: string): Promise<Estacion[]> {
  return withSede(pool, sedeId, async (client) => {
    const { rows } = await client.query<{
      id: string;
      nombre: string;
      orden: number;
      es_despacho: boolean;
      es_productiva: boolean;
      es_default: boolean;
      umbral_amarillo_segundos: number;
      umbral_rojo_segundos: number;
    }>(
      `SELECT id, nombre, orden, es_despacho, es_productiva, es_default, umbral_amarillo_segundos, umbral_rojo_segundos
       FROM estaciones ORDER BY orden`,
    );
    return rows.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      orden: r.orden,
      esDespacho: r.es_despacho,
      esProductiva: r.es_productiva,
      esDefault: r.es_default,
      umbralAmarilloSegundos: r.umbral_amarillo_segundos,
      umbralRojoSegundos: r.umbral_rojo_segundos,
    }));
  });
}

/** La estación por defecto de una sede, para una línea sin ninguna regla aplicable. */
export async function obtenerEstacionDefault(pool: Pool, sedeId: string): Promise<Estacion | undefined> {
  const estaciones = await listarEstaciones(pool, sedeId);
  return estaciones.find((e) => e.esDefault);
}
