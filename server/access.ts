import 'server-only'
import { auth } from '@/auth'
import { pool } from '@/prisma/db'

// Never use a client-supplied organization ID to scope a query.
export async function currentUser(managerOnly = false) {
  const session = await auth()
  if (!session?.user?.id) throw new Error('Sign in required')
  const {rows: [user]} = await pool.query(`
    SELECT u.id, u.organization_id, u.email, u.first_name || ' ' || u.last_name AS name,
           lower(u.access_role::text) AS role, o.timezone
    FROM users u JOIN organizations o ON u.organization_id = o.id
    WHERE u.id = $1 AND u.is_active AND o.is_active`, [session.user.id])
  if (!user || managerOnly && user.role !== 'manager') throw new Error('Access denied')
  return user
}
