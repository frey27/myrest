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

test('un pedido de llevar completo: de la pantalla hasta pedido.creado y pedido.confirmado', async ({ page }) => {
  const creadosAntes = await contarEventos('pedido.creado');
  const confirmadosAntes = await contarEventos('pedido.confirmado');

  await page.goto('/pedidos/nuevo');
  await page.getByRole('button', { name: 'llevar' }).click();
  await page.getByRole('button', { name: /^1 pollo/ }).click();
  await page.getByRole('button', { name: 'Enviar a cocina' }).click();

  await expect(page.getByText('Pedido enviado a cocina')).toBeVisible();

  expect(await contarEventos('pedido.creado')).toBe(creadosAntes + 1);
  expect(await contarEventos('pedido.confirmado')).toBe(confirmadosAntes + 1);
});

test('un pedido de delivery completo, con dirección, zona y teléfono', async ({ page }) => {
  const creadosAntes = await contarEventos('pedido.creado');
  const confirmadosAntes = await contarEventos('pedido.confirmado');

  await page.goto('/pedidos/nuevo');
  await page.getByRole('button', { name: 'delivery' }).click();
  await page.getByPlaceholder('Dirección').fill('Av. Siempre Viva 123');
  await page.getByPlaceholder('Zona').fill('Centro');
  await page.getByPlaceholder('Teléfono').fill('987654321');
  await page.getByRole('button', { name: /^1 pollo/ }).click();
  await page.getByRole('button', { name: 'Enviar a cocina' }).click();

  await expect(page.getByText('Pedido enviado a cocina')).toBeVisible();

  expect(await contarEventos('pedido.creado')).toBe(creadosAntes + 1);
  expect(await contarEventos('pedido.confirmado')).toBe(confirmadosAntes + 1);
});

test('secuencia completa: crear, confirmar, editar y cancelar un pedido desde la pantalla', async ({ page }) => {
  const creadosAntes = await contarEventos('pedido.creado');
  const confirmadosAntes = await contarEventos('pedido.confirmado');
  const modificadosAntes = await contarEventos('pedido.modificado');
  const canceladosAntes = await contarEventos('pedido.cancelado');

  await page.goto('/pedidos/nuevo');
  await page.getByRole('button', { name: /^1 pollo/ }).click();
  await page.getByRole('button', { name: 'Enviar a cocina' }).click();
  await expect(page.getByText('S/ 71.00')).toBeVisible();

  await page.getByRole('button', { name: 'Editar pedido' }).click();
  await page.getByRole('button', { name: /^Gaseosa/ }).click();
  await page.getByPlaceholder('Id del usuario encargado').fill(semilla.idUsuario);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('S/ 81.00')).toBeVisible();

  await page.getByRole('button', { name: 'Cancelar pedido' }).click();
  await page.getByPlaceholder('Motivo de la cancelación').fill('el cliente se retractó');
  await page.getByPlaceholder('Id del usuario encargado').fill(semilla.idUsuario);
  await page.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await expect(page.getByText('Pedido cancelado')).toBeVisible();

  expect(await contarEventos('pedido.creado')).toBe(creadosAntes + 1);
  expect(await contarEventos('pedido.confirmado')).toBe(confirmadosAntes + 1);
  expect(await contarEventos('pedido.modificado')).toBe(modificadosAntes + 1);
  expect(await contarEventos('pedido.cancelado')).toBe(canceladosAntes + 1);
});
