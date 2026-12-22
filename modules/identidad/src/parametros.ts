import type { Pool } from 'pg';
import { withSede } from '@myrest/db';

export class ParametroInvalidoError extends Error {}

export interface DatosParametro {
  sedeId: string;
  clave: string;
  valor: unknown;
}

/** Guarda (o reemplaza) el valor de un parámetro de una sede. Nunca afecta a otra sede (RLS). */
export async function establecerParametro(pool: Pool, datos: DatosParametro): Promise<void> {
  if (esClaveIdentidad(datos.clave)) validarValorIdentidad(datos.clave, datos.valor);
  await withSede(pool, datos.sedeId, (client) =>
    client.query(
      `INSERT INTO parametros (sede_id, clave, valor) VALUES ($1, $2, $3::jsonb)
       ON CONFLICT (sede_id, clave) DO UPDATE SET valor = $3::jsonb, actualizado_en = now()`,
      [datos.sedeId, datos.clave, JSON.stringify(datos.valor)],
    ),
  );
}

/** Lee el valor configurado de un parámetro, o `undefined` si la sede no lo configuró. */
export async function obtenerParametro<T = unknown>(pool: Pool, datos: { sedeId: string; clave: string }): Promise<T | undefined> {
  const { rows } = await withSede(pool, datos.sedeId, (client) =>
    client.query<{ valor: T }>('SELECT valor FROM parametros WHERE sede_id = $1 AND clave = $2', [datos.sedeId, datos.clave]),
  );
  return rows[0]?.valor;
}

/**
 * Valores "por defecto" de la tabla de parámetros del MVP
 * (docs/referencia/03-mvp-modulos-y-reglas.md, sección 13) que Identidad ya
 * usa. Vive solo aquí — ningún módulo de negocio repite estos números como
 * constante propia (criterio de aceptación del ticket 18): siempre llaman a
 * `obtenerParametroIdentidad`, que aplica el valor de la sede si existe y
 * cae a este por defecto documentado si no.
 */
export const PARAMETROS_IDENTIDAD_POR_DEFECTO = {
  intentos_pin: 5,
  largo_pin: 4,
} as const;

export type ClaveParametroIdentidad = keyof typeof PARAMETROS_IDENTIDAD_POR_DEFECTO;

function esClaveIdentidad(clave: string): clave is ClaveParametroIdentidad {
  return clave in PARAMETROS_IDENTIDAD_POR_DEFECTO;
}

/**
 * Rangos de cordura para los parámetros de seguridad del PIN: sin esto,
 * nada impide guardar un `intentos_pin` absurdamente alto (desactiva el
 * bloqueo por fuerza bruta en la práctica — "fail-open") o un `largo_pin`
 * de 1 dígito (trivial de adivinar). Hallazgo de la revisión de seguridad
 * automática.
 */
const RANGOS_IDENTIDAD: Record<ClaveParametroIdentidad, { min: number; max: number }> = {
  intentos_pin: { min: 1, max: 10 },
  largo_pin: { min: 4, max: 12 },
};

function validarValorIdentidad(clave: ClaveParametroIdentidad, valor: unknown): void {
  const { min, max } = RANGOS_IDENTIDAD[clave];
  if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < min || valor > max) {
    throw new ParametroInvalidoError();
  }
}

export async function obtenerParametroIdentidad(pool: Pool, sedeId: string, clave: ClaveParametroIdentidad): Promise<number> {
  const valor = await obtenerParametro<unknown>(pool, { sedeId, clave });
  if (valor === undefined) return PARAMETROS_IDENTIDAD_POR_DEFECTO[clave];
  try {
    validarValorIdentidad(clave, valor);
    return valor as number;
  } catch {
    // Defensa en profundidad: si por algún motivo quedó guardado un valor
    // inválido (p. ej. escrito antes de que existiera esta validación), no
    // se usa para decidir seguridad — se cae al valor por defecto, nunca a
    // uno potencialmente inseguro.
    return PARAMETROS_IDENTIDAD_POR_DEFECTO[clave];
  }
}
