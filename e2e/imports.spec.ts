import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { readFile } from 'node:fs/promises'

test('salva explicitamente e retoma em outra sessão', async ({ browser }) => {
  test.skip(!process.env.DP_E2E_COMPANY_ID, 'Requer ambiente de importação isolado')
  const origin = process.env.DP_E2E_BASE_URL || 'http://localhost:5173'
  const source = await PDFDocument.load(await readFile('artefacts/INCORPORAÇÃO.pdf'))
  const single = await PDFDocument.create()
  single.addPage((await single.copyPages(source, [0]))[0]!)
  const file = { name: 'espelho.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await single.save()) }
  const first = await browser.newContext()
  const page = await first.newPage()
  const writes: string[] = []
  page.on('request', request => { if (request.method() === 'POST' && request.url().includes('/imports')) writes.push(request.url()) })
  await page.goto(origin + '/importacoes')
  if (await page.getByLabel('Trocar empresa').count()) await page.getByLabel('Trocar empresa').selectOption(process.env.DP_E2E_COMPANY_ID!)
  await page.locator('#import-file').setInputFiles(file)
  await expect(page.getByText(/páginas serão importadas/)).toBeVisible({ timeout: 30000 })
  expect(writes).toHaveLength(0)
  await page.getByRole('button', { name: 'Salvar Rascunho' }).click()
  await expect(page).toHaveURL(/\/importacoes\/[0-9a-f-]+$/)
  await expect(page.getByRole('heading', { name: 'Revisar importação' })).toBeVisible()
  const url = page.url()
  expect(writes).toHaveLength(1)
  const second = await browser.newContext()
  const other = await second.newPage()
  await other.goto(url)
  await expect(other.getByRole('heading', { name: 'Revisar importação' })).toBeVisible()
  await other.getByRole('link', { name: 'Voltar para importações' }).click()
  await other.locator('#import-file').setInputFiles(file)
  await expect(other.getByText(/páginas serão importadas/)).toBeVisible()
  await expect(other.getByText('Este arquivo já foi importado', { exact: true })).toBeVisible()
  await other.getByRole('link', { name: 'Abrir rascunho existente' }).click()
  await expect(other).toHaveURL(url)
  await expect(other.getByRole('heading', { name: 'Revisar importação' })).toBeVisible()
  await first.close(); await second.close()
})

test('importa páginas de todas as empresas de origem', async ({ page }) => {
  test.skip(!process.env.DP_E2E_COMPANY_ID, 'Requer ambiente de importação isolado')
  await page.goto((process.env.DP_E2E_BASE_URL || 'http://localhost:5173') + '/importacoes')
  if (await page.getByLabel('Trocar empresa').count()) await page.getByLabel('Trocar empresa').selectOption(process.env.DP_E2E_COMPANY_ID!)
  await page.locator('#import-file').setInputFiles('artefacts/INCORPORAÇÃO.pdf')
  await expect(page.getByText('45 páginas serão importadas')).toBeVisible({ timeout: 30000 })
  let payload: { employer: string, people: { company: string }[] } | undefined
  await page.route('**/api/companies/*/imports', async route => {
    if (route.request().method() === 'POST') { payload = route.request().postDataJSON(); await route.abort() }
    else await route.continue()
  })
  await page.getByRole('button', { name: 'Salvar Rascunho' }).click()
  expect(payload?.people).toHaveLength(45)
  expect(new Set(payload?.people.map(person => person.company)).size).toBeGreaterThan(1)
})
