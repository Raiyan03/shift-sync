import 'server-only'
import { Pool } from 'pg'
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
  return { db: postgres({ contract, pg: pool }) }
}

const cache = globalThis as typeof globalThis & { shiftSync?: ReturnType<typeof connect> }
export const { db } = cache.shiftSync ??= connect()

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
export type Reader = Pick<typeof db,'orm'>

// Serialize edits that allocate schedule versions or change coverage for one organization.
export async function lockOrganization(tx: Transaction, id: string) {
  await tx.orm.public.organizations.where({id}).select('id').forUpdate().firstOrThrow()
}

// Prisma wraps driver failures. Match the PostgreSQL code without exposing query details.
export function isUniqueViolation(error:unknown) {
  const failure = error as {code?:string; cause?:{code?:string}}
  return failure?.code==='23505' || failure?.cause?.code==='23505'
}
