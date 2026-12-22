import { WebSocketServer, WebSocket } from 'ws';
import type { Pool } from 'pg';
import { perteneceASede } from '@myrest/identidad';

interface MensajeUnirse {
  tipo: 'unirse';
  sedeId: string;
  idUsuario: string;
}

export interface ServidorTiempoReal {
  puerto: number;
  /** Empuja `mensaje` a todas las pantallas unidas a `sedeId`, ninguna otra. */
  difundir(sedeId: string, mensaje: unknown): void;
  cerrar(): Promise<void>;
}

/**
 * Pieza de Tiempo real (docs/referencia/02-arquitectura.md, sección 7):
 * solo empuja avisos, nunca decide ni guarda datos de negocio. Cada
 * conexión se valida contra Identidad (`perteneceASede`) ANTES de unirse a
 * la sala de su sede — nunca reutiliza una membresía de una conexión
 * anterior, porque cada conexión nueva es un objeto nuevo sin estado previo
 * (ticket 15, criterio de revalidación en cada conexión/reconexión).
 */
export function crearServidorTiempoReal(pool: Pool, puerto = 0): Promise<ServidorTiempoReal> {
  return new Promise((resolve) => {
    const wss = new WebSocketServer({ port: puerto });
    const salasPorSede = new Map<string, Set<WebSocket>>();

    wss.on('connection', (socket) => {
      let sedeDeEstaConexion: string | null = null;

      socket.on('message', (data: Buffer) => {
        void (async () => {
          let mensaje: MensajeUnirse;
          try {
            mensaje = JSON.parse(data.toString()) as MensajeUnirse;
          } catch {
            return;
          }
          if (mensaje.tipo !== 'unirse') return;

          const pertenece = await perteneceASede(pool, { sedeId: mensaje.sedeId, idUsuario: mensaje.idUsuario });
          if (!pertenece) {
            socket.send(JSON.stringify({ tipo: 'rechazado' }));
            socket.close();
            return;
          }

          sedeDeEstaConexion = mensaje.sedeId;
          if (!salasPorSede.has(sedeDeEstaConexion)) salasPorSede.set(sedeDeEstaConexion, new Set());
          salasPorSede.get(sedeDeEstaConexion)!.add(socket);
          socket.send(JSON.stringify({ tipo: 'unido', sedeId: sedeDeEstaConexion }));
        })();
      });

      socket.on('close', () => {
        if (sedeDeEstaConexion) salasPorSede.get(sedeDeEstaConexion)?.delete(socket);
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
