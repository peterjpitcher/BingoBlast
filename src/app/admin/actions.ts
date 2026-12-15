'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import type { Database, UserRole } from '@/types/database'
import type { ActionResult } from '@/types/actions'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { readStaffProfile } from '@/lib/auth/staff-role'
import { copySession } from './duplicate-session'
import { readSessionForm } from './session-form'

type SessionInsert = Database['public']['Tables']['sessions']['Insert']
type SessionUpdate = Database['public']['Tables']['sessions']['Update']

type AdminAuthResult =
  | { authorized: false; error: string }
  | { authorized: true; user: User; role: UserRole }

async function authorizeAdmin(
  supabase: SupabaseClient<Database>
): Promise<AdminAuthResult> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { authorized: false, error: "Not authenticated" }
  }

  const { data: profile, error: profileError } = await readStaffProfile(supabase)

  if (profileError || !profile || profile.role !== 'admin') {
    return { authorized: false, error: "Unauthorized: Admin access required" }
  }
  
  return { authorized: true, user, role: profile.role }
}

export async function createSession(_prevState: unknown, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const authResult = await authorizeAdmin(supabase)
  if (!authResult.authorized) return { success: false, error: authResult.error }

  const form = readSessionForm(formData, 'create')
  if (!form.ok) return { success: false, error: form.error }

  // start_date is always written, from the form (today in London unless the
  // admin chose another day), never left to the column's UTC default.
  const newSession: SessionInsert = {
    ...form.values,
    created_by: authResult.user!.id,
    status: 'draft',
  }

  const { error } = await supabase
    .from('sessions')
    .insert(newSession)

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath('/admin')
  return { success: true, redirectTo: '/admin' }
}

export async function updateSession(sessionId: string, _prevState: unknown, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const authResult = await authorizeAdmin(supabase)
  if (!authResult.authorized) return { success: false, error: authResult.error }

  const form = readSessionForm(formData, 'edit')
  if (!form.ok) return { success: false, error: form.error }

  const updates: SessionUpdate = form.values

  const { data: updatedSession, error } = await supabase
    .from('sessions')
    .update(updates)
    .eq('id', sessionId)
    .select('id')
    .single<{ id: string }>()

  if (error) {
    return { success: false, error: error.message }
  }
  if (!updatedSession) {
    return { success: false, error: 'Session update did not apply.' }
  }

  revalidatePath('/admin')
  revalidatePath(`/admin/sessions/${sessionId}`)
  return { success: true, redirectTo: '/admin' }
}

export async function deleteSession(sessionId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const authResult = await authorizeAdmin(supabase)
  if (!authResult.authorized) return { success: false, error: authResult.error }

  // RPC performs the precheck-and-delete atomically under a row lock so a
  // host cannot start a game in this session (or insert a winner row)
  // between our check and the delete.
  const { error } = await supabase.rpc('delete_session_safe', { p_session_id: sessionId })

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath('/admin')
  return { success: true, redirectTo: '/admin' }
}

export async function duplicateSession(sessionId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const authResult = await authorizeAdmin(supabase)
  if (!authResult.authorized) return { success: false, error: authResult.error }

  const result = await copySession(supabase, sessionId, authResult.user.id)

  // Refreshed on a failure too: if the clean-up of a half-made copy failed,
  // the list must show what is left.
  revalidatePath('/admin')
  return result
}
