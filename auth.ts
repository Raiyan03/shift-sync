import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { compare } from 'bcryptjs'
import { authConfig } from './auth.config'
import { db } from './prisma/db'

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [Credentials({
    credentials: { email: {type: 'email'}, password: {type: 'password'} },
    async authorize({ email, password }) {
      if (typeof email !== 'string' || typeof password !== 'string') return null
      const user = await db.orm.public.users.where({ email: email.trim().toLowerCase(), is_active: true }).first()
      if (!user || !await compare(password, user.password_hash)) return null
      const org = await db.orm.public.organizations.where({ id: user.organization_id, is_active: true }).first()
      if (!org) return null
      return { id: user.id, email: user.email, name: user.first_name + ' ' + user.last_name,
        role: user.access_role === 'MANAGER' ? 'manager' : 'employee' }
    }
  })]
})
