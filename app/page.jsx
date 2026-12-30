import { auth } from '@/auth'
import { redirect } from 'next/navigation'

export default async function Home() {
  const session = await auth()
  if (!session?.user) redirect('/auth/login')
  redirect(session.user.role === 'manager' ? '/manager/dashboard' : '/employee/dashboard')
}
