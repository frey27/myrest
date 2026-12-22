import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { rolActualizado } from './eventos.js';

async function publicarRolActualizado(client: PoolClient, sedeId: string, idRol: string, nombre: string, permisos: string[]): Promise<void> {
  await appendToOutbox(client, {
    id_evento: randomUUID(),
    id_local: sedeId,
    tipo: rolActualizado.tipo,
    version: rolActualizado.version,
    ocurrido_en: new Date().toISOString(),
    id_entidad: idRol,
    id_correlacion: randomUUID(),
    actor: 'sistema-roles',
    contenido: { id_rol: idRol, nombre, permisos },
  });
}

export interface DatosNuevoRol {
  sedeId: string;
  nombre: string;
  permisos: string[];
}

/**
 * Crea un rol con su lista de permisos y publica `rol.actualizado` en la
 * misma transacción (si la publicación del evento fallara, el rol tampoco
 * debe quedar creado — mismo patrón que `altaSede.ts`, ticket 13).
 */
export async function crearRol(pool: Pool, datos: DatosNuevoRol): Promise<{ id: string }> {
  const id = randomUUID();
  await withSede(pool, datos.sedeId, async (client) => {
    await client.query('INSERT INTO roles (id, sede_id, nombre, permisos) VALUES ($1, $2, $3, $4)', [
      id,
      datos.sedeId,
      datos.nombre,
      datos.permisos,
    ]);
    await publicarRolActualizado(client, datos.sedeId, id, datos.nombre, datos.permisos);
  });
  return { id };
}

/** Reemplaza los permisos de un rol existente y publica `rol.actualizado` en la misma transacción. */
export async function actualizarPermisosDeRol(pool: Pool, datos: { sedeId: string; idRol: string; permisos: string[] }): Promise<void> {
  await withSede(pool, datos.sedeId, async (client) => {
    const { rows } = await client.query<{ nombre: string }>('UPDATE roles SET permisos = $1 WHERE id = $2 RETURNING nombre', [
      datos.permisos,
      datos.idRol,
    ]);
    if (rows.length === 0) throw new Error(`rol no encontrado: ${datos.idRol}`);
    await publicarRolActualizado(client, datos.sedeId, datos.idRol, rows[0]!.nombre, datos.permisos);
  });
}

/**
 * Asigna un rol a un usuario (sin esto, el usuario no tiene ningún permiso).
 * La llave foránea compuesta de `usuarios.id_rol` (migración 0002) exige que
 * el rol sea de la misma sede; un `idRol` de otra sede falla aquí, no se
 * cuela en silencio.
 */
export async function asignarRol(pool: Pool, datos: { sedeId: string; idUsuario: string; idRol: string }): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query('UPDATE usuarios SET id_rol = $1 WHERE id = $2', [datos.idRol, datos.idUsuario]),
  );
}
