import { z } from 'zod';
import { defineEvent } from './defineEvent.js';
import { generarPruebasDeContrato } from './pruebasDeContrato.js';

const basePayload = {
  id_evento: '11111111-1111-4111-8111-111111111111',
  id_local: '22222222-2222-4222-8222-222222222222',
  ocurrido_en: '2026-01-01T12:00:00Z',
  id_entidad: 'pedido-1',
  id_correlacion: '33333333-3333-4333-8333-333333333333',
  actor: 'cajero-1',
};

// Así reutiliza cada módulo la plantilla: declara su evento y le pasa el
// resultado a generarPruebasDeContrato, sin escribir sus propias pruebas de
// contrato desde cero.
const pedidoCreado = defineEvent({
  tipo: 'pedido.creado',
  version: 1,
  contenido: z.object({ total_centimos: z.number().int() }),
  ejemplo: { ...basePayload, contenido: { total_centimos: 3500 } },
});

generarPruebasDeContrato(pedidoCreado);
