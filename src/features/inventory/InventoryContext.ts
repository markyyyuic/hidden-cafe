import { createContext } from 'react'
import type { InventoryItem, InventoryMovement, InventoryMovementType } from '@/types/coffee-shop'

export interface InventoryContextValue {
  items: InventoryItem[]
  movements: InventoryMovement[]
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  createItem: (item: Omit<InventoryItem, 'lastUpdated'>) => Promise<void>
  adjustStock: (movement: {
    id: string
    itemId: string
    type: InventoryMovementType
    quantity: number
    reason: string
    remarks: string
  }) => Promise<void>
}

export const InventoryContext = createContext<InventoryContextValue | null>(null)
