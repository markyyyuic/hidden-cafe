export const appModules = [
  'dashboard',
  'pos',
  'products',
  'inventory',
  'transactions',
  'employees',
  'reports',
  'settings',
] as const

export type AppModule = typeof appModules[number]

export function isAppModule(value: string): value is AppModule {
  return appModules.some((module) => module === value)
}
