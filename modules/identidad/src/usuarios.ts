import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { usuarioCreado, usuarioDesactivado } from './eventos.js';

export interface DatosNuevoUsuario {
  sedeId: string;
  alias: string;
  idProveedorIdentidad: string;
  idRol?: string;
}

/** Crea un usuario y publica `usuario.creado` en la misma transacción. */
export async function crearUsuario(pool: Pool, datos: DatosNuevoUsuario): Promise<{ id: string }> {
  const id = randomUUID();
  await withSede(pool, datos.sedeId, async (client) => {
    await client.query(
      'INSERT INTO usuarios (id, sede_id, alias, id_proveedor_identidad, id_rol) VALUES ($1, $2, $3, $4, $5)',
      [id, datos.sedeId, datos.alias, datos.idProveedorIdentidad, datos.idRol ?? null],
    );
    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: usuarioCreado.tipo,
      version: usuarioCreado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: id,
      id_correlacion: randomUUID(),
      actor: 'sistema-usuarios',
      contenido: { id_usuario: id, alias: datos.alias, id_rol: datos.idRol ?? null, activo: true },
    });
  });
  return { id };
}

/** Usuarios activos de la sede, para la pantalla "quién soy" (sin login real todavía). */
export async function listarUsuariosActivos(pool: Pool, sedeId: string): Promise<{ id: string; alias: string }[]> {
  const { rows } = await withSede(pool, sedeId, (client) =>
    client.query<{ id: string; alias: string }>('SELECT id, alias FROM usuarios WHERE activo = true ORDER BY alias'),
  );
  return rows;
}

/**
 * Desactiva un usuario (nunca se borra, regla 7 de la sección 3) y publica
 * `usuario.desactivado` en la misma transacción. No cierra por sí sola
 * ninguna sesión en vivo — eso lo hace Tiempo real al recibir el evento
 * (ticket 15/16): esta función solo deja el estado y el evento correctos.
 */
export async function desactivarUsuario(pool: Pool, datos: { sedeId: string; idUsuario: string; motivo?: string }): Promise<void> {
  await withSede(pool, datos.sedeId, async (client) => {
    const { rowCount } = await client.query('UPDATE usuarios SET activo = false WHERE id = $1 AND activo = true', [datos.idUsuario]);
    if (rowCount === 0) return; // ya estaba desactivado, o no existe en esta sede: no hay nada que publicar

    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: usuarioDesactivado.tipo,
      version: usuarioDesactivado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.idUsuario,
      id_correlacion: randomUUID(),
      actor: 'sistema-usuarios',
      contenido: { id_usuario: datos.idUsuario, motivo: datos.motivo },
    });
  });
}
