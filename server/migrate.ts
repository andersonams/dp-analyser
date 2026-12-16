import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

export async function migrate(pool: pg.Pool) {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock(73180642)')
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
    const dir = new URL('./migrations/', import.meta.url)
    for (const name of (await readdir(dir)).filter(n => n.endsWith('.sql')).sort()) {
      if ((await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name])).rowCount) continue
      await client.query('BEGIN')
      try {
        await client.query(await readFile(new URL(name, dir), 'utf8'))
        await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [name])
        await client.query('COMMIT')
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(73180642)')
    client.release()
  }
}
