import type { Pool } from 'pg';
import { withSede } from '@myrest/db';

export interface DatosModulo {
  sedeId: string;
  modulo: string;
}

export interface DatosEstablecerModulo extends DatosModulo {
  activo: boolean;
}

/** Enciende o apaga un módulo para una sede, sin afectar a ninguna otra (RLS). */
export async function establecerModuloActivo(pool: Pool, datos: DatosEstablecerModulo): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query(
      `INSERT INTO modulos_activos (sede_id, modulo, activo) VALUES ($1, $2, $3)
       ON CONFLICT (sede_id, modulo) DO UPDATE SET activo = $3, actualizado_en = now()`,
      [datos.sedeId, datos.modulo, datos.activo],
    ),
  );
}

/**
 * Sin fila para `modulo`, se considera activo: el piloto arranca con todos
 * los módulos de su plan activos, y apagar uno es la excepción explícita
 * (regla 6 de la sección 3: un módulo apagado rechaza sus operaciones).
 */
export async function moduloActivo(pool: Pool, datos: DatosModulo): Promise<boolean> {
  const { rows } = await withSede(pool, datos.sedeId, (client) =>
    client.query<{ activo: boolean }>('SELECT activo FROM modulos_activos WHERE sede_id = $1 AND modulo = $2', [
      datos.sedeId,
      datos.modulo,
    ]),
  );
  return rows[0]?.activo ?? true;
}
