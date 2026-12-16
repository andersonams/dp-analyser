import Fastify from 'fastify'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { migrate } from '../server/migrate'
import { ensureSystemUser } from '../server/auth'
import { importRoutes } from '../server/imports'

const databaseUrl = process.env.TEST_IMPORT_DATABASE_URL

describe.skipIf(!databaseUrl)('importação com banco isolado', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl })
  const app = Fastify()
  let company: string
  const person = (dates: string[], company = 'Origem A', punches = ['08:00', '12:00']) => ({
    company, cpf: '52998224725', role: 'Pedreiro', admission: '01/01/2020', name: 'Pessoa Teste', page: 1, periodEnd: '', balance: '',
    rows: dates.map(date => ({ name: 'Pessoa Teste', registration: '1', page: 1, date, punches, observation: '', reason: '', schedule: null }))
  })
  const payload = (hash: string, people: ReturnType<typeof person>[]) => ({ fileHash: hash.repeat(64), readerVersion: '2', employer: 'JERONIMO DA VEIGA', people, diagnostics: [] })
  const post = (body: ReturnType<typeof payload>) => app.inject({ method: 'POST', url: `/api/companies/${company}/imports`, payload: body })
  const detail = async (id: string) => (await app.inject({ method: 'GET', url: `/api/companies/${company}/imports/${id}` })).json()
  beforeAll(async () => {
    await migrate(pool)
    await ensureSystemUser(pool)
    company = (await pool.query('SELECT id FROM companies LIMIT 1')).rows[0].id
    importRoutes(app, pool)
    await app.ready()
  })
  afterAll(async () => { await app.close(); await pool.end() })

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
})
