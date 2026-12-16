import { randomUUID, createHash } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { currentUser } from './auth.js'
import { ingest, type Person } from './ingest.js'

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

export function importRoutes(app: FastifyInstance, pool: pg.Pool) {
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
      const found = await client.query('SELECT i.revision FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
      if (!found.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      if (found.rows[0].revision !== request.body.revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      const candidate = await client.query("SELECT payload FROM reader_candidates WHERE company_id=$1 AND import_id=$2 AND id=$3 AND status='pending' FOR UPDATE", [request.params.companyId, request.params.importId, request.body.candidateId])
      if (!candidate.rowCount) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Leitura não está pendente' }) }
      if (request.body.choice === 'accept') await ingest(client, request.params.companyId, request.params.importId, candidate.rows[0].payload.people)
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
    return (await pool.query("SELECT e.id,e.name,e.registration,CASE WHEN e.cpf IS NULL THEN NULL ELSE '***.***.***-' || right(e.cpf,2) END AS cpf_masked, COALESCE((SELECT jsonb_agg(o.source_company ORDER BY o.source_company) FROM employment_origins o WHERE o.company_id=e.company_id AND o.employment_id=e.id),'[]'::jsonb) AS origins FROM employments e WHERE e.company_id=$1 ORDER BY e.name,e.registration", [request.params.companyId])).rows
  })
  app.post<{ Params: ImportParams, Body: { revision: number, page: number, employmentId?: string, createDistinct?: boolean } }>('/api/companies/:companyId/imports/:importId/identity', {
    schema: { params: params(true), body: { type: 'object', additionalProperties: false, required: ['revision', 'page'], properties: { revision: { type: 'integer', minimum: 1 }, page: { type: 'integer', minimum: 1 }, employmentId: uuid, createDistinct: { type: 'boolean' } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    if (Boolean(request.body.employmentId) === Boolean(request.body.createDistinct)) return reply.code(400).send({ error: 'Escolha um vínculo ou crie um distinto' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await client.query('SELECT i.revision,i.payload FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [request.params.companyId, request.params.importId, user])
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
      await ingest(client, request.params.companyId, request.params.importId, [person], employmentId)
      await client.query('DELETE FROM diagnostics WHERE id=$1', [pending.rows[0].id])
      const revision = result.rows[0].revision + 1
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, revision, { kind: 'identity', page: request.body.page, employmentId, created: Boolean(request.body.createDistinct) }])
      await client.query('UPDATE imports SET revision=$1 WHERE company_id=$2 AND id=$3', [revision, request.params.companyId, request.params.importId])
      await client.query('COMMIT')
      return { revision, employmentId }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.post<{ Params: CompanyParams, Body: { fileHash: string, readerVersion: string, employer: string, people: Person[], diagnostics: unknown[] } }>('/api/companies/:companyId/imports', {
    bodyLimit: 8 * 1024 * 1024,
    schema: { params: params(false), body: { type: 'object', required: ['fileHash', 'readerVersion', 'employer', 'people', 'diagnostics'], additionalProperties: false, properties: { fileHash: { type: 'string', pattern: '^[a-f0-9]{64}$' }, readerVersion: { type: 'string', minLength: 1, maxLength: 100 }, employer: { type: 'string', minLength: 1, maxLength: 300 }, people: { type: 'array', minItems: 1, maxItems: 2000, items: personSchema }, diagnostics: { type: 'array', maxItems: 10000, items: { type: 'object', additionalProperties: false, required: ['page', 'reason'], properties: { page: { type: 'integer', minimum: 1 }, reason: shortText } } } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const allowed = await pool.query('SELECT name FROM companies c JOIN company_users cu ON cu.company_id=c.id WHERE c.id=$1 AND cu.user_id=$2', [request.params.companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleUpperCase('pt-BR')
    if (normalize(allowed.rows[0].name) !== normalize(request.body.employer)) return reply.code(422).send({ error: 'Empresa do documento não corresponde à empresa de destino' })
    const validDate = (value: string) => {
      const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
      if (!match) return false
      const date = new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])))
      return date.getUTCFullYear() === Number(match[3]) && date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[1])
    }
    const pages = new Set<number>()
    for (const person of request.body.people) {
      if (pages.has(person.page)) return reply.code(422).send({ error: 'Página duplicada' })
      pages.add(person.page)
      if ((person.periodEnd && !validDate(person.periodEnd)) || (person.balance && !/^-?\d{1,6}:[0-5]\d$/.test(person.balance))) return reply.code(422).send({ error: 'Corte ou saldo inválido' })
      if (person.rows.some(row => row.page !== person.page || row.name !== person.name || (!validDate(row.date) && !row.issue))) return reply.code(422).send({ error: 'Origem, identidade ou data inválida' })
    }
    const isoDate = (value: string) => value.split('/').reverse().join('-')
    const dates = request.body.people.flatMap(person => person.rows.map(row => row.date).filter(validDate).map(isoDate)).sort()
    const cuts = request.body.people.map(person => person.periodEnd).filter(validDate).map(isoDate).sort()
    const payload = { employer: request.body.employer, people: request.body.people, diagnostics: request.body.diagnostics }
    const id = randomUUID()
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const inserted = await client.query('INSERT INTO imports(id,company_id,file_hash,reader_version,author_id,payload,period_start,period_end) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (company_id,file_hash) DO NOTHING RETURNING id', [id, request.params.companyId, request.body.fileHash, request.body.readerVersion, user, payload, dates[0] ?? null, cuts.at(-1) ?? dates.at(-1) ?? null])
      if (!inserted.rowCount) {
        const existing = await client.query('SELECT id, reader_version, payload FROM imports WHERE company_id=$1 AND file_hash=$2 FOR UPDATE', [request.params.companyId, request.body.fileHash])
        const fingerprint = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex')
        if (fingerprint(existing.rows[0].payload) !== fingerprint(payload)) {
          const old = existing.rows[0].payload as { people: Person[] }
          const compatible = existing.rows[0].reader_version === '1' && request.body.readerVersion === '2' && old.people.every(previous => {
            const current = request.body.people.find(person => person.page === previous.page)
            if (!current) return false
            const { cpf: _cpf, ...withoutCpf } = current
            return canonical(previous) === canonical(withoutCpf)
          })
          if (compatible) {
            await ingest(client, request.params.companyId, existing.rows[0].id, request.body.people)
            await client.query('UPDATE imports SET payload=$1,reader_version=$2,period_start=$3,period_end=$4,revision=revision+1 WHERE company_id=$5 AND id=$6', [payload, request.body.readerVersion, dates[0] ?? null, cuts.at(-1) ?? dates.at(-1) ?? null, request.params.companyId, existing.rows[0].id])
            await client.query('COMMIT')
            return { id: existing.rows[0].id, resumed: true, updated: true }
          }
          if (existing.rows[0].reader_version === request.body.readerVersion) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Arquivo já enviado com conteúdo diferente; confira a leitura' }) }
          const candidate = await client.query('INSERT INTO reader_candidates(id,company_id,import_id,reader_version,fingerprint,payload) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (import_id,reader_version,fingerprint) DO NOTHING RETURNING id', [randomUUID(), request.params.companyId, existing.rows[0].id, request.body.readerVersion, fingerprint(payload), payload])
          if (candidate.rowCount) await client.query('UPDATE imports SET revision=revision+1 WHERE company_id=$1 AND id=$2', [request.params.companyId, existing.rows[0].id])
          await client.query('COMMIT')
          return { id: existing.rows[0].id, resumed: true, pendingReaderReview: true }
        }
        await client.query('COMMIT')
        return { id: existing.rows[0].id, resumed: true }
      }
      await ingest(client, request.params.companyId, id, request.body.people)
      await client.query('COMMIT')
      return reply.code(201).send({ id, resumed: false })
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
  app.get<{ Params: CompanyParams }>('/api/companies/:companyId/imports', { schema: { params: params(false) } }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const allowed = await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [request.params.companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const result = await pool.query(`SELECT i.id, i.period_start, i.period_end, i.reader_version, i.revision, i.created_at,
      ((SELECT count(*) FROM diagnostics d WHERE d.company_id=i.company_id AND d.import_id=i.id)
      + (SELECT count(*) FROM sources s WHERE s.company_id=i.company_id AND s.import_id=i.id AND s.status IN ('different','uncertain')
          AND NOT EXISTS (SELECT 1 FROM decisions d WHERE d.company_id=s.company_id AND d.import_id=s.import_id AND d.content->>'sourceId'=s.id::text))
      + (SELECT count(*) FROM reader_candidates c WHERE c.company_id=i.company_id AND c.import_id=i.id AND c.status='pending')
      + jsonb_array_length(COALESCE(i.payload->'diagnostics', '[]'::jsonb))
      + (SELECT count(*) FROM jsonb_array_elements(COALESCE(i.payload->'people', '[]'::jsonb)) AS p(person)
          CROSS JOIN LATERAL jsonb_array_elements(COALESCE(p.person->'rows', '[]'::jsonb)) AS r(row)
          WHERE COALESCE(r.row->>'issue', '') <> ''))::int AS pending_count
      FROM imports i WHERE i.company_id=$1 ORDER BY i.created_at DESC`, [request.params.companyId])
    return result.rows
  })
  app.get<{ Params: ImportParams }>('/api/companies/:companyId/imports/:importId', { schema: { params: params(true) } }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const result = await pool.query('SELECT i.* FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2', [request.params.companyId, request.params.importId, user])
    if (!result.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const decisions = await pool.query("SELECT d.revision, d.content, CASE WHEN u.email='sistema@dp-analyser.invalid' THEN 'Sistema (sem autenticação)' ELSE u.email END AS author, d.created_at FROM decisions d JOIN users u ON u.id=d.author_id WHERE d.company_id=$1 AND d.import_id=$2 ORDER BY d.revision", [request.params.companyId, request.params.importId])
    const facts = await pool.query(`SELECT s.id,s.version_id,s.status,s.page,s.source_date,f.kind,f.employment_id,e.name,e.registration,v.content AS after,p.content AS before,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('importId',o.import_id,'page',o.page)) FROM sources o WHERE o.company_id=s.company_id AND o.version_id=s.previous_version_id), '[]'::jsonb) AS previous_origins
      FROM sources s JOIN fact_versions v ON v.id=s.version_id JOIN facts f ON f.id=v.fact_id JOIN employments e ON e.id=f.employment_id LEFT JOIN fact_versions p ON p.id=s.previous_version_id
      WHERE s.company_id=$1 AND s.import_id=$2 ORDER BY s.source_date,s.page`, [request.params.companyId, request.params.importId])
    const unresolved = await pool.query('SELECT content FROM diagnostics WHERE company_id=$1 AND import_id=$2', [request.params.companyId, request.params.importId])
    const candidates = await pool.query('SELECT id, reader_version, payload, status, created_at FROM reader_candidates WHERE company_id=$1 AND import_id=$2 ORDER BY created_at', [request.params.companyId, request.params.importId])
    return { ...result.rows[0], decisions: decisions.rows, facts: facts.rows, unresolved: unresolved.rows.map(row => row.content), candidates: candidates.rows }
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
      const revision = result.rows[0].revision + 1
      await client.query('INSERT INTO decisions(id,company_id,import_id,author_id,revision,content) VALUES ($1,$2,$3,$4,$5,$6)', [randomUUID(), request.params.companyId, request.params.importId, user, revision, request.body.decision])
      await client.query('UPDATE imports SET revision=$1 WHERE company_id=$2 AND id=$3', [revision, request.params.companyId, request.params.importId])
      await client.query('COMMIT')
      return { revision }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
}
