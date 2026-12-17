import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { readBankPdf } from '../server/pdf-reader'

test('permite conferir e filtrar a prévia sem salvar dados', async ({ page }) => {
  const parsed = await readBankPdf(await readFile('artefacts/INCORPORAÇÃO.pdf'))
  let writes = 0
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/imports') && route.request().method() === 'POST') writes++
    if (path === '/api/companies') return route.fulfill({ json: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Empresa de teste' }] })
    if (path.endsWith('/import-previews')) return route.fulfill({ json: { id: '00000000-0000-4000-8000-000000000002', ...parsed } })
    if (path.includes('/lookup/')) return route.fulfill({ json: { import: null } })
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

test('avisa sobre mudança de tipo antes de salvar o rascunho', async ({ page }) => {
  const parsed = await readBankPdf(await readFile('artefacts/INCORPORAÇÃO.pdf'))
  const company = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000002'
  let saved: any = null
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa de teste' }] })
    if (path.endsWith('/import-previews')) return route.fulfill({ json: { id, ...parsed } })
    if (path.endsWith('/import-category-check')) return route.fulfill({ json: [{ id, name: 'Pessoa Existente', category: 'obra' }] })
    if (path.endsWith('/lookup/' + 'x')) return route.fulfill({ json: { import: null } })
    if (path.includes('/lookup/')) return route.fulfill({ json: { import: null } })
    if (path.endsWith('/imports') && route.request().method() === 'POST') { saved = route.request().postDataJSON(); return route.fulfill({ json: { id } }) }
    if (path.endsWith('/' + id)) return route.fulfill({ json: { id, revision: 1, unresolved: [], candidates: [], decisions: [], facts: [], payload: { people: [], diagnostics: [] } } })
    return route.fulfill({ json: [] })
  })
  await page.goto('/importacoes')
  await page.locator('#import-file').setInputFiles('artefacts/INCORPORAÇÃO.pdf')
  await expect(page.getByText('45 páginas serão importadas')).toBeVisible({ timeout: 30000 })
  await page.getByRole('radio', { name: /Incorporação/ }).check()
  await page.getByRole('button', { name: 'Salvar Rascunho' }).click()
  await expect(page.getByText('Tipo diferente do registrado')).toBeVisible()
  await expect(page.getByText('Pessoa Existente')).toBeHidden()
  await page.getByText('Ver pessoas com tipo diferente').click()
  await expect(page.getByText('Pessoa Existente')).toBeVisible()
  expect(saved).toBeNull()
  await page.getByRole('button', { name: 'Confirmar Alterações e Salvar' }).click()
  await expect.poll(() => saved).not.toBeNull()
  expect(saved.category).toBe('incorporacao')
  expect(saved.confirmedCategories).toEqual([{ id, category: 'obra' }])
})
