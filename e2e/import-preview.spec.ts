import { expect, test } from '@playwright/test'

test('permite conferir e filtrar a prévia sem salvar dados', async ({ page }) => {
  let writes = 0
  await page.route('**/api/**', async route => {
    if (route.request().method() !== 'GET') writes++
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Empresa de teste' }] })
    return route.fulfill({ json: [] })
  })
  await page.goto('/importacoes')
  await page.locator('#import-file').setInputFiles('artefacts/INCORPORAÇÃO.pdf')
  await expect(page.getByText('45 páginas serão importadas')).toBeVisible({ timeout: 30000 })
  await expect(page.locator('.preview-entry')).toHaveCount(45)
  const name = await page.locator('.preview-entry-name strong').first().innerText()
  await page.getByLabel('Buscar pessoa ou página').fill(name)
  await expect(page.locator('.preview-entry')).toHaveCount(1)
  await page.locator('.preview-entry summary').click()
  await expect(page.locator('.preview-entry tbody tr')).toHaveCount(5)
  await expect(page.getByText('Saldo do banco', { exact: false })).toBeVisible()
  expect(writes).toBe(0)
})
