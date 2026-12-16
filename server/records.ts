import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { currentUser } from './auth.js'

const pageSize = 30
const uuid = { type: 'string', pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' }
const companyParams = { type: 'object', required: ['companyId'], properties: { companyId: uuid } }
const personFields = `e.id,e.name,e.registration,
  CASE WHEN e.cpf IS NULL THEN NULL ELSE '***.***.***-' || right(e.cpf,2) END AS cpf_masked,
  COALESCE((SELECT jsonb_agg(o.source_company ORDER BY o.source_company) FROM employment_origins o WHERE o.company_id=e.company_id AND o.employment_id=e.id),'[]'::jsonb) AS employers`

export function recordRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.get<{ Params: { companyId: string }, Querystring: { search?: string, page?: number } }>('/api/companies/:companyId/people', {
    schema: { params: companyParams, querystring: { type: 'object', additionalProperties: false, properties: { search: { type: 'string', maxLength: 100 }, page: { type: 'integer', minimum: 1, maximum: 10000 } } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { companyId } = request.params
    if (!(await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [companyId, user])).rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const search = (request.query.search ?? '').trim(), page = request.query.page ?? 1
    const filter = `FROM employments e WHERE e.company_id=$1 AND ($2='' OR position(lower($2) in lower(e.name))>0)`
    const [count, people, pending] = await Promise.all([
      pool.query(`SELECT count(*)::int AS total ${filter}`, [companyId, search]),
      pool.query(`SELECT ${personFields} ${filter} ORDER BY lower(e.name),e.id LIMIT $3 OFFSET $4`, [companyId, search, pageSize, (page - 1) * pageSize]),
      pool.query('SELECT count(*)::int AS total FROM diagnostics WHERE company_id=$1', [companyId])
    ])
    return { people: people.rows, total: count.rows[0].total, page, pageSize, pendingIdentities: pending.rows[0].total }
  })

  app.get<{ Params: { companyId: string, personId: string } }>('/api/companies/:companyId/people/:personId', {
    schema: { params: { type: 'object', required: ['companyId', 'personId'], properties: { companyId: uuid, personId: uuid } } }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const person = await pool.query(`SELECT ${personFields}, (SELECT count(*)::int FROM facts f JOIN fact_versions v ON v.fact_id=f.id AND v.company_id=f.company_id WHERE f.company_id=e.company_id AND f.employment_id=e.id) AS record_count FROM employments e JOIN company_users cu ON cu.company_id=e.company_id AND cu.user_id=$3 WHERE e.company_id=$1 AND e.id=$2`, [request.params.companyId, request.params.personId, user])
    if (!person.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    return { person: person.rows[0] }
  })

  app.get<{ Params: { companyId: string }, Querystring: { search?: string, kind?: 'all' | 'journey' | 'balance', page?: number, personId?: string } }>('/api/companies/:companyId/records', {
    schema: {
      params: companyParams,
      querystring: { type: 'object', additionalProperties: false, properties: { search: { type: 'string', maxLength: 100 }, kind: { type: 'string', enum: ['all', 'journey', 'balance'] }, page: { type: 'integer', minimum: 1, maximum: 10000 }, personId: uuid } }
    }
  }, async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { companyId } = request.params
    const allowed = await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [companyId, user])
    if (!allowed.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const search = (request.query.search ?? '').trim()
    const kind = request.query.kind ?? 'all'
    const page = request.query.page ?? 1
    const personId = request.query.personId ?? null
    const filter = `FROM fact_versions v JOIN facts f ON f.id=v.fact_id AND f.company_id=v.company_id
      JOIN employments e ON e.id=f.employment_id AND e.company_id=f.company_id
      WHERE f.company_id=$1 AND ($2='' OR position(lower($2) in lower(e.name))>0)
      AND ($3='all' OR f.kind=$3) AND ($4::uuid IS NULL OR e.id=$4::uuid)`
    const [count, records, pending] = await Promise.all([
      pool.query(`SELECT count(*)::int AS total ${filter}`, [companyId, search, kind, personId]),
      pool.query(`SELECT v.id, f.kind, f.civil_date::text AS civil_date, v.content,
        e.name, e.registration, CASE WHEN e.cpf IS NULL THEN NULL ELSE '***.***.***-' || right(e.cpf,2) END AS cpf_masked,
        COALESCE((SELECT jsonb_agg(o.source_company ORDER BY o.source_company) FROM employment_origins o WHERE o.company_id=e.company_id AND o.employment_id=e.id), '[]'::jsonb) AS employers,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('importId',s.import_id,'page',s.page,'status',s.status) ORDER BY s.import_id,s.page) FROM sources s WHERE s.company_id=v.company_id AND s.version_id=v.id), '[]'::jsonb) AS sources
        ${filter} ORDER BY f.civil_date DESC,CASE WHEN f.kind='journey' THEN 0 ELSE 1 END,e.name,f.id,v.id LIMIT $5 OFFSET $6`, [companyId, search, kind, personId, pageSize, (page - 1) * pageSize]),
      pool.query('SELECT count(*)::int AS total FROM diagnostics WHERE company_id=$1', [companyId])
    ])
    return { records: records.rows, total: count.rows[0].total, page, pageSize, pendingIdentities: pending.rows[0].total }
  })
}
