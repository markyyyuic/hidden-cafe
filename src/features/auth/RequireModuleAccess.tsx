import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/features/auth/useAuth'
import type { AppModule } from '@/types/access-control'

export default function RequireModuleAccess({ moduleKey }: { moduleKey: AppModule }) {
  const { modulePermissions, status } = useAuth()

  if (status === 'developer') return <Outlet />
  if (status !== 'authenticated') return <Navigate to="/login" replace />
  if (modulePermissions.includes(moduleKey)) return <Outlet />

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4">
      <section className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-foreground">Access restricted</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your account does not have permission to open this module. Contact the Developer account administrator.
        </p>
      </section>
    </main>
  )
}
