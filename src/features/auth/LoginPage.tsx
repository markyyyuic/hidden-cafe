import { Coffee } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import FormField from '@/components/shared/FormField'
import { Button, Card, Input, useToast } from '@/components/ui'
import { useAuth } from '@/features/auth/useAuth'

export default function LoginPage() {
  const { error: authError, signIn, signOut, status, user } = useAuth()
  const { error: toastError } = useToast()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const returnTo = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/'
  const accountNeedsProvisioning = status === 'profile_missing' || status === 'inactive'
  const profileLoadFailed = status === 'error' && user !== null

  if (status === 'developer') return <Navigate to="/" replace />
  if (status === 'authenticated') return <Navigate to={returnTo} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    try {
      await signIn(email, password)
    } catch (error: unknown) {
      toastError('Sign-in failed', error instanceof Error ? error.message : 'Unable to sign in.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSignOut() {
    try {
      await signOut()
    } catch (error: unknown) {
      toastError('Unable to sign out', error instanceof Error ? error.message : 'Unable to sign out.')
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f6f3] px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-7 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#65452f] text-white shadow-sm">
            <Coffee size={27} />
          </span>
          <h1 className="mt-4 text-2xl font-bold text-[#342f2a]">Hidden Cafe | Alfresco by the Road</h1>
          <p className="mt-1 text-sm text-[#827a71]">Hidden Cafe PoS</p>
        </div>
        <Card className="p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-[#342f2a]">Welcome back</h2>
          <p className="mt-1 text-sm text-[#827a71]">Sign in with your shop employee account.</p>

          {status === 'unconfigured' && (
            <p role="alert" className="mt-5 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              {authError} Add the Supabase settings from <code>.env.example</code> to <code>.env.local</code>, then restart Vite.
            </p>
          )}

          {accountNeedsProvisioning && (
            <div className="mt-5 grid gap-3">
              <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                {status === 'inactive'
                  ? 'This employee account is inactive. Contact a manager.'
                  : 'This Auth account has no employee profile. The initial branch and manager profile must be provisioned by an administrator.'}
              </p>
              <Button type="button" variant="outline" onClick={() => { void handleSignOut() }}>Sign out</Button>
            </div>
          )}

          {profileLoadFailed && (
            <div className="mt-5 grid gap-3">
              <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                Unable to load your employee profile: {authError}
              </p>
              <Button type="button" variant="outline" onClick={() => { void handleSignOut() }}>Sign out</Button>
            </div>
          )}

          {!accountNeedsProvisioning && !profileLoadFailed && status !== 'unconfigured' && (
            <form className="mt-6 grid gap-4" onSubmit={handleSubmit}>
              <FormField label="Email address">
                {(id) => <Input id={id} type="email" value={email} onChange={(event) => setEmail(event.currentTarget.value)} placeholder="you@coffeeshop.com" autoComplete="email" required disabled={submitting} />}
              </FormField>
              <FormField label="Password">
                {(id) => <Input id={id} type="password" value={password} onChange={(event) => setPassword(event.currentTarget.value)} placeholder="Enter your password" autoComplete="current-password" required disabled={submitting} />}
              </FormField>
              {status === 'error' && !user && authError && (
                <p role="alert" className="text-sm text-destructive">{authError}</p>
              )}
              <Button type="submit" className="mt-1 w-full" disabled={submitting || status === 'loading'}>
                {submitting ? 'Signing in…' : 'Sign in'}
              </Button>
            </form>
          )}
        </Card>
        <p className="mt-5 text-center text-xs text-[#a39b92]">Alfresco by the road · v{__APP_VERSION__}</p>
      </div>
    </main>
  )
}
