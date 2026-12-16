import { createContext } from 'react'
import type { OfflineOrder, OfflineOrderLine } from './offline-order-store'

export type NewOfflineOrder = {
  id: string
  orderType: OfflineOrder['orderType']
  createdAt: string
  lines: OfflineOrderLine[]
  amountTenderedMinorUnits: number
  totalMinorUnits: number
}

export interface OfflineOrderSyncContextValue {
  localOrders: OfflineOrder[]
  loading: boolean
  syncing: boolean
  error: string | null
  refresh: () => Promise<void>
  checkout: (order: NewOfflineOrder) => Promise<OfflineOrder>
  retry: (orderId: string) => Promise<OfflineOrder>
  syncPending: () => Promise<void>
}

export const OfflineOrderSyncContext = createContext<OfflineOrderSyncContextValue | null>(null)
