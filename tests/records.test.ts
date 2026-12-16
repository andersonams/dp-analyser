import Fastify from 'fastify'
import type pg from 'pg'
import { expect, it } from 'vitest'
import { recordRoutes } from '../server/records'

it('permite consulta sem sessão, limita à empresa e valida a paginação', async () => {
  const authorized = '00000000-0000-4000-8000-000000000001', foreign = '00000000-0000-4000-8000-000000000002'
  const queries: { sql: string, values: unknown[] }[] = []
  const pool = { async query(sql: string, values: unknown[]) {
    queries.push({ sql, values })
    if (sql.includes('FROM sessions')) return { rows: [{ user_id: 'user' }], rowCount: 1 }
    if (sql.includes('FROM company_users')) return { rows: values[0] === authorized ? [{}] : [], rowCount: values[0] === authorized ? 1 : 0 }
    if (sql.includes('JOIN company_users cu')) return { rows: values[0] === authorized ? [{ id: values[1], name: 'Pessoa de teste' }] : [], rowCount: values[0] === authorized ? 1 : 0 }
    if (sql.includes('FROM diagnostics')) return { rows: [{ total: 2 }], rowCount: 1 }
    if (sql.startsWith('SELECT count(*)::int AS total')) return { rows: [{ total: 1 }], rowCount: 1 }
    return { rows: [{ id: 'version', name: 'Pessoa de teste', sources: [] }], rowCount: 1 }
  } } as unknown as pg.Pool
  const app = Fastify()
  recordRoutes(app, pool)
  try {
    const anonymous = await app.inject({ method: 'GET', url: `/api/companies/${authorized}/records` })
    expect(anonymous.statusCode).toBe(200)
    queries.length = 0
    const cookie = `dp_session=${'a'.repeat(64)}`
    const denied = await app.inject({ method: 'GET', url: `/api/companies/${foreign}/records`, headers: { cookie } })
    expect(denied.statusCode).toBe(404)
    expect(queries.some(query => query.sql.includes('FROM fact_versions'))).toBe(false)
    const badPage = await app.inject({ method: 'GET', url: `/api/companies/${authorized}/records?page=0`, headers: { cookie } })
    expect(badPage.statusCode).toBe(400)
    const response = await app.inject({ method: 'GET', url: `/api/companies/${authorized}/records?search=Ana&kind=balance&page=2`, headers: { cookie } })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ total: 1, page: 2, pageSize: 30, pendingIdentities: 2 })
    const dataQuery = queries.find(query => query.sql.includes('ORDER BY f.civil_date'))!
    expect(dataQuery.values).toEqual([authorized, 'Ana', 'balance', null, 30, 30])
    const people = await app.inject({ method: 'GET', url: `/api/companies/${authorized}/people?search=Ana&page=2`, headers: { cookie } })
    expect(people.statusCode).toBe(200)
    expect(people.json()).toMatchObject({ total: 1, page: 2, pageSize: 30, pendingIdentities: 2 })
    const peopleQuery = queries.find(query => query.sql.includes('ORDER BY lower(e.name)'))!
    expect(peopleQuery.values).toEqual([authorized, 'Ana', 30, 30])
    const blockedPeople = await app.inject({ method: 'GET', url: `/api/companies/${foreign}/people`, headers: { cookie } })
    expect(blockedPeople.statusCode).toBe(404)
    const blockedPerson = await app.inject({ method: 'GET', url: `/api/companies/${foreign}/people/${authorized}`, headers: { cookie } })
    expect(blockedPerson.statusCode).toBe(404)
    const person = await app.inject({ method: 'GET', url: `/api/companies/${authorized}/people/${authorized}`, headers: { cookie } })
    expect(person.statusCode).toBe(200)
  } finally { await app.close() }
})
