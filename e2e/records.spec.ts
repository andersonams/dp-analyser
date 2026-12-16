import { expect, test } from '@playwright/test'

test('lista pessoas e abre o histórico individual com filtros e origem', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001', importId = '00000000-0000-4000-8000-000000000002', personId = '00000000-0000-4000-8000-000000000003'
  const person = { id: personId, name: 'Ana Teste', registration: null, cpf_masked: '***.***.***-25', employers: ['Origem A'], record_count: 31 }
  let writes = 0
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url())
    if (request.method() !== 'GET') writes++
    if (url.pathname === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa de teste' }] })
    if (url.pathname.endsWith('/people/' + personId)) return route.fulfill({ json: { person } })
    if (url.pathname.endsWith('/people')) return route.fulfill({ json: { people: [person], total: 1, page: 1, pageSize: 30, pendingIdentities: 1 } })
    if (url.pathname.endsWith('/records')) {
      const kind = url.searchParams.get('kind'), pageNumber = Number(url.searchParams.get('page'))
      expect(url.searchParams.get('personId')).toBe(personId)
      const item = { id: 'record-1', kind: kind === 'balance' ? 'balance' : 'journey', civil_date: '2026-12-05', content: kind === 'balance' ? { minutes: -95, sign: -1 } : { punches: [480, 720], schedule: null, observation: 'Home Office' }, sources: [{ importId, page: 3, status: 'new' }] }
      const items = kind === 'balance' ? [item] : [item, { ...item, id: 'record-2', content: { punches: [485, 720], schedule: null, observation: '' } }, { ...item, id: 'record-3', civil_date: '2026-11-30' }]
      return route.fulfill({ json: { records: items, total: 31, page: pageNumber, pageSize: 30, pendingIdentities: 1 } })
    }
    return route.fulfill({ status: 404 })
  })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/registros')
  await expect(page.getByRole('heading', { name: 'Pessoas e registros' })).toBeVisible()
  await expect(page.getByText('Ana Teste')).toBeVisible()
  await expect(page.getByText('CPF ***.***.***-25')).toBeVisible()
  await expect(page.getByText('Home Office')).toHaveCount(0)
  await expect(page.getByText(/aguardam identificação/)).toBeVisible()
  await page.getByLabel('Nome da pessoa').fill('Ana')
  await page.getByRole('button', { name: 'Buscar' }).click()
  await page.getByRole('link', { name: /Ana Teste/ }).click()
  await expect(page).toHaveURL(new RegExp(`/registros/${personId}\\?empresa=${company}$`))
  await expect(page.getByRole('heading', { name: 'Ana Teste' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Dezembro de 2026' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Novembro de 2026' })).toBeVisible()
  await expect(page.locator('.timeline-row')).toHaveCount(3)
  await expect(page.getByText('08:00 · 12:00').first()).toBeVisible()
  await expect(page.getByText('08:05 · 12:00')).toBeVisible()
  const columnPositions = await page.locator('.timeline-row').evaluateAll(rows => [rows[0], rows[rows.length - 1]].map(row => [...row!.querySelectorAll('td')].map(cell => cell.getBoundingClientRect().left)))
  expect(columnPositions[0]).toHaveLength(4)
  for (let column = 0; column < 4; column++) expect(Math.abs(columnPositions[0]![column]! - columnPositions[1]![column]!)).toBeLessThan(1)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByLabel('Tipo').selectOption('balance')
  await expect(page.getByText('-01:35')).toBeVisible()
  await page.getByText('Ver origem em 1 página(s)').click()
  await expect(page.getByRole('link', { name: 'Abrir rascunho' })).toHaveAttribute('href', `/importacoes/${importId}?empresa=${company}`)
  await page.getByRole('button', { name: 'Próxima →' }).click()
  await expect(page.getByText('Página 2 de 2')).toBeVisible()
  await page.getByRole('link', { name: '← Voltar para pessoas' }).click()
  await expect(page.getByText('Ana Teste')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(writes).toBe(0)
})
