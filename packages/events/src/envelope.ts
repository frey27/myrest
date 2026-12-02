import { z } from 'zod';

/**
 * Sobre obligatorio de todo evento (docs/referencia/02-arquitectura.md,
 * sección 4). `tipo`, `version` y `contenido` los agrega `defineEvent` por
 * cada evento concreto; estos siete campos son comunes a todos.
 */
export const envelopeBase = z.object({
  id_evento: z.string().uuid(),
  id_local: z.string().uuid(),
  // UTC estricto: zod exige el sufijo "Z", sin offset (regla 5 de CLAUDE.md).
  ocurrido_en: z.string().datetime(),
  id_entidad: z.string().min(1),
  id_correlacion: z.string().uuid(),
  actor: z.string().min(1),
});

export type EnvelopeBase = z.infer<typeof envelopeBase>;
