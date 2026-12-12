import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  // Thrown only in development when environment variables are missing.
  // In production Vercel injects them from the project environment settings.
  console.error(
    'Missing Supabase environment variables. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.'
  )
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'public-anon-key-placeholder',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'mt-aura-auth',
    },
    global: {
      headers: { 'x-application-name': 'mt-aura-marketplace' },
    },
  }
)

/**
 * Small helper that normalizes Supabase errors into readable messages.
 */
export function getErrorMessage(error) {
  if (!error) return 'Something went wrong. Please try again.'
  if (typeof error === 'string') return error
  if (error.message) {
    const msg = error.message
    if (msg.includes('Failed to fetch')) {
      return 'Network error — check your internet connection or Supabase project status.'
    }
    if (msg.includes('relation') && msg.includes('does not exist')) {
      return 'Database is not set up yet. Run the provided database/schema.sql file in the Supabase SQL Editor.'
    }
    if (msg.includes('row-level security')) {
      return 'You do not have permission to perform this action.'
    }
    if (msg.includes('duplicate key')) {
      return 'This record already exists.'
    }
    if (msg.includes('Invalid login credentials')) {
      return 'Invalid email or password.'
    }
    if (msg.includes('Email not confirmed')) {
      return 'Please confirm your email address first.'
    }
    if (msg.includes('Password should be at least')) {
      return 'Password is too weak — use at least 6 characters.'
    }
    return msg
  }
  return 'Unexpected error. Please try again.'
}
