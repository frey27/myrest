import { WebSocketServer, WebSocket } from 'ws';
import type { Pool } from 'pg';
import { perteneceASede } from '@myrest/identidad';

interface MensajeUnirse {
  tipo: 'unirse';
  sedeId: string;
  idUsuario: string;
}

/**
 * Postgres compara UUID sin importar mayúsculas/minúsculas, pero los mapas
 * en memoria de abajo usan igualdad de string exacta — sin normalizar, un
 * socket unido con el id en otra combinación de mayúsculas quedaría
 * invisible para `desconectarUsuario` cuando llegue con la forma canónica
 * de la base (hallazgo de la revisión de seguridad automática: bypass real
 * de la revocación de sesión).
 */
function normalizarId(valor: string): string {
  return valor.trim().toLowerCase();
}

/**
 * Postgres acepta un UUID sin guiones o entre llaves como el mismo id, pero
 * eso solo ayuda al bypass anterior con una forma distinta: un socket
 * registrado con el id "sin guiones" nunca machearía con la forma canónica
 * que trae un evento real (hallazgo de la revisión de seguridad automática).
 * Por eso solo se acepta la forma canónica exacta (8-4-4-4-12, en
 * minúsculas) para unirse — cualquier otra forma se trata como inválida.
 */
const UUID_CANONICO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function esUuidCanonico(valor: string): boolean {
  return UUID_CANONICO.test(valor);
}

/**
 * Quita `socket` del grupo guardado bajo `clave` y, si queda vacío, borra la
 * clave — sin esto, cualquiera que mande muchos "unirse" con un id distinto
 * cada vez (aceptado o no) deja una entrada vacía para siempre: crecimiento
 * de memoria sin límite a partir de datos sin autenticar (hallazgo de la
 * revisión de seguridad automática).
 */
function quitarDeGrupo(mapa: Map<string, Set<WebSocket>>, clave: string, socket: WebSocket): void {
  const grupo = mapa.get(clave);
  if (!grupo) return;
  grupo.delete(socket);
  if (grupo.size === 0) mapa.delete(clave);
}

function esMensajeUnirse(valor: unknown): valor is MensajeUnirse {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    (valor as { tipo?: unknown }).tipo === 'unirse' &&
    typeof (valor as { sedeId?: unknown }).sedeId === 'string' &&
    typeof (valor as { idUsuario?: unknown }).idUsuario === 'string'
  );
}

export interface ServidorTiempoReal {
  puerto: number;
  /** Empuja `mensaje` a todas las pantallas unidas a `sedeId`, ninguna otra. */
  difundir(sedeId: string, mensaje: unknown): void;
  /** Cierra de inmediato toda conexión de `idUsuario` (ticket 16: desactivar invalida una sesión ya abierta). */
  desconectarUsuario(idUsuario: string): void;
  cerrar(): Promise<void>;
}

/**
 * Pieza de Tiempo real (docs/referencia/02-arquitectura.md, sección 7):
 * solo empuja avisos, nunca decide ni guarda datos de negocio. Cada
 * conexión se valida contra Identidad (`perteneceASede`) ANTES de unirse a
 * la sala de su sede — nunca reutiliza una membresía de una conexión
 * anterior, porque cada conexión nueva es un objeto nuevo sin estado previo
 * (ticket 15, criterio de revalidación en cada conexión/reconexión).
 *
 * PENDIENTE DE SEGURIDAD (docs/traspasos/15-...): `idUsuario` viene tal
 * cual del mensaje, sin firmar — cualquiera que alcance este puerto puede
 * decir ser cualquier usuario. Esto queda así a propósito hasta que exista
 * el adaptador real de Identity Platform (ticket 05/13); construir aquí un
 * esquema de token propio sería inventar una pieza de seguridad que el
 * proyecto ya decidió delegar por completo a ese proveedor. No conectar
 * este servicio a una red que no sea de confianza mientras tanto.
 */
export function crearServidorTiempoReal(pool: Pool, puerto = 0): Promise<ServidorTiempoReal> {
  return new Promise((resolve) => {
    const wss = new WebSocketServer({ port: puerto, maxPayload: 16 * 1024 });
    const salasPorSede = new Map<string, Set<WebSocket>>();
    const socketsPorUsuario = new Map<string, Set<WebSocket>>();

    // Sin este listener, un error de protocolo en cualquier conexión (un
    // frame corrupto, por ejemplo) tumba el proceso completo — para todas
    // las sedes, no solo para esa pantalla (hallazgo de la revisión de
    // seguridad automática).
    wss.on('error', () => undefined);

    wss.on('connection', (socket) => {
      let sedeDeEstaConexion: string | null = null;
      let usuarioDeEstaConexion: string | null = null;
      // Se marca ANTES del await (no al asignar sedeDeEstaConexion, que solo
      // ocurre después de que Identidad responde): dos "unirse" mandados sin
      // esperar respuesta pasarían ambos el chequeo si se mirara solo
      // sedeDeEstaConexion, porque ninguno lo habría fijado todavía
      // (hallazgo de la revisión de seguridad automática).
      let unionIniciada = false;

      socket.on('error', () => socket.terminate());

      socket.on('message', (data: Buffer) => {
        void (async () => {
          try {
            if (unionIniciada) return; // ya se está uniendo (o ya unido): un segundo "unirse" no hace nada

            let mensaje: unknown;
            try {
              mensaje = JSON.parse(data.toString());
            } catch {
              return;
            }
            if (!esMensajeUnirse(mensaje)) return;

            const sedeId = normalizarId(mensaje.sedeId);
            const idUsuario = normalizarId(mensaje.idUsuario);
            if (!esUuidCanonico(sedeId) || !esUuidCanonico(idUsuario)) return;

            unionIniciada = true;

            // Se registra en socketsPorUsuario ANTES del await a Identidad:
            // si una desactivación llega justo en este instante,
            // desconectarUsuario ya encuentra este socket y lo termina, y el
            // chequeo de readyState de abajo aborta la unión (hallazgo de la
            // revisión de seguridad automática: TOCTOU en la revocación).
            usuarioDeEstaConexion = idUsuario;
            if (!socketsPorUsuario.has(idUsuario)) socketsPorUsuario.set(idUsuario, new Set());
            socketsPorUsuario.get(idUsuario)!.add(socket);

            const pertenece = await perteneceASede(pool, { sedeId, idUsuario });
            // El socket pudo cerrarse (o ser terminado por una desactivación
            // concurrente) mientras se esperaba la respuesta de Identidad;
            // no unirlo a una sala que ya nadie escucha.
            if (socket.readyState !== WebSocket.OPEN) {
              quitarDeGrupo(socketsPorUsuario, idUsuario, socket);
              return;
            }

            if (!pertenece) {
              quitarDeGrupo(socketsPorUsuario, idUsuario, socket);
              socket.send(JSON.stringify({ tipo: 'rechazado' }));
              socket.close();
              return;
            }

            sedeDeEstaConexion = sedeId;
            if (!salasPorSede.has(sedeId)) salasPorSede.set(sedeId, new Set());
            salasPorSede.get(sedeId)!.add(socket);
            socket.send(JSON.stringify({ tipo: 'unido', sedeId }));
          } catch {
            // Cualquier falla inesperada (p. ej. la base de datos no
            // responde) cierra solo esta conexión, nunca el servicio
            // completo (hallazgo de la revisión de seguridad automática).
            socket.terminate();
          }
        })();
      });

      socket.on('close', () => {
        if (sedeDeEstaConexion) quitarDeGrupo(salasPorSede, sedeDeEstaConexion, socket);
        if (usuarioDeEstaConexion) quitarDeGrupo(socketsPorUsuario, usuarioDeEstaConexion, socket);
      });
    });

    wss.on('listening', () => {
      const address = wss.address();
      const puertoReal = address !== null && typeof address === 'object' ? address.port : puerto;
      resolve({
        puerto: puertoReal,
        difundir(sedeId, mensaje) {
          for (const socket of salasPorSede.get(normalizarId(sedeId)) ?? []) {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(mensaje));
          }
        },
        desconectarUsuario(idUsuario) {
          for (const socket of socketsPorUsuario.get(normalizarId(idUsuario)) ?? []) socket.terminate();
        },
        cerrar: () =>
          new Promise((resolveCierre) => {
            // wss.close() espera a que TODAS las conexiones abiertas se
            // cierren solas antes de emitir "close" — un apagado real no
            // puede depender de que cada pantalla cierre con cortesía, así
            // que se termina cada conexión activa primero.
            for (const client of wss.clients) client.terminate();
            wss.close(() => resolveCierre());
          }),
      });
    });
  });
}
