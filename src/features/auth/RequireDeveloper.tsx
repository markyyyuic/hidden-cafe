import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/useAuth'

export default function RequireDeveloper() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4">
        <p role="status" className="text-sm text-muted-foreground">Checking your sign-in…</p>
      </main>
    )
  }

  if (status === 'developer') return <Outlet />
  if (status === 'authenticated') return <Navigate to="/" replace />

  return <Navigate to="/login" replace state={{ from: location }} />
}
