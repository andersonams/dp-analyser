import { expect, test } from '@playwright/test'

test('limpa a prévia ao voltar e avisa quando o mesmo arquivo já existe', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000002'
  const draft = { id, revision: 1, period_start: '2026-12-01', period_end: '2026-12-05', created_at: '2026-12-06', unresolved: [], candidates: [], decisions: [], payload: { people: [], diagnostics: [] }, facts: [] }
  let saved = false, writes = 0
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa de teste' }] })
    if (path.includes('/imports/lookup/')) return route.fulfill({ json: { import: saved ? { id, created_at: '2026-12-06' } : null } })
    if (path.endsWith('/employments')) return route.fulfill({ json: [] })
    if (path.endsWith('/imports') && route.request().method() === 'POST') { writes++; saved = true; return route.fulfill({ status: 201, json: { id, resumed: false } }) }
    if (path.endsWith('/imports')) return route.fulfill({ json: saved ? [draft] : [] })
    if (path.endsWith('/' + id)) return route.fulfill({ json: draft })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/importacoes')
  await page.locator('#import-file').setInputFiles('artefacts/INCORPORAÇÃO.pdf')
  await expect(page.getByText('45 páginas serão importadas')).toBeVisible({ timeout: 30000 })
  await expect(page.getByText('Se outro arquivo tiver dias em comum, a comparação será mostrada na revisão após salvar o rascunho.')).toBeVisible()
  await page.getByRole('button', { name: 'Salvar Rascunho' }).click()
  await expect(page).toHaveURL(new RegExp(`/importacoes/${id}$`))
  await page.goBack()
  await expect(page).toHaveURL(/\/importacoes$/)
  await expect(page.locator('#import-file')).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Salvar Rascunho' })).toHaveCount(0)
  await page.locator('#import-file').setInputFiles('artefacts/INCORPORAÇÃO.pdf')
  await expect(page.getByText('Este arquivo já foi importado', { exact: true })).toBeVisible({ timeout: 30000 })
  await expect(page.locator('.notice-warning').filter({ hasText: 'Este arquivo já foi importado' })).toBeVisible()
  await expect(page.getByText(/Este PDF é idêntico ao arquivo do rascunho/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Abrir rascunho existente' })).toHaveAttribute('href', `/importacoes/${id}`)
  expect(writes).toBe(1)
  await page.getByRole('link', { name: 'Abrir rascunho existente' }).click()
  await page.goBack()
  await expect(page.locator('#import-file')).toHaveValue('')
  await expect(page.getByText('Este arquivo já foi importado', { exact: true })).toHaveCount(0)
})
