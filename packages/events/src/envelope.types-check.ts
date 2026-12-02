import { z } from 'zod';
import type { EnvelopeBase } from './envelope.js';
import { defineEvent } from './defineEvent.js';

/**
 * No es una prueba de node:test: es una prueba de tipos. Cada asignación de
 * abajo le falta un campo del sobre a propósito y debe fallar a compilar;
 * `tsc -p .` (parte de `npm run build`) marca este archivo como roto si
 * alguna de ellas alguna vez llegara a compilar sin el `@ts-expect-error`
 * (TypeScript avisa "Unused '@ts-expect-error' directive").
 */

// @ts-expect-error — falta "actor"
const sinActor: EnvelopeBase = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '11111111-1111-4111-8111-111111111111',
  ocurrido_en: '2026-01-01T00:00:00Z',
  id_entidad: 'pedido-1',
  id_correlacion: '11111111-1111-4111-8111-111111111111',
};

// @ts-expect-error — falta "id_correlacion"
const sinCorrelacion: EnvelopeBase = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '11111111-1111-4111-8111-111111111111',
  ocurrido_en: '2026-01-01T00:00:00Z',
  id_entidad: 'pedido-1',
  actor: 'cajero-1',
};

const ejemploSinContenido: EnvelopeBase = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '11111111-1111-4111-8111-111111111111',
  ocurrido_en: '2026-01-01T00:00:00Z',
  id_entidad: 'pedido-1',
  id_correlacion: '11111111-1111-4111-8111-111111111111',
  actor: 'cajero-1',
};
defineEvent({
  tipo: 'ejemplo.sin_contenido',
  version: 1,
  contenido: z.object({ valor: z.string() }),
  // @ts-expect-error — al ejemplo le falta "contenido"
  ejemplo: ejemploSinContenido,
});

// Referenciadas para que "noUnusedLocals" (si se activa más adelante) no
// las marque; su único propósito es fallar a compilar sin el directive.
void sinActor;
void sinCorrelacion;
