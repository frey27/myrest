import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { crearCategoria, listarCategorias } from './categorias.js';
import { crearProducto } from './productos.js';

export interface FilaValida {
  fila: number;
  estado: 'lista';
  categoria: string;
  producto: string;
  /** Céntimos. */
  precio: number;
}

export interface FilaConError {
  fila: number;
  estado: 'error';
  error: string;
  categoria?: string;
  producto?: string;
}

export type FilaCsv = FilaValida | FilaConError;

/** Una o más filas del CSV no se pueden importar; ninguna fila se cargó. */
export class ImportacionCsvInvalidaError extends Error {
  constructor(public readonly filas: FilaConError[]) {
    super(filas.map((f) => `fila ${f.fila}: ${f.error}`).join('; '));
  }
}

/**
 * Valida el CSV sin tocar la base de datos: una fila por línea de datos
 * (la primera línea es el encabezado, fila 1), columnas `categoria;
 * producto; precio` separadas por `;` — precio en soles, con coma o punto
 * decimal (igual que `docs/carta-las-nieves.md`; `;` como separador de
 * columna, no `,`, porque la coma ya la usa el precio como decimal —
 * mismo criterio que Excel en configuración regional de Perú/España).
 * Cada fila queda `'lista'` o `'error'`, para mostrarse en la vista
 * previa antes de confirmar.
 */
export function previsualizarImportacionCsv(contenidoCsv: string): FilaCsv[] {
  const lineas = contenidoCsv.split(/\r?\n/).filter((linea) => linea.trim().length > 0);
  const filasDeDatos = lineas.slice(1);

  return filasDeDatos.map((linea, indice) => {
    const fila = indice + 2; // la fila 1 es el encabezado
    const [categoria, producto, precioTexto] = linea.split(';').map((columna) => columna.trim());

    if (!categoria) return { fila, estado: 'error', error: 'falta la categoría' };
    if (!producto) return { fila, estado: 'error', error: 'falta el nombre del producto', categoria };

    const precioSoles = Number((precioTexto ?? '').replace(',', '.'));
    if (!precioTexto || Number.isNaN(precioSoles) || precioSoles <= 0) {
      return { fila, estado: 'error', error: 'el precio no es un número válido mayor a cero', categoria, producto };
    }

    return { fila, estado: 'lista', categoria, producto, precio: Math.round(precioSoles * 100) };
  });
}

async function productoExiste(pool: Pool, datos: { sedeId: string; idCategoria: string; nombre: string }): Promise<boolean> {
  return withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query('SELECT 1 FROM productos WHERE id_categoria = $1 AND nombre = $2', [
      datos.idCategoria,
      datos.nombre,
    ]);
    return rows.length > 0;
  });
}

/**
 * Valida el CSV completo primero (si alguna fila tiene error, no se crea
 * nada) y recién entonces crea las categorías y productos nuevos. Repetir
 * la misma importación no duplica: una categoría o producto ya existente
 * con el mismo nombre se deja tal cual.
 */
export async function confirmarImportacionCsv(
  pool: Pool,
  datos: { sedeId: string; idUsuario: string; contenidoCsv: string },
): Promise<{ categoriasCreadas: number; productosCreados: number }> {
  const filas = previsualizarImportacionCsv(datos.contenidoCsv);
  const invalidas = filas.filter((fila): fila is FilaConError => fila.estado === 'error');
  if (invalidas.length > 0) {
    throw new ImportacionCsvInvalidaError(invalidas);
  }
  const validas = filas.filter((fila): fila is FilaValida => fila.estado === 'lista');

  const idPorNombreCategoria = new Map((await listarCategorias(pool, datos.sedeId)).map((c) => [c.nombre, c.id]));
  let categoriasCreadas = 0;
  let productosCreados = 0;

  for (const fila of validas) {
    let idCategoria = idPorNombreCategoria.get(fila.categoria);
    if (!idCategoria) {
      const creada = await crearCategoria(pool, { sedeId: datos.sedeId, nombre: fila.categoria });
      idCategoria = creada.id;
      idPorNombreCategoria.set(fila.categoria, idCategoria);
      categoriasCreadas += 1;
    }

    if (await productoExiste(pool, { sedeId: datos.sedeId, idCategoria, nombre: fila.producto })) continue;

    await crearProducto(pool, { sedeId: datos.sedeId, idUsuario: datos.idUsuario, nombre: fila.producto, precio: fila.precio, idCategoria });
    productosCreados += 1;
  }

  return { categoriasCreadas, productosCreados };
}
