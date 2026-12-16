import { requireSupabaseClient } from '@/lib/supabase'
import type { Database } from '@/types/database.types'

export type BranchRecord = Database['public']['Tables']['branches']['Row']
export type BranchSettingsRecord = Database['public']['Tables']['branch_settings']['Row']

export interface BranchContext {
  branch: BranchRecord
  settings: BranchSettingsRecord | null
}

interface BranchContextCacheEntry {
  data?: BranchContext
  expiresAt: number
  pending?: Promise<BranchContext>
}

const branchContextCache = new Map<string, BranchContextCacheEntry>()
const BRANCH_CONTEXT_STALE_TIME_MS = 15_000

export async function getCurrentBranchId(): Promise<string> {
  const { data: branchId, error } = await requireSupabaseClient().rpc('current_employee_branch_id')
  if (error) throw error
  if (!branchId) throw new Error('The active branch could not be resolved for this account.')
  return branchId
}

export async function getCurrentBranchContext(): Promise<BranchContext> {
  const client = requireSupabaseClient()
  const { data: sessionData, error: sessionError } = await client.auth.getSession()
  if (sessionError) throw sessionError
  const userId = sessionData.session?.user.id
  if (!userId) throw new Error('Sign in before loading the active branch.')

  const existing = branchContextCache.get(userId)
  if (existing?.pending) return existing.pending
  if (existing?.data && existing.expiresAt > Date.now()) return existing.data

  const entry: BranchContextCacheEntry = { data: existing?.data, expiresAt: existing?.expiresAt ?? 0 }
  const pending = (async () => {
    const branchId = await getCurrentBranchId()
    const [branchResult, settingsResult] = await Promise.all([
      client.from('branches').select('*').eq('id', branchId).maybeSingle(),
      client.from('branch_settings').select('*').eq('branch_id', branchId).maybeSingle(),
    ])
    if (branchResult.error) throw branchResult.error
    if (settingsResult.error) throw settingsResult.error
    if (!branchResult.data) throw new Error('The active branch record could not be found.')
    return { branch: branchResult.data, settings: settingsResult.data }
  })()
  entry.pending = pending
  branchContextCache.set(userId, entry)
  try {
    const context = await pending
    if (branchContextCache.get(userId) === entry) {
      entry.data = context
      entry.expiresAt = Date.now() + BRANCH_CONTEXT_STALE_TIME_MS
      entry.pending = undefined
    }
    return context
  } catch (error: unknown) {
    if (branchContextCache.get(userId) === entry) {
      if (entry.data) entry.pending = undefined
      else branchContextCache.delete(userId)
    }
    throw error
  }
}

export function invalidateBranchContextCache() {
  branchContextCache.clear()
}

export function getBusinessDate(timezone: string, value = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value)
  const dateParts = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]))
  const year = dateParts.year
  const month = dateParts.month
  const day = dateParts.day
  if (!year || !month || !day) throw new Error(`Could not resolve a calendar date for time zone ${timezone}.`)
  return `${year}-${month}-${day}`
}
