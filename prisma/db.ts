import 'server-only'
import { Pool, type PoolClient } from 'pg'
// Node 24 can load these ESM externals synchronously in Next 14's server bundle.
const { default: postgres } = require('@prisma/orm-postgres/runtime') as typeof import('@prisma/orm-postgres/runtime')
const { contractFromJson } = require('@prisma/orm-postgres/static') as typeof import('@prisma/orm-postgres/static')
import type { Contract } from './contract.d.js'
import contractJson from './contract.json'

function connect() {
  if (!process.env.DATABASE_URL) throw new Error('Missing DATABASE_URL')
  const url = new URL(process.env.DATABASE_URL)
  url.searchParams.set('sslmode', 'verify-full')
  const pool = new Pool({connectionString: url.href, max: 5, connectionTimeoutMillis: 12000})
  const contract = contractFromJson<Contract>(contractJson)
  return { pool, db: postgres({ contract, pg: pool }) }
}

const cache = globalThis as typeof globalThis & { shiftSync?: ReturnType<typeof connect> }
export const { db, pool } = cache.shiftSync ??= connect()

// The ORM and multi-statement SQL transactions share the same bounded pool.
export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
