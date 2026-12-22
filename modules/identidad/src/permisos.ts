import type { Pool } from 'pg';
import { withSede } from '@myrest/db';

/**
 * El servidor niega la acción: cualquier módulo llama esto antes de
 * ejecutar una acción protegida, sin importar lo que la pantalla muestre
 * u oculte (ticket 14, criterio "aunque la pantalla no oculte el botón").
 */
export class SinPermisoError extends Error {
  constructor(public readonly permiso: string) {
    super(`sin permiso: ${permiso}`);
  }
}

/**
 * Lanza `SinPermisoError` si el usuario (o su rol) no tiene el permiso, o
 * si el usuario está desactivado (ticket 16: "no puede ejecutar ninguna
 * acción aunque conserve una sesión abierta" — esta es la verificación que
 * toda acción protegida hace en cada petición, así que basta con filtrar
 * aquí, sin un chequeo de "activo" aparte en cada módulo que llame esto).
 */
export async function verificarPermiso(pool: Pool, datos: { sedeId: string; idUsuario: string; permiso: string }): Promise<void> {
  const tienePermiso = await withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ permisos: string[] }>(
      'SELECT r.permisos FROM usuarios u JOIN roles r ON r.id = u.id_rol WHERE u.id = $1 AND u.activo = true',
      [datos.idUsuario],
    );
    return rows[0]?.permisos.includes(datos.permiso) ?? false;
  });

  if (!tienePermiso) throw new SinPermisoError(datos.permiso);
}
