import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { AuthContextValue, AuthState } from '@/features/auth/AuthContext'
import { AuthContext } from '@/features/auth/AuthContext'
import { requireSupabaseClient, supabase, supabaseConfigurationError } from '@/lib/supabase'
import { isAppModule } from '@/types/access-control'

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'An unexpected authentication error occurred.'
}

async function signIn(email: string, password: string) {
  if (!supabase) throw new Error(supabaseConfigurationError ?? 'Supabase is not configured.')

  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw error

  const { error: auditError } = await supabase.rpc('record_system_event', {
    p_action: 'login',
    p_module: 'auth',
    p_resource_type: 'session',
    p_details: {},
  })
  if (auditError) {
    const { error: cleanupError } = await supabase.auth.signOut()
    const cleanupNotice = cleanupError ? ` The session could not be cleared: ${cleanupError.message}` : ' Sign-in was cancelled.'
    throw new Error(`The login activity could not be recorded: ${auditError.message}.${cleanupNotice}`)
  }
}

async function signOut() {
  if (!supabase) throw new Error(supabaseConfigurationError ?? 'Supabase is not configured.')

  const { error: auditError } = await supabase.rpc('record_system_event', {
    p_action: 'logout',
    p_module: 'auth',
    p_resource_type: 'session',
    p_details: {},
  })
  if (auditError) throw new Error(`Sign-out was not completed because the logout activity could not be recorded: ${auditError.message}`)

  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

async function setPassword(password: string) {
  if (!supabase) throw new Error(supabaseConfigurationError ?? 'Supabase is not configured.')

  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>(() => (
    supabase
      ? { status: 'loading', user: null, profile: null, modulePermissions: [], error: null }
      : { status: 'unconfigured', user: null, profile: null, modulePermissions: [], error: supabaseConfigurationError }
  ))

  useEffect(() => {
    if (!supabase) return
    const client = requireSupabaseClient()

    let mounted = true
    let requestId = 0

    async function resolveSession(session: Session | null) {
      const currentRequestId = ++requestId
      if (!session) {
        if (mounted) setAuthState({ status: 'signed_out', user: null, profile: null, modulePermissions: [], error: null })
        return
      }

      if (mounted) setAuthState({ status: 'loading', user: session.user, profile: null, modulePermissions: [], error: null })

      if (session.user.app_metadata.is_developer === true) {
        if (mounted && currentRequestId === requestId) {
          setAuthState({ status: 'developer', user: session.user, profile: null, modulePermissions: [], error: null })
        }
        return
      }

      try {
        const { data: profile, error } = await client
          .from('employee_profiles')
          .select('*')
          .eq('user_id', session.user.id)
          .maybeSingle()

        if (!mounted || currentRequestId !== requestId) return
        if (error) {
          setAuthState({ status: 'error', user: session.user, profile: null, modulePermissions: [], error: error.message })
        } else if (!profile) {
          setAuthState({ status: 'profile_missing', user: session.user, profile: null, modulePermissions: [], error: null })
        } else if (profile.status !== 'active') {
          setAuthState({ status: 'inactive', user: session.user, profile, modulePermissions: [], error: null })
        } else {
          const { data: permissions, error: permissionError } = await client
            .from('employee_module_permissions')
            .select('module_key')
            .eq('user_id', session.user.id)
            .eq('enabled', true)

          if (!mounted || currentRequestId !== requestId) return
          if (permissionError) {
            setAuthState({ status: 'error', user: session.user, profile: null, modulePermissions: [], error: permissionError.message })
          } else {
            setAuthState({
              status: 'authenticated',
              user: session.user,
              profile,
              modulePermissions: permissions.map(({ module_key }) => module_key).filter(isAppModule),
              error: null,
            })
          }
        }
      } catch (error: unknown) {
        if (!mounted || currentRequestId !== requestId) return
        setAuthState({ status: 'error', user: session.user, profile: null, modulePermissions: [], error: getErrorMessage(error) })
      }
    }

    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => { void resolveSession(session) }, 0)
    })

    void client.auth.getSession()
      .then(({ data, error }) => {
        if (!mounted) return
        if (error) {
          setAuthState({ status: 'error', user: null, profile: null, modulePermissions: [], error: error.message })
          return
        }
        void resolveSession(data.session)
      })
      .catch((error: unknown) => {
        if (mounted) setAuthState({ status: 'error', user: null, profile: null, modulePermissions: [], error: getErrorMessage(error) })
      })

    return () => {
      mounted = false
      requestId += 1
      subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({ ...authState, signIn, signOut, setPassword }),
    [authState],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
