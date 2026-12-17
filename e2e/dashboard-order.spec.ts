import { expect, test } from '@playwright/test'
test('ordena variações com indisponíveis ao final e mantém busca', async ({ page }) => {
  const company = 'c', people = [
    { employment_id: 'a', name: 'Ana', data: { cutoff: '2026-12-12', balance: 0, monthlyChange: null, previousChange: null } },
    { employment_id: 'b', name: 'Bruno', data: { cutoff: '2026-12-12', balance: 100, monthlyChange: 100, previousChange: -10 } },
    { employment_id: 'c', name: 'Caio', data: { cutoff: '2026-12-12', balance: -100, monthlyChange: -100, previousChange: 10 } }
  ]
  await page.route('**/api/**', route => route.fulfill({ json: new URL(route.request().url()).pathname === '/api/companies' ? [{ id: company, name: 'Empresa' }] : { publication: 'p', people, series: [], company: { cutoff: '2026-12-12', population: 3, positive: 100, negative: -100, monthlyChange: 0, monthlyPopulation: [], growth: { percent: null, population: [], excluded: [] }, workload: { percent: null, population: [], excluded: [] }, history: [] } } }))
  await page.goto('/dashboard/banco')
  const rows = page.locator('.dashboard-table').last().locator('tbody tr')
  await page.getByLabel('Ordenar por').selectOption('monthly_up')
  await expect(rows.locator('td:first-child')).toHaveText(['Bruno', 'Caio', 'Ana'])
  await page.getByLabel('Ordenar por').selectOption('monthly_down')
  await expect(rows.locator('td:first-child')).toHaveText(['Caio', 'Bruno', 'Ana'])
  await page.getByLabel('Buscar pessoa').fill('bruno')
  await expect(rows.locator('td:first-child')).toHaveText(['Bruno'])
})

test('pagina pessoas e volta à primeira página ao buscar', async ({ page }) => {
  const people = Array.from({ length: 13 }, (_, i) => ({ employment_id: String(i), name: `Pessoa ${String(i + 1).padStart(2, '0')}`, data: { cutoff: '2026-12-12', balance: i, monthlyChange: null, previousChange: null } }))
  await page.route('**/api/**', route => route.fulfill({ json: new URL(route.request().url()).pathname === '/api/companies' ? [{ id: 'c', name: 'Empresa' }] : { publication: 'p', people, series: [], company: { cutoff: '2026-12-12', population: 13, positive: 78, negative: 0, monthlyChange: null, monthlyPopulation: [], growth: { percent: null, population: [], excluded: [] }, workload: { percent: null, population: [], excluded: [] }, history: [] } } }))
  await page.goto('/dashboard/banco')
  const rows = page.locator('.dashboard-table').last().locator('tbody tr')
  await expect(rows).toHaveCount(10)
  await page.getByRole('button', { name: 'Próxima' }).click()
  await expect(rows).toHaveCount(3)
  await expect(page.getByText('Página 2 de 2')).toBeVisible()
  await page.getByLabel('Buscar pessoa').fill('Pessoa 01')
  await expect(rows).toHaveCount(1)
  await expect(page.getByText('Página 1 de 1')).toBeVisible()
})
