import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertSinDatosPersonales } from './datosPersonales.js';

test('un dni en claro hace fallar la prueba', () => {
  assert.throws(() => assertSinDatosPersonales({ dni: '45678912' }));
});

test('un correo en claro hace fallar la prueba', () => {
  assert.throws(() => assertSinDatosPersonales({ contacto: 'ana@example.com' }));
});

test('un nombre real en claro hace fallar la prueba', () => {
  assert.throws(() => assertSinDatosPersonales({ nombre_cliente: 'Ana Torres' }));
});

test('un "nombre" a secas no hace fallar la prueba: el catálogo lo usa para roles, productos, etc.', () => {
  assert.doesNotThrow(() => assertSinDatosPersonales({ nombre: 'cajero' }));
});

test('un dato personal anidado dentro del contenido también hace fallar la prueba', () => {
  assert.throws(() =>
    assertSinDatosPersonales({ contenido: { cliente: { telefono: '987654321' } } }),
  );
});

test('un dato personal dentro de un arreglo también hace fallar la prueba', () => {
  assert.throws(() => assertSinDatosPersonales({ items: [{ ok: true }, { apellido: 'Torres' }] }));
});

test('un correo suelto dentro de un arreglo de strings también hace fallar la prueba', () => {
  assert.throws(() => assertSinDatosPersonales({ contactos: ['ana@example.com'] }));
});

test('un dni suelto dentro de un arreglo de strings también hace fallar la prueba', () => {
  assert.throws(() => assertSinDatosPersonales({ codigos: ['45678912'] }));
});

test('un pin hace fallar la prueba, con o sin acentos en la clave', () => {
  assert.throws(() => assertSinDatosPersonales({ pin: '1234' }));
  assert.throws(() => assertSinDatosPersonales({ 'dirección': 'Av. Siempre Viva 123' }));
});

test('un valor con forma de DNI falla aunque el campo no se llame dni', () => {
  assert.throws(() => assertSinDatosPersonales({ codigo_cliente: '45678912' }));
});

test('campos legítimos que no son datos personales no hacen fallar la prueba', () => {
  assert.doesNotThrow(() =>
    assertSinDatosPersonales({
      nombre_producto: 'Pollo a la brasa',
      id_entidad: 'pedido-1',
      actor: 'cajero-1',
      cantidad: 2,
      total_centimos: 5000,
    }),
  );
});
