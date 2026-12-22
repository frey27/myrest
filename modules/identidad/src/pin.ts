import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { hashPin, verificarPin } from './hashPin.js';
import { sesionIniciada, pinBloqueado } from './eventos.js';

export class PinBloqueadoError extends Error {}
export class PinIncorrectoError extends Error {}

/** Parámetro del MVP (docs/referencia/03-mvp-modulos-y-reglas.md, sección 3); el ticket 18 lo hace configurable por sede. */
const MAX_INTENTOS_POR_DEFECTO = 5;

export interface DatosAsignarPin {
  sedeId: string;
  idUsuario: string;
  pin: string;
}

/** Guarda el PIN de un usuario con hash lento — nunca en texto plano. */
export async function asignarPin(pool: Pool, datos: DatosAsignarPin): Promise<void> {
  const hash = await hashPin(datos.pin);
  await withSede(pool, datos.sedeId, (client) => client.query('UPDATE usuarios SET pin_hash = $1 WHERE id = $2', [hash, datos.idUsuario]));
}

export interface DatosIniciarSesionConPin {
  sedeId: string;
  idTerminal: string;
  idUsuario: string;
  pin: string;
}

type Resultado = 'ok' | 'incorrecto' | 'bloqueado';

/**
 * Verifica el PIN de `idUsuario` en `idTerminal` (una terminal compartida:
 * quien usa la pantalla ya eligió su usuario de una lista, el PIN solo
 * confirma que es quien dice ser). El contador de intentos fallidos vive en
 * Postgres, por (usuario, terminal) — nunca solo por usuario, para que
 * bloquear una terminal atacada no bloquee al mismo usuario en otra
 * terminal legítima, ni viceversa (criterio de aceptación del ticket 17).
 *
 * Todo el conteo y el bloqueo se confirman en la base ANTES de lanzar el
 * error correspondiente: lanzar dentro de la transacción de `withSede` la
 * habría revertido entera, perdiendo el intento que se acaba de contar.
 */
export async function iniciarSesionConPin(
  pool: Pool,
  datos: DatosIniciarSesionConPin,
  opciones: { maxIntentos?: number } = {},
): Promise<void> {
  const maxIntentos = opciones.maxIntentos ?? MAX_INTENTOS_POR_DEFECTO;

  const resultado = await withSede(pool, datos.sedeId, async (client): Promise<Resultado> => {
    const { rows: bloqueoRows } = await client.query<{ bloqueado: boolean }>(
      'SELECT bloqueado FROM pin_intentos WHERE id_usuario = $1 AND id_terminal = $2',
      [datos.idUsuario, datos.idTerminal],
    );
    if (bloqueoRows[0]?.bloqueado) return 'bloqueado';

    const { rows: usuarioRows } = await client.query<{ pin_hash: string | null }>(
      'SELECT pin_hash FROM usuarios WHERE id = $1 AND activo = true',
      [datos.idUsuario],
    );
    // Sin una fila de usuario visible EN ESTA SEDE (no existe, está inactivo,
    // o pertenece a otra sede — RLS ya se encarga de ocultarla) no hay nada
    // que contar: insertar igual violaría la llave foránea compuesta de
    // pin_intentos (sede_id, id_usuario) → usuarios, porque esa combinación
    // nunca es una fila real. Se rechaza como PIN incorrecto, sin registrar
    // el intento.
    if (usuarioRows.length === 0) return 'incorrecto';

    const hashAlmacenado = usuarioRows[0]!.pin_hash;
    const coincide = hashAlmacenado ? await verificarPin(datos.pin, hashAlmacenado) : false;

    if (coincide) {
      await client.query(
        `INSERT INTO pin_intentos (sede_id, id_usuario, id_terminal, intentos_fallidos, bloqueado)
         VALUES ($1, $2, $3, 0, false)
         ON CONFLICT (id_usuario, id_terminal) DO UPDATE SET intentos_fallidos = 0, bloqueado = false`,
        [datos.sedeId, datos.idUsuario, datos.idTerminal],
      );
      await appendToOutbox(client, {
        id_evento: randomUUID(),
        id_local: datos.sedeId,
        tipo: sesionIniciada.tipo,
        version: sesionIniciada.version,
        ocurrido_en: new Date().toISOString(),
        id_entidad: datos.idUsuario,
        id_correlacion: randomUUID(),
        actor: datos.idUsuario,
        contenido: { id_usuario: datos.idUsuario, id_terminal: datos.idTerminal, metodo: 'pin' },
      });
      return 'ok';
    }

    const { rows: intentoRows } = await client.query<{ intentos_fallidos: number }>(
      `INSERT INTO pin_intentos (sede_id, id_usuario, id_terminal, intentos_fallidos, bloqueado)
       VALUES ($1, $2, $3, 1, false)
       ON CONFLICT (id_usuario, id_terminal) DO UPDATE SET intentos_fallidos = pin_intentos.intentos_fallidos + 1
       RETURNING intentos_fallidos`,
      [datos.sedeId, datos.idUsuario, datos.idTerminal],
    );
    const intentos = intentoRows[0]!.intentos_fallidos;

    if (intentos < maxIntentos) return 'incorrecto';

    await client.query('UPDATE pin_intentos SET bloqueado = true WHERE id_usuario = $1 AND id_terminal = $2', [
      datos.idUsuario,
      datos.idTerminal,
    ]);
    await appendToOutbox(client, {
      id_evento: randomUUID(),
      id_local: datos.sedeId,
      tipo: pinBloqueado.tipo,
      version: pinBloqueado.version,
      ocurrido_en: new Date().toISOString(),
      id_entidad: datos.idUsuario,
      id_correlacion: randomUUID(),
      actor: 'sistema-pin',
      contenido: { id_usuario: datos.idUsuario, id_terminal: datos.idTerminal, intentos },
    });
    return 'bloqueado';
  });

  if (resultado === 'bloqueado') throw new PinBloqueadoError();
  if (resultado === 'incorrecto') throw new PinIncorrectoError();
}
