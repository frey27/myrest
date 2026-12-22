import { z } from 'zod';
import { defineEvent } from '@myrest/events';

const basePayload = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '22222222-2222-4222-8222-222222222222',
  ocurrido_en: '2026-01-01T12:00:00Z',
  id_entidad: '22222222-2222-4222-8222-222222222222',
  id_correlacion: '33333333-3333-4333-8333-333333333333',
  actor: 'sistema-alta-sede',
};

export const contenidoLocalCreado = z.object({
  id_local: z.string().uuid(),
  nombre_local: z.string().min(1),
  ruc: z.string().optional(),
  zona_horaria: z.string().min(1),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Identidad). */
export const localCreado = defineEvent({
  tipo: 'local.creado',
  version: 1,
  contenido: contenidoLocalCreado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_local: '22222222-2222-4222-8222-222222222222',
      nombre_local: 'Las Nieves',
      zona_horaria: 'America/Lima',
    },
  },
});

export const contenidoUsuarioCreado = z.object({
  id_usuario: z.string().uuid(),
  alias: z.string().min(1),
  id_rol: z.string().uuid().nullable(),
  activo: z.boolean(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Identidad). */
export const usuarioCreado = defineEvent({
  tipo: 'usuario.creado',
  version: 1,
  contenido: contenidoUsuarioCreado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_usuario: '55555555-5555-4555-8555-555555555555',
      alias: 'cajero-1',
      id_rol: null,
      activo: true,
    },
  },
});

export const contenidoUsuarioDesactivado = z.object({
  id_usuario: z.string().uuid(),
  motivo: z.string().optional(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Identidad). */
export const usuarioDesactivado = defineEvent({
  tipo: 'usuario.desactivado',
  version: 1,
  contenido: contenidoUsuarioDesactivado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_usuario: '55555555-5555-4555-8555-555555555555',
    },
  },
});

export const contenidoSesionIniciada = z.object({
  id_usuario: z.string().uuid(),
  id_terminal: z.string().min(1),
  metodo: z.enum(['clave', 'pin']),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Identidad). */
export const sesionIniciada = defineEvent({
  tipo: 'sesion.iniciada',
  version: 1,
  contenido: contenidoSesionIniciada,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_usuario: '55555555-5555-4555-8555-555555555555',
      id_terminal: 'caja-1',
      metodo: 'pin',
    },
  },
});

export const contenidoPinBloqueado = z.object({
  id_usuario: z.string().uuid(),
  id_terminal: z.string().min(1),
  intentos: z.number().int().positive(),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Identidad). */
export const pinBloqueado = defineEvent({
  tipo: 'pin.bloqueado',
  version: 1,
  contenido: contenidoPinBloqueado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_usuario: '55555555-5555-4555-8555-555555555555',
      id_terminal: 'caja-1',
      intentos: 5,
    },
  },
});

export const contenidoRolActualizado = z.object({
  id_rol: z.string().uuid(),
  nombre: z.string().min(1),
  permisos: z.array(z.string()),
});

/** Ficha del catálogo (docs/referencia/04-catalogo-de-eventos.md, Identidad). */
export const rolActualizado = defineEvent({
  tipo: 'rol.actualizado',
  version: 1,
  contenido: contenidoRolActualizado,
  ejemplo: {
    ...basePayload,
    contenido: {
      id_rol: '44444444-4444-4444-8444-444444444444',
      nombre: 'cajero',
      permisos: ['cobrar'],
    },
  },
});
