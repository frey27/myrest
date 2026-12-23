import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { productoCreado, contenidoProductoCreado, productoActualizado, contenidoProductoActualizado } from './eventos.js';

export class ProductoInvalidoError extends Error {}

export type EstadoProducto = 'activo' | 'oculto' | 'agotado';

export type TipoDescuento = 'porcentaje' | 'monto';

export interface Descuento {
  tipo: TipoDescuento;
  valor: number;
}

export interface DatosNuevaVariante {
  nombre: string;
  ajustePrecio?: number;
}

export interface DatosNuevoExtra {
  nombre: string;
  precio: number;
}

export interface DatosNuevoComponente {
  productoId: string;
  cantidad?: number;
}

export interface DatosNuevoProducto {
  sedeId: string;
  idUsuario: string;
  nombre: string;
  descripcionCorta?: string;
  precio: number;
  idCategoria: string;
  estacion?: string;
  afectaIgv?: boolean;
  enOferta?: boolean;
  descuento?: Descuento;
  esCombo?: boolean;
  variantes?: DatosNuevaVariante[];
  extras?: DatosNuevoExtra[];
  acompanamientoIds?: string[];
  componentes?: DatosNuevoComponente[];
}

export interface ProductoDetalle {
  id: string;
  codigo: number;
  nombre: string;
  descripcionCorta?: string;
  precio: number;
  idCategoria: string;
  estado: EstadoProducto;
  estacion?: string;
  afectaIgv: boolean;
  enOferta: boolean;
  descuento?: Descuento;
  esCombo: boolean;
  horaReposicion?: string;
  variantes: { id: string; nombre: string; ajustePrecio: number }[];
  extras: { id: string; nombre: string; precio: number }[];
  acompanamientoIds: string[];
  componentes: { productoId: string; cantidad: number; estacion?: string }[];
}

function validarOferta(enOferta: boolean | undefined, descuento: Descuento | undefined): void {
  if (!enOferta) return;
  if (!descuento || descuento.valor <= 0) {
    throw new ProductoInvalidoError('un producto en oferta exige un descuento (porcentaje o monto) mayor a cero');
  }
  if (descuento.tipo === 'porcentaje' && descuento.valor > 100) {
    throw new ProductoInvalidoError('el descuento por porcentaje no puede superar 100');
  }
}

/**
 * Las referencias entre tablas de Carta usan claves foráneas compuestas con
 * sede_id (ver migración 0001): referenciar una categoría o un producto de
 * otra sede viola esa FK. Postgres la reporta con el código SQLSTATE
 * 23503; se traduce a un error propio para no filtrar el error crudo del
 * driver a quien llama.
 */
function esViolacionDeClaveForanea(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23503';
}

function esViolacionDeCheck(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23514';
}

/** Siguiente código de producto de la sede: atómico, sin condición de carrera. */
async function siguienteCodigo(client: PoolClient, sedeId: string): Promise<number> {
  const { rows } = await client.query<{ codigo: number }>(
    `INSERT INTO producto_contadores (sede_id, siguiente_codigo) VALUES ($1, 2)
     ON CONFLICT (sede_id) DO UPDATE SET siguiente_codigo = producto_contadores.siguiente_codigo + 1
     RETURNING siguiente_codigo - 1 AS codigo`,
    [sedeId],
  );
  return rows[0]!.codigo;
}

/** Crea un producto de la carta y publica `producto.creado`. */
export async function crearProducto(pool: Pool, datos: DatosNuevoProducto): Promise<{ id: string; codigo: number }> {
  validarOferta(datos.enOferta, datos.descuento);

  const id = randomUUID();
  const afectaIgv = datos.afectaIgv ?? true;
  const enOferta = datos.enOferta ?? false;

  let codigo: number;
  try {
    codigo = await withSede(pool, datos.sedeId, async (client) => {
      const codigo = await siguienteCodigo(client, datos.sedeId);

      await client.query(
        `INSERT INTO productos
           (id, sede_id, codigo, nombre, descripcion_corta, precio, id_categoria, estacion, afecta_igv, en_oferta, descuento_tipo, descuento_valor, es_combo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          id,
          datos.sedeId,
          codigo,
          datos.nombre,
          datos.descripcionCorta ?? null,
          datos.precio,
          datos.idCategoria,
          datos.estacion ?? null,
          afectaIgv,
          enOferta,
          datos.descuento?.tipo ?? null,
          datos.descuento?.valor ?? null,
          datos.esCombo ?? false,
        ],
      );

      for (const variante of datos.variantes ?? []) {
        await client.query(
          'INSERT INTO producto_variantes (id, sede_id, producto_id, nombre, ajuste_precio) VALUES ($1, $2, $3, $4, $5)',
          [randomUUID(), datos.sedeId, id, variante.nombre, variante.ajustePrecio ?? 0],
        );
      }

      for (const extra of datos.extras ?? []) {
        await client.query(
          'INSERT INTO producto_extras (id, sede_id, producto_id, nombre, precio) VALUES ($1, $2, $3, $4, $5)',
          [randomUUID(), datos.sedeId, id, extra.nombre, extra.precio],
        );
      }

      for (const acompanamientoId of datos.acompanamientoIds ?? []) {
        await client.query(
          'INSERT INTO producto_acompanamientos (sede_id, producto_id, acompanamiento_id) VALUES ($1, $2, $3)',
          [datos.sedeId, id, acompanamientoId],
        );
      }

      for (const componente of datos.componentes ?? []) {
        await client.query(
          'INSERT INTO combo_componentes (sede_id, combo_id, componente_id, cantidad) VALUES ($1, $2, $3, $4)',
          [datos.sedeId, id, componente.productoId, componente.cantidad ?? 1],
        );
      }

      await appendToOutbox(client, {
        id_evento: randomUUID(),
        id_local: datos.sedeId,
        tipo: productoCreado.tipo,
        version: productoCreado.version,
        ocurrido_en: new Date().toISOString(),
        id_entidad: id,
        id_correlacion: randomUUID(),
        actor: datos.idUsuario,
        contenido: contenidoProductoCreado.parse({
          id_producto: id,
          nombre: datos.nombre,
          id_categoria: datos.idCategoria,
          precio: datos.precio,
          afecta_igv: afectaIgv,
          activo: true,
          es_combo: datos.esCombo ?? false,
          componentes: datos.componentes?.map((c) => ({ id_producto: c.productoId, cantidad: c.cantidad ?? 1 })),
        }),
      });

      return codigo;
    });
  } catch (error) {
    if (esViolacionDeClaveForanea(error)) {
      throw new ProductoInvalidoError('la categoría, el acompañamiento o el componente no existe en esta sede');
    }
    if (esViolacionDeCheck(error)) {
      throw new ProductoInvalidoError('el precio debe ser mayor o igual a cero');
    }
    throw error;
  }

  return { id, codigo };
}

/** Edita un producto existente; publica `producto.actualizado` con el precio anterior si cambió. */
export async function actualizarProducto(
  pool: Pool,
  datos: {
    sedeId: string;
    idUsuario: string;
    id: string;
    nombre?: string;
    precio?: number;
    idCategoria?: string;
    afectaIgv?: boolean;
    estado?: 'activo' | 'oculto';
    enOferta?: boolean;
    descuento?: Descuento;
  },
): Promise<void> {
  if (datos.enOferta !== undefined) validarOferta(datos.enOferta, datos.descuento);

  try {
    await withSede(pool, datos.sedeId, async (client) => {
      // FOR UPDATE: sin esto, dos ediciones concurrentes del mismo producto
      // podrían leer ambas el estado anterior a la otra y perder una de las
      // dos al escribir (lost update) — serializa las ediciones por fila.
      const { rows } = await client.query<{
        nombre: string;
        precio: number;
        id_categoria: string;
        afecta_igv: boolean;
        estado: EstadoProducto;
        es_combo: boolean;
      }>('SELECT nombre, precio, id_categoria, afecta_igv, estado, es_combo FROM productos WHERE id = $1 FOR UPDATE', [datos.id]);
      const actual = rows[0];
      if (!actual) return; // no existe en esta sede: nada que actualizar ni publicar

      // Reactivar un producto agotado es responsabilidad de reponerProducto
      // (ticket 20): esa función limpia hora_reposicion y publica
      // producto.repuesto. Permitirlo aquí también dejaría reactivaciones
      // silenciosas, sin ese evento y sin limpiar la hora programada.
      if (datos.estado === 'activo' && actual.estado === 'agotado') {
        throw new ProductoInvalidoError('un producto agotado se reactiva con reponerProducto, no editándolo');
      }

      const nombre = datos.nombre ?? actual.nombre;
      const precio = datos.precio ?? actual.precio;
      const idCategoria = datos.idCategoria ?? actual.id_categoria;
      const afectaIgv = datos.afectaIgv ?? actual.afecta_igv;
      const estado = datos.estado ?? actual.estado;

      await client.query(
        `UPDATE productos
         SET nombre = $1, precio = $2, id_categoria = $3, afecta_igv = $4, estado = $5,
             en_oferta = COALESCE($6, en_oferta),
             descuento_tipo = CASE WHEN $6 IS NULL THEN descuento_tipo ELSE $7 END,
             descuento_valor = CASE WHEN $6 IS NULL THEN descuento_valor ELSE $8 END
         WHERE id = $9`,
        [
          nombre,
          precio,
          idCategoria,
          afectaIgv,
          estado,
          datos.enOferta ?? null,
          datos.descuento?.tipo ?? null,
          datos.descuento?.valor ?? null,
          datos.id,
        ],
      );

      const contenido: Record<string, unknown> = {
        id_producto: datos.id,
        nombre,
        id_categoria: idCategoria,
        precio,
        afecta_igv: afectaIgv,
        activo: estado === 'activo',
        es_combo: actual.es_combo,
      };
      if (datos.precio !== undefined && datos.precio !== actual.precio) {
        contenido.precio_anterior = actual.precio;
      }
      if (datos.afectaIgv !== undefined && datos.afectaIgv !== actual.afecta_igv) {
        contenido.afecta_igv_anterior = actual.afecta_igv;
      }
      if (actual.es_combo) {
        const { rows: componentes } = await client.query<{ componente_id: string; cantidad: number }>(
          'SELECT componente_id, cantidad FROM combo_componentes WHERE combo_id = $1',
          [datos.id],
        );
        contenido.componentes = componentes.map((c) => ({ id_producto: c.componente_id, cantidad: c.cantidad }));
      }

      await appendToOutbox(client, {
        id_evento: randomUUID(),
        id_local: datos.sedeId,
        tipo: productoActualizado.tipo,
        version: productoActualizado.version,
        ocurrido_en: new Date().toISOString(),
        id_entidad: datos.id,
        id_correlacion: randomUUID(),
        actor: datos.idUsuario,
        contenido: contenidoProductoActualizado.parse(contenido),
      });
    });
  } catch (error) {
    if (esViolacionDeClaveForanea(error)) {
      throw new ProductoInvalidoError('la categoría no existe en esta sede');
    }
    if (esViolacionDeCheck(error)) {
      throw new ProductoInvalidoError('el precio debe ser mayor o igual a cero');
    }
    throw error;
  }
}

/** Lee el detalle completo de un producto de la sede, o `undefined` si no existe en ella. */
export interface ProductoResumen {
  id: string;
  codigo: number;
  nombre: string;
  precio: number;
  idCategoria: string;
  estado: EstadoProducto;
}

/** Lista para pantallas (editor de carta, toma de pedidos): sin variantes/extras/componentes, solo lo que una lista necesita. */
export async function listarProductos(pool: Pool, datos: { sedeId: string; buscar?: string }): Promise<ProductoResumen[]> {
  return withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{
      id: string;
      codigo: number;
      nombre: string;
      precio: number;
      id_categoria: string;
      estado: EstadoProducto;
    }>(
      datos.buscar
        ? 'SELECT id, codigo, nombre, precio, id_categoria, estado FROM productos WHERE nombre ILIKE $1 ORDER BY nombre'
        : 'SELECT id, codigo, nombre, precio, id_categoria, estado FROM productos ORDER BY nombre',
      datos.buscar ? [`%${datos.buscar}%`] : [],
    );
    return rows.map((r) => ({ id: r.id, codigo: r.codigo, nombre: r.nombre, precio: r.precio, idCategoria: r.id_categoria, estado: r.estado }));
  });
}

export async function obtenerProducto(pool: Pool, datos: { sedeId: string; id: string }): Promise<ProductoDetalle | undefined> {
  return withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{
      id: string;
      codigo: number;
      nombre: string;
      descripcion_corta: string | null;
      precio: number;
      id_categoria: string;
      estado: EstadoProducto;
      estacion: string | null;
      afecta_igv: boolean;
      en_oferta: boolean;
      descuento_tipo: TipoDescuento | null;
      descuento_valor: number | null;
      es_combo: boolean;
      hora_reposicion: Date | null;
    }>('SELECT * FROM productos WHERE id = $1', [datos.id]);
    const producto = rows[0];
    if (!producto) return undefined;

    const { rows: variantes } = await client.query<{ id: string; nombre: string; ajuste_precio: number }>(
      'SELECT id, nombre, ajuste_precio FROM producto_variantes WHERE producto_id = $1',
      [datos.id],
    );
    const { rows: extras } = await client.query<{ id: string; nombre: string; precio: number }>(
      'SELECT id, nombre, precio FROM producto_extras WHERE producto_id = $1',
      [datos.id],
    );
    const { rows: acompanamientos } = await client.query<{ acompanamiento_id: string }>(
      'SELECT acompanamiento_id FROM producto_acompanamientos WHERE producto_id = $1',
      [datos.id],
    );
    const { rows: componentes } = await client.query<{ componente_id: string; cantidad: number; estacion: string | null }>(
      `SELECT cc.componente_id, cc.cantidad, p.estacion
       FROM combo_componentes cc JOIN productos p ON p.id = cc.componente_id
       WHERE cc.combo_id = $1`,
      [datos.id],
    );

    return {
      id: producto.id,
      codigo: producto.codigo,
      nombre: producto.nombre,
      descripcionCorta: producto.descripcion_corta ?? undefined,
      precio: producto.precio,
      idCategoria: producto.id_categoria,
      estado: producto.estado,
      estacion: producto.estacion ?? undefined,
      afectaIgv: producto.afecta_igv,
      enOferta: producto.en_oferta,
      descuento: producto.descuento_tipo ? { tipo: producto.descuento_tipo, valor: producto.descuento_valor! } : undefined,
      esCombo: producto.es_combo,
      horaReposicion: producto.hora_reposicion ? producto.hora_reposicion.toISOString() : undefined,
      variantes: variantes.map((v) => ({ id: v.id, nombre: v.nombre, ajustePrecio: v.ajuste_precio })),
      extras: extras.map((e) => ({ id: e.id, nombre: e.nombre, precio: e.precio })),
      acompanamientoIds: acompanamientos.map((a) => a.acompanamiento_id),
      componentes: componentes.map((c) => ({
        productoId: c.componente_id,
        cantidad: c.cantidad,
        estacion: c.estacion ?? undefined,
      })),
    };
  });
}
