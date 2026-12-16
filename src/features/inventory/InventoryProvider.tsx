import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@/features/auth/useAuth'
import { requireSupabaseClient } from '@/lib/supabase'
import { invalidateCachedRequests } from '@/lib/request-cache'
import type { InventoryItem, InventoryMovement, InventoryMovementType } from '@/types/coffee-shop'
import { InventoryContext, type InventoryContextValue } from './InventoryContext'

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unable to load inventory.'
}

function parseMovementType(value: string): InventoryMovementType {
  if (value === 'stock_in') return 'Stock In'
  if (value === 'stock_out') return 'Stock Out'
  if (value === 'correction') return 'Correction'
  throw new Error(`Unsupported inventory movement type returned by the database: ${value}`)
}

export function InventoryProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const userId = user?.id
  const authenticated = status === 'authenticated' || status === 'developer'
  const [snapshot, setSnapshot] = useState<{ userId: string; items: InventoryItem[]; movements: InventoryMovement[] }>({ userId: '', items: [], movements: [] })
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<{ userId: string; message: string } | null>(null)
  const error = loadError && loadError.userId === userId ? loadError.message : null
  const hasLoadedRef = useRef(false)
  const currentUserIdRef = useRef(userId)
  const refreshRequestRef = useRef<Promise<void> | null>(null)
  const suppressRealtimeUntilRef = useRef(0)

  const refresh = useCallback(async () => {
    if (!userId) throw new Error('Sign in before loading inventory.')
    if (refreshRequestRef.current) return refreshRequestRef.current

    const request = (async () => {
      if (!hasLoadedRef.current) setLoading(true)
      setLoadError(null)
      const client = requireSupabaseClient()
      const [itemResult, movementResult] = await Promise.all([
        client.from('inventory_items').select('id, name, category, current_quantity, unit, minimum_quantity, updated_at').order('name'),
        client.from('inventory_movements')
          .select('id, inventory_item_id, type, quantity_delta, previous_quantity, new_quantity, reason, remarks, created_at, employee_name_snapshot')
          .order('created_at', { ascending: false })
          .limit(100),
      ])
      if (itemResult.error) throw itemResult.error
      if (movementResult.error) throw movementResult.error

      const itemById = new Map<string, InventoryItem>()
      const inventory = itemResult.data.map((row) => {
        const item: InventoryItem = {
          id: row.id,
          name: row.name,
          category: row.category,
          quantity: row.current_quantity,
          unit: row.unit,
          minimumStock: row.minimum_quantity,
          lastUpdated: row.updated_at,
        }
        itemById.set(item.id, item)
        return item
      })

      const history = movementResult.data.map((row): InventoryMovement => {
        const item = itemById.get(row.inventory_item_id)
        if (!item) throw new Error('An inventory movement references an item that is not available in this branch.')
        return {
          id: row.id,
          inventoryItemId: row.inventory_item_id,
          itemName: item.name,
          type: parseMovementType(row.type),
          quantityChanged: row.quantity_delta,
          previousStock: row.previous_quantity,
          newStock: row.new_quantity,
          reason: row.reason,
          remarks: row.remarks,
          createdAt: row.created_at,
          employeeName: row.employee_name_snapshot,
        }
      })
      if (currentUserIdRef.current === userId) {
        setSnapshot({ userId, items: inventory, movements: history })
        hasLoadedRef.current = true
      }
    })()
    refreshRequestRef.current = request
    try {
      await request
    } catch (loadError: unknown) {
      const message = getErrorMessage(loadError)
      if (currentUserIdRef.current === userId) setLoadError({ userId, message })
      throw new Error(message, { cause: loadError })
    } finally {
      if (refreshRequestRef.current === request) {
        refreshRequestRef.current = null
        if (currentUserIdRef.current === userId) setLoading(false)
      }
    }
  }, [userId])

  const createItem = useCallback(async (item: Omit<InventoryItem, 'lastUpdated'>) => {
    const { error: createError } = await requireSupabaseClient().rpc('create_inventory_item', {
      p_item_id: item.id,
      p_name: item.name,
      p_category: item.category,
      p_unit: item.unit,
      p_opening_quantity: item.quantity,
      p_minimum_quantity: item.minimumStock,
    })
    if (createError) throw createError
    await refresh()
    suppressRealtimeUntilRef.current = Date.now() + 500
  }, [refresh])

  const adjustStock = useCallback(async (movement: {
    id: string
    itemId: string
    type: InventoryMovementType
    quantity: number
    reason: string
    remarks: string
  }) => {
    const type = movement.type === 'Stock In' ? 'stock_in' : movement.type === 'Stock Out' ? 'stock_out' : 'correction'
    const { error: adjustmentError } = await requireSupabaseClient().rpc('adjust_inventory_stock', {
      p_movement_id: movement.id,
      p_inventory_item_id: movement.itemId,
      p_type: type,
      p_quantity: movement.quantity,
      p_reason: movement.reason,
      p_remarks: movement.remarks,
    })
    if (adjustmentError) throw adjustmentError
    await refresh()
    suppressRealtimeUntilRef.current = Date.now() + 500
  }, [refresh])

  useEffect(() => {
    currentUserIdRef.current = userId
    hasLoadedRef.current = false
    refreshRequestRef.current = null
  }, [userId])

  useEffect(() => {
    if (!authenticated) return

    let refreshTimer: number | undefined
    const load = async () => {
      try {
        await refresh()
      } catch {
        return
      }
    }
    void load()
    const client = requireSupabaseClient()
    const scheduleRefresh = () => {
      invalidateCachedRequests('dashboard:', 'reports:')
      if (Date.now() < suppressRealtimeUntilRef.current) return
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined
        if (Date.now() < suppressRealtimeUntilRef.current) return
        void refresh().catch(() => undefined)
      }, 100)
    }
    const channel = client.channel('inventory')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory_items' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory_movements' }, scheduleRefresh)
      .subscribe()
    return () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      void client.removeChannel(channel)
    }
  }, [authenticated, refresh])

  const value = useMemo<InventoryContextValue>(() => ({
    items: authenticated && snapshot.userId === userId ? snapshot.items : [],
    movements: authenticated && snapshot.userId === userId ? snapshot.movements : [],
    loading: authenticated
      ? snapshot.userId === userId ? loading : error === null
      : status === 'loading',
    error: authenticated ? error : null,
    refresh,
    createItem,
    adjustStock,
  }), [snapshot, userId, loading, error, refresh, createItem, adjustStock, authenticated, status])

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>
}
