'use server'

import { AuthError } from 'next-auth'
import { signIn, signOut } from '@/auth'
import { hash } from 'bcryptjs'
import { redirect } from 'next/navigation'
import { isUniqueViolation } from '@/prisma/db'
import { registerOrganization } from '@/prisma/accounts'
import { currentUser } from '@/server/access'
import { editEmployee } from '@/server/employees'

function field(form: FormData, key: string) {
  const value = form.get(key)
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing required field')
  return value.trim()
}

export async function loginUser(form: FormData) {
  try {
    await signIn('credentials', {email: field(form, 'email'), password: form.get('password'), redirectTo: '/'})
  } catch (error) {
    if (error instanceof AuthError) redirect('/auth/login?error=credentials')
    throw error
  }
}

export async function registerUser(form: FormData) {
  const first = field(form,'fname'), last = field(form,'lname')
  const email = field(form,'email').toLowerCase(), team = field(form,'team')
  const password = form.get('password')
  if (typeof password !== 'string' || password.length < 6 || Buffer.byteLength(password) > 72)
    throw new Error('Invalid password length')
  const passwordHash = await hash(password, 12)
  const zone = field(form, 'timezone')
  new Intl.DateTimeFormat('en', {timeZone: zone})
  try {
    await registerOrganization({team,zone,email,first,last,passwordHash})
  } catch (error) {
    if (isUniqueViolation(error)) redirect('/auth/register?error=registration')
    throw error
  }
  redirect('/auth/login')
}

export async function logOutUser() {
  await signOut({redirectTo:'/auth/login'})
}

export async function getUser() {
  return currentUser()
}

export async function updateUserData(form: FormData) {
  await editEmployee({id:field(form,'id'),name:field(form,'name'),email:field(form,'email'),
    role:field(form,'role'),policyId:field(form,'policyId'),password:String(form.get('password') || '')})
  redirect('/manager/employees')
}
