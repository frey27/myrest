import { z } from 'zod';
import { defineEvent } from '@myrest/events';

const basePayload = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '22222222-2222-4222-8222-222222222222',
  ocurrido_en: '2026-01-01T12:00:00Z',
  id_entidad: '77777777-7777-4777-8777-777777777777',
  id_correlacion: '33333333-3333-4333-8333-333333333333',
  actor: '44444444-4444-4444-8444-444444444444',
};

// Decisión del dueño (2026-12-22, docs/00-decisiones-que-prevalecen.md): el
// ruteo no es solo "producto → estación" — depende también de la
// categoría, de si la línea es un acompañamiento y del canal. El catálogo
// original (docs/referencia/04-catalogo-de-eventos.md) solo tenía
// id_producto/id_estacion/activa; se amplía aquí para reflejar la regla
// real que se construye en este ticket.
export const contenidoRutaCocinaActualizada = z.object({
  id_estacion: z.string().uuid(),
  activa: z.boolean(),
  id_producto: z.string().uuid().optional(),
  id_categoria: z.string().uuid().optional(),
  tipo_linea: z.enum(['principal', 'acompanamiento']).optional(),
  canal: z.enum(['salon', 'llevar', 'delivery']).optional(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Cocina), ampliada por el ticket 35. */
export const rutaCocinaActualizada = defineEvent({
  tipo: 'ruta_cocina.actualizada',
  version: 1,
  contenido: contenidoRutaCocinaActualizada,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_estacion: '55555555-5555-4555-8555-555555555555',
      activa: true,
      id_producto: '66666666-6666-4666-8666-666666666666',
    },
  },
});

export const contenidoItemCocinaEnPreparacion = z.object({
  id_item: z.string().uuid(),
  id_pedido: z.string().uuid(),
  id_estacion: z.string().uuid(),
  tomado_por: z.string().uuid(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Cocina). */
export const itemCocinaEnPreparacion = defineEvent({
  tipo: 'item_cocina.en_preparacion',
  version: 1,
  contenido: contenidoItemCocinaEnPreparacion,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_item: '77777777-7777-4777-8777-777777777777',
      id_pedido: '99999999-9999-4999-8999-999999999999',
      id_estacion: '55555555-5555-4555-8555-555555555555',
      tomado_por: '44444444-4444-4444-8444-444444444444',
    },
  },
});

export const contenidoItemCocinaDevuelto = z.object({
  id_item: z.string().uuid(),
  id_pedido: z.string().uuid(),
  motivo: z.string().min(1),
  devuelto_por: z.string().uuid(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Cocina). */
export const itemCocinaDevuelto = defineEvent({
  tipo: 'item_cocina.devuelto',
  version: 1,
  contenido: contenidoItemCocinaDevuelto,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_item: '77777777-7777-4777-8777-777777777777',
      id_pedido: '99999999-9999-4999-8999-999999999999',
      motivo: 'Pollo frío',
      devuelto_por: '44444444-4444-4444-8444-444444444444',
    },
  },
});

export const contenidoItemCocinaListo = z.object({
  id_item: z.string().uuid(),
  id_pedido: z.string().uuid(),
  id_estacion: z.string().uuid(),
  listo_por: z.string().uuid(),
  minutos_preparacion: z.number().nonnegative(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Cocina). */
export const itemCocinaListo = defineEvent({
  tipo: 'item_cocina.listo',
  version: 1,
  contenido: contenidoItemCocinaListo,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_item: '77777777-7777-4777-8777-777777777777',
      id_pedido: '99999999-9999-4999-8999-999999999999',
      id_estacion: '55555555-5555-4555-8555-555555555555',
      listo_por: '44444444-4444-4444-8444-444444444444',
      minutos_preparacion: 12.5,
    },
  },
});
