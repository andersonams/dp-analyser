import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { currentUser } from './auth.js'
import { companyIndicators, employmentIndicators } from './dashboard-calculations.js'
import { bankReview } from './bank-review.js'
import { normalizeCpf } from '../shared/cpf.js'

import { stable, readerSourceKeys } from './reader-source-keys.js'

export function publicationRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.get<{ Params: { companyId: string, publicationId: string }, Querystring: { month: string } }>('/api/companies/:companyId/publications/:publicationId/dashboard-report', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(request.query.month ?? '')) return reply.code(400).send({ error: 'Competência inválida' })
    const publication = await pool.query('SELECT p.id FROM publications p JOIN company_users cu ON cu.company_id=p.company_id AND cu.user_id=$3 WHERE p.company_id=$1 AND p.id::text=$2', [request.params.companyId, request.params.publicationId, user])
    if (!publication.rowCount) return reply.code(404).send({ error: 'Publicação não encontrada' })
    const rows = await pool.query(`WITH population AS (
        SELECT employment_id,category,person_payload FROM publication_employment_categories WHERE company_id=$1 AND publication_id=$2
        UNION ALL SELECT a.employment_id,NULL::text,NULL::jsonb FROM publication_aggregates a WHERE a.company_id=$1 AND a.publication_id=$2 AND a.competence=$3::date AND a.employment_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM publication_employment_categories pc WHERE pc.company_id=a.company_id AND pc.publication_id=a.publication_id AND pc.employment_id=a.employment_id)
      )
      SELECT population.employment_id,population.category,COALESCE(source.person,population.person_payload) AS person,source.page,source.cutoff,source.minutes,a.data
      FROM population LEFT JOIN publication_aggregates a ON a.company_id=$1 AND a.publication_id=$2 AND a.employment_id=population.employment_id AND a.competence=$3::date
      LEFT JOIN LATERAL (
        SELECT s.page,to_char(f.civil_date,'DD/MM/YYYY') AS cutoff,v.content->>'minutes' AS minutes,person.value AS person
        FROM publication_snapshot_facts snap JOIN facts f ON f.company_id=snap.company_id AND f.id=snap.fact_id
        JOIN publication_facts pf ON pf.company_id=snap.company_id AND pf.publication_id=snap.fact_publication_id AND pf.fact_id=snap.fact_id
        JOIN fact_versions v ON v.company_id=pf.company_id AND v.id=pf.version_id JOIN sources s ON s.company_id=pf.company_id AND s.id=pf.source_id
        JOIN publications origin ON origin.company_id=pf.company_id AND origin.id=pf.publication_id
        LEFT JOIN LATERAL (SELECT value FROM jsonb_array_elements(COALESCE(origin.bank_payload->'people','[]'::jsonb)) WHERE value->>'page'=s.page::text LIMIT 1) person ON true
        WHERE snap.company_id=$1 AND snap.publication_id=$2 AND f.employment_id=population.employment_id AND f.kind='balance' AND f.civil_date >= $3::date AND f.civil_date < $3::date + interval '1 month' ORDER BY f.civil_date DESC LIMIT 1
      ) source ON true
      WHERE source.cutoff IS NOT NULL OR substring(population.person_payload->>'periodEnd' from 7 for 4) || '-' || substring(population.person_payload->>'periodEnd' from 4 for 2) = to_char($3::date,'YYYY-MM')
      ORDER BY COALESCE(source.person,population.person_payload)->>'name'`, [request.params.companyId, publication.rows[0].id, `${request.query.month}-01`])
    if (rows.rows.some(row => !row.person)) return reply.code(409).send({ error: 'Há saldos sem dados de origem para a planilha; confira as importações correspondentes' })
    return { people: rows.rows.map(row => ({ ...row.person, ...(row.cutoff ? {} : { balance: '' }), employmentId: row.employment_id, category: row.category })), indicators: rows.rows.filter(row => row.cutoff && row.data).map(row => ({ employment_id: row.employment_id, page: row.page, cutoff: row.cutoff, minutes: row.minutes, data: row.data })) }
  })
  app.get<{ Params: { companyId: string, publicationId: string } }>('/api/companies/:companyId/publications/:publicationId/bank-report', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const result = await pool.query('SELECT p.bank_payload,p.id,p.import_id FROM publications p JOIN company_users cu ON cu.company_id=p.company_id AND cu.user_id=$3 WHERE p.company_id=$1 AND p.id::text=$2', [request.params.companyId, request.params.publicationId, user])
    if (!result.rowCount) return reply.code(404).send({ error: 'Publicação não encontrada' })
    if (!result.rows[0].bank_payload) return reply.code(409).send({ error: 'Esta publicação anterior não possui conferência de banco de horas registrada' })
    const publication = result.rows[0]
    const indicators = await pool.query(`SELECT DISTINCT s.page, f.employment_id, to_char(f.civil_date,'DD/MM/YYYY') AS cutoff, v.content->>'minutes' AS minutes, a.data
      FROM sources s JOIN fact_versions v ON v.company_id=s.company_id AND v.id=s.version_id JOIN facts f ON f.company_id=v.company_id AND f.id=v.fact_id
      JOIN publication_snapshot_facts snap ON snap.company_id=f.company_id AND snap.publication_id=$2 AND snap.fact_id=f.id
      JOIN publication_facts pf ON pf.company_id=snap.company_id AND pf.publication_id=snap.fact_publication_id AND pf.fact_id=snap.fact_id AND pf.version_id=v.id
      JOIN publication_aggregates a ON a.company_id=f.company_id AND a.publication_id=snap.publication_id AND a.employment_id=f.employment_id AND a.competence=date_trunc('month',f.civil_date)::date
      WHERE s.company_id=$1 AND s.import_id=$3 AND f.kind='balance'`, [request.params.companyId, publication.id, publication.import_id])
    return { ...publication.bank_payload, indicators: indicators.rows }
  })
  app.get<{ Params: { companyId: string }, Querystring: { month: string, publication?: string, category?: string } }>('/api/companies/:companyId/dashboard', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { companyId } = request.params
    if (!(await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [companyId, user])).rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(request.query.month ?? '')) return reply.code(400).send({ error: 'Competência inválida' })
    const category = request.query.category ?? 'all'
    if (!['all', 'obra', 'incorporacao'].includes(category)) return reply.code(400).send({ error: 'Tipo inválido' })
    const publication = request.query.publication
      ? await pool.query('SELECT id FROM publications WHERE company_id=$1 AND id::text=$2', [companyId, request.query.publication])
      : await pool.query('SELECT id FROM publications WHERE company_id=$1 ORDER BY sequence DESC LIMIT 1', [companyId])
    if (!publication.rowCount) return { publication: null, company: null, people: [], series: [] }
    const id = publication.rows[0].id
    const aggregates = await pool.query(`SELECT a.employment_id,e.name,e.registration,a.data,pc.category FROM publication_aggregates a LEFT JOIN employments e ON e.company_id=a.company_id AND e.id=a.employment_id LEFT JOIN publication_employment_categories pc ON pc.company_id=a.company_id AND pc.publication_id=a.publication_id AND pc.employment_id=a.employment_id WHERE a.company_id=$1 AND a.publication_id=$2 AND a.competence=$3::date AND ($4='all' OR pc.category=$4) ORDER BY e.name`, [companyId, id, `${request.query.month}-01`, category])
    const series = category === 'all' ? await pool.query("SELECT to_char(competence,'YYYY-MM') AS month,data FROM publication_aggregates WHERE company_id=$1 AND publication_id=$2 AND employment_id IS NULL ORDER BY competence", [companyId, id]) : await pool.query("SELECT to_char(competence,'YYYY-MM') AS month,data FROM publication_category_aggregates WHERE company_id=$1 AND publication_id=$2 AND category=$3 ORDER BY competence", [companyId, id, category])
    const company = category === 'all' ? aggregates.rows.find(row => !row.employment_id)?.data ?? null : (await pool.query('SELECT data FROM publication_category_aggregates WHERE company_id=$1 AND publication_id=$2 AND competence=$3::date AND category=$4', [companyId, id, `${request.query.month}-01`, category])).rows[0]?.data ?? null
    return { publication: id, company, people: aggregates.rows.filter(row => row.employment_id), series: series.rows }
  })
  app.get<{ Params: { companyId: string, employmentId: string }, Querystring: { month: string, publication: string } }>('/api/companies/:companyId/dashboard/:employmentId', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { companyId, employmentId } = request.params
    if (!(await pool.query('SELECT 1 FROM company_users WHERE company_id=$1 AND user_id=$2', [companyId, user])).rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(request.query.month ?? '') || !request.query.publication) return reply.code(400).send({ error: 'Competência ou publicação inválida' })
    const aggregate = await pool.query('SELECT data FROM publication_aggregates WHERE company_id=$1 AND publication_id::text=$2 AND employment_id::text=$3 AND competence=$4::date', [companyId, request.query.publication, employmentId, `${request.query.month}-01`])
    if (!aggregate.rowCount) return reply.code(404).send({ error: 'Não encontrado' })
    const sources = await pool.query(`SELECT f.kind,to_char(f.civil_date,'YYYY-MM-DD') AS date,v.content,s.import_id,s.page FROM publication_snapshot_facts snap JOIN facts f ON f.company_id=snap.company_id AND f.id=snap.fact_id JOIN publication_facts pf ON pf.company_id=snap.company_id AND pf.publication_id=snap.fact_publication_id AND pf.fact_id=snap.fact_id JOIN fact_versions v ON v.id=pf.version_id JOIN sources s ON s.id=pf.source_id WHERE snap.company_id=$1 AND snap.publication_id::text=$2 AND f.employment_id::text=$3 AND f.civil_date < ($4::date + interval '1 month') ORDER BY f.civil_date`, [companyId, request.query.publication, employmentId, `${request.query.month}-01`])
    const person = await pool.query('SELECT name,registration FROM employments WHERE company_id=$1 AND id::text=$2', [companyId, employmentId])
    const history = sources.rows.filter(row => row.kind === 'balance' && row.date.startsWith(`${request.query.month}-`)).map(row => {
      const available = sources.rows.filter(source => source.date <= row.date)
      return employmentIndicators(request.query.month, available.filter(source => source.kind === 'balance').map(source => ({ date: source.date, minutes: source.content.minutes, openingBalance: source.content.openingBalance })), available.filter(source => source.kind === 'journey').map(source => ({ date: source.date, schedule: source.content.schedule })))
    })
    return { publication: request.query.publication, person: person.rows[0], data: aggregate.rows[0].data, history, sources: sources.rows }
  })
  app.post<{ Params: { companyId: string, importId: string }, Body: { revision: number } }>('/api/companies/:companyId/imports/:importId/finalize', async (request, reply) => {
    const user = await currentUser(pool, request)
    if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
    const { companyId, importId } = request.params
    const revision = request.body?.revision
    if (!Number.isInteger(revision) || revision < 1) return reply.code(400).send({ error: 'Revisão inválida' })
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [companyId])
      const found = await client.query('SELECT i.* FROM imports i JOIN company_users cu ON cu.company_id=i.company_id AND cu.user_id=$3 WHERE i.company_id=$1 AND i.id=$2 FOR UPDATE OF i', [companyId, importId, user])
      if (!found.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Não encontrado' }) }
      const existing = await client.query('SELECT id FROM publications WHERE company_id=$1 AND import_id=$2 AND revision=$3', [companyId, importId, revision])
      if (existing.rowCount) { await client.query('COMMIT'); return { id: existing.rows[0].id } }
      if (found.rows[0].revision !== revision) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Revisão desatualizada' }) }
      const reader = await client.query(`SELECT c.payload FROM decisions d JOIN reader_candidates c ON c.company_id=d.company_id AND c.import_id=d.import_id AND c.id::text=d.content->>'candidateId' WHERE d.company_id=$1 AND d.import_id=$2 AND d.content->>'kind'='reader' AND d.content->>'choice'='accept' ORDER BY d.revision DESC LIMIT 1`, [companyId, importId])
      const reviewedPayload = reader.rows[0]?.payload ?? found.rows[0].payload
      const review = bankReview(reviewedPayload)
      if (review.diagnostics.some((issue: any) => !review.people.some((person: any) => person.page === issue.page))) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Há página sem pessoa identificada; corrija o arquivo e importe novamente' }) }
      const confirmations = await client.query("SELECT content->>'key' AS key FROM decisions WHERE company_id=$1 AND import_id=$2 AND content->>'kind'='bank_review' AND content->>'fingerprint'=$3", [companyId, importId, review.fingerprint])
      const confirmed = new Set(confirmations.rows.map(row => row.key))
      const approvedIssues = await client.query("SELECT content->'diagnostic' AS diagnostic FROM decisions WHERE company_id=$1 AND import_id=$2 AND content->>'kind'='reading_issue_approval' AND content->>'fingerprint'=$3", [companyId, importId, review.fingerprint])
      const pendingIssues = review.diagnostics.filter((issue: any) => !approvedIssues.rows.some(row => stable(row.diagnostic) === stable(issue)))
      if (!review.people.length || pendingIssues.length || review.occurrences.some((row: any) => !confirmed.has(row.key))) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Conclua a conferência de banco de horas antes de finalizar' }) }
      let effectiveSources: string[] | null = null
      if (reader.rowCount) {
        const keys = readerSourceKeys(reader.rows[0].payload)
        const all = await client.query(`SELECT s.id,s.page,f.kind,to_char(f.civil_date,'YYYY-MM-DD') AS date,v.content FROM sources s JOIN fact_versions v ON v.id=s.version_id JOIN facts f ON f.id=v.fact_id WHERE s.company_id=$1 AND s.import_id=$2`, [companyId, importId])
        effectiveSources = all.rows.filter(row => keys.has(stable([row.page, row.kind, row.date, row.content]))).map(row => row.id)
      }
      const pending = await client.query(`SELECT (SELECT count(*) FROM diagnostics WHERE company_id=$1 AND import_id=$2)
        + (SELECT count(*) FROM reader_candidates WHERE company_id=$1 AND import_id=$2 AND status='pending')
        + (SELECT count(*) FROM sources s WHERE s.company_id=$1 AND s.import_id=$2 AND ($3::uuid[] IS NULL OR s.id=ANY($3::uuid[])) AND s.status IN ('different','uncertain') AND NOT EXISTS (SELECT 1 FROM decisions d WHERE d.company_id=s.company_id AND d.import_id=s.import_id AND d.content->>'sourceId'=s.id::text)) AS n`, [companyId, importId, effectiveSources])
      if (Number(pending.rows[0].n)) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Há pendências na revisão' }) }
      const duplicateAccepted = await client.query(`SELECT v.fact_id FROM sources s JOIN fact_versions v ON v.company_id=s.company_id AND v.id=s.version_id LEFT JOIN LATERAL (SELECT d.content->>'choice' AS choice FROM decisions d WHERE d.company_id=s.company_id AND d.import_id=s.import_id AND d.content->>'sourceId'=s.id::text ORDER BY d.revision DESC LIMIT 1) d ON true WHERE s.company_id=$1 AND s.import_id=$2 AND ($3::uuid[] IS NULL OR s.id=ANY($3::uuid[])) AND COALESCE(d.choice,'accept')='accept' GROUP BY v.fact_id HAVING count(DISTINCT v.id)>1 LIMIT 1`, [companyId, importId, effectiveSources])
      if (duplicateAccepted.rowCount) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'Há versões diferentes aceitas para o mesmo registro; mantenha apenas uma' }) }
      const conflicts = await client.query(`SELECT s.id FROM sources s JOIN fact_versions v ON v.id=s.version_id LEFT JOIN current_published_facts c ON c.company_id=s.company_id AND c.fact_id=v.fact_id LEFT JOIN publication_facts current_version ON current_version.company_id=c.company_id AND current_version.publication_id=c.publication_id AND current_version.fact_id=c.fact_id LEFT JOIN publication_facts base_version ON base_version.company_id=s.company_id AND base_version.publication_id=s.base_publication_id AND base_version.fact_id=v.fact_id WHERE s.company_id=$1 AND s.import_id=$2 AND ($3::uuid[] IS NULL OR s.id=ANY($3::uuid[])) AND base_version.version_id IS DISTINCT FROM current_version.version_id`, [companyId, importId, effectiveSources])
      if (conflicts.rowCount) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'A base publicada mudou; confira os registros novamente', sources: conflicts.rows.map(row => row.id) }) }
      const cpfs = (review.people ?? []).map((person: any) => person.cpf ? normalizeCpf(person.cpf) : null).filter(Boolean)
      const pagesWithoutCpf = (review.people ?? []).filter((person: any) => !person.cpf || !normalizeCpf(person.cpf)).map((person: any) => person.page)
      const pages = (review.people ?? []).map((person: any) => person.page)
      const affected = await client.query(`SELECT e.id,e.cpf,pc.category, (SELECT min(s.page) FROM sources s JOIN fact_versions v ON v.id=s.version_id JOIN facts f ON f.id=v.fact_id WHERE s.company_id=e.company_id AND s.import_id=$2 AND s.page=ANY($5::int[]) AND f.employment_id=e.id) AS source_page FROM employments e LEFT JOIN current_employment_categories c ON c.company_id=e.company_id AND c.employment_id=e.id LEFT JOIN publication_employment_categories pc ON pc.company_id=c.company_id AND pc.publication_id=c.publication_id AND pc.employment_id=c.employment_id WHERE e.company_id=$1 AND (e.cpf=ANY($3::text[]) OR EXISTS (SELECT 1 FROM sources s JOIN fact_versions v ON v.id=s.version_id JOIN facts f ON f.id=v.fact_id WHERE s.company_id=e.company_id AND s.import_id=$2 AND s.page=ANY($4::int[]) AND f.employment_id=e.id) OR EXISTS (SELECT 1 FROM decisions d WHERE d.company_id=e.company_id AND d.import_id=$2 AND d.content->>'kind'='identity' AND d.content->>'employmentId'=e.id::text AND (d.content->>'page')::int=ANY($5::int[])))`, [companyId, importId, cpfs, pagesWithoutCpf, pages])
      if (found.rows[0].category && affected.rows.some(row => (found.rows[0].category_basis?.[row.id] ?? null) !== row.category)) { await client.query('ROLLBACK'); return reply.code(409).send({ error: 'O tipo publicado de uma pessoa mudou desde a importação; confira novamente' }) }
      const id = randomUUID()
      await client.query('INSERT INTO publications(id,company_id,import_id,revision,author_id,bank_payload) VALUES($1,$2,$3,$4,$5,$6)', [id, companyId, importId, revision, user, reviewedPayload])
      await client.query(`INSERT INTO publication_employment_categories(company_id,publication_id,employment_id,category,person_payload) SELECT c.company_id,$2,c.employment_id,p.category,p.person_payload FROM current_employment_categories c JOIN publication_employment_categories p ON p.company_id=c.company_id AND p.publication_id=c.publication_id AND p.employment_id=c.employment_id WHERE c.company_id=$1`, [companyId, id])
      if (found.rows[0].category) for (const row of affected.rows) {
        const person = review.people.find((item: any) => (row.cpf && item.cpf && normalizeCpf(item.cpf) === row.cpf) || (row.source_page != null && item.page === row.source_page))
        await client.query('INSERT INTO publication_employment_categories(company_id,publication_id,employment_id,category,person_payload) VALUES($1,$2,$3,$4,$5) ON CONFLICT (publication_id,employment_id) DO UPDATE SET category=EXCLUDED.category,person_payload=COALESCE(EXCLUDED.person_payload,publication_employment_categories.person_payload)', [companyId, id, row.id, found.rows[0].category, person ?? null])
      }
      await client.query(`INSERT INTO current_employment_categories(company_id,employment_id,publication_id) SELECT company_id,employment_id,publication_id FROM publication_employment_categories WHERE company_id=$1 AND publication_id=$2 ON CONFLICT (company_id,employment_id) DO UPDATE SET publication_id=EXCLUDED.publication_id`, [companyId, id])
      await client.query(`INSERT INTO publication_facts(company_id,publication_id,fact_id,version_id,source_id,previous_publication_id)
        SELECT DISTINCT ON (v.fact_id) s.company_id,$3,v.fact_id,v.id,s.id,c.publication_id FROM sources s JOIN fact_versions v ON v.id=s.version_id
        LEFT JOIN current_published_facts c ON c.company_id=s.company_id AND c.fact_id=v.fact_id
        LEFT JOIN publication_facts old ON old.company_id=c.company_id AND old.publication_id=c.publication_id AND old.fact_id=c.fact_id
        LEFT JOIN LATERAL (SELECT d.content->>'choice' AS choice FROM decisions d WHERE d.company_id=s.company_id AND d.import_id=s.import_id AND d.content->>'sourceId'=s.id::text ORDER BY d.revision DESC LIMIT 1) d ON true
        WHERE s.company_id=$1 AND s.import_id=$2 AND ($4::uuid[] IS NULL OR s.id=ANY($4::uuid[])) AND COALESCE(d.choice,'accept')='accept' AND old.version_id IS DISTINCT FROM v.id ORDER BY v.fact_id,s.id`, [companyId, importId, id, effectiveSources])
      await client.query(`INSERT INTO current_published_facts(company_id,fact_id,publication_id) SELECT company_id,fact_id,publication_id FROM publication_facts WHERE publication_id=$1 ON CONFLICT (company_id,fact_id) DO UPDATE SET publication_id=EXCLUDED.publication_id`, [id])
      await client.query('INSERT INTO publication_snapshot_facts(company_id,publication_id,fact_id,fact_publication_id) SELECT company_id,$2,fact_id,publication_id FROM current_published_facts WHERE company_id=$1', [companyId, id])
      const facts = await client.query(`SELECT f.employment_id,f.kind,to_char(f.civil_date,'YYYY-MM-DD') AS date,v.content FROM current_published_facts c JOIN publication_facts pf ON pf.company_id=c.company_id AND pf.publication_id=c.publication_id AND pf.fact_id=c.fact_id JOIN facts f ON f.company_id=c.company_id AND f.id=c.fact_id JOIN fact_versions v ON v.id=pf.version_id WHERE c.company_id=$1`, [companyId])
      const months = [...new Set<string>(facts.rows.filter(row => row.kind === 'balance').map(row => row.date.slice(0, 7)))]
      const employments = [...new Set<string>(facts.rows.map(row => row.employment_id))]
      const categories = await client.query('SELECT employment_id,category FROM publication_employment_categories WHERE company_id=$1 AND publication_id=$2', [companyId, id])
      const categoryByEmployment = new Map(categories.rows.map(row => [row.employment_id, row.category]))
      for (const month of months) {
        const indicators: any[] = []
        for (const employment of employments) {
          const person = facts.rows.filter(row => row.employment_id === employment)
          const data = employmentIndicators(month, person.filter(row => row.kind === 'balance').map(row => ({ date: row.date, minutes: row.content.minutes, openingBalance: row.content.openingBalance })), person.filter(row => row.kind === 'journey').map(row => ({ date: row.date, schedule: row.content.schedule })))
          if (!data) continue
          indicators.push({ employmentId: employment, ...data })
          await client.query('INSERT INTO publication_aggregates(company_id,publication_id,competence,employment_id,data) VALUES($1,$2,$3,$4,$5)', [companyId, id, `${month}-01`, employment, data])
        }
        const aggregate = companyIndicators(indicators)
        const cutoffs = [...new Set<string>(facts.rows.filter(row => row.kind === 'balance' && row.date.startsWith(`${month}-`)).map(row => row.date))].sort()
        const history = cutoffs.map(cutoff => {
          const rows = employments.flatMap(employment => {
            const person = facts.rows.filter(row => row.employment_id === employment && row.date <= cutoff)
            const data = employmentIndicators(month, person.filter(row => row.kind === 'balance').map(row => ({ date: row.date, minutes: row.content.minutes, openingBalance: row.content.openingBalance })), person.filter(row => row.kind === 'journey').map(row => ({ date: row.date, schedule: row.content.schedule })))
            return data ? [{ employmentId: employment, ...data }] : []
          })
          return { cutoff, ...companyIndicators(rows) }
        })
        await client.query('INSERT INTO publication_aggregates(company_id,publication_id,competence,data) VALUES($1,$2,$3,$4)', [companyId, id, `${month}-01`, { ...aggregate, history }])
        for (const category of ['obra', 'incorporacao', 'unclassified']) {
          const belongs = (employment: string) => (categoryByEmployment.get(employment) ?? 'unclassified') === category
          const filtered = indicators.filter(row => belongs(row.employmentId))
          if (!filtered.length) continue
          const categoryHistory = cutoffs.map(cutoff => {
            const rows = employments.filter(belongs).flatMap(employment => {
              const person = facts.rows.filter(row => row.employment_id === employment && row.date <= cutoff)
              const data = employmentIndicators(month, person.filter(row => row.kind === 'balance').map(row => ({ date: row.date, minutes: row.content.minutes, openingBalance: row.content.openingBalance })), person.filter(row => row.kind === 'journey').map(row => ({ date: row.date, schedule: row.content.schedule })))
              return data ? [{ employmentId: employment, ...data }] : []
            })
            return { cutoff, ...companyIndicators(rows) }
          })
          await client.query('INSERT INTO publication_category_aggregates(company_id,publication_id,competence,category,data) VALUES($1,$2,$3,$4,$5)', [companyId, id, `${month}-01`, category, { ...companyIndicators(filtered), history: categoryHistory }])
        }
      }
      await client.query('COMMIT')
      return { id }
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  })
}
