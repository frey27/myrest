import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nombre } from './index.js';

test('expone su nombre de paquete', () => {
  assert.equal(nombre, 'facturacion');
});
