import type { DefaultSession } from 'next-auth'

declare module 'next-auth' {
  interface User { role?: 'manager' | 'employee' }
  interface Session { user: DefaultSession['user'] & { id: string, role?: User['role'] } }
}
declare module 'next-auth/jwt' {
  interface JWT { role?: 'manager' | 'employee' }
}
