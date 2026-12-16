import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { passwordHash } from './auth.js'
import { migrate } from './migrate.js'

const email = process.env.PROVISION_EMAIL?.trim().toLowerCase()
const password = process.env.PROVISION_PASSWORD
const companyId = process.env.PROVISION_COMPANY_ID
if (!email || !password || password.length < 12 || !companyId || !/^[0-9a-f-]{36}$/i.test(companyId)) throw new Error('Informe PROVISION_EMAIL, PROVISION_PASSWORD (mínimo 12 caracteres) e PROVISION_COMPANY_ID')
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
await migrate(pool)
const client = await pool.connect()
try {
  await client.query('BEGIN')
  const company = await client.query('SELECT id FROM companies WHERE id=$1', [companyId])
  if (!company.rowCount) throw new Error('Empresa não encontrada')
  const inserted = await client.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO NOTHING RETURNING id', [randomUUID(), email, passwordHash(password)])
  const user = inserted.rowCount ? inserted.rows[0] : (await client.query('SELECT id FROM users WHERE email=$1', [email])).rows[0]
  await client.query('INSERT INTO company_users(company_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [companyId, user.id])
  await client.query('COMMIT')
  process.stdout.write(`Acesso provisionado: ${user.id}\n`)
} catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release(); await pool.end() }
