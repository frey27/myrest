import { z } from 'zod';
import { defineEvent } from '@myrest/events';

const basePayload = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '22222222-2222-4222-8222-222222222222',
  ocurrido_en: '2026-01-01T12:00:00Z',
  id_entidad: '99999999-9999-4999-8999-999999999999',
  id_correlacion: '33333333-3333-4333-8333-333333333333',
  actor: 'sistema-pedidos',
};

export const contenidoPedidoCreado = z.object({
  id_pedido: z.string().uuid(),
  canal: z.enum(['salon', 'llevar', 'delivery']),
  mesa: z.string().optional(),
  id_cliente: z.string().uuid().optional(),
  id_usuario: z.string().uuid(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Pedidos). */
export const pedidoCreado = defineEvent({
  tipo: 'pedido.creado',
  version: 1,
  contenido: contenidoPedidoCreado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_pedido: '99999999-9999-4999-8999-999999999999',
      canal: 'salon',
      mesa: '4',
      id_usuario: '55555555-5555-4555-8555-555555555555',
    },
  },
});
