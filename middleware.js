import NextAuth from 'next-auth'
import { authConfig } from './auth.config'
import { authRoutes, DEFAULT_MANAGER_ROUTE, DEFAULT_EMPLOYEE_ROUTE } from './routes'

const { auth } = NextAuth(authConfig)
export default auth(req => {
  const path = req.nextUrl.pathname
  const role = req.auth?.user?.role
  const home = role === 'manager' ? DEFAULT_MANAGER_ROUTE : DEFAULT_EMPLOYEE_ROUTE
  const required = path.startsWith('/manager') ? 'manager' : path.startsWith('/employee') ? 'employee' : null
  if (required && role !== required || role && authRoutes.includes(path)) {
    return Response.redirect(new URL(role ? home : '/auth/login', req.url))
  }
})
export const config = { matcher: ['/manager/:path*','/employee/:path*','/auth/:path*'] }
