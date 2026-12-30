import pg from 'pg'

const expected = process.argv[2]
let branch
for (const key of ['DIRECT_URL', 'DATABASE_URL']) {
  const url = new URL(process.env[key])
  if (!url.hostname.endsWith('.neon.tech')) throw new Error('Expected Neon host')
  url.searchParams.set('sslmode', 'verify-full')
  const client = new pg.Client({ connectionString: url.href, connectionTimeoutMillis: 12000 })
  try {
    await client.connect()
    const { rows: [info] } = await client.query(`
      SELECT current_setting('neon.branch_id', true) AS branch,
             current_setting('server_version_num')::int / 10000 AS major,
             (SELECT count(*)::int FROM pg_tables WHERE schemaname = 'public') AS tables
    `)
    const endpoint = url.hostname.split('.')[0].replace(/-pooler$/, '')
    if (expected && ![info.branch, endpoint].includes(expected)) throw new Error('Target mismatch')
    if (branch && branch !== info.branch) throw new Error('Target mismatch')
    branch = info.branch
    console.log(key, 'connected, PostgreSQL', info.major, 'public tables:', info.tables,
      'branch metadata:', Boolean(branch), 'target confirmed:', Boolean(expected))
  } catch (error) {
    console.error(key, error.message === 'Target mismatch' ? 'Target mismatch' : error.code || 'Connection failed')
    process.exitCode = 1
  } finally {
    await client.end()
  }
}
