import type { Subscription } from '@google-cloud/pubsub';
import type { ServidorTiempoReal } from './servidor.js';

/**
 * Cuando un módulo publica un evento (outbox → Pub/Sub), esta pieza lo
 * recibe y lo enruta a la sala de su propia sede (`id_local`) — el único
 * criterio de ruteo que existe hoy, porque todavía no hay módulos reales
 * (Cocina, Pagos) que requieran salas más finas por estación o caja.
 */
export function enrutarEventosASalas(subscription: Subscription, servidor: ServidorTiempoReal): void {
  subscription.on('message', (message) => {
    message.ack();
    const evento = JSON.parse(message.data.toString()) as { id_local: string };
    servidor.difundir(evento.id_local, evento);
  });
}
