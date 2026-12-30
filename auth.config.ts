import type { NextAuthConfig } from 'next-auth'

// Middleware runs on Edge. Keep all PostgreSQL and password imports in auth.ts.
export const authConfig = {
  providers: [],
  pages: { signIn: '/auth/login' },
  session: { strategy: 'jwt' },
  callbacks: {
    jwt({ token, user }) {
      if (user) token.role = user.role
      return token
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub
      if (token.role === 'manager' || token.role === 'employee') session.user.role = token.role
      return session
    }
  }
} satisfies NextAuthConfig
