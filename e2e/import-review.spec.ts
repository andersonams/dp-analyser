import { expect, test } from '@playwright/test'

test('destaca os campos alterados na comparação de jornadas', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000002'
  const draft = { id, revision: 1, period_start: '2026-12-01', period_end: '2026-12-05', created_at: '2026-12-06', unresolved: [], candidates: [], decisions: [], payload: { people: [], diagnostics: [] }, facts: [{ id: 'source-1', version_id: 'version-1', status: 'different', name: 'Pessoa de teste', kind: 'journey', page: 2, source_date: '2026-12-05', before: { punches: [480, 720], schedule: [480, 1020], observation: '' }, after: { punches: [490, 720], schedule: [480, 1020], observation: '' }, previous_origins: [{ importId: 'anterior', page: 3 }] }] }
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa de teste' }] })
    if (path.endsWith('/employments') || path.endsWith('/imports')) return route.fulfill({ json: [] })
    if (path.endsWith('/' + id)) return route.fulfill({ json: draft })
    return route.fulfill({ status: 404 })
  })
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/importacoes/' + id)
  const previous = page.getByRole('region', { name: 'Valor anterior' })
  const current = page.getByRole('region', { name: 'Novo valor' })
  await expect(previous.getByText('08:00 · 12:00')).toBeVisible()
  await expect(previous.getByText('Importação anterior · página 3')).toBeVisible()
  await expect(current.getByText('08:10 · 12:00')).toBeVisible()
  await expect(current.getByText('Alterado')).toHaveCount(1)
  await expect(current.getByText('08:00 · 17:00')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('orienta a revisão e atualiza pendências após decisões', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000002'
  const draft: any = { id, revision: 1, period_start: '2026-12-01', period_end: '2026-12-05', created_at: '2026-12-06', unresolved: [{ page: 1, name: 'Pessoa de teste', reason: 'Matrícula ausente' }], candidates: [], decisions: [], payload: { people: [], diagnostics: [] }, facts: [{ id: 'source-1', version_id: 'version-1', status: 'different', name: 'Pessoa de teste', registration: '', kind: 'balance', page: 1, source_date: '2026-12-05', before: { minutes: -60 }, after: { minutes: 120 }, previous_origins: [] }] }
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa de teste' }] })
    if (path.endsWith('/employments')) return route.fulfill({ json: [] })
    if (path.endsWith('/imports')) return route.fulfill({ json: [] })
    if (path.endsWith('/identity')) { draft.unresolved = []; draft.revision++; return route.fulfill({ json: { revision: draft.revision } }) }
    if (path.endsWith('/decisions')) { draft.decisions.push({ revision: ++draft.revision, author: 'teste', created_at: '2026-12-06', content: { sourceId: 'source-1', choice: 'accept' } }); return route.fulfill({ json: { revision: draft.revision } }) }
    if (path.endsWith('/' + id)) return route.fulfill({ json: draft })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/importacoes/' + id)
  await expect(page.getByRole('heading', { name: '2 pendências para revisar' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Valor anterior' }).getByText('-01:00')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Novo valor' }).getByText('02:00')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Novo valor' }).getByText('Alterado')).toBeVisible()
  await page.getByLabel('Vínculo na empresa').selectOption('new')
  await page.getByRole('button', { name: 'Confirmar Vínculo' }).click()
  await expect(page.getByRole('heading', { name: '1 pendência para revisar' })).toBeVisible()
  await page.getByRole('button', { name: 'Aceitar Valor' }).click()
  await expect(page.getByRole('heading', { name: 'Revisão sem pendências' })).toBeVisible()
  await expect(page.getByText('Nenhuma divergência aguardando decisão.')).toBeVisible()
})

test('mostra dados salvos e decisões com busca e filtro por empresa', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000002'
  const person = (name: string, origin: string, pageNumber: number) => ({ name, company: origin, cpf: '52998224725', page: pageNumber, balance: '-01:35', periodEnd: '05/12/2026', rows: [{ date: '01/12/2026', punches: ['08:00', '12:00'], schedule: null, observation: 'Home Office', reason: '' }] })
  const draft = { id, revision: 2, period_start: '2026-12-01', period_end: '2026-12-05', created_at: '2026-12-06', unresolved: [], candidates: [], decisions: [{ revision: 2, author: 'dp@example.invalid', created_at: '2026-12-06', content: { sourceId: 'source-1', versionId: 'version-1', choice: 'accept' } }], payload: { people: [person('Ana Teste', 'Origem A', 1), person('Bruno Teste', 'Origem B', 2)], diagnostics: [] }, facts: [{ id: 'source-1', version_id: 'version-1', status: 'different', name: 'Ana Teste', kind: 'balance', page: 1, source_date: '2026-12-05', before: { minutes: -60 }, after: { minutes: 120 }, previous_origins: [] }] }
  let writes = 0
  await page.route('**/api/**', async route => {
    if (route.request().method() !== 'GET') writes++
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa de teste' }] })
    if (path.endsWith('/employments') || path.endsWith('/imports')) return route.fulfill({ json: [] })
    if (path.endsWith('/' + id)) return route.fulfill({ json: draft })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/importacoes/' + id)
  await page.getByText('Ver dados importados e decisões anteriores').click()
  await expect(page.getByText('Ana Teste · saldo de 05/12/2026')).toBeVisible()
  await expect(page.getByText('Aceita · Página 1 · dp@example.invalid · 06/12/2026')).toBeVisible()
  const records = page.getByRole('region', { name: 'Pessoas importadas' })
  await records.getByLabel('Empresa de origem').selectOption({ label: 'Origem B' })
  await expect(records.locator('.preview-entry')).toHaveCount(1)
  await records.getByLabel('Buscar pessoa ou página').fill('Bruno')
  await records.locator('.preview-entry summary').click()
  await expect(records.getByText('Home Office')).toBeVisible()
  await expect(records.getByText('***.***.***-25')).toBeVisible()
  expect(writes).toBe(0)
})

test('aplica decisão a todos os registros pendentes com revisões sucessivas', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000002'
  const draft: any = { id, revision: 1, period_start: '2026-12-01', period_end: '2026-12-05', created_at: '2026-12-06', unresolved: [], candidates: [], decisions: [], payload: { people: [], diagnostics: [] }, facts: [1, 2].map(n => ({ id: `s${n}`, version_id: `v${n}`, status: 'different', name: `Pessoa ${n}`, kind: 'balance', page: n, source_date: '2026-12-05', before: { minutes: 60 }, after: { minutes: 120 }, previous_origins: [] })) }
  const sent: any[] = []
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa' }] })
    if (path.endsWith('/employments') || path.endsWith('/imports')) return route.fulfill({ json: [] })
    if (path.endsWith('/decisions')) { const body = route.request().postDataJSON(); sent.push(body); draft.decisions.push({ revision: ++draft.revision, author: 'DP', created_at: '2026-12-06', content: body.decision }); return route.fulfill({ json: { revision: draft.revision } }) }
    if (path.endsWith('/' + id)) return route.fulfill({ json: draft })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/importacoes/' + id)
  await page.getByRole('button', { name: 'Recusar Todos' }).click()
  await expect(page.getByText('2 registros atualizados.')).toBeVisible()
  expect(sent.map(item => [item.revision, item.decision.choice])).toEqual([[1, 'reject'], [2, 'reject']])
  await expect(page.getByText('Nenhuma divergência aguardando decisão.')).toBeVisible()
})

test('mantém em lote apenas ocorrências com justificativa', async ({ page }) => {
  const company = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000002'
  const occurrence = (key: string, observation: string) => ({ key, name: 'Pessoa', date: key.split(':')[1], page: 1, punches: [], observation, reason: 'Conferir jornada' })
  const draft: any = { id, revision: 1, period_start: '2026-12-01', period_end: '2026-12-05', created_at: '2026-12-06', unresolved: [], candidates: [], decisions: [], payload: { people: [], diagnostics: [] }, facts: [], bank_review: { fingerprint: 'abc', diagnostics: [], occurrences: [occurrence('1:01/12/2026', 'Atestado'), occurrence('1:02/12/2026', '  '), occurrence('1:03/12/2026', 'Feriado')] } }
  const sent: any[] = []
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/companies') return route.fulfill({ json: [{ id: company, name: 'Empresa' }] })
    if (path.endsWith('/employments') || path.endsWith('/imports')) return route.fulfill({ json: [] })
    if (path.endsWith('/bank-review')) { const body = route.request().postDataJSON(); sent.push(body); draft.decisions.push({ revision: ++draft.revision, author: 'DP', created_at: '2026-12-06', content: { kind: 'bank_review', key: body.key, fingerprint: body.fingerprint } }); return route.fulfill({ json: { revision: draft.revision } }) }
    if (path.endsWith('/' + id)) return route.fulfill({ json: draft })
    return route.fulfill({ status: 404 })
  })
  await page.goto('/importacoes/' + id)
  await page.getByRole('button', { name: 'Manter Saldos com Justificativa' }).click()
  await expect(page.locator('.bank-occurrence')).toHaveCount(1)
  expect(sent.map(item => [item.revision, item.key])).toEqual([[1, '1:01/12/2026'], [2, '1:03/12/2026']])
  await expect(page.locator('.bank-occurrence')).toContainText('02/12/2026')
})
