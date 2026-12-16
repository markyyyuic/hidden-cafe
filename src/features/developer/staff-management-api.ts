import { requireSupabaseClient } from '@/lib/supabase'
import type { AppModule } from '@/types/access-control'

export type StaffManagementRequest =
  | { action: 'list-staff' }
  | {
      action: 'create-employee'
      email: string
      fullName: string
      role: 'manager' | 'cashier' | 'barista'
      moduleKeys: AppModule[]
      branchId?: string
      branchName?: string
      address?: string
      contactNumber?: string
    }
  | {
      action: 'update-employee'
      userId: string
      fullName: string
      role: 'manager' | 'cashier' | 'barista'
      moduleKeys: AppModule[]
    }
  | { action: 'set-employee-status'; userId: string; status: 'active' | 'inactive' }

export interface StaffBranch {
  id: string
  name: string
}

export interface StaffMember {
  user_id: string
  branch_id: string
  email: string
  full_name: string
  role: 'manager' | 'cashier' | 'barista'
  status: 'active' | 'inactive'
  module_keys: AppModule[]
}

export interface StaffManagementData {
  branches: StaffBranch[]
  staff: StaffMember[]
}

export interface StaffManagementResult {
  message: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

async function getFunctionErrorMessage(error: { message: string; context?: unknown }) {
  if (error.context instanceof Response) {
    try {
      const payload: unknown = await error.context.json()
      if (isRecord(payload) && typeof payload.error === 'string') return payload.error
    } catch {
      return `The account service returned an unreadable error response (${error.message}).`
    }
  }
  return error.message
}

export async function callStaffManagementFunction<T>(body: StaffManagementRequest): Promise<T> {
  const { data, error } = await requireSupabaseClient().functions.invoke<T>('manage-accounts', { body })
  if (error) throw new Error(await getFunctionErrorMessage(error))
  if (data === null) throw new Error('The account service returned no response.')
  return data
}
