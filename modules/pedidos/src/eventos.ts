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

const itemPedidoConfirmado = z.object({
  id_producto: z.string().uuid(),
  nombre: z.string().min(1),
  cantidad: z.number().int().positive(),
  precio_unitario: z.number().int().nonnegative(),
  notas: z.string().optional(),
});

export const contenidoPedidoConfirmado = z.object({
  id_pedido: z.string().uuid(),
  canal: z.enum(['salon', 'llevar', 'delivery']),
  items: z.array(itemPedidoConfirmado).min(1),
  subtotal: z.number().int().nonnegative(),
  descuento: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Pedidos). */
export const pedidoConfirmado = defineEvent({
  tipo: 'pedido.confirmado',
  version: 1,
  contenido: contenidoPedidoConfirmado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_pedido: '99999999-9999-4999-8999-999999999999',
      canal: 'salon',
      items: [{ id_producto: '66666666-6666-4666-8666-666666666666', nombre: '1 pollo', cantidad: 1, precio_unitario: 7100 }],
      subtotal: 7100,
      descuento: 0,
      total: 7100,
    },
  },
});

const cambioPedidoModificado = z.object({
  tipo: z.enum(['agregado', 'quitado', 'cantidad_cambiada']),
  id_producto: z.string().uuid(),
  nombre: z.string().min(1),
  cantidad: z.number().int().positive().optional(),
  precio_unitario: z.number().int().nonnegative().optional(),
});

export const contenidoPedidoModificado = z.object({
  id_pedido: z.string().uuid(),
  canal: z.enum(['salon', 'llevar', 'delivery']),
  cambios: z.array(cambioPedidoModificado).min(1),
  total_nuevo: z.number().int().nonnegative(),
  autorizado_por: z.string().uuid().optional(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Pedidos). */
export const pedidoModificado = defineEvent({
  tipo: 'pedido.modificado',
  version: 1,
  contenido: contenidoPedidoModificado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_pedido: '99999999-9999-4999-8999-999999999999',
      canal: 'salon',
      cambios: [{ tipo: 'agregado', id_producto: '66666666-6666-4666-8666-666666666666', nombre: 'Gaseosa 1L', cantidad: 1, precio_unitario: 1000 }],
      total_nuevo: 8100,
      autorizado_por: '55555555-5555-4555-8555-555555555555',
    },
  },
});

export const contenidoPedidoCancelado = z.object({
  id_pedido: z.string().uuid(),
  motivo: z.string().min(1),
  autorizado_por: z.string().uuid(),
});

export const contenidoVentaForzadaRegistrada = z.object({
  id_pedido: z.string().uuid(),
  id_producto: z.string().uuid(),
  autorizado_por: z.string().uuid(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Pedidos). */
export const ventaForzadaRegistrada = defineEvent({
  tipo: 'venta_forzada.registrada',
  version: 1,
  contenido: contenidoVentaForzadaRegistrada,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_pedido: '99999999-9999-4999-8999-999999999999',
      id_producto: '66666666-6666-4666-8666-666666666666',
      autorizado_por: '55555555-5555-4555-8555-555555555555',
    },
  },
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Pedidos). */
export const pedidoCancelado = defineEvent({
  tipo: 'pedido.cancelado',
  version: 1,
  contenido: contenidoPedidoCancelado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_pedido: '99999999-9999-4999-8999-999999999999',
      motivo: 'El cliente se retractó',
      autorizado_por: '55555555-5555-4555-8555-555555555555',
    },
  },
});
