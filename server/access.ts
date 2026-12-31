import 'server-only'
import { auth } from '@/auth'
import { activeAccount } from '@/prisma/accounts'

/**
 * Resolve the NextAuth session to an active account and organization.
 * Use the returned organization ID to scope queries.
 * @param managerOnly Require the manager access role when true.
 * @throws If the session is missing, the account or organization is inactive, or access is denied.
 */
export async function currentUser(managerOnly = false) {
  const session = await auth()
  if (!session?.user?.id) throw new Error('Sign in required')
  const user = await activeAccount(session.user.id)
  if (!user || managerOnly && user.role !== 'manager') throw new Error('Access denied')
  return user
}
