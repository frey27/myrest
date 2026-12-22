import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertSinDatosPersonales } from './datosPersonales.js';

interface EventoDeclarado {
  tipo: string;
  version: number;
  schema: { parse: (data: unknown) => unknown };
  ejemplo: unknown;
}

/**
 * Plantilla reutilizable de pruebas de contrato (ticket 12). Cada módulo
 * que declara un evento con `defineEvent` llama esta función en su propio
 * archivo de pruebas, pasándole el evento declarado: registra 3 pruebas
 * reales de node:test contra ese evento, sin que el módulo tenga que
 * reescribirlas.
 */
export function generarPruebasDeContrato(evento: EventoDeclarado): void {
  const nombre = `${evento.tipo} v${evento.version}`;

  test(`contrato ${nombre}: el ejemplo valida contra su esquema`, () => {
    // `ejemplo` no trae `tipo`/`version` (defineEvent se los agrega recién al
    // validar), así que hay que agregarlos aquí también.
    assert.doesNotThrow(() =>
      evento.schema.parse({ ...(evento.ejemplo as object), tipo: evento.tipo, version: evento.version }),
    );
  });

  test(`contrato ${nombre}: el ejemplo no contiene datos personales`, () => {
    assertSinDatosPersonales(evento.ejemplo);
  });

  test(`contrato ${nombre}: una versión distinta del mismo tipo no valida`, () => {
    assert.throws(() =>
      evento.schema.parse({ ...(evento.ejemplo as object), tipo: evento.tipo, version: evento.version + 1 }),
    );
  });
}
