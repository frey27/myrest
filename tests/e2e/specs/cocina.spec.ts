import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createPool } from '@myrest/db';
import { consultarPorSede } from '@myrest/outbox';
import { aplicarPedidoConfirmado } from '@myrest/cocina';
import { ARCHIVO_SEMILLA } from '../seed-file.mjs';

const semilla = JSON.parse(readFileSync(ARCHIVO_SEMILLA, 'utf8')) as {
  pgHost: string;
  pgPort: number;
  pgDatabase: string;
  sedeId: string;
  idUsuario: string;
  idEstacion: string;
  idTerminal: string;
  pin: string;
  idMotivo: string;
};

const workerPool = createPool({
  host: semilla.pgHost,
  port: semilla.pgPort,
  database: semilla.pgDatabase,
  user: 'myrest_worker',
  password: 'myrest_worker_local',
});

// Sin un consumidor real de Pub/Sub todavía (pendiente conocido, ver
// bitácora): nadie empuja pedido.confirmado hacia Cocina en desarrollo o en
// pruebas. Mismo relevo manual que ya hace setup-db.mjs para producto.creado,
// pero aquí a partir de eventos que nacen DURANTE la prueba, no al sembrar
// — por eso vive en el propio spec, no en setup-db.mjs. aplicarPedidoConfirmado
// es idempotente, así que relevar uno ya aplicado no tiene efecto.
async function relevarPedidosConfirmados(): Promise<void> {
  const eventos = await consultarPorSede(workerPool, semilla.sedeId);
  for (const evento of eventos.filter((e) => e.tipo === 'pedido.confirmado')) {
    await aplicarPedidoConfirmado(workerPool, evento as Parameters<typeof aplicarPedidoConfirmado>[1]);
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((idUsuario) => window.localStorage.setItem('myrest.idUsuario', idUsuario), semilla.idUsuario);
});

test.describe('tomar y marcar listo', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((idTerminal) => window.localStorage.setItem('myrest.idTerminal', idTerminal), semilla.idTerminal);
  });

  test('tomar un ítem y marcarlo listo con PIN, desde la pantalla de la estación', async ({ page }) => {
    await page.goto('/pedidos/nuevo');
    await page.getByRole('button', { name: /^1 pollo/ }).click();
    await page.getByRole('button', { name: 'Enviar a cocina' }).click();
    await expect(page.getByText('Pedido enviado a cocina')).toBeVisible();

    await relevarPedidosConfirmados();

    await page.goto(`/cocina/${semilla.idEstacion}`);
    await page.getByRole('button', { name: 'Tomar' }).click();
    await expect(page.getByText('en_preparacion')).toBeVisible();

    await page.getByPlaceholder('PIN').fill('0000');
    await page.getByRole('button', { name: 'Marcar listo' }).click();
    await expect(page.getByText(/no se pudo marcar listo|incorrecto/i)).toBeVisible();
    await expect(page.getByText('en_preparacion')).toBeVisible();

    await page.getByPlaceholder('PIN').fill(semilla.pin);
    await page.getByRole('button', { name: 'Marcar listo' }).click();
    await expect(page.getByText('listo')).toBeVisible();

    // Despacho encuentra un problema y lo devuelve a su estación con un
    // motivo del catálogo (ticket 39): vuelve a "nuevo", listo para
    // rehacerse.
    await page.getByRole('combobox').selectOption({ label: 'Pollo frío' });
    await page.getByRole('button', { name: 'Devolver' }).click();
    await expect(page.locator('[data-testid="item-cocina"][data-estado="nuevo"]')).toBeVisible();
  });
});

test('confirmar un pedido en caja lo muestra en la pantalla de la estación correcta', async ({ page }) => {
  await page.goto('/pedidos/nuevo');
  await page.getByRole('button', { name: /^1 pollo/ }).click();
  await page.getByRole('button', { name: 'Enviar a cocina' }).click();
  await expect(page.getByText('Pedido enviado a cocina')).toBeVisible();

  await relevarPedidosConfirmados();

  await page.goto(`/cocina/${semilla.idEstacion}`);
  // .last(): orden por creado_en, y la prueba anterior del mismo archivo
  // deja su propio ítem "nuevo" (devuelto desde despacho) en esta estación.
  await expect(page.locator('[data-testid="item-cocina"][data-estado="nuevo"]').last().getByText('1 pollo × 1')).toBeVisible();
});
