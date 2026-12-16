import type { LucideIcon } from 'lucide-react'
import type { AppModule } from '@/types/access-control'

export interface NavigationItem {
  label: string
  to: string
  icon: LucideIcon
  module?: AppModule
}
