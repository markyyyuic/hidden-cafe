import { useContext } from 'react'
import { OfflineOrderSyncContext } from './OfflineOrderSyncContext'

export function useOfflineOrders() {
  const context = useContext(OfflineOrderSyncContext)
  if (!context) throw new Error('useOfflineOrders must be used within OfflineOrderSyncProvider.')
  return context
}
