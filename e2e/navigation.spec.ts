import { test, expect } from '@playwright/test'

test('o endereço antigo do banco de horas abre o dashboard', async ({ page }) => {
  await page.goto('/relatorios/banco')
  await expect(page).toHaveURL(/\/dashboard\/banco$/)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Banco de Horas', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Intervalos de Almoço' }).click()
  await expect(page).toHaveURL(/\/relatorios\/almoco$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/dashboard\/banco$/)
})
