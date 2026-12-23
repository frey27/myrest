import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { ARCHIVO_SEMILLA } from '../seed-file.mjs';

const semilla = JSON.parse(readFileSync(ARCHIVO_SEMILLA, 'utf8')) as {
  sedeId: string;
  idUsuario: string;
  idProducto: string;
  apiBaseUrl: string;
};

async function obtenerProductoPorApi(nombre: string): Promise<{ precio: number; estado: string } | undefined> {
  const respuesta = await fetch(`${semilla.apiBaseUrl}/productos?buscar=${encodeURIComponent(nombre)}`, {
    headers: { 'x-sede-id': semilla.sedeId, 'x-usuario-id': semilla.idUsuario },
  });
  const productos = (await respuesta.json()) as { nombre: string; precio: number; estado: string }[];
  return productos.find((p) => p.nombre === nombre);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript((idUsuario) => window.localStorage.setItem('myrest.idUsuario', idUsuario), semilla.idUsuario);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Carta' })).toBeVisible();
});

test('editar un precio desde la pantalla lo refleja la API', async ({ page }) => {
  const precioBoton = page.getByRole('button', { name: /^S\/ /, exact: false }).first();
  await precioBoton.click();

  const campo = page.locator('input[type="number"]');
  await campo.fill('75.00');
  await campo.press('Enter');

  await expect(precioBoton).toHaveText('S/ 75.00');

  await expect.poll(async () => (await obtenerProductoPorApi('1 pollo'))?.precio).toBe(7500);
});

test('buscar filtra la lista sin recargar la página', async ({ page }) => {
  await expect(page.getByText('Gaseosa 1.5L')).toBeVisible();

  await page.getByPlaceholder('Buscar producto...').fill('pollo');

  await expect(page.getByText('Gaseosa 1.5L')).toHaveCount(0);
  await expect(page.getByText('1 pollo')).toBeVisible();
});

test('marcar agotado y reactivar cambia el estado sin salir de la lista', async ({ page }) => {
  const tarjeta = page.getByTestId('producto-card').filter({ hasText: 'Gaseosa 1.5L' });

  await tarjeta.getByRole('button', { name: 'Marcar agotado' }).click();
  await expect(tarjeta.getByText('Agotado')).toBeVisible();
  // La UI ya muestra "Agotado" (su propio GET ya lo reflejó), pero este GET
  // aparte puede llegar unos milisegundos antes a un servidor ocupado —
  // expect.poll tolera ese margen en vez de fallar por una carrera de
  // la prueba, no de la aplicación.
  await expect.poll(async () => (await obtenerProductoPorApi('Gaseosa 1.5L'))?.estado).toBe('agotado');

  await tarjeta.getByRole('button', { name: 'Reactivar' }).click();
  await expect(tarjeta.getByText('Activo')).toBeVisible();
  await expect.poll(async () => (await obtenerProductoPorApi('Gaseosa 1.5L'))?.estado).toBe('activo');
});
