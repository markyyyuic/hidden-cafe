import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

function getConfigurationError() {
  if (!supabaseUrl) return 'VITE_SUPABASE_URL is not configured.'
  if (!supabasePublishableKey) return 'VITE_SUPABASE_PUBLISHABLE_KEY is not configured.'

  try {
    const url = new URL(supabaseUrl)
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
      return 'VITE_SUPABASE_URL must use HTTPS (HTTP is allowed for localhost).'
    }
  } catch {
    return 'VITE_SUPABASE_URL must be a valid absolute URL.'
  }

  return null
}

export const supabaseConfigurationError = getConfigurationError()

export const supabase = supabaseConfigurationError
  ? null
  : createClient<Database>(supabaseUrl!, supabasePublishableKey!, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    })

export function requireSupabaseClient(): SupabaseClient<Database> {
  if (!supabase) throw new Error(supabaseConfigurationError ?? 'Supabase is not configured.')
  return supabase
}
