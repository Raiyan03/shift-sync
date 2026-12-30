'use server'

import { AuthError } from 'next-auth'
import { signIn, signOut } from '@/auth'
import { hash } from 'bcryptjs'
import { redirect } from 'next/navigation'
import { transaction } from '@/prisma/db'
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
    await transaction(async client => {
      const {rows:[org]} = await client.query('INSERT INTO organizations(name,timezone) VALUES($1,$2) RETURNING id', [team,zone])
      await client.query(`INSERT INTO employment_policies(organization_id,name,min_weekly_minutes,max_weekly_minutes)
        VALUES ($1,'Full-time',1800,2400), ($1,'Part-time',720,1200)`, [org.id])
      await client.query(`INSERT INTO users(organization_id,first_name,last_name,email,password_hash,access_role)
        VALUES ($1,$2,$3,$4,$5,'MANAGER')`,[org.id,first,last,email,passwordHash])
    })
  } catch (error) {
    if (error.code === '23505') redirect('/auth/register?error=registration')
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
  await editEmployee(Object.fromEntries(form))
  redirect('/manager/employees')
}
