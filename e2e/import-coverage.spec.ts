import { expect, test } from '@playwright/test'

test('mostra datas encontradas, lacunas e rascunhos ao navegar entre meses', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001', draft = '00000000-0000-4000-8000-000000000002'
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00'))
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa de teste' }] })
    if (url.pathname.endsWith('/import-coverage')) return route.fulfill({ json: url.searchParams.get('month') === '2026-12' ? [{ date: '2026-12-01', import_id: draft }, { date: '2026-12-03', import_id: draft }] : [] })
    if (url.pathname.endsWith('/imports')) return route.fulfill({ json: [{ id: draft, created_at: '2026-12-06', period_start: '2026-12-01', period_end: '2026-12-03', pending_count: 1 }] })
    if (url.pathname.endsWith('/employments')) return route.fulfill({ json: [] })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/importacoes')
  const panel = page.getByRole('region', { name: 'Cobertura das importações' })
  await expect(panel.getByText('01, 03', { exact: false })).toBeVisible()
  await expect(panel.getByText('02, 04–31', { exact: false })).toBeVisible()
  await panel.getByRole('button', { name: '03/12/2026: com dados encontrados' }).click()
  await expect(panel.getByText('03/12/2026 · Com dados encontrados')).toBeVisible()
  await expect(panel.getByRole('link', { name: /Importação de 06\/12\/2026.*Revisão pendente/ })).toHaveAttribute('href', `/importacoes/${draft}?empresa=${company}`)
  await panel.getByRole('button', { name: '02/12/2026: sem dados encontrados' }).click()
  await expect(panel.getByText('Nenhuma jornada foi encontrada nesta data nos rascunhos salvos.')).toBeVisible()
  await panel.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(panel.getByText('novembro de 2026')).toBeVisible()
  await expect(panel.getByText('01–30')).toBeVisible()
  await page.setViewportSize({ width: 375, height: 800 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
