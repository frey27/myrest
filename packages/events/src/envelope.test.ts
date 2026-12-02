import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { defineEvent } from './defineEvent.js';
import { envelopeBase } from './envelope.js';

const basePayload = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '22222222-2222-4222-8222-222222222222',
  ocurrido_en: '2026-01-01T12:00:00Z',
  id_entidad: 'pedido-1',
  id_correlacion: '33333333-3333-4333-8333-333333333333',
  actor: 'cajero-1',
};

test('un evento sin un campo del sobre no valida en runtime', () => {
  const { actor, ...sinActor } = basePayload;
  void actor;
  assert.throws(() => envelopeBase.parse(sinActor));
});

test('ocurrido_en con offset (no UTC puro) no valida', () => {
  assert.throws(() => envelopeBase.parse({ ...basePayload, ocurrido_en: '2026-01-01T12:00:00-05:00' }));
});

test('un evento completo con su sobre valida', () => {
  assert.doesNotThrow(() => envelopeBase.parse(basePayload));
});

test('defineEvent valida el ejemplo al declararse; un ejemplo malo rompe de inmediato', () => {
  assert.throws(() =>
    defineEvent({
      tipo: 'prueba.ejemplo_malo',
      version: 1,
      contenido: z.object({ valor: z.string() }),
      ejemplo: { ...basePayload, contenido: { valor: 123 as unknown as string } },
    }),
  );
});

test('dos versiones del mismo tipo de evento conviven con esquemas independientes', () => {
  const v1 = defineEvent({
    tipo: 'pedido.actualizado',
    version: 1,
    contenido: z.object({ total_centimos: z.number().int() }),
    ejemplo: { ...basePayload, contenido: { total_centimos: 5000 } },
  });

  const v2 = defineEvent({
    tipo: 'pedido.actualizado',
    version: 2,
    // v2 agrega un campo nuevo que v1 no tiene.
    contenido: z.object({ total_centimos: z.number().int(), moneda: z.literal('PEN') }),
    ejemplo: { ...basePayload, contenido: { total_centimos: 5000, moneda: 'PEN' as const } },
  });

  // Un evento v2 real no valida contra el esquema v1 (le falta "moneda" a v1
  // para rechazarlo igual, pero v1 tampoco exige "moneda" — lo que importa es
  // que cada versión siga validando su propia forma de forma independiente).
  assert.doesNotThrow(() => v1.parse({ ...basePayload, tipo: 'pedido.actualizado', version: 1, contenido: { total_centimos: 5000 } }));
  assert.doesNotThrow(() => v2.parse({ ...basePayload, tipo: 'pedido.actualizado', version: 2, contenido: { total_centimos: 5000, moneda: 'PEN' } }));
  // v1 no acepta el número de versión de v2.
  assert.throws(() => v1.parse({ ...basePayload, tipo: 'pedido.actualizado', version: 2, contenido: { total_centimos: 5000 } }));
});
