import { test, expect } from '@playwright/test'

test('rotas diretas, atualização e histórico preservam análises locais', async ({ page }) => {
  const outgoing: string[] = []
  page.on('request', request => { if (request.method() !== 'GET') outgoing.push(request.url()) })
  await page.goto('/relatorios/almoco')
  await page.getByLabel('Espelho de ponto em PDF').setInputFiles('artefacts/ALMOÇO.pdf')
  await expect(page.getByTestId('counts')).toBeVisible({ timeout: 30000 })
  await page.getByRole('button', { name: 'Banco de horas' }).click()
  await expect(page).toHaveURL(/\/relatorios\/banco$/)
  await page.goBack()
  await expect(page.getByTestId('counts')).toBeVisible()
  await page.goForward()
  await page.reload()
  await expect(page.locator('#bank-pdf')).toBeVisible()
  await page.goto('/importacoes/00000000-0000-4000-8000-000000000001')
  await expect(page.getByRole('heading', { name: 'Revisar importação' })).toBeVisible()
  expect(outgoing).toEqual([])
})
