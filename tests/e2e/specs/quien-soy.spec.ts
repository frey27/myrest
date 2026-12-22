import { test, expect } from '@playwright/test';

test('sin usuario elegido, la pantalla redirige a "quién soy"; al elegir uno, entra a la carta', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveURL(/\/quien-soy$/);
  await expect(page.getByRole('button', { name: 'Mozo e2e' })).toBeVisible();

  await page.getByRole('button', { name: 'Mozo e2e' }).click();

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Carta' })).toBeVisible();
});
