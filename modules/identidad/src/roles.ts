import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { rolActualizado } from './eventos.js';

async function publicarRolActualizado(pool: Pool, sedeId: string, idRol: string, nombre: string, permisos: string[]): Promise<void> {
  await withSede(pool, sedeId, (client) =>
    appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: sedeId,
      tipo: rolActualizado.tipo,
      version: rolActualizado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: idRol,
      id_correlacion: randomUUID(),
      actor: 'sistema-roles',
      contenido: { id_rol: idRol, nombre, permisos },
    }),
  );
}

export interface DatosNuevoRol {
  sedeId: string;
  nombre: string;
  permisos: string[];
}

/** Crea un rol con su lista de permisos y publica `rol.actualizado`. */
export async function crearRol(pool: Pool, datos: DatosNuevoRol): Promise<{ id: string }> {
  const id = randomUUID();
  await withSede(pool, datos.sedeId, (client) =>
    client.query('INSERT INTO roles (id, sede_id, nombre, permisos) VALUES ($1, $2, $3, $4)', [
      id,
      datos.sedeId,
      datos.nombre,
      datos.permisos,
    ]),
  );
  await publicarRolActualizado(pool, datos.sedeId, id, datos.nombre, datos.permisos);
  return { id };
}

/** Reemplaza los permisos de un rol existente y publica `rol.actualizado`. */
export async function actualizarPermisosDeRol(pool: Pool, datos: { sedeId: string; idRol: string; permisos: string[] }): Promise<void> {
  const { nombre } = await withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ nombre: string }>('UPDATE roles SET permisos = $1 WHERE id = $2 RETURNING nombre', [
      datos.permisos,
      datos.idRol,
    ]);
    if (rows.length === 0) throw new Error(`rol no encontrado: ${datos.idRol}`);
    return rows[0]!;
  });
  await publicarRolActualizado(pool, datos.sedeId, datos.idRol, nombre, datos.permisos);
}

/** Asigna un rol a un usuario (sin esto, el usuario no tiene ningún permiso). */
export async function asignarRol(pool: Pool, datos: { sedeId: string; idUsuario: string; idRol: string }): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query('UPDATE usuarios SET id_rol = $1 WHERE id = $2', [datos.idRol, datos.idUsuario]),
  );
}
