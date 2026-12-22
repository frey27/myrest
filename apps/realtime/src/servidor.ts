import { WebSocketServer, WebSocket } from 'ws';
import type { Pool } from 'pg';
import { perteneceASede } from '@myrest/identidad';

interface MensajeUnirse {
  tipo: 'unirse';
  sedeId: string;
  idUsuario: string;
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

            unionIniciada = true;
            const pertenece = await perteneceASede(pool, { sedeId: mensaje.sedeId, idUsuario: mensaje.idUsuario });
            // El socket pudo cerrarse mientras se esperaba la respuesta de
            // Identidad; no unirlo a una sala que ya nadie escucha.
            if (socket.readyState !== WebSocket.OPEN) return;

            if (!pertenece) {
              socket.send(JSON.stringify({ tipo: 'rechazado' }));
              socket.close();
              return;
            }

            sedeDeEstaConexion = mensaje.sedeId;
            usuarioDeEstaConexion = mensaje.idUsuario;
            if (!salasPorSede.has(sedeDeEstaConexion)) salasPorSede.set(sedeDeEstaConexion, new Set());
            salasPorSede.get(sedeDeEstaConexion)!.add(socket);
            if (!socketsPorUsuario.has(usuarioDeEstaConexion)) socketsPorUsuario.set(usuarioDeEstaConexion, new Set());
            socketsPorUsuario.get(usuarioDeEstaConexion)!.add(socket);
            socket.send(JSON.stringify({ tipo: 'unido', sedeId: sedeDeEstaConexion }));
          } catch {
            // Cualquier falla inesperada (p. ej. la base de datos no
            // responde) cierra solo esta conexión, nunca el servicio
            // completo (hallazgo de la revisión de seguridad automática).
            socket.terminate();
          }
        })();
      });

      socket.on('close', () => {
        if (sedeDeEstaConexion) salasPorSede.get(sedeDeEstaConexion)?.delete(socket);
        if (usuarioDeEstaConexion) socketsPorUsuario.get(usuarioDeEstaConexion)?.delete(socket);
      });
    });

    wss.on('listening', () => {
      const address = wss.address();
      const puertoReal = address !== null && typeof address === 'object' ? address.port : puerto;
      resolve({
        puerto: puertoReal,
        difundir(sedeId, mensaje) {
          for (const socket of salasPorSede.get(sedeId) ?? []) {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(mensaje));
          }
        },
        desconectarUsuario(idUsuario) {
          for (const socket of socketsPorUsuario.get(idUsuario) ?? []) socket.terminate();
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
