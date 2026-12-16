import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@/features/auth/useAuth'
import type { CartLine, OrderType, PosSessionContextValue } from './PosSessionContext'
import { PosSessionContext } from './PosSessionContext'
import type { Product } from '@/types/coffee-shop'
import type { OfflineOrder } from './offline-order-store'

export function PosSessionProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const previousUserId = useRef(user?.id)
  const [activeCategory, setActiveCategory] = useState('All Products')
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customizing, setCustomizing] = useState<Product | null>(null)
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({})
  const [cashReceived, setCashReceived] = useState('')
  const [orderType, setOrderType] = useState<OrderType>('dine_in')
  const [saving, setSaving] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [completedOrder, setCompletedOrder] = useState<OfflineOrder | null>(null)

  useEffect(() => {
    if (previousUserId.current === user?.id) return
    previousUserId.current = user?.id
    setActiveCategory('All Products')
    setSearch('')
    setCart([])
    setCustomizing(null)
    setSelectedOptions({})
    setCashReceived('')
    setOrderType('dine_in')
    setSaving(false)
    setCheckoutError('')
    setCompletedOrder(null)
  }, [user?.id])

  const value = useMemo<PosSessionContextValue>(() => ({
    activeCategory,
    search,
    cart,
    customizing,
    selectedOptions,
    cashReceived,
    orderType,
    saving,
    checkoutError,
    completedOrder,
    setActiveCategory,
    setSearch,
    setCart,
    setCustomizing,
    setSelectedOptions,
    setCashReceived,
    setOrderType,
    setSaving,
    setCheckoutError,
    setCompletedOrder,
  }), [
    activeCategory,
    search,
    cart,
    customizing,
    selectedOptions,
    cashReceived,
    orderType,
    saving,
    checkoutError,
    completedOrder,
  ])

  return <PosSessionContext.Provider value={value}>{children}</PosSessionContext.Provider>
}
