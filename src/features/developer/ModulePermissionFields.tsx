import type { AppModule } from '@/types/access-control'
import { appModules } from '@/types/access-control'

const moduleLabels: Record<AppModule, string> = {
  dashboard: 'Dashboard',
  pos: 'Point of Sale',
  products: 'Products',
  inventory: 'Inventory',
  transactions: 'Transactions',
  employees: 'Employees',
  reports: 'Reports',
  settings: 'Settings',
}

export default function ModulePermissionFields({
  value,
  onChange,
}: {
  value: AppModule[]
  onChange: (modules: AppModule[]) => void
}) {
  function toggleModule(module: AppModule) {
    const selected = new Set(value)
    if (selected.has(module)) selected.delete(module)
    else selected.add(module)
    onChange(appModules.filter((item) => selected.has(item)))
  }

  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">Module access</legend>
      <p className="text-xs text-muted-foreground">Access is denied unless you explicitly enable a module.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {appModules.map((module) => (
          <label key={module} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm">
            <input
              type="checkbox"
              checked={value.includes(module)}
              onChange={() => toggleModule(module)}
              className="size-4 accent-primary"
            />
            {moduleLabels[module]}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
