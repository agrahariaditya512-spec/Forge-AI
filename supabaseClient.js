// lib/supabaseClient.js
// ─────────────────────────────────────────────────────────
// Single shared Supabase client used across all API routes.
// Import this wherever you need DB access.
// ─────────────────────────────────────────────────────────

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY // server-side only

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing Supabase env vars. Check your .env.local file.')
}

export const supabase = createClient(supabaseUrl, supabaseKey)

// ─────────────────────────────────────────────────────────
// Helper: get authenticated user from request headers
// Every API route calls this first to verify the user.
// ─────────────────────────────────────────────────────────
export async function getUser(req) {
  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null

  const token = authHeader.replace('Bearer ', '')
  const { data: { user }, error } = await supabase.auth.getUser(token)
  if (error || !user) return null
  return user
}
