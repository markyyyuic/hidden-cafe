import { createContext, useContext } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { Product, ProductVariant } from '@/types/coffee-shop'
import type { OfflineOrder } from './offline-order-store'

export interface CartLine {
  key: string
  product: Product
  variant: ProductVariant
  quantity: number
}

export type OrderType = 'dine_in' | 'takeout'

export interface PosSessionState {
  activeCategory: string
  search: string
  cart: CartLine[]
  customizing: Product | null
  selectedOptions: Record<string, string>
  cashReceived: string
  orderType: OrderType
  saving: boolean
  checkoutError: string
  completedOrder: OfflineOrder | null
}

export interface PosSessionContextValue extends PosSessionState {
  setActiveCategory: Dispatch<SetStateAction<string>>
  setSearch: Dispatch<SetStateAction<string>>
  setCart: Dispatch<SetStateAction<CartLine[]>>
  setCustomizing: Dispatch<SetStateAction<Product | null>>
  setSelectedOptions: Dispatch<SetStateAction<Record<string, string>>>
  setCashReceived: Dispatch<SetStateAction<string>>
  setOrderType: Dispatch<SetStateAction<OrderType>>
  setSaving: Dispatch<SetStateAction<boolean>>
  setCheckoutError: Dispatch<SetStateAction<string>>
  setCompletedOrder: Dispatch<SetStateAction<OfflineOrder | null>>
}

export const PosSessionContext = createContext<PosSessionContextValue | null>(null)

export function usePosSession() {
  const value = useContext(PosSessionContext)
  if (!value) throw new Error('usePosSession must be used within PosSessionProvider')
  return value
}
