import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const publicDir = path.join(import.meta.dirname, '..', 'public');

test('manifest.json tiene los campos mínimos para instalarse', () => {
  const manifest = JSON.parse(readFileSync(path.join(publicDir, 'manifest.json'), 'utf8'));

  assert.ok(manifest.name);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);

  const tamanios = manifest.icons.map((icono) => icono.sizes);
  assert.ok(tamanios.includes('192x192'));
  assert.ok(tamanios.includes('512x512'));

  for (const icono of manifest.icons) {
    assert.ok(existsSync(path.join(publicDir, icono.src.replace(/^\//, ''))), `falta el archivo de ícono: ${icono.src}`);
  }
});

test('el service worker existe y no está vacío', () => {
  const contenido = readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
  assert.ok(contenido.trim().length > 0);
  assert.match(contenido, /addEventListener\(['"]install['"]/);
});
