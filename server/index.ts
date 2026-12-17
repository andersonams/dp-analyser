import Fastify from 'fastify'
import pg from 'pg'
import { migrate } from './migrate.js'
import { authRoutes, currentUser, ensureSystemUser } from './auth.js'
import { importRoutes } from './imports.js'
import { recordRoutes } from './records.js'
import { publicationRoutes } from './publications.js'

const app = Fastify({ logger: true })
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
await migrate(pool)
await ensureSystemUser(pool)
authRoutes(app, pool)
importRoutes(app, pool)
recordRoutes(app, pool)
publicationRoutes(app, pool)

app.get('/api/companies', async (request, reply) => {
  const user = await currentUser(pool, request)
  if (!user) return reply.code(401).send({ error: 'Sessão necessária' })
  const result = await pool.query('SELECT c.id, c.name FROM companies c JOIN company_users cu ON cu.company_id = c.id WHERE cu.user_id = $1 ORDER BY c.name', [user])
  return result.rows
})

app.get('/api/health', async () => {
  await pool.query('SELECT 1')
  return { status: 'ok' }
})

app.addHook('onClose', async () => { await pool.end() })
await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT || 3000) })
