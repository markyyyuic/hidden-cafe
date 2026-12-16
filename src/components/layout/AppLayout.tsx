import { Bell, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, useToast } from '@/components/ui'
import { useAuth } from '@/features/auth/useAuth'
import PrimaryNavigation from '../navigation/PrimaryNavigation'

const pageTitles: Array<[string, string]> = [
  ['/pos', 'Point of Sale'],
  ['/products', 'Products'],
  ['/inventory', 'Inventory'],
  ['/transactions', 'Transactions'],
  ['/employees', 'Employees'],
  ['/reports', 'Reports'],
  ['/settings', 'Settings'],
  ['/staff-management', 'Staff Management'],
  ['/system-logs', 'System Logs'],
]

function getPageTitle(pathname: string) {
  return pageTitles.find(([path]) => pathname.startsWith(path))?.[1] ?? 'Dashboard'
}

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { error: toastError } = useToast()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { modulePermissions, profile, signOut, status, user } = useAuth()
  const isDeveloper = status === 'developer'
  const title = getPageTitle(pathname)
  const displayName = profile?.full_name ?? (isDeveloper ? 'Developer' : 'Employee')
  const initials = displayName.split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || 'E'

  async function handleSignOut() {
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (error: unknown) {
      toastError('Sign-out failed', error instanceof Error ? error.message : 'Unable to sign out.')
    }
  }

  return (
    <div className="flex h-dvh min-h-0 overflow-hidden bg-background">
      {sidebarOpen && (
        <button
          type="button"
          className="fixed inset-0 z-20 bg-[#211b16]/35 lg:hidden"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <div
        className={`fixed inset-y-0 left-0 z-30 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <PrimaryNavigation onNavigate={() => setSidebarOpen(false)} isDeveloper={isDeveloper} modulePermissions={modulePermissions} />
      </div>
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 flex h-[72px] shrink-0 items-center justify-between border-b border-border bg-background/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              onClick={() => setSidebarOpen((open) => !open)}
              className="lg:hidden"
              aria-label={sidebarOpen ? 'Close navigation' : 'Open navigation'}
            >
              {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </Button>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Hidden Cafe</p>
              <h1 className="text-base font-semibold text-foreground">{title}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              aria-label="Notifications (placeholder)"
              className="relative"
            >
              <Bell size={19} />
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full border-2 border-background bg-primary" />
            </Button>
            <div className="hidden h-8 w-px bg-border sm:block" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="h-auto gap-2 px-2 py-1.5">
                  <span className="grid size-9 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">{initials}</span>
                  <span className="hidden text-left sm:block">
                    <span className="block text-xs font-semibold text-foreground">{displayName}</span>
                    <span className="block text-[11px] capitalize text-muted-foreground">{isDeveloper ? 'Developer' : profile?.role ?? 'Employee'}</span>
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuLabel>{profile?.email ?? user?.email ?? displayName}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { void handleSignOut() }}>Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="page-scrollbar min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto w-full max-w-[1440px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
