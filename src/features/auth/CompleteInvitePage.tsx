import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Card, Input, useToast } from '@/components/ui'
import FormField from '@/components/shared/FormField'
import { useAuth } from '@/features/auth/useAuth'

export default function CompleteInvitePage() {
  const { setPassword, status } = useAuth()
  const { success: toastSuccess, error: toastError } = useToast()
  const navigate = useNavigate()
  const [password, setPasswordValue] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('Use a password with at least 8 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      await setPassword(password)
      toastSuccess('Password set', 'Your account setup is complete.')
      navigate(status === 'developer' ? '/staff-management' : '/', { replace: true })
    } catch (submitError: unknown) {
      toastError('Password was not set', submitError instanceof Error ? submitError.message : 'Unable to set your password.')
    } finally {
      setSubmitting(false)
    }
  }

  const hasSession = status === 'authenticated' || status === 'developer'

  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f6f3] px-4 py-10">
      <Card className="w-full max-w-[440px] p-6 sm:p-8">
        <h1 className="text-xl font-semibold text-foreground">Finish setting up your account</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Choose a password to complete the invitation.
        </p>

        {status === 'loading' && <p role="status" className="mt-5 text-sm text-muted-foreground">Checking your invitation…</p>}
        {!hasSession && status !== 'loading' && (
          <div className="mt-5 grid gap-3">
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              No active invitation session was found. Open the latest invitation email on this device and try again.
            </p>
            <Button asChild variant="outline"><Link to="/login">Go to sign in</Link></Button>
          </div>
        )}

        {hasSession && (
          <form className="mt-6 grid gap-4" onSubmit={(event) => { void handleSubmit(event) }}>
            <FormField label="New password">
              {(id) => <Input id={id} type="password" autoComplete="new-password" value={password} onChange={(event) => setPasswordValue(event.currentTarget.value)} minLength={8} required disabled={submitting} />}
            </FormField>
            <FormField label="Confirm password">
              {(id) => <Input id={id} type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.currentTarget.value)} minLength={8} required disabled={submitting} />}
            </FormField>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" disabled={submitting}>{submitting ? 'Saving…' : 'Set password'}</Button>
          </form>
        )}
      </Card>
    </main>
  )
}
