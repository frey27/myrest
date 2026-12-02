import { z } from 'zod';
import { envelopeBase, type EnvelopeBase } from './envelope.js';

/**
 * Declara un tipo de evento concreto: su `tipo`, `version` y el esquema de
 * su `contenido`, junto con un ejemplo válido obligatorio. El ejemplo se
 * valida contra el esquema en el momento en que se declara el evento (al
 * cargar el módulo), así que un ejemplo mal hecho rompe el build de
 * inmediato, no en producción.
 *
 * Cambiar el contenido de un evento existente exige declarar una versión
 * nueva con `defineEvent` (otro `version`), no editar la que ya existe: así
 * conviven ambas — un consumidor viejo sigue validando contra su propio
 * esquema de versión hasta que se migre a la nueva.
 */
export function defineEvent<Tipo extends string, Version extends number, Contenido extends z.ZodTypeAny>(config: {
  tipo: Tipo;
  version: Version;
  contenido: Contenido;
  ejemplo: EnvelopeBase & { contenido: z.infer<Contenido> };
}) {
  const schema = envelopeBase.extend({
    tipo: z.literal(config.tipo),
    version: z.literal(config.version),
    contenido: config.contenido,
  });

  schema.parse({ ...config.ejemplo, tipo: config.tipo, version: config.version });

  return {
    tipo: config.tipo,
    version: config.version,
    schema,
    ejemplo: config.ejemplo,
    parse: (data: unknown) => schema.parse(data),
  };
}
