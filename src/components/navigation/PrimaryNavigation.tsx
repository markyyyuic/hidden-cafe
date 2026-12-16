import {
  BarChart3,
  Boxes,
  ClipboardList,
  Coffee,
  LayoutDashboard,
  Package,
  ScrollText,
  Settings,
  UserRoundCog,
  ShoppingBasket,
  Users,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import type { NavigationItem } from '../../types/navigation'
import type { AppModule } from '@/types/access-control'

const navigationItems: Array<NavigationItem & { module: AppModule }> = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, module: 'dashboard' },
  { label: 'Point of Sale', to: '/pos', icon: ShoppingBasket, module: 'pos' },
  { label: 'Products', to: '/products', icon: Package, module: 'products' },
  { label: 'Inventory', to: '/inventory', icon: Boxes, module: 'inventory' },
  { label: 'Transactions', to: '/transactions', icon: ClipboardList, module: 'transactions' },
  { label: 'Employees', to: '/employees', icon: Users, module: 'employees' },
  { label: 'Reports', to: '/reports', icon: BarChart3, module: 'reports' },
  { label: 'Settings', to: '/settings', icon: Settings, module: 'settings' },
]

const developerNavigationItems: NavigationItem[] = [
  { label: 'Staff Management', to: '/staff-management', icon: UserRoundCog, module: 'employees' },
  { label: 'System Logs', to: '/system-logs', icon: ScrollText },
]

export default function PrimaryNavigation({
  onNavigate,
  isDeveloper = false,
  modulePermissions = [],
}: {
  onNavigate: () => void
  isDeveloper?: boolean
  modulePermissions?: AppModule[]
}) {
  const items = isDeveloper
    ? [...navigationItems, ...developerNavigationItems]
    : navigationItems.filter(({ module }) => modulePermissions.includes(module))

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar">
      <div className="flex h-[72px] items-center gap-3 border-b border-sidebar-border px-5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#65452f] text-white">
          <Coffee size={21} aria-hidden="true" />
        </span>
        <div>
          <p className="font-bold leading-tight text-sidebar-foreground">Hidden Cafe</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Alfresco by the Road</p>
        </div>
      </div>
      <nav className="page-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Main navigation">
        <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">Workspace</p>
        {items.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-sidebar-accent text-sidebar-primary'
                  : 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} aria-hidden="true" />
                <span className="flex-1">{label}</span>
                {isActive && <span className="h-1.5 w-1.5 rounded-full bg-sidebar-primary" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="m-3 rounded-xl bg-sidebar-accent p-3.5">
        <p className="text-xs font-semibold text-sidebar-accent-foreground">{isDeveloper ? 'Developer tools' : 'Welcome to your workspace'}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {isDeveloper ? 'Full workspace access, employee account administration, and system activity.' : 'Your shop overview and tools are all in one place.'}
        </p>
        <p className="mt-2 text-[10px] tracking-wide text-muted-foreground">System version v{__APP_VERSION__}</p>
      </div>
    </aside>
  )
}
