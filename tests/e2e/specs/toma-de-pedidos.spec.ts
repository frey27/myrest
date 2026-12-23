import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createPool } from '@myrest/db';
import { consultarPorSede } from '@myrest/outbox';
import { ARCHIVO_SEMILLA } from '../seed-file.mjs';

const semilla = JSON.parse(readFileSync(ARCHIVO_SEMILLA, 'utf8')) as { pgHost: string; pgPort: number; pgDatabase: string; sedeId: string; idUsuario: string };

const workerPool = createPool({
  host: semilla.pgHost,
  port: semilla.pgPort,
  database: semilla.pgDatabase,
  user: 'myrest_worker',
  password: 'myrest_worker_local',
});

async function contarEventos(tipo: string): Promise<number> {
  const eventos = await consultarPorSede(workerPool, semilla.sedeId);
  return eventos.filter((e) => e.tipo === tipo).length;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((idUsuario) => window.localStorage.setItem('myrest.idUsuario', idUsuario), semilla.idUsuario);
});

test('un pedido de salón completo: de la pantalla hasta pedido.creado y pedido.confirmado', async ({ page }) => {
  const creadosAntes = await contarEventos('pedido.creado');
  const confirmadosAntes = await contarEventos('pedido.confirmado');

  await page.goto('/pedidos/nuevo');
  await page.getByRole('button', { name: /^1 pollo/ }).click();
  await page.getByRole('button', { name: 'Enviar a cocina' }).click();

  await expect(page.getByText('Pedido enviado a cocina')).toBeVisible();
  await expect(page.getByText('S/ 71.00')).toBeVisible();

  expect(await contarEventos('pedido.creado')).toBe(creadosAntes + 1);
  expect(await contarEventos('pedido.confirmado')).toBe(confirmadosAntes + 1);
});

test('sin conexión al enviar, reintenta solo al recuperarla, sin duplicar el pedido', async ({ page, context }) => {
  const creadosAntes = await contarEventos('pedido.creado');

  await page.goto('/pedidos/nuevo');
  await page.getByRole('button', { name: /^1 pollo/ }).click();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Enviar a cocina' }).click();
  await expect(page.getByText(/Sin conexión/)).toBeVisible();

  // Cambiar el canal ya no tendría ningún efecto en el pedido que ya se
  // intentó crear — se bloquea para que no parezca que sí lo tiene
  // (hallazgo de seguridad: estado obsoleto al reintentar).
  await expect(page.getByRole('button', { name: 'llevar' })).toBeDisabled();

  await context.setOffline(false);
  await expect(page.getByText('Pedido enviado a cocina')).toBeVisible({ timeout: 10_000 });

  expect(await contarEventos('pedido.creado')).toBe(creadosAntes + 1); // nunca +2: no se duplicó al reintentar
});
