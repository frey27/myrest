import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { rutaCocinaActualizada, contenidoRutaCocinaActualizada } from './eventos.js';
import { obtenerEstacionDefault } from './estaciones.js';

export type TipoLinea = 'principal' | 'acompanamiento';
export type Canal = 'salon' | 'llevar' | 'delivery';

export interface DatosNuevaRuta {
  sedeId: string;
  idUsuario: string;
  idEstacion: string;
  idProducto?: string;
  idCategoria?: string;
  tipoLinea?: TipoLinea;
  canal?: Canal;
}

interface Ruta {
  idEstacion: string;
  idProducto: string | null;
  idCategoria: string | null;
  tipoLinea: TipoLinea | null;
  canal: Canal | null;
}

/** Crea o actualiza una regla de ruteo; publica `ruta_cocina.actualizada`. */
export async function definirRuta(pool: Pool, datos: DatosNuevaRuta): Promise<{ id: string }> {
  const id = randomUUID();
  await withSede(pool, datos.sedeId, async (client) => {
    await client.query(
      `INSERT INTO rutas_cocina (id, sede_id, id_estacion, id_producto, id_categoria, tipo_linea, canal, activa)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true)`,
      [id, datos.sedeId, datos.idEstacion, datos.idProducto ?? null, datos.idCategoria ?? null, datos.tipoLinea ?? null, datos.canal ?? null],
    );

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: rutaCocinaActualizada.tipo,
      version: rutaCocinaActualizada.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: id,
      id_correlacion: randomUUID(),
      actor: datos.idUsuario,
      contenido: contenidoRutaCocinaActualizada.parse({
        id_estacion: datos.idEstacion,
        activa: true,
        id_producto: datos.idProducto,
        id_categoria: datos.idCategoria,
        tipo_linea: datos.tipoLinea,
        canal: datos.canal,
      }),
    });
  });
  return { id };
}

/** Desactiva una regla de ruteo; no borra, no altera ítems ya creados (esos ya tienen su estación grabada). */
export async function desactivarRuta(pool: Pool, datos: { sedeId: string; id: string; idUsuario: string }): Promise<void> {
  await withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{
      id_estacion: string;
      id_producto: string | null;
      id_categoria: string | null;
      tipo_linea: TipoLinea | null;
      canal: Canal | null;
    }>('UPDATE rutas_cocina SET activa = false WHERE id = $1 RETURNING id_estacion, id_producto, id_categoria, tipo_linea, canal', [datos.id]);
    const ruta = rows[0];
    if (!ruta) return;

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: rutaCocinaActualizada.tipo,
      version: rutaCocinaActualizada.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.id,
      id_correlacion: randomUUID(),
      actor: datos.idUsuario,
      contenido: contenidoRutaCocinaActualizada.parse({
        id_estacion: ruta.id_estacion,
        activa: false,
        id_producto: ruta.id_producto ?? undefined,
        id_categoria: ruta.id_categoria ?? undefined,
        tipo_linea: ruta.tipo_linea ?? undefined,
        canal: ruta.canal ?? undefined,
      }),
    });
  });
}

/** Lista las reglas activas de ruteo de una sede. */
export async function listarRutas(pool: Pool, sedeId: string): Promise<(Ruta & { id: string })[]> {
  return withSede(pool, sedeId, async (client) => {
    const { rows } = await client.query<{
      id: string;
      id_estacion: string;
      id_producto: string | null;
      id_categoria: string | null;
      tipo_linea: TipoLinea | null;
      canal: Canal | null;
    }>('SELECT id, id_estacion, id_producto, id_categoria, tipo_linea, canal FROM rutas_cocina WHERE activa = true');
    return rows.map((r) => ({
      id: r.id,
      idEstacion: r.id_estacion,
      idProducto: r.id_producto,
      idCategoria: r.id_categoria,
      tipoLinea: r.tipo_linea,
      canal: r.canal,
    }));
  });
}

/**
 * Resuelve la estación de una línea: entre las reglas activas que
 * coinciden (cada campo NULL de la regla aplica sin importar el valor de
 * la línea), gana la más específica — la que tiene menos campos en NULL.
 * Sin ninguna regla aplicable, usa la estación por defecto de la sede.
 */
export async function resolverEstacion(
  pool: Pool,
  datos: { sedeId: string; idProducto: string; idCategoria: string; tipoLinea: TipoLinea; canal: Canal },
): Promise<string | undefined> {
  const rutas = await listarRutas(pool, datos.sedeId);
  const coincidencias = rutas.filter(
    (r) =>
      (r.idProducto === null || r.idProducto === datos.idProducto) &&
      (r.idCategoria === null || r.idCategoria === datos.idCategoria) &&
      (r.tipoLinea === null || r.tipoLinea === datos.tipoLinea) &&
      (r.canal === null || r.canal === datos.canal),
  );
  if (coincidencias.length === 0) {
    const estacionDefault = await obtenerEstacionDefault(pool, datos.sedeId);
    return estacionDefault?.id;
  }

  function especificidad(r: Ruta): number {
    return (r.idProducto !== null ? 1 : 0) + (r.idCategoria !== null ? 1 : 0) + (r.tipoLinea !== null ? 1 : 0) + (r.canal !== null ? 1 : 0);
  }

  const masEspecifica = coincidencias.reduce((mejor, actual) => (especificidad(actual) > especificidad(mejor) ? actual : mejor));
  return masEspecifica.idEstacion;
}
