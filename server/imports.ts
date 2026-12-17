import { randomUUID, createHash } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { currentUser } from './auth.js'
import { ingest, type Person } from './ingest.js'
import { bankReview } from './bank-review.js'
import { normalizeCpf } from '../shared/cpf.js'
import { readBankPdf, readLunchPdf } from './pdf-reader.js'
import { readerSourceKeys, stable } from './reader-source-keys.js'

type CompanyParams = { companyId: string }
type ImportParams = CompanyParams & { importId: string }
const uuid = { type: 'string', pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' }
const shortText = { type: 'string', maxLength: 500 }
const time = { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }
const personSchema = {
  type: 'object', additionalProperties: false,
  required: ['company', 'role', 'admission', 'name', 'page', 'periodEnd', 'balance', 'rows'],
  properties: {
    company: shortText, cpf: { anyOf: [{ type: 'null' }, { type: 'string', maxLength: 20 }] }, role: shortText, admission: shortText, name: shortText,
    page: { type: 'integer', minimum: 1, maximum: 100000 }, periodEnd: shortText, balance: shortText,
    openingBalance: { anyOf: [{ type: 'null' }, { type: 'object', additionalProperties: false, required: ['date', 'value', 'periodStart', 'periodTotal'], properties: { date: shortText, value: shortText, periodStart: shortText, periodTotal: { anyOf: [shortText, { type: 'null' }] } } }] },
    rows: { type: 'array', maxItems: 400, items: {
      type: 'object', additionalProperties: false, required: ['name', 'registration', 'page', 'date', 'punches', 'observation', 'reason', 'schedule'],
      properties: { name: shortText, registration: shortText, page: { type: 'integer', minimum: 1, maximum: 100000 }, date: shortText,
        punches: { type: 'array', maxItems: 24, items: time }, observation: shortText, issue: shortText, reason: shortText,
        schedule: { anyOf: [{ type: 'null' }, { type: 'array', maxItems: 24, items: time }] } }
    } }
  }
}
const params = (detail: boolean) => ({ type: 'object', required: detail ? ['companyId', 'importId'] : ['companyId'], properties: { companyId: uuid, ...(detail ? { importId: uuid } : {}) } })
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  return JSON.stringify(value)
}
async function categoryStates(client: pg.Pool | pg.PoolClient, companyId: string, importId: string, people: Person[]) {
  const cpfs = (people ?? []).map(person => person.cpf ? normalizeCpf(person.cpf) : null).filter(Boolean)
  const pagesWithoutCpf = (people ?? []).filter(person => !person.cpf || !normalizeCpf(person.cpf)).map(person => person.page)
  const pages = (people ?? []).map(person => person.page)
  return (await client.query(`SELECT e.id,e.name,pc.category FROM employments e LEFT JOIN current_employment_categories c ON c.company_id=e.company_id AND c.employment_id=e.id LEFT JOIN publication_employment_categories pc ON pc.company_id=c.company_id AND pc.publication_id=c.publication_id AND pc.employment_id=c.employment_id WHERE e.company_id=$1 AND (e.cpf=ANY($3::text[]) OR EXISTS (SELECT 1 FROM sources s JOIN fact_versions v ON v.id=s.version_id JOIN facts f ON f.id=v.fact_id WHERE s.company_id=e.company_id AND s.import_id=$2 AND s.page=ANY($4::int[]) AND f.employment_id=e.id) OR EXISTS (SELECT 1 FROM decisions d WHERE d.company_id=e.company_id AND d.import_id=$2 AND d.content->>'kind'='identity' AND d.content->>'employmentId'=e.id::text AND (d.content->>'page')::int=ANY($5::int[]))) ORDER BY e.id`, [companyId, importId, cpfs, pagesWithoutCpf, pages])).rows
}
async function categoryDifferences(client: pg.Pool | pg.PoolClient, companyId: string, cpfs: (string | null)[], category: string) {
  return (await client.query(`SELECT DISTINCT e.id,e.name,x.category FROM employments e CROSS JOIN LATERAL (
    SELECT pc.category FROM current_employment_categories c JOIN publication_employment_categories pc ON pc.company_id=c.company_id AND pc.publication_id=c.publication_id AND pc.employment_id=c.employment_id WHERE c.company_id=e.company_id AND c.employment_id=e.id
    UNION SELECT recent.category FROM LATERAL (SELECT ic.category FROM import_employment_categories ic JOIN imports i ON i.company_id=ic.company_id AND i.id=ic.import_id WHERE ic.company_id=e.company_id AND ic.employment_id=e.id ORDER BY i.created_at DESC,i.id DESC LIMIT 1) recent
  ) x WHERE e.company_id=$1 AND e.cpf=ANY($2::text[]) AND x.category<>$3 ORDER BY e.name,e.id,x.category`, [companyId, cpfs, category])).rows
}

export function importRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.addContentTypeParser('application/pdf', { parseAs: 'buffer', bodyLimit: 30 * 1024 * 1024 }, (_request, body, done) => done(null, body))
  app.post<{ Params: { kind: string }, Body: Buffer }>('/api/reports/read/:kind', { bodyLimit: 30 * 1024 * 1024, schema: { params: { type: 'object', required: ['kind'], properties: { kind: { type: 'string', enum: ['bank', 'lunch'] } } } } }, async (request, reply) => {
    if (!await currentUser(pool, request)) return reply.code(401).send({ error: 'Sessão necessária' })
    if (!Buffer.isBuffer(request.body) || !request.body.subarray(0, 5).equals(Buffer.from('%PDF-'))) return reply.code(400).send({ error: 'PDF inválido' })
    try {
      if (request.params.kind === 'lunch') return await readLunchPdf(request.body)
      const parsed = await readBankPdf(request.body)
      return { people: parsed.people, diagnostics: bankReview(parsed).diagnostics }
    } catch { return reply.code(422).send({ error: 'Não foi possível ler o PDF' }) }
  })
  app.post<{ Params: CompanyParams, Body: Buffer }>('/api/companies/:companyId/import-previews', { bodyLimit: 30 * 1024 * 1024, schema: { params: params(false) } }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const allowed = await pool.query('SELECT c.name FROM companies c JOIN company_users cu ON cu.company_id=c.id WHERE c.id=$1 AND cu.user_id=$2', [request.params.companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    if (!Buffer.isBuffer(request.body) || !request.body.subarray(0, 5).equals(Buffer.from('%PDF-'))) return reply.code(400).send({ error: 'PDF inválido' })
    let parsed
    try { parsed = await readBankPdf(request.body) } catch { return reply.code(422).send({ error: 'Não foi possível ler o PDF' }) }
    if (!parsed.people.length) return reply.code(422).send({ error: 'Nenhuma página reconhecida no espelho', diagnostics: parsed.diagnostics })
    const id = randomUUID()
    await pool.query('DELETE FROM import_previews WHERE expires_at < now()')
    await pool.query('INSERT INTO import_previews(id,company_id,author_id,file_hash,reader_version,payload) VALUES($1,$2,$3,$4,$5,$6)', [id, request.params.companyId, user, parsed.fileHash, '3', { employer: allowed.rows[0].name, people: parsed.people, diagnostics: parsed.diagnostics }])
    return { id, fileHash: parsed.fileHash, people: parsed.people, diagnostics: parsed.diagnostics }
  })
  app.post<{ Params: CompanyParams, Body: { category: 'obra' | 'incorporacao', cpfs: string[] } }>('/api/companies/:companyId/import-category-check', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { category, cpfs } = request.body ?? {}
    if (!['obra', 'incorporacao'].includes(category) || !Array.isArray(cpfs) || cpfs.length > 2000) return reply.code(400).send({ error: 'Tipo ou pessoas inválidos' })
    if (!(await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [request.params.companyId, user])).rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const normalized = cpfs.map(value => typeof value === 'string' ? normalizeCpf(value) : null).filter(Boolean)
    return categoryDifferences(pool, request.params.companyId, normalized, category)
  })
  app.get<{ Params: CompanyParams, Querystring: { month: string } }>('/api/companies/:companyId/import-coverage', {
    schema: { params: params(false), querystring: { type: 'object', required: ['month'], additionalProperties: false, properties: { month: { type: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const allowed = await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [request.params.companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const rows = await pool.query(`SELECT DISTINCT to_char(s.source_date, 'YYYY-MM-DD') AS date, s.import_id
      FROM sources s JOIN fact_versions v ON v.id=s.version_id JOIN facts f ON f.id=v.fact_id AND f.company_id=s.company_id
      WHERE s.company_id=$1 AND f.kind='journey' AND s.source_date >= $2::date AND s.source_date < $2::date + interval '1 month'
      ORDER BY date, s.import_id`, [request.params.companyId, `${request.query.month}-01`])
    return rows.rows
  })
  app.get<{ Params: CompanyParams & { hash: string } }>('/api/companies/:companyId/imports/lookup/:hash', {
    schema: { params: { type: 'object', required: ['companyId', 'hash'], properties: { companyId: uuid, hash: { type: 'string', pattern: '^[a-f0-9]{64}$' } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const allowed = await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [request.params.companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const result = await pool.query('SELECT id,created_at FROM imports WHERE company_id=$1 AND file_hash=$2', [request.params.companyId, request.params.hash])
    return { import: result.rows[0] ?? null }
  })
  app.post<{ Params: ImportParams, Body: { revision: number, candidateId: string, choice: 'accept' | 'reject' } }>('/api/companies/:companyId/imports/:importId/reader-review', {
    schema: { params: params(true), body: { type: 'object', required: ['revision', 'candidateId', 'choice'], additionalProperties: false, properties: { revision: { type: 'integer', minimum: 1 }, candidateId: uuid, choice: { type: 'string', enum: ['accept', 'reject'] } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [request.params.companyId])
      const found = await client.query('SELECT i.revision FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
      if (!found.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      if (found.rows[0].revision !== request.body.revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      const candidate = await client.query("SELECT payload FROM reader_candidates WHERE company_id=$1 AND import_id=$2 AND id=$3 AND status='pending' FOR UPDATE", [request.params.companyId, request.params.importId, request.body.candidateId])
      if (!candidate.rowCount) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Leitura não está pendente' }) }
      if (request.body.choice === 'accept') await ingest(client, request.params.companyId, request.params.importId, candidate.rows[0].payload.people)
      if (request.body.choice === 'accept') {
        const readerCpfs = (candidate.rows[0].payload.people as Person[]).map(person => person.cpf ? normalizeCpf(person.cpf) : null).filter(Boolean)
        await client.query('INSERT INTO import_employment_categories(company_id,import_id,employment_id,category) SELECT e.company_id,i.id,e.id,i.category FROM imports i JOIN employments e ON e.company_id=i.company_id WHERE i.company_id=$1 AND i.id=$2 AND i.category IS NOT NULL AND e.cpf=ANY($3::text[]) ON CONFLICT DO NOTHING', [request.params.companyId, request.params.importId, readerCpfs])
      }
      await client.query('UPDATE reader_candidates SET status=$1 WHERE id=$2', [request.body.choice, request.body.candidateId])
      const revision = found.rows[0].revision + 1
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, revision, { kind: 'reader', candidateId: request.body.candidateId, choice: request.body.choice }])
      await client.query('UPDATE imports SET revision=$1 WHERE company_id=$2 AND id=$3', [revision, request.params.companyId, request.params.importId])
      await client.query('COMMIT')
      return { revision }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.get<{ Params: CompanyParams }>('/api/companies/:companyId/employments', { schema: { params: params(false) } }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const allowed = await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [request.params.companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    return (await pool.query("SELECT e.id,e.name,e.registration,CASE WHEN e.cpf IS NULL THEN NULL ELSE '***.***.***-' || right(e.cpf,2) END AS cpf_masked, (SELECT p.category FROM current_employment_categories c JOIN publication_employment_categories p ON p.company_id=c.company_id AND p.publication_id=c.publication_id AND p.employment_id=c.employment_id WHERE c.company_id=e.company_id AND c.employment_id=e.id) AS category, COALESCE((SELECT jsonb_agg(o.source_company ORDER BY o.source_company) FROM employment_origins o WHERE o.company_id=e.company_id AND o.employment_id=e.id),'[]'::jsonb) AS origins FROM employments e WHERE e.company_id=$1 ORDER BY e.name,e.registration", [request.params.companyId])).rows
  })
  app.post<{ Params: ImportParams, Body: { revision: number, page: number, employmentId?: string, createDistinct?: boolean, confirmCategory?: string } }>('/api/companies/:companyId/imports/:importId/identity', {
    schema: { params: params(true), body: { type: 'object', additionalProperties: false, required: ['revision', 'page'], properties: { revision: { type: 'integer', minimum: 1 }, page: { type: 'integer', minimum: 1 }, employmentId: uuid, createDistinct: { type: 'boolean' }, confirmCategory: { type: 'string', enum: ['obra', 'incorporacao'] } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    if (Boolean(request.body.employmentId) === Boolean(request.body.createDistinct)) return reply.code(400).send({ error: 'Escolha um vínculo ou crie um distinto' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [request.params.companyId])
      const result = await client.query('SELECT i.revision,i.payload,i.category FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
      if (!result.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      if (result.rows[0].revision !== request.body.revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      const pending = await client.query("SELECT id FROM diagnostics WHERE company_id=$1 AND import_id=$2 AND content->>'page'=$3", [request.params.companyId, request.params.importId, String(request.body.page)])
      const person = (result.rows[0].payload.people as Person[]).find(p => p.page === request.body.page)
      if (!pending.rowCount || !person) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Identidade não está pendente' }) }
      let employmentId = request.body.employmentId
      if (employmentId) {
        const match = await client.query('SELECT id FROM employments WHERE company_id=$1 AND id=$2', [request.params.companyId, employmentId])
        if (!match.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      } else {
        employmentId = randomUUID()
        await client.query('INSERT INTO employments(id,company_id,name) VALUES($1,$2,$3)', [employmentId, request.params.companyId, person.name])
      }
      const currentCategory = (await client.query('SELECT p.category FROM current_employment_categories c JOIN publication_employment_categories p ON p.company_id=c.company_id AND p.publication_id=c.publication_id AND p.employment_id=c.employment_id WHERE c.company_id=$1 AND c.employment_id=$2', [request.params.companyId, employmentId])).rows[0]?.category ?? null
      if (currentCategory && result.rows[0].category && currentCategory !== result.rows[0].category && request.body.confirmCategory !== currentCategory) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'O tipo do vínculo difere da importação; confirme a alteração' }) }
      await ingest(client, request.params.companyId, request.params.importId, [person], employmentId)
      if (result.rows[0].category) await client.query('INSERT INTO import_employment_categories(company_id,import_id,employment_id,category) VALUES($1,$2,$3,$4) ON CONFLICT (import_id,employment_id) DO UPDATE SET category=EXCLUDED.category', [request.params.companyId, request.params.importId, employmentId, result.rows[0].category])
      await client.query('UPDATE imports SET category_basis=category_basis || jsonb_build_object($1::text,$2::text) WHERE company_id=$3 AND id=$4', [employmentId, currentCategory, request.params.companyId, request.params.importId])
      await client.query('DELETE FROM diagnostics WHERE id=$1', [pending.rows[0].id])
      const revision = result.rows[0].revision + 1
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, revision, { kind: 'identity', page: request.body.page, employmentId, created: Boolean(request.body.createDistinct), categoryBefore: currentCategory, categoryAfter: result.rows[0].category }])
      await client.query('UPDATE imports SET revision=$1 WHERE company_id=$2 AND id=$3', [revision, request.params.companyId, request.params.importId])
      await client.query('COMMIT')
      return { revision, employmentId }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.post<{ Params: CompanyParams, Body: { previewId: string, category: 'obra' | 'incorporacao', confirmedCategories: { id: string, category: string }[] } }>('/api/companies/:companyId/imports', {
    schema: { params: params(false), body: { type: 'object', required: ['previewId', 'category', 'confirmedCategories'], additionalProperties: false, properties: { previewId: uuid, category: { type: 'string', enum: ['obra', 'incorporacao'] }, confirmedCategories: { type: 'array', maxItems: 2000, items: { type: 'object', required: ['id', 'category'], additionalProperties: false, properties: { id: uuid, category: { type: 'string', enum: ['obra', 'incorporacao'] } } } } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const allowed = await pool.query('SELECT name FROM companies c JOIN company_users cu ON cu.company_id=c.id WHERE c.id=$1 AND cu.user_id=$2', [request.params.companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const preview = await pool.query('SELECT file_hash,reader_version,payload FROM import_previews WHERE id=$1 AND company_id=$2 AND author_id=$3 AND expires_at>now()', [request.body.previewId, request.params.companyId, user])
    if (!preview.rowCount) return reply.code(409).send({ error: 'Prévia não encontrada ou expirada; envie o PDF novamente' })
    const body = { ...preview.rows[0].payload, fileHash: preview.rows[0].file_hash, readerVersion: preview.rows[0].reader_version, category: request.body.category, confirmedCategories: request.body.confirmedCategories } as { employer: string, people: Person[], diagnostics: unknown[], fileHash: string, readerVersion: string, category: 'obra' | 'incorporacao', confirmedCategories: { id: string, category: string }[] }
    const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleUpperCase('pt-BR')
    if (normalize(allowed.rows[0].name) !== normalize(body.employer)) return reply.code(422).send({ error: 'Empresa do documento não corresponde à empresa de destino' })
    const validDate = (value: string) => {
      const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
      if (!match) return false
      const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])))
      return date.getUTCFullYear() === Number(match[3]) && date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[1])
    }
    const pages = new Set<number>()
    for (const person of body.people) {
      if (pages.has(person.page)) return reply.code(422).send({ error: 'Página duplicada' })
      pages.add(person.page)
      if ((person.periodEnd && !validDate(person.periodEnd)) || (person.balance && !/^-?\d{1,6}:[0-5]\d$/.test(person.balance))) return reply.code(422).send({ error: 'Corte ou saldo inválido' })
      if (person.periodEnd && person.rows.some(row => validDate(row.date) && row.date.split('/').reverse().join('-') > person.periodEnd.split('/').reverse().join('-'))) return reply.code(422).send({ error: `A página ${person.page} contém jornada posterior à data de corte; confira a leitura do período` })
      if (person.openingBalance && (!validDate(person.openingBalance.date) || !validDate(person.openingBalance.periodStart) || !/^-?\d{1,6}:[0-5]\d$/.test(person.openingBalance.value) || (person.openingBalance.periodTotal !== null && !/^-?\d{1,6}:[0-5]\d$/.test(person.openingBalance.periodTotal)))) return reply.code(422).send({ error: 'Saldo inicial ou total de período inválido' })
      if (person.rows.some(row => row.page !== person.page || row.name !== person.name || (!validDate(row.date) && !row.issue))) return reply.code(422).send({ error: 'Origem, identidade ou data inválida' })
    }
    const isoDate = (value: string) => value.split('/').reverse().join('-')
    const dates = body.people.flatMap(person => person.rows.map(row => row.date).filter(validDate).map(isoDate)).sort()
    const cuts = body.people.map(person => person.periodEnd).filter(validDate).map(isoDate).sort()
    const payload = { employer: body.employer, people: body.people, diagnostics: body.diagnostics }
    const id = randomUUID()
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [request.params.companyId])
      const cpfs = body.people.map(person => person.cpf ? normalizeCpf(person.cpf) : null).filter(Boolean)
      const changes = await categoryDifferences(client, request.params.companyId, cpfs, body.category)
      if (changes.some(row => !body.confirmedCategories.some(item => item.id === row.id && item.category === row.category))) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'A classificação mudou; confira novamente antes de salvar' }) }
      const inserted = await client.query('INSERT INTO imports(id,company_id,file_hash,reader_version,author_id,payload,period_start,period_end,category) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (company_id,file_hash) DO NOTHING RETURNING id', [id, request.params.companyId, body.fileHash, body.readerVersion, user, payload, dates[0] ?? null, cuts.at(-1) ?? dates.at(-1) ?? null, body.category])
      if (!inserted.rowCount) {
        const existing = await client.query('SELECT id, reader_version, payload, category FROM imports WHERE company_id=$1 AND file_hash=$2 FOR UPDATE', [request.params.companyId, body.fileHash])
        if (existing.rows[0].category !== body.category) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Arquivo já importado com outro tipo; confira a importação existente' }) }
        const fingerprint = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex')
        if (fingerprint(existing.rows[0].payload) !== fingerprint(payload)) {
          const old = existing.rows[0].payload as { people: Person[] }
          const compatible = existing.rows[0].reader_version === '1' && body.readerVersion === '2' && old.people.every(previous => {
            const current = body.people.find(person => person.page === previous.page)
            if (!current) return false
            const { cpf: _cpf, ...withoutCpf } = current
            return canonical(previous) === canonical(withoutCpf)
          })
          if (compatible) {
            await ingest(client, request.params.companyId, existing.rows[0].id, body.people)
            await client.query('UPDATE imports SET payload=$1,reader_version=$2,period_start=$3,period_end=$4,revision=revision+1 WHERE company_id=$5 AND id=$6', [payload, body.readerVersion, dates[0] ?? null, cuts.at(-1) ?? dates.at(-1) ?? null, request.params.companyId, existing.rows[0].id])
            await client.query('COMMIT')
            return { id: existing.rows[0].id, resumed: true, updated: true }
          }
          if (existing.rows[0].reader_version === body.readerVersion) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Arquivo já enviado com conteúdo diferente; confira a leitura' }) }
          const candidate = await client.query('INSERT INTO reader_candidates(id,company_id,import_id,reader_version,fingerprint,payload) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (import_id,reader_version,fingerprint) DO NOTHING RETURNING id', [randomUUID(), request.params.companyId, existing.rows[0].id, body.readerVersion, fingerprint(payload), payload])
          if (candidate.rowCount) await client.query('UPDATE imports SET revision=revision+1 WHERE company_id=$1 AND id=$2', [request.params.companyId, existing.rows[0].id])
          await client.query('COMMIT')
          return { id: existing.rows[0].id, resumed: true, pendingReaderReview: true }
        }
        await client.query('COMMIT')
        return { id: existing.rows[0].id, resumed: true }
      }
      await ingest(client, request.params.companyId, id, body.people)
      await client.query('INSERT INTO import_employment_categories(company_id,import_id,employment_id,category) SELECT company_id,$2,id,$4 FROM employments WHERE company_id=$1 AND cpf=ANY($3::text[]) ON CONFLICT DO NOTHING', [request.params.companyId, id, cpfs, body.category])
      const categoryBasis = await client.query(`SELECT e.id,pc.category FROM employments e LEFT JOIN current_employment_categories c ON c.company_id=e.company_id AND c.employment_id=e.id LEFT JOIN publication_employment_categories pc ON pc.company_id=c.company_id AND pc.publication_id=c.publication_id AND pc.employment_id=c.employment_id WHERE e.company_id=$1 AND e.cpf=ANY($2::text[])`, [request.params.companyId, cpfs])
      await client.query('UPDATE imports SET category_basis=$1 WHERE company_id=$2 AND id=$3', [Object.fromEntries(categoryBasis.rows.map(row => [row.id, row.category])), request.params.companyId, id])
      if (changes.length) {
        await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, id, user, 2, { kind: 'category_change', category: body.category, previous: changes }])
        await client.query('UPDATE imports SET revision=2 WHERE company_id=$1 AND id=$2', [request.params.companyId, id])
      }
      await client.query('COMMIT')
      return reply.code(201).send({ id, resumed: false })
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.get<{ Params: CompanyParams }>('/api/companies/:companyId/imports', { schema: { params: params(false) } }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const allowed = await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [request.params.companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const result = await pool.query(`SELECT i.id, i.period_start, i.period_end, i.reader_version, i.revision, i.created_at, i.category, i.category_basis,
      (SELECT p.id FROM publications p WHERE p.company_id=i.company_id AND p.import_id=i.id AND p.revision=i.revision) AS publication_id,
      ((SELECT count(*) FROM diagnostics d WHERE d.company_id=i.company_id AND d.import_id=i.id)
      + (SELECT count(*) FROM sources s WHERE s.company_id=i.company_id AND s.import_id=i.id AND s.status IN ('different','uncertain')
          AND NOT EXISTS (SELECT 1 FROM decisions d WHERE d.company_id=s.company_id AND d.import_id=s.import_id AND d.content->>'sourceId'=s.id::text))
      + (SELECT count(*) FROM reader_candidates c WHERE c.company_id=i.company_id AND c.import_id=i.id AND c.status='pending'))::int AS pending_count
      FROM imports i WHERE i.company_id=$1 ORDER BY i.created_at DESC`, [request.params.companyId])
    const reviews = await pool.query(`SELECT i.id,COALESCE((SELECT c.payload FROM decisions d JOIN reader_candidates c ON c.company_id=d.company_id AND c.import_id=d.import_id AND c.id::text=d.content->>'candidateId' WHERE d.company_id=i.company_id AND d.import_id=i.id AND d.content->>'kind'='reader' AND d.content->>'choice'='accept' ORDER BY d.revision DESC LIMIT 1),i.payload) AS payload, COALESCE((SELECT jsonb_agg(d.content) FROM decisions d WHERE d.company_id=i.company_id AND d.import_id=i.id AND d.content->>'kind' IN ('bank_review','reading_issue_approval')),'[]'::jsonb) AS confirmations FROM imports i WHERE i.company_id=$1`, [request.params.companyId])
    const byId = new Map(reviews.rows.map(row => [row.id, row]))
    return Promise.all(result.rows.map(async row => {
      const data = byId.get(row.id)!, review = bankReview(data.payload)
      const pending = review.occurrences.filter((item: any) => !data.confirmations.some((decision: any) => decision.fingerprint === review.fingerprint && decision.key === item.key)).length
      const issues = review.diagnostics.filter((issue: any) => !data.confirmations.some((decision: any) => decision.kind === 'reading_issue_approval' && decision.fingerprint === review.fingerprint && decision.diagnostic?.page === issue.page && decision.diagnostic?.reason === issue.reason)).length
      const categories = row.category && !row.publication_id ? (await categoryStates(pool, request.params.companyId, row.id, data.payload.people)).filter(item => (row.category_basis?.[item.id] ?? null) !== item.category).length : 0
      const { category_basis: _basis, ...visible } = row
      return { ...visible, pending_count: row.pending_count + pending + issues + categories }
    }))
  })
  app.get<{ Params: ImportParams }>('/api/companies/:companyId/imports/:importId', { schema: { params: params(true) } }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const result = await pool.query('SELECT i.*, (SELECT p.id FROM publications p WHERE p.company_id=i.company_id AND p.import_id=i.id AND p.revision=i.revision) AS publication_id FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2', [request.params.companyId, request.params.importId, user])
    if (!result.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const decisions = await pool.query("SELECT d.revision, d.content, CASE WHEN u.email='sistema@dp-analyser.invalid' THEN 'Sistema (sem autenticação)' ELSE u.email END AS author, d.created_at FROM decisions d JOIN users u ON u.id=d.author_id WHERE d.company_id=$1 AND d.import_id=$2 ORDER BY d.revision", [request.params.companyId, request.params.importId])
    const facts = await pool.query(`SELECT s.id,s.version_id,s.status,s.page,s.source_date,f.id AS fact_id,f.kind,f.employment_id,e.name,e.registration,v.content AS after,p.content AS before,
      base_fact.version_id IS DISTINCT FROM current_version.version_id AS base_changed, published.content AS published_value,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('importId',o.import_id,'page',o.page)) FROM sources o WHERE o.company_id=s.company_id AND o.version_id=s.previous_version_id), '[]'::jsonb) AS previous_origins
      FROM sources s JOIN fact_versions v ON v.id=s.version_id JOIN facts f ON f.id=v.fact_id JOIN employments e ON e.id=f.employment_id LEFT JOIN fact_versions p ON p.id=s.previous_version_id
      LEFT JOIN current_published_facts current_fact ON current_fact.company_id=s.company_id AND current_fact.fact_id=f.id
      LEFT JOIN publication_facts pf ON pf.company_id=current_fact.company_id AND pf.publication_id=current_fact.publication_id AND pf.fact_id=current_fact.fact_id
      LEFT JOIN publication_facts current_version ON current_version.company_id=current_fact.company_id AND current_version.publication_id=current_fact.publication_id AND current_version.fact_id=current_fact.fact_id
      LEFT JOIN publication_facts base_fact ON base_fact.company_id=s.company_id AND base_fact.publication_id=s.base_publication_id AND base_fact.fact_id=f.id
      LEFT JOIN fact_versions published ON published.id=pf.version_id
      WHERE s.company_id=$1 AND s.import_id=$2 ORDER BY s.source_date,s.page`, [request.params.companyId, request.params.importId])
    const unresolved = await pool.query('SELECT content FROM diagnostics WHERE company_id=$1 AND import_id=$2', [request.params.companyId, request.params.importId])
    const candidates = await pool.query('SELECT id, reader_version, payload, status, created_at FROM reader_candidates WHERE company_id=$1 AND import_id=$2 ORDER BY created_at', [request.params.companyId, request.params.importId])
    const acceptedReader = [...decisions.rows].reverse().find(row => row.content.kind === 'reader' && row.content.choice === 'accept')
    const activePayload = candidates.rows.find(row => row.id === acceptedReader?.content.candidateId)?.payload ?? result.rows[0].payload
    const activeKeys = acceptedReader ? readerSourceKeys(activePayload) : null
    const activeFacts = activeKeys ? facts.rows.filter(row => activeKeys.has(stable([row.page, row.kind, String(row.source_date instanceof Date ? row.source_date.toISOString() : row.source_date).slice(0, 10), row.after]))) : facts.rows
    const lastDecision = new Map<string, string>()
    for (const decision of decisions.rows) if (decision.content.sourceId) lastDecision.set(decision.content.sourceId, decision.content.choice)
    const acceptedVersions = new Map<string, Set<string>>()
    for (const fact of activeFacts) if (lastDecision.get(fact.id) !== 'reject') {
      const versions = acceptedVersions.get(fact.fact_id) ?? new Set<string>()
      versions.add(fact.version_id); acceptedVersions.set(fact.fact_id, versions)
    }
    for (const fact of facts.rows) fact.accepted_conflict = activeFacts.includes(fact) && (acceptedVersions.get(fact.fact_id)?.size ?? 0) > 1
    const categoryCurrent = await categoryStates(pool, request.params.companyId, request.params.importId, activePayload.people)
    const categoryConflicts = result.rows[0].category && !result.rows[0].publication_id ? categoryCurrent.filter(row => (result.rows[0].category_basis?.[row.id] ?? null) !== row.category) : []
    return { ...result.rows[0], category_conflicts: categoryConflicts, bank_review: bankReview(activePayload), decisions: decisions.rows, facts: facts.rows, unresolved: unresolved.rows.map(row => row.content), candidates: candidates.rows }
  })
  app.post<{ Params: ImportParams, Body: { revision: number, expected: { id: string, category: string | null }[] } }>('/api/companies/:companyId/imports/:importId/category-review', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { revision, expected } = request.body ?? {}
    if (!Number.isInteger(revision) || !Array.isArray(expected) || expected.length > 2000) return reply.code(400).send({ error: 'Revisão inválida' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN'); await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [request.params.companyId])
      const found = await client.query('SELECT i.* FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
      if (!found.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      if (found.rows[0].revision !== revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      if ((await client.query('SELECT 1 FROM publications WHERE company_id=$1 AND import_id=$2 AND revision=$3', [request.params.companyId, request.params.importId, revision])).rowCount) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'A revisão já foi publicada' }) }
      const reader = await client.query("SELECT c.payload FROM decisions d JOIN reader_candidates c ON c.id::text=d.content->>'candidateId' AND c.company_id=d.company_id AND c.import_id=d.import_id WHERE d.company_id=$1 AND d.import_id=$2 AND d.content->>'kind'='reader' AND d.content->>'choice'='accept' ORDER BY d.revision DESC LIMIT 1", [request.params.companyId, request.params.importId])
      const states = await categoryStates(client, request.params.companyId, request.params.importId, (reader.rows[0]?.payload ?? found.rows[0].payload).people)
      const changed = states.filter(row => (found.rows[0].category_basis?.[row.id] ?? null) !== row.category)
      if (canonical(changed.map(row => ({ id: row.id, category: row.category }))) !== canonical(expected)) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Os tipos mudaram; confira novamente' }) }
      const next = revision + 1
      await client.query('UPDATE imports SET category_basis=$1,revision=$2 WHERE company_id=$3 AND id=$4', [Object.fromEntries(states.map(row => [row.id, row.category])), next, request.params.companyId, request.params.importId])
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, next, { kind: 'category_change', category: found.rows[0].category, previous: changed }])
      await client.query('COMMIT'); return { revision: next }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.post<{ Params: ImportParams, Body: { revision: number, key: string, fingerprint: string } }>('/api/companies/:companyId/imports/:importId/bank-review', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { revision, key, fingerprint } = request.body ?? {}
    if (!Number.isInteger(revision) || typeof key !== 'string' || typeof fingerprint !== 'string') return reply.code(400).send({ error: 'Revisão inválida' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const found = await client.query('SELECT i.revision,i.payload FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
      if (!found.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      if (found.rows[0].revision !== revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      const reader = await client.query("SELECT c.payload FROM decisions d JOIN reader_candidates c ON c.id::text=d.content->>'candidateId' AND c.company_id=d.company_id AND c.import_id=d.import_id WHERE d.company_id=$1 AND d.import_id=$2 AND d.content->>'kind'='reader' AND d.content->>'choice'='accept' ORDER BY d.revision DESC LIMIT 1", [request.params.companyId, request.params.importId])
      const review = bankReview(reader.rows[0]?.payload ?? found.rows[0].payload)
      if (review.fingerprint !== fingerprint || !review.occurrences.some((row: any) => row.key === key)) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Ocorrência alterada; confira novamente' }) }
      const next = revision + 1
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, next, { kind: 'bank_review', key, fingerprint }])
      await client.query('UPDATE imports SET revision=$1 WHERE company_id=$2 AND id=$3', [next, request.params.companyId, request.params.importId])
      await client.query('COMMIT'); return { revision: next }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.post<{ Params: ImportParams, Body: { revision: number, fingerprint: string, diagnostic: { page: number, reason: string } } }>('/api/companies/:companyId/imports/:importId/approve-reading-issue', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { revision, fingerprint, diagnostic } = request.body ?? {}
    if (!Number.isInteger(revision) || typeof fingerprint !== 'string' || !Number.isInteger(diagnostic?.page) || typeof diagnostic?.reason !== 'string') return reply.code(400).send({ error: 'Aviso inválido' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const found = await client.query('SELECT i.revision,i.payload FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
      if (!found.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      if (found.rows[0].revision !== revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      const reader = await client.query("SELECT c.payload FROM decisions d JOIN reader_candidates c ON c.id::text=d.content->>'candidateId' AND c.company_id=d.company_id AND c.import_id=d.import_id WHERE d.company_id=$1 AND d.import_id=$2 AND d.content->>'kind'='reader' AND d.content->>'choice'='accept' ORDER BY d.revision DESC LIMIT 1", [request.params.companyId, request.params.importId])
      const review = bankReview(reader.rows[0]?.payload ?? found.rows[0].payload)
      if (review.fingerprint !== fingerprint || !review.diagnostics.some((item: any) => item.page === diagnostic.page && item.reason === diagnostic.reason)) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Aviso alterado; confira novamente' }) }
      if (!review.people.some((person: Person) => person.page === diagnostic.page)) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Página sem pessoa identificada não pode ser aprovada; corrija o arquivo e importe novamente' }) }
      const next = revision + 1
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, next, { kind: 'reading_issue_approval', fingerprint, diagnostic }])
      await client.query('UPDATE imports SET revision=$1 WHERE company_id=$2 AND id=$3', [next, request.params.companyId, request.params.importId])
      await client.query('COMMIT'); return { revision: next }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.post<{ Params: ImportParams, Body: { revision: number, page: number, reason: string } }>('/api/companies/:companyId/imports/:importId/acknowledge-diagnostic', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { revision, page, reason } = request.body ?? {}
    if (!Number.isInteger(revision) || !Number.isInteger(page) || reason !== 'Saldo de banco de horas não encontrado no rodapé do espelho') return reply.code(400).send({ error: 'Aviso inválido' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await client.query('SELECT i.revision,i.payload FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
      if (!result.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      if (result.rows[0].revision !== revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      const diagnostic = (result.rows[0].payload.diagnostics ?? []).find((item: any) => item.page === page && item.reason === reason)
      if (!diagnostic) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Aviso não encontrado' }) }
      const next = revision + 1
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, next, { kind: 'acknowledge_diagnostic', diagnostic }])
      await client.query('UPDATE imports SET revision=$1 WHERE company_id=$2 AND id=$3', [next, request.params.companyId, request.params.importId])
      await client.query('COMMIT')
      return { revision: next }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.post<{ Params: ImportParams, Body: { revision: number, decision: { sourceId: string, versionId: string, choice: string } } }>('/api/companies/:companyId/imports/:importId/decisions', {
    schema: { params: params(true), body: { type: 'object', required: ['revision', 'decision'], additionalProperties: false, properties: { revision: { type: 'integer', minimum: 1 }, decision: { type: 'object', additionalProperties: false, required: ['sourceId', 'versionId', 'choice'], properties: { sourceId: uuid, versionId: uuid, choice: { type: 'string', enum: ['accept', 'reject'] } } } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await client.query('SELECT i.revision FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
      if (!result.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      if (result.rows[0].revision !== request.body.revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      const source = await client.query('SELECT 1 FROM sources WHERE company_id=$1 AND import_id=$2 AND id=$3 AND version_id=$4', [request.params.companyId, request.params.importId, request.body.decision.sourceId, request.body.decision.versionId])
      if (!source.rowCount) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'A origem ou versão mudou; confira novamente' }) }
      await client.query('UPDATE sources s SET base_publication_id=(SELECT c.publication_id FROM fact_versions v JOIN current_published_facts c ON c.company_id=v.company_id AND c.fact_id=v.fact_id WHERE v.company_id=s.company_id AND v.id=s.version_id) WHERE s.company_id=$1 AND s.id=$2', [request.params.companyId, request.body.decision.sourceId])
      const revision = result.rows[0].revision + 1
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES ($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, revision, request.body.decision])
      await client.query('UPDATE imports SET revision=$1 WHERE company_id=$2 AND id=$3', [revision, request.params.companyId, request.params.importId])
      await client.query('COMMIT')
      return { revision }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
}
