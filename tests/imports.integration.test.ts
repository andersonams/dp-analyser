import Fastify from 'fastify'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { migrate } from '../server/migrate'
import { ensureSystemUser } from '../server/auth'
import { importRoutes } from '../server/imports'
import { publicationRoutes } from '../server/publications'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

const databaseUrl = process.env.TEST_IMPORT_DATABASE_URL

describe.skipIf(!databaseUrl)('importação com banco isolado', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl })
  const app = Fastify()
  let company: string
  const person = (dates: string[], company = 'Origem A', punches = ['08:00', '12:00']) => ({
    company, cpf: '52998224725', role: 'Pedreiro', admission: '01/01/2020', name: 'Pessoa Teste', page: 1, periodEnd: '', balance: '',
    rows: dates.map(date => ({ name: 'Pessoa Teste', registration: '1', page: 1, date, punches, observation: '', reason: '', schedule: null }))
  })
  const payload = (hash: string, people: ReturnType<typeof person>[]) => ({ fileHash: hash.repeat(64), readerVersion: '2', employer: 'JERONIMO DA VEIGA', category: 'obra' as const, confirmedCategories: [], people, diagnostics: [] })
  const post = async (body: ReturnType<typeof payload>) => {
    const id = randomUUID()
    await pool.query("INSERT INTO import_previews(id,company_id,author_id,file_hash,reader_version,payload) VALUES($1,$2,'00000000-0000-4000-8000-000000000001',$3,$4,$5)", [id, company, body.fileHash, body.readerVersion, { employer: body.employer, people: body.people, diagnostics: body.diagnostics }])
    return app.inject({ method: 'POST', url: `/api/companies/${company}/imports`, payload: { previewId: id, category: body.category, confirmedCategories: body.confirmedCategories } })
  }
  const detail = async (id: string) => (await app.inject({ method: 'GET', url: `/api/companies/${company}/imports/${id}` })).json()
  beforeAll(async () => {
    await migrate(pool)
    await ensureSystemUser(pool)
    company = (await pool.query('SELECT id FROM companies LIMIT 1')).rows[0].id
    importRoutes(app, pool)
    publicationRoutes(app, pool)
    await app.ready()
  })
  afterAll(async () => { await app.close(); await pool.end() })

  it('extrai PDF na API, descarta os bytes e aceita apenas a prévia vinculada', async () => {
    const bytes = await readFile('artefacts/INCORPORAÇÃO.pdf')
    const preview = await app.inject({ method: 'POST', url: `/api/companies/${company}/import-previews`, headers: { 'content-type': 'application/pdf' }, payload: bytes })
    expect(preview.statusCode).toBe(200)
    expect(preview.json().people).toHaveLength(45)
    expect(preview.json().people[0].periodEnd).toBe('05/12/2026')
    const saved = await pool.query('SELECT payload FROM import_previews WHERE id=$1', [preview.json().id])
    expect(saved.rows[0].payload.people).toHaveLength(45)
    expect(JSON.stringify(saved.rows[0].payload)).not.toContain('%PDF-')
    const tampered = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports`, payload: { previewId: randomUUID(), category: 'obra', confirmedCategories: [], people: preview.json().people } })
    expect(tampered.statusCode).toBe(409)
    expect((await pool.query('SELECT count(*)::int AS n FROM imports')).rows[0].n).toBe(0)
  })

  it('migra um banco com rascunho sem publicar fatos implicitamente', async () => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('CREATE SCHEMA migration_draft_test')
      await client.query('SET LOCAL search_path TO migration_draft_test, public')
      for (const name of ['001_initial.sql', '002_imports.sql', '003_source_comparison.sql', '004_reader_candidates.sql', '005_cpf_origin.sql']) {
        await client.query(await readFile(new URL(`../server/migrations/${name}`, import.meta.url), 'utf8'))
      }
      await client.query("INSERT INTO companies VALUES ('00000000-0000-0000-0000-000000000001', 'Empresa')")
      await client.query("INSERT INTO users VALUES ('00000000-0000-0000-0000-000000000002', 'teste@example.test', 'x')")
      await client.query("INSERT INTO imports(id, company_id, file_hash, reader_version, author_id, payload) VALUES ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'hash', '1', '00000000-0000-0000-0000-000000000002', '{}')")
      await client.query(await readFile(new URL('../server/migrations/006_dashboard_publications.sql', import.meta.url), 'utf8'))
      expect((await client.query('SELECT count(*)::int AS n FROM imports')).rows[0].n).toBe(1)
      for (const table of ['publications', 'publication_facts', 'current_published_facts', 'publication_aggregates']) {
        expect((await client.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n).toBe(0)
      }
    } finally {
      await client.query('ROLLBACK')
      client.release()
    }
  })

  it('identifica por CPF, retoma arquivo idêntico e classifica sobreposições e divergências', async () => {
    const initial = payload('a', [person(['01/12/2026', '02/12/2026'])])
    const first = await post(initial)
    expect(first.statusCode).toBe(201)
    const firstId = first.json().id
    expect((await detail(firstId)).facts.map((f: { status: string }) => f.status)).toEqual(['new', 'new'])
    const repeated = await post(initial)
    expect(repeated.statusCode).toBe(200)
    expect(repeated.json()).toMatchObject({ id: firstId, resumed: true })
    expect((await pool.query('SELECT count(*)::int AS total FROM imports')).rows[0].total).toBe(1)
    const lookup = await app.inject({ method: 'GET', url: `/api/companies/${company}/imports/lookup/${'a'.repeat(64)}` })
    expect(lookup.json().import.id).toBe(firstId)
    const inconsistent = await post(payload('a', [person(['01/12/2026'], 'Origem A', ['09:00', '12:00'])]))
    expect(inconsistent.statusCode).toBe(409)

    const overlap = await post(payload('b', [person(['02/12/2026', '03/12/2026'], 'Origem B')]))
    expect(overlap.statusCode).toBe(201)
    const overlapDetail = await detail(overlap.json().id)
    expect(overlapDetail.facts.map((f: { source_date: string, status: string }) => [String(f.source_date).slice(0, 10), f.status])).toEqual([['2026-12-02', 'equal'], ['2026-12-03', 'new']])
    expect((await pool.query('SELECT count(*)::int AS total FROM employments')).rows[0].total).toBe(1)
    expect((await pool.query('SELECT source_company FROM employment_origins ORDER BY source_company')).rows.map(row => row.source_company)).toEqual(['Origem A', 'Origem B'])

    const changed = await post(payload('c', [person(['02/12/2026'], 'Origem A', ['09:00', '12:00'])]))
    expect(changed.statusCode).toBe(201)
    const changedDetail = await detail(changed.json().id)
    expect(changedDetail.facts[0]).toMatchObject({ status: 'different', before: { punches: [480, 720] }, after: { punches: [540, 720] } })
    const uncertain = await post(payload('d', [person(['02/12/2026'])]))
    expect((await detail(uncertain.json().id)).facts[0].status).toBe('uncertain')
  })

  it('recusa corte anterior a uma jornada da mesma página', async () => {
    const invalid = { ...person(['01/12/2026']), periodEnd: '30/11/2026', balance: '04:00' }
    const response = await post({ ...payload('a', [invalid]), fileHash: 'fa'.repeat(32) })
    expect(response.statusCode).toBe(422)
    expect(response.json().error).toContain('posterior à data de corte')
    expect((await pool.query('SELECT 1 FROM imports WHERE file_hash=$1', ['fa'.repeat(32)])).rowCount).toBe(0)
  })

  it('não associa CPF inválido ou CPF com nome conflitante a outra pessoa', async () => {
    await post(payload('a', [person(['01/12/2026', '02/12/2026'])]))
    const invalid = { ...person(['04/12/2026']), cpf: '11111111111' }
    const conflicting = { ...person(['05/12/2026']), name: 'Nome Diferente', rows: person(['05/12/2026']).rows.map(row => ({ ...row, name: 'Nome Diferente' })) }
    for (const [hash, item, reason] of [['e', invalid, 'CPF ausente ou inválido'], ['f', conflicting, 'CPF associado a nome diferente']] as const) {
      const result = await post(payload(hash, [item]))
      expect(result.statusCode).toBe(201)
      const saved = await detail(result.json().id)
      expect(saved.facts).toHaveLength(0)
      expect(saved.unresolved[0].reason).toBe(reason)
    }
    expect((await pool.query('SELECT count(*)::int AS total FROM employments')).rows[0].total).toBe(1)
  })

  it('finaliza revisão sem pendências e repete a publicação sem duplicá-la', async () => {
    const input = { ...person(['09/12/2026']), periodEnd: '09/12/2026', balance: '08:00' }
    const imported = await post(payload('9', [input]))
    const id = imported.json().id
    const revision = (await detail(id)).revision
    const finalize = () => app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision } })
    const first = await finalize()
    expect(first.statusCode).toBe(200)
    expect((await finalize()).json().id).toBe(first.json().id)
    expect((await pool.query('SELECT count(*)::int AS n FROM publications WHERE id=$1', [first.json().id])).rows[0].n).toBe(1)
  })

  it('exige decisões, preserva rejeição e detecta base publicada alterada', async () => {
    const mk = (hash: string, punches: string[]) => post(payload(hash, [person(['15/01/2030'], 'Origem A', punches)]))
    const finalize = (id: string, revision: number) => app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision } })
    const decide = (id: string, record: any, revision: number, choice: string) => app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/decisions`, payload: { revision, decision: { sourceId: record.id, versionId: record.version_id, choice } } })
    const a = (await mk('1', ['08:00', '12:00'])).json().id
    expect((await finalize(a, 1)).statusCode).toBe(200)
    const b = (await mk('2', ['09:00', '12:00'])).json().id
    const bReview = await detail(b)
    expect((await finalize(b, 1)).statusCode).toBe(409)
    expect((await decide(b, bReview.facts[0], 1, 'reject')).statusCode).toBe(200)
    expect((await finalize(b, 1)).statusCode).toBe(409)
    expect((await finalize(b, 2)).statusCode).toBe(200)
    const current = await pool.query("SELECT v.content FROM current_published_facts c JOIN publication_facts p ON p.company_id=c.company_id AND p.publication_id=c.publication_id AND p.fact_id=c.fact_id JOIN facts f ON f.id=c.fact_id JOIN fact_versions v ON v.id=p.version_id WHERE f.civil_date='2030-01-15'")
    expect(current.rows[0].content.punches).toEqual([480, 720])
    const c = (await mk('3', ['10:00', '12:00'])).json().id
    const d = (await mk('4', ['11:00', '12:00'])).json().id
    const cr = await detail(c), dr = await detail(d)
    expect((await decide(c, cr.facts[0], 1, 'accept')).statusCode).toBe(200)
    expect((await decide(d, dr.facts[0], 1, 'accept')).statusCode).toBe(200)
    expect((await finalize(c, 2)).statusCode).toBe(200)
    expect((await finalize(d, 2)).statusCode).toBe(409)
    const other = '99999999-9999-4999-8999-999999999999'
    await pool.query('INSERT INTO companies(id,name) VALUES($1,$2)', [other, 'Outra empresa'])
    expect((await app.inject({ method: 'POST', url: `/api/companies/${other}/imports/${c}/finalize`, payload: { revision: 2 } })).statusCode).toBe(404)
  })

  it('serializa cliques simultâneos e desfaz toda a publicação se o agregado falhar', async () => {
    const input = { ...person(['01/02/2030']), periodEnd: '01/02/2030', balance: '02:00' }
    const id = (await post(payload('5', [input]))).json().id
    const finalize = () => app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision: 1 } })
    await pool.query("CREATE FUNCTION fail_aggregate_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha simulada'; END $$")
    await pool.query('CREATE TRIGGER fail_aggregate_test BEFORE INSERT ON publication_aggregates FOR EACH ROW EXECUTE FUNCTION fail_aggregate_test()')
    try { expect((await finalize()).statusCode).toBe(500) } finally {
      await pool.query('DROP TRIGGER fail_aggregate_test ON publication_aggregates')
      await pool.query('DROP FUNCTION fail_aggregate_test()')
    }
    expect((await pool.query('SELECT count(*)::int AS n FROM publications WHERE import_id=$1', [id])).rows[0].n).toBe(0)
    expect((await pool.query("SELECT count(*)::int AS n FROM current_published_facts c JOIN facts f ON f.id=c.fact_id WHERE f.civil_date='2030-02-01'")).rows[0].n).toBe(0)
    const [first, second] = await Promise.all([finalize(), finalize()])
    expect(first.statusCode).toBe(200)
    expect(second.statusCode).toBe(200)
    expect(second.json().id).toBe(first.json().id)
  })

  it('recalcula a competência seguinte ao corrigir fechamento e preserva cortes entre anos', async () => {
    const create = async (hash: string, date: string, balance: string, dates: string[]) => {
      const id = (await post(payload(hash, [{ ...person(dates), periodEnd: date, balance }]))).json().id
      const review = await detail(id)
      for (const fact of review.facts.filter((item: any) => ['different', 'uncertain'].includes(item.status))) {
        const current = await detail(id)
        expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/decisions`, payload: { revision: current.revision, decision: { sourceId: fact.id, versionId: fact.version_id, choice: 'accept' } } })).statusCode).toBe(200)
      }
      const current = await detail(id)
      const response = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision: current.revision } })
      expect(response.statusCode).toBe(200)
      return response.json().id
    }
    await create('6', '31/12/2031', '06:00', ['29/12/2031', '31/12/2031'])
    await create('7', '05/01/2032', '08:00', ['31/12/2031', '01/01/2032', '05/01/2032'])
    expect((await pool.query("SELECT f.civil_date::text AS date FROM current_published_facts c JOIN facts f ON f.id=c.fact_id WHERE f.kind='journey' AND f.civil_date BETWEEN '2031-12-29' AND '2032-01-05' ORDER BY f.civil_date")).rows.map(row => row.date)).toEqual(['2031-12-29', '2031-12-31', '2032-01-01', '2032-01-05'])
    const before = await app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard?month=2032-01` })
    const oldPublication = before.json().publication
    const employmentId = before.json().people[0].employment_id
    expect(before.json().people[0].data).toMatchObject({ balance: 480, monthlyChange: 120, cutoff: '2032-01-05' })
    const corrected = await create('8', '31/12/2031', '07:00', ['31/12/2031'])
    const after = await app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard?month=2032-01` })
    expect(after.json().publication).toBe(corrected)
    expect(after.json().people[0].data).toMatchObject({ balance: 480, monthlyChange: 60, cutoff: '2032-01-05' })
    expect(after.json().series.some((item: any) => item.month === '2031-12')).toBe(true)
    const oldDetail = await app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard/${employmentId}?month=2032-01&publication=${oldPublication}` })
    const newDetail = await app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard/${employmentId}?month=2032-01&publication=${corrected}` })
    expect(oldDetail.json()).toMatchObject({ publication: oldPublication, data: { monthlyChange: 120 } })
    expect(newDetail.json()).toMatchObject({ publication: corrected, data: { monthlyChange: 60 } })
    expect(oldDetail.json().sources.find((source: any) => source.date === '2031-12-31' && source.kind === 'balance').content.minutes).toBe(360)
    expect(newDetail.json().sources.find((source: any) => source.date === '2031-12-31' && source.kind === 'balance').content.minutes).toBe(420)
  })

  it('publica a leitura aceita em vez de uma versão anterior do mesmo espelho', async () => {
    const original = payload('0', [person(['02/03/2034'], 'Origem A', ['08:00', '12:00'])])
    const id = (await post(original)).json().id
    const replacement = { ...payload('0', [person(['02/03/2034'], 'Origem A', ['09:00', '12:00'])]), readerVersion: '3' }
    expect((await post(replacement)).json().pendingReaderReview).toBe(true)
    let review = await detail(id)
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/reader-review`, payload: { revision: review.revision, candidateId: review.candidates[0].id, choice: 'accept' } })).statusCode).toBe(200)
    review = await detail(id)
    const changed = review.facts.find((fact: any) => fact.status === 'different')
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/decisions`, payload: { revision: review.revision, decision: { sourceId: changed.id, versionId: changed.version_id, choice: 'accept' } } })).statusCode).toBe(200)
    review = await detail(id)
    const published = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision: review.revision } })
    expect(published.statusCode).toBe(200)
    const record = await pool.query("SELECT v.content FROM current_published_facts c JOIN publication_facts p ON p.company_id=c.company_id AND p.publication_id=c.publication_id AND p.fact_id=c.fact_id JOIN facts f ON f.id=c.fact_id JOIN fact_versions v ON v.id=p.version_id WHERE f.civil_date='2034-03-02'")
    expect(record.rows[0].content.punches).toEqual([540, 720])
  })

  it('aprova aviso de saldo ausente sem criar saldo para a página', async () => {
    const reason = 'Saldo de banco de horas não encontrado no rodapé do espelho'
    const body = { ...payload('a', [person(['04/04/2035'])]), fileHash: 'ab'.repeat(32), diagnostics: [{ page: 1, reason }] }
    const id = (await post(body)).json().id
    const finalize = (revision: number) => app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision } })
    expect((await finalize(1)).statusCode).toBe(409)
    const review = (await detail(id)).bank_review
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/approve-reading-issue`, payload: { revision: 1, fingerprint: review.fingerprint, diagnostic: { page: 1, reason } } })).statusCode).toBe(200)
    expect((await finalize(2)).statusCode).toBe(200)
    expect((await pool.query("SELECT count(*)::int AS n FROM current_published_facts c JOIN facts f ON f.id=c.fact_id WHERE f.kind='balance' AND f.civil_date='2035-04-04'")).rows[0].n).toBe(0)
  })

  it('exige confirmação das ocorrências e guarda o espelho da planilha', async () => {
    const item = person(['07/05/2036'])
    item.rows[0]!.reason = '2 batida(s), conferir jornada'
    const body = { ...payload('a', [item]), fileHash: 'cd'.repeat(32) }
    const id = (await post(body)).json().id
    const finalize = (revision: number) => app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision } })
    expect((await finalize(1)).statusCode).toBe(409)
    const review = (await detail(id)).bank_review
    const confirm = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/bank-review`, payload: { revision: 1, key: review.occurrences[0].key, fingerprint: review.fingerprint } })
    expect(confirm.statusCode).toBe(200)
    const result = await finalize(2)
    expect(result.statusCode).toBe(200)
    const report = await app.inject({ method: 'GET', url: `/api/companies/${company}/publications/${result.json().id}/bank-report` })
    expect(report.json().people).toEqual(body.people)
  })

  it('publica a variação mensal a partir do saldo inicial do espelho', async () => {
    const entry = { ...person(['01/12/2039', '15/12/2039']), periodEnd: '15/12/2039', balance: '77:39', openingBalance: { date: '30/11/2039', value: '69:40', periodStart: '01/12/2039', periodTotal: '07:59' } }
    const body = { ...payload('a', [entry]), fileHash: 'ef'.repeat(32) }
    const imported = await post(body)
    expect(imported.statusCode).toBe(201)
    const finalized = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${imported.json().id}/finalize`, payload: { revision: 1 } })
    expect(finalized.statusCode).toBe(200)
    const dashboard = (await app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard?month=2039-12` })).json()
    expect(dashboard.people[0].data).toMatchObject({ balance: 4659, monthlyBase: 4180, monthlyChange: 479, monthlyBaseSource: 'saldo inicial do espelho' })
    const report = (await app.inject({ method: 'GET', url: `/api/companies/${company}/publications/${finalized.json().id}/bank-report` })).json()
    expect(report.indicators).toEqual(expect.arrayContaining([expect.objectContaining({ page: 1, cutoff: '15/12/2039', data: expect.objectContaining({ monthlyChange: 479, monthlyBaseDate: '2039-11-30' }) })]))
    const detailResponse = await app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard/${dashboard.people[0].employment_id}?month=2039-12&publication=${finalized.json().id}` })
    expect(detailResponse.json().history[0].monthlyChange).toBe(479)
  })

  it('exige confirmação de mudança de tipo e preserva o tipo em cada publicação', async () => {
    const item = (cut: string, balance: string) => ({ ...person([cut]), periodEnd: cut, balance })
    const first = await post({ ...payload('a', [item('01/03/2040', '01:00')]), fileHash: '42'.repeat(32) })
    const firstPub = (await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${first.json().id}/finalize`, payload: { revision: 1 } })).json().id
    expect(firstPub).toBeTruthy()
    const check = await app.inject({ method: 'POST', url: `/api/companies/${company}/import-category-check`, payload: { category: 'incorporacao', cpfs: ['52998224725'] } })
    expect(check.json()).toHaveLength(1)
    expect(check.json()[0].category).toBe('obra')
    const body = { ...payload('a', [item('02/03/2040', '02:00')]), fileHash: '43'.repeat(32), category: 'incorporacao' as const }
    expect((await post(body)).statusCode).toBe(409)
    const second = await post({ ...body, confirmedCategories: [{ id: check.json()[0].id, category: 'obra' }] } as any)
    expect(second.statusCode).toBe(201)
    const secondPub = (await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${second.json().id}/finalize`, payload: { revision: 2 } })).json().id
    expect(secondPub).toBeTruthy()
    const get = (pub: string, category: string) => app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard?month=2040-03&publication=${pub}&category=${category}` })
    expect((await get(firstPub, 'obra')).json().people).toHaveLength(1)
    expect((await get(firstPub, 'incorporacao')).json().people).toHaveLength(0)
    expect((await get(secondPub, 'obra')).json().people).toHaveLength(0)
    expect((await get(secondPub, 'incorporacao')).json().people).toHaveLength(1)
    const report = (await app.inject({ method: 'GET', url: `/api/companies/${company}/publications/${secondPub}/dashboard-report?month=2040-03` })).json()
    expect(report.people[0].category).toBe('incorporacao')
  })

  it('consolida na planilha os tipos publicados, incluindo página sem saldo', async () => {
    const named = (cpf: string, name: string, page: number, balance: string) => ({ ...person(['01/04/2041']), cpf, name, page, periodEnd: '01/04/2041', balance, rows: person(['01/04/2041']).rows.map(row => ({ ...row, name, page })) })
    const obra = await post({ ...payload('a', [named('11144477735', 'Obra A', 1, '05:00'), named('93541134780', 'Obra Sem Saldo', 2, '')]), fileHash: '4a'.repeat(32) })
    expect(obra.statusCode).toBe(201)
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${obra.json().id}/finalize`, payload: { revision: 1 } })).statusCode).toBe(200)
    const incorporacao = await post({ ...payload('a', [named('52998224725', 'Pessoa Teste', 1, '06:00')]), fileHash: '45'.repeat(32), category: 'incorporacao' } as any)
    expect(incorporacao.statusCode).toBe(201)
    const finalized = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${incorporacao.json().id}/finalize`, payload: { revision: 1 } })
    expect(finalized.statusCode).toBe(200)
    const report = await app.inject({ method: 'GET', url: `/api/companies/${company}/publications/${finalized.json().id}/dashboard-report?month=2041-04` })
    expect(report.statusCode).toBe(200)
    expect(report.json().people.map((p: any) => [p.name, p.category, p.balance])).toEqual([['Obra A', 'obra', '05:00'], ['Obra Sem Saldo', 'obra', ''], ['Pessoa Teste', 'incorporacao', '06:00']])
    const obraView = (await app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard?month=2041-04&category=obra` })).json()
    const incorporacaoView = (await app.inject({ method: 'GET', url: `/api/companies/${company}/dashboard?month=2041-04&category=incorporacao` })).json()
    expect(obraView.people.map((p: any) => p.name)).toEqual(['Obra A'])
    expect(obraView.company.positive).toBe(300)
    expect(incorporacaoView.people.map((p: any) => p.name)).toEqual(['Pessoa Teste'])
    expect(incorporacaoView.company.positive).toBe(360)
  })

  it('detecta tipo divergente em rascunhos e exige nova conferência após outra publicação', async () => {
    const entry = (cut: string) => ({ ...person([cut]), cpf: '12345678909', name: 'Pessoa Nova', periodEnd: cut, balance: '01:00', rows: person([cut]).rows.map(row => ({ ...row, name: 'Pessoa Nova' })) })
    const first = await post({ ...payload('a', [entry('01/06/2042')]), fileHash: '51'.repeat(32) })
    expect(first.statusCode).toBe(201)
    const check = (await app.inject({ method: 'POST', url: `/api/companies/${company}/import-category-check`, payload: { category: 'incorporacao', cpfs: ['12345678909'] } })).json()
    expect(check[0].category).toBe('obra')
    const second = await post({ ...payload('a', [entry('02/06/2042')]), fileHash: '52'.repeat(32), category: 'incorporacao', confirmedCategories: [{ id: check[0].id, category: 'obra' }] } as any)
    expect(second.statusCode).toBe(201)
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${second.json().id}/finalize`, payload: { revision: 2 } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${first.json().id}/finalize`, payload: { revision: 1 } })).statusCode).toBe(409)
    const draft = await detail(first.json().id)
    expect(draft.category_conflicts).toHaveLength(1)
    const confirm = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${first.json().id}/category-review`, payload: { revision: 1, expected: draft.category_conflicts.map((row: any) => ({ id: row.id, category: row.category })) } })
    expect(confirm.statusCode).toBe(200)
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${first.json().id}/finalize`, payload: { revision: 2 } })).statusCode).toBe(200)
  })

  it('impede publicar duas versões aceitas para o mesmo fato', async () => {
    const a = { ...person(['03/08/2043'], 'Origem', ['08:00', '12:00']), cpf: '98765432100' }
    const b = { ...person(['03/08/2043'], 'Origem', ['09:00', '12:00']), cpf: '98765432100', page: 2, rows: person(['03/08/2043'], 'Origem', ['09:00', '12:00']).rows.map(row => ({ ...row, page: 2 })) }
    const imported = await post({ ...payload('a', [a, b]), fileHash: 'ab'.repeat(31) + 'cd' })
    expect(imported.statusCode).toBe(201)
    const id = imported.json().id
    let draft = await detail(id)
    for (const diagnostic of draft.bank_review.diagnostics) {
      const response = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/approve-reading-issue`, payload: { revision: draft.revision, fingerprint: draft.bank_review.fingerprint, diagnostic } })
      expect(response.statusCode).toBe(200); draft = await detail(id)
    }
    const changed = draft.facts.find((fact: any) => ['different', 'uncertain'].includes(fact.status))
    expect(changed, JSON.stringify(draft.facts)).toBeTruthy()
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/decisions`, payload: { revision: draft.revision, decision: { sourceId: changed.id, versionId: changed.version_id, choice: 'accept' } } })).statusCode).toBe(200)
    draft = await detail(id)
    expect(draft.facts.filter((fact: any) => fact.accepted_conflict)).toHaveLength(2)
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision: draft.revision } })).statusCode).toBe(409)
    const original = draft.facts.find((fact: any) => fact.status === 'new')
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/decisions`, payload: { revision: draft.revision, decision: { sourceId: original.id, versionId: original.version_id, choice: 'reject' } } })).statusCode).toBe(200)
    draft = await detail(id)
    expect((await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision: draft.revision } })).statusCode).toBe(200)
  })

  it('não permite aprovar ou publicar página cuja pessoa não foi identificada', async () => {
    const diagnostic = { page: 2, reason: 'Layout ou coluna Pontos não reconhecido' }
    const imported = await post({ ...payload('e', [{ ...person(['01/01/2044']), cpf: '11144477735' }]), fileHash: 'ce'.repeat(32), diagnostics: [diagnostic] })
    expect(imported.statusCode).toBe(201)
    const id = imported.json().id
    const draft = await detail(id)
    const approval = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/approve-reading-issue`, payload: { revision: draft.revision, fingerprint: draft.bank_review.fingerprint, diagnostic } })
    expect(approval.statusCode).toBe(409)
    const finalization = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports/${id}/finalize`, payload: { revision: draft.revision } })
    expect(finalization.statusCode).toBe(409)
  })

  it('ignora dados adulterados enviados junto de uma prévia válida', async () => {
    const id = randomUUID()
    const original = { employer: 'JERONIMO DA VEIGA', people: [{ ...person(['02/01/2045']), cpf: '98765432100' }], diagnostics: [] }
    await pool.query("INSERT INTO import_previews(id,company_id,author_id,file_hash,reader_version,payload) VALUES($1,$2,'00000000-0000-4000-8000-000000000001',$3,'3',$4)", [id, company, 'cf'.repeat(32), original])
    const response = await app.inject({ method: 'POST', url: `/api/companies/${company}/imports`, payload: { previewId: id, category: 'obra', confirmedCategories: [], people: [], diagnostics: [] } })
    expect(response.statusCode).toBe(201)
    const stored = await pool.query('SELECT payload FROM imports WHERE id=$1', [response.json().id])
    expect(stored.rows[0].payload).toEqual(original)
  })
})
