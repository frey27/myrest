import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { withSede } from '@myrest/db';
import { appendToOutbox } from '@myrest/outbox';
import { hashPin, verificarPin } from './hashPin.js';
import { sesionIniciada, pinBloqueado } from './eventos.js';

export class PinBloqueadoError extends Error {}
export class PinIncorrectoError extends Error {}
export class PinFormatoInvalidoError extends Error {}

/** Parámetros del MVP (docs/referencia/03-mvp-modulos-y-reglas.md, sección 3); el ticket 18 los hace configurables por sede. */
const MAX_INTENTOS_POR_DEFECTO = 5;
const LARGO_PIN_POR_DEFECTO = 4;

function validarFormato(pin: string, largo: number): void {
  if (!new RegExp(`^\\d{${largo}}$`).test(pin)) throw new PinFormatoInvalidoError();
}

export interface DatosAsignarPin {
  sedeId: string;
  idUsuario: string;
  pin: string;
}

/** Guarda el PIN de un usuario con hash lento — nunca en texto plano. */
export async function asignarPin(pool: Pool, datos: DatosAsignarPin, opciones: { largoPin?: number } = {}): Promise<void> {
  validarFormato(datos.pin, opciones.largoPin ?? LARGO_PIN_POR_DEFECTO);
  const hash = await hashPin(datos.pin);
  await withSede(pool, datos.sedeId, (client) => client.query('UPDATE usuarios SET pin_hash = $1 WHERE id = $2', [hash, datos.idUsuario]));
}

export interface DatosAutorizarTerminal {
  sedeId: string;
  idTerminal: string;
}

/**
 * Registra una terminal como autorizada para cambio rápido por PIN
 * (docs/referencia/03-..., sección 3, regla 4: "solo en dispositivos que un
 * administrador autorizó"). Sin este registro, `id_terminal` sería un campo
 * del mensaje sin autenticar que cualquiera puede rotar para que el
 * contador de intentos nunca llegue al máximo (hallazgo de la revisión de
 * seguridad automática).
 */
export async function autorizarTerminal(pool: Pool, datos: DatosAutorizarTerminal): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query(
      `INSERT INTO terminales_autorizados (sede_id, id_terminal) VALUES ($1, $2)
       ON CONFLICT (sede_id, id_terminal) DO UPDATE SET revocado_en = NULL`,
      [datos.sedeId, datos.idTerminal],
    ),
  );
}

/**
 * Revoca una terminal (nunca se borra, regla 7 de la sección 3 — igual que
 * desactivar un usuario): tras esto, `iniciarSesionConPin` vuelve a tratarla
 * como no autorizada, aunque el PIN sea correcto (hallazgo de la revisión
 * de seguridad automática: no había forma de dar de baja un dispositivo
 * perdido o robado).
 */
export async function desautorizarTerminal(pool: Pool, datos: DatosAutorizarTerminal): Promise<void> {
  await withSede(pool, datos.sedeId, (client) =>
    client.query('UPDATE terminales_autorizados SET revocado_en = now() WHERE sede_id = $1 AND id_terminal = $2 AND revocado_en IS NULL', [
      datos.sedeId,
      datos.idTerminal,
    ]),
  );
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
  opciones: { maxIntentos?: number; largoPin?: number } = {},
): Promise<void> {
  const maxIntentos = opciones.maxIntentos ?? MAX_INTENTOS_POR_DEFECTO;
  validarFormato(datos.pin, opciones.largoPin ?? LARGO_PIN_POR_DEFECTO);

  const resultado = await withSede(pool, datos.sedeId, async (client): Promise<Resultado> => {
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

    const { rows: terminalRows } = await client.query(
      'SELECT 1 FROM terminales_autorizados WHERE sede_id = $1 AND id_terminal = $2 AND revocado_en IS NULL',
      [datos.sedeId, datos.idTerminal],
    );
    // Igual que arriba: una terminal no autorizada no tiene fila que
    // referenciar, y sin este corte temprano cualquiera podría rotar
    // id_terminal en cada intento para que el contador nunca llegue al
    // máximo (hallazgo de la revisión de seguridad automática).
    if (terminalRows.length === 0) return 'incorrecto';

    // Se reserva la fila y se toma con FOR UPDATE ANTES de decidir nada: así
    // dos intentos concurrentes sobre el mismo (usuario, terminal) se
    // serializan — ninguno puede leer "no bloqueado" basado en un estado que
    // el otro está a punto de cambiar (hallazgo de la revisión de seguridad
    // automática: TOCTOU que permitía "ganarle" al bloqueo con un PIN
    // correcto llegado en el instante exacto).
    await client.query(
      `INSERT INTO pin_intentos (sede_id, id_usuario, id_terminal, intentos_fallidos, bloqueado)
       VALUES ($1, $2, $3, 0, false)
       ON CONFLICT (id_usuario, id_terminal) DO NOTHING`,
      [datos.sedeId, datos.idUsuario, datos.idTerminal],
    );
    const { rows: filaRows } = await client.query<{ intentos_fallidos: number; bloqueado: boolean }>(
      'SELECT intentos_fallidos, bloqueado FROM pin_intentos WHERE id_usuario = $1 AND id_terminal = $2 FOR UPDATE',
      [datos.idUsuario, datos.idTerminal],
    );
    const fila = filaRows[0]!;
    if (fila.bloqueado) return 'bloqueado';

    const hashAlmacenado = usuarioRows[0]!.pin_hash;
    const coincide = hashAlmacenado ? await verificarPin(datos.pin, hashAlmacenado) : false;

    if (coincide) {
      await client.query('UPDATE pin_intentos SET intentos_fallidos = 0, bloqueado = false WHERE id_usuario = $1 AND id_terminal = $2', [
        datos.idUsuario,
        datos.idTerminal,
      ]);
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

    const intentos = fila.intentos_fallidos + 1;
    const bloquearAhora = intentos >= maxIntentos;
    await client.query('UPDATE pin_intentos SET intentos_fallidos = $1, bloqueado = $2 WHERE id_usuario = $3 AND id_terminal = $4', [
      intentos,
      bloquearAhora,
      datos.idUsuario,
      datos.idTerminal,
    ]);
    if (!bloquearAhora) return 'incorrecto';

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
