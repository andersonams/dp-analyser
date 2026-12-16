import { expect, test } from '@playwright/test'

test('mostra a situação de revisão de cada rascunho', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001'
  const drafts = [
    { id: '00000000-0000-4000-8000-000000000002', created_at: '2026-12-06', period_start: '2026-12-01', period_end: '2026-12-05', pending_count: 2 },
    { id: '00000000-0000-4000-8000-000000000003', created_at: '2026-12-07', period_start: '2026-11-01', period_end: '2026-11-30', pending_count: 0 }
  ]
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa de teste' }] })
    if (path.endsWith('/imports')) return route.fulfill({ json: drafts })
    if (path.endsWith('/employments')) return route.fulfill({ json: [] })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/importacoes')
  const pending = page.locator('.draft-row').filter({ hasText: 'Importação de 06/12/2026' })
  const clear = page.locator('.draft-row').filter({ hasText: 'Importação de 07/12/2026' })
  await expect(pending.getByText('Revisão pendente · 2 pendências')).toBeVisible()
  await expect(clear.getByText('Sem pendências de revisão')).toBeVisible()
  await expect(pending).toHaveAttribute('href', `/importacoes/${drafts[0]!.id}`)
  await page.setViewportSize({ width: 375, height: 800 })
  await expect(pending.getByText('Revisão pendente · 2 pendências')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
