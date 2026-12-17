import { createHash, randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { normalizeCpf } from '../shared/cpf.js'

type Row = { registration: string, name: string, date: string, page: number, punches: string[], observation: string, issue?: string, schedule: string[] | null }
export type Person = { company: string, cpf?: string | null, name: string, page: number, periodEnd: string, balance: string, rows: Row[], openingBalance?: { date: string, value: string, periodStart: string, periodTotal: string | null } | null }
const iso = (date: string) => date.split('/').reverse().join('-')
const minutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h! * 60 + m! }
const balanceMinutes = (balance: string) => { const sign = balance.startsWith('-') ? -1 : 1; const [h, m] = balance.replace(/^-/, '').split(':').map(Number); return sign * (h! * 60 + m!) }

export async function ingest(client: PoolClient, companyId: string, importId: string, people: Person[], forcedEmploymentId?: string) {
  const namesByCpf = new Map<string, Set<string>>()
  for (const person of people) if (person.cpf && normalizeCpf(person.cpf)) {
    const cpf = normalizeCpf(person.cpf)!
    const names = namesByCpf.get(cpf) ?? new Set<string>()
    names.add(person.name.trim().toLocaleUpperCase('pt-BR')); namesByCpf.set(cpf, names)
  }
  for (const person of people) {
    async function unresolved(reason: string) {
      await client.query("INSERT INTO diagnostics(id,company_id,import_id,content) SELECT $1,$2,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM diagnostics WHERE company_id=$2 AND import_id=$3 AND content->>'page'=$5)", [randomUUID(), companyId, importId, { page: person.page, name: person.name, reason }, String(person.page)])
    }
    let employmentId = forcedEmploymentId
    if (!employmentId) {
      const cpf = person.cpf ? normalizeCpf(person.cpf) : null
      if (!cpf || !person.name.trim()) { await unresolved('CPF ausente ou inválido'); continue }
      if (namesByCpf.get(cpf)!.size > 1) { await unresolved('CPF associado a nomes conflitantes'); continue }
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [companyId + ':' + cpf])
      let matched = await client.query('SELECT id,name FROM employments WHERE company_id=$1 AND cpf=$2 FOR UPDATE', [companyId, cpf])
      const legacy = await client.query('SELECT DISTINCT f.employment_id FROM sources s JOIN fact_versions v ON v.id=s.version_id JOIN facts f ON f.id=v.fact_id WHERE s.company_id=$1 AND s.import_id=$2 AND s.page=$3', [companyId, importId, person.page])
      if (legacy.rowCount && legacy.rowCount > 1) { await unresolved('Página associada a mais de um vínculo'); continue }
      if (legacy.rowCount === 1 && matched.rowCount && legacy.rows[0].employment_id !== matched.rows[0].id) { await unresolved('CPF e vínculo anterior divergem'); continue }
      if (!matched.rowCount) {
        if (legacy.rowCount === 1) {
          const updated = await client.query('UPDATE employments SET cpf=$1 WHERE company_id=$2 AND id=$3 AND cpf IS NULL RETURNING id', [cpf, companyId, legacy.rows[0].employment_id])
          if (!updated.rowCount) { await unresolved('CPF e vínculo anterior divergem'); continue }
        }
        matched = await client.query('SELECT id,name FROM employments WHERE company_id=$1 AND cpf=$2 FOR UPDATE', [companyId, cpf])
      }
      if (!matched.rowCount) {
        const created = await client.query('INSERT INTO employments(id,company_id,cpf,name) VALUES($1,$2,$3,$4) RETURNING id,name', [randomUUID(), companyId, cpf, person.name])
        matched = created
      }
      if (matched.rows[0].name.trim().toLocaleUpperCase('pt-BR') !== person.name.trim().toLocaleUpperCase('pt-BR')) { await unresolved('CPF associado a nome diferente'); continue }
      employmentId = matched.rows[0].id as string
      await client.query("DELETE FROM diagnostics WHERE company_id=$1 AND import_id=$2 AND content->>'page'=$3", [companyId, importId, String(person.page)])
    }
    if (person.company.trim()) await client.query('INSERT INTO employment_origins(company_id,employment_id,source_company) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [companyId, employmentId, person.company.trim()])
    async function save(kind: string, civilDate: string, page: number, content: unknown) {
      await client.query('INSERT INTO facts(id,company_id,employment_id,kind,civil_date) VALUES($1,$2,$3,$4,$5) ON CONFLICT (company_id,employment_id,kind,civil_date) DO NOTHING', [randomUUID(), companyId, employmentId, kind, civilDate])
      const facts = await client.query('SELECT id FROM facts WHERE company_id=$1 AND employment_id=$2 AND kind=$3 AND civil_date=$4 FOR UPDATE', [companyId, employmentId, kind, civilDate])
      const factId = facts.rows[0].id
      const fingerprint = createHash('sha256').update(JSON.stringify(content)).digest('hex')
      const versions = await client.query('SELECT id, fingerprint FROM fact_versions WHERE fact_id=$1 ORDER BY id', [factId])
      const equal = versions.rows.find(v => v.fingerprint === fingerprint)
      const status = versions.rowCount === 0 ? 'new' : versions.rowCount! > 1 ? 'uncertain' : equal ? 'equal' : 'different'
      const versionId = equal?.id ?? randomUUID()
      if (!equal) await client.query('INSERT INTO fact_versions(id,company_id,fact_id,fingerprint,content) VALUES($1,$2,$3,$4,$5)', [versionId, companyId, factId, fingerprint, content])
      await client.query('INSERT INTO sources(id,company_id,import_id,version_id,page,source_date,status,previous_version_id,base_publication_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,(SELECT publication_id FROM current_published_facts WHERE company_id=$2 AND fact_id=$9)) ON CONFLICT (import_id,version_id,page) DO NOTHING', [randomUUID(), companyId, importId, versionId, page, civilDate, status, !equal && versions.rowCount === 1 ? versions.rows[0].id : null, factId])
    }
    for (const row of person.rows) {
      if (row.issue || !/^\d{2}\/\d{2}\/\d{4}$/.test(row.date)) continue
      await save('journey', iso(row.date), row.page, { punches: row.punches.map(minutes), observation: row.observation, schedule: row.schedule?.map(minutes) ?? null })
    }
    if (person.periodEnd && person.balance) await save('balance', iso(person.periodEnd), person.page, { minutes: balanceMinutes(person.balance), sign: person.balance.startsWith('-') ? -1 : 1, ...(person.openingBalance ? { openingBalance: { date: iso(person.openingBalance.date), minutes: balanceMinutes(person.openingBalance.value), periodStart: iso(person.openingBalance.periodStart), periodTotal: person.openingBalance.periodTotal === null ? null : balanceMinutes(person.openingBalance.periodTotal) } } : {}) })
  }
}
