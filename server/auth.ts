import { randomBytes, scryptSync, randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type pg from 'pg'

export function passwordHash(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
}
export async function provision(pool: pg.Pool) {
  const { BOOTSTRAP_EMAIL: email, BOOTSTRAP_PASSWORD: password, BOOTSTRAP_COMPANY: company } = process.env
  if (!email || !password || !company) return
  if (password.length < 12) throw new Error('BOOTSTRAP_PASSWORD must have at least 12 characters')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(73180643)')
    if (!(await client.query('SELECT 1 FROM users LIMIT 1')).rowCount) {
      const user = randomUUID(), companyId = randomUUID()
      await client.query('INSERT INTO users VALUES ($1,$2,$3)', [user, email.toLowerCase(), passwordHash(password)])
      await client.query('INSERT INTO companies VALUES ($1,$2)', [companyId, company])
      await client.query('INSERT INTO company_users VALUES ($1,$2)', [companyId, user])
    }
    await client.query('COMMIT')
  } catch (e) { await client.query('ROLLBACK'); throw e } finally { client.release() }
}
// Identidade técnica para preservar a autoria dos rascunhos até existir autenticação global.
export const systemUserId = '00000000-0000-4000-8000-000000000001'
export async function ensureSystemUser(pool: pg.Pool) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(73180643)')
    await client.query("INSERT INTO users(id,email,password_hash) VALUES($1,'sistema@dp-analyser.invalid','') ON CONFLICT (id) DO NOTHING", [systemUserId])
    await client.query("INSERT INTO companies(id,name) SELECT $1,'JERONIMO DA VEIGA' WHERE NOT EXISTS (SELECT 1 FROM companies)", [randomUUID()])
    await client.query('INSERT INTO company_users(company_id,user_id) SELECT id,$1 FROM companies ON CONFLICT DO NOTHING', [systemUserId])
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
}
export async function currentUser(_pool: pg.Pool, _request: FastifyRequest): Promise<string> { return systemUserId }
export function authRoutes(app: FastifyInstance, _pool: pg.Pool) {
  app.addHook('onRequest', async (request, reply) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      const expected = process.env.APP_ORIGIN
      if (!expected || request.headers.origin !== expected) return reply.code(403).send({ error: 'Origem não autorizada' })
    }
  })
}
