import { createContext } from 'react'
import type { User } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { AppModule } from '@/types/access-control'

export type EmployeeProfile = Database['public']['Tables']['employee_profiles']['Row']
export type AuthStatus = 'loading' | 'unconfigured' | 'signed_out' | 'authenticated' | 'developer' | 'profile_missing' | 'inactive' | 'error'

export interface AuthState {
  status: AuthStatus
  user: User | null
  profile: EmployeeProfile | null
  modulePermissions: AppModule[]
  error: string | null
}

export interface AuthContextValue extends AuthState {
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  setPassword: (password: string) => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
