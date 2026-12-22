import type { Subscription } from '@google-cloud/pubsub';
import type { ServidorTiempoReal } from './servidor.js';

/**
 * Cuando un módulo publica un evento (outbox → Pub/Sub), esta pieza lo
 * recibe y lo enruta a la sala de su propia sede (`id_local`) — el único
 * criterio de ruteo que existe hoy, porque todavía no hay módulos reales
 * (Cocina, Pagos) que requieran salas más finas por estación o caja.
 *
 * `usuario.desactivado` es un evento de control, no de aviso: su
 * `contenido.motivo` es texto libre que no debe llegar a las demás pantallas
 * de la sede (ticket 16). En vez de difundirlo, corta de inmediato la(s)
 * conexión(es) de ese usuario.
 */
export function enrutarEventosASalas(subscription: Subscription, servidor: ServidorTiempoReal): void {
  subscription.on('message', (message) => {
    message.ack();
    const evento = JSON.parse(message.data.toString()) as { id_local: string; tipo: string; contenido: { id_usuario?: string } };
    if (evento.tipo === 'usuario.desactivado' && evento.contenido.id_usuario) {
      servidor.desconectarUsuario(evento.contenido.id_usuario);
      return;
    }
    servidor.difundir(evento.id_local, evento);
  });
}
