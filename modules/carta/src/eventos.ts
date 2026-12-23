import { z } from 'zod';
import { defineEvent } from '@myrest/events';

const basePayload = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '22222222-2222-4222-8222-222222222222',
  ocurrido_en: '2026-01-01T12:00:00Z',
  id_entidad: '66666666-6666-4666-8666-666666666666',
  id_correlacion: '33333333-3333-4333-8333-333333333333',
  actor: 'sistema-carta',
};

const componenteDeCombo = z.object({ id_producto: z.string().uuid(), cantidad: z.number().int().positive() });

export const contenidoProductoCreado = z.object({
  id_producto: z.string().uuid(),
  nombre: z.string().min(1),
  id_categoria: z.string().uuid(),
  precio: z.number().int().nonnegative(),
  afecta_igv: z.boolean(),
  activo: z.boolean(),
  // Cocina (ticket 36) necesita saber si un producto es un combo y de qué
  // componentes, para dividirlo en un ítem por componente al recibir
  // `pedido.confirmado` — ningún módulo consulta a Carta directamente
  // (CLAUDE.md, regla 2), así que esto viaja en el evento.
  es_combo: z.boolean().optional(),
  componentes: z.array(componenteDeCombo).optional(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Carta). */
export const productoCreado = defineEvent({
  tipo: 'producto.creado',
  version: 1,
  contenido: contenidoProductoCreado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_producto: '66666666-6666-4666-8666-666666666666',
      nombre: '1 pollo',
      id_categoria: '77777777-7777-4777-8777-777777777777',
      precio: 7100,
      afecta_igv: true,
      activo: true,
    },
  },
});

export const contenidoProductoActualizado = z.object({
  id_producto: z.string().uuid(),
  nombre: z.string().min(1),
  id_categoria: z.string().uuid(),
  precio: z.number().int().nonnegative(),
  afecta_igv: z.boolean(),
  activo: z.boolean(),
  precio_anterior: z.number().int().nonnegative().optional(),
  afecta_igv_anterior: z.boolean().optional(),
  es_combo: z.boolean().optional(),
  componentes: z.array(componenteDeCombo).optional(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Carta). */
export const productoActualizado = defineEvent({
  tipo: 'producto.actualizado',
  version: 1,
  contenido: contenidoProductoActualizado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_producto: '66666666-6666-4666-8666-666666666666',
      nombre: '1 pollo',
      id_categoria: '77777777-7777-4777-8777-777777777777',
      precio: 7500,
      afecta_igv: true,
      activo: true,
      precio_anterior: 7100,
    },
  },
});

export const contenidoProductoAgotado = z.object({
  id_producto: z.string().uuid(),
  marcado_por: z.string().uuid(),
  hasta: z.string().datetime().optional(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Carta). */
export const productoAgotado = defineEvent({
  tipo: 'producto.agotado',
  version: 1,
  contenido: contenidoProductoAgotado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_producto: '66666666-6666-4666-8666-666666666666',
      marcado_por: '88888888-8888-4888-8888-888888888888',
      hasta: '2026-01-01T15:00:00Z',
    },
  },
});

export const contenidoProductoRepuesto = z.object({
  id_producto: z.string().uuid(),
  marcado_por: z.string().uuid(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Carta). */
export const productoRepuesto = defineEvent({
  tipo: 'producto.repuesto',
  version: 1,
  contenido: contenidoProductoRepuesto,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_producto: '66666666-6666-4666-8666-666666666666',
      marcado_por: '88888888-8888-4888-8888-888888888888',
    },
  },
});
