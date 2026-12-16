import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '@/features/auth/useAuth'
import { useToast } from '@/components/ui'
import { requireSupabaseClient } from '@/lib/supabase'
import { invalidateCachedRequests } from '@/lib/request-cache'
import type { Json } from '@/types/database.types'
import { getDeviceId, listOfflineOrders, saveOfflineOrder, type OfflineOrder } from './offline-order-store'
import { OfflineOrderSyncContext, type NewOfflineOrder, type OfflineOrderSyncContextValue } from './OfflineOrderSyncContext'

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unable to access offline order storage.'
}

function syncQueuedOrder(order: OfflineOrder) {
  const lines: Json[] = order.lines.map((line) => ({
    product_id: line.product_id,
    variant_id: line.variant_id,
    price_version_id: line.price_version_id,
    quantity: line.quantity,
    unit_price_minor_units: line.unit_price_minor_units,
    product_name_snapshot: line.product_name_snapshot,
    product_description_snapshot: line.product_description_snapshot,
    category_snapshot: line.category_snapshot,
    selected_options_snapshot: line.selected_options_snapshot,
  }))
  return requireSupabaseClient().rpc('sync_completed_order', {
    p_order_id: order.id,
    p_order_type: order.orderType,
    p_device_id: order.deviceId,
    p_client_created_at: order.createdAt,
    p_lines: lines,
    p_amount_tendered_minor_units: order.amountTenderedMinorUnits,
  })
}

export function OfflineOrderSyncProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast()
  const userId = user?.id
  const authenticated = status === 'authenticated' || status === 'developer'
  const [orderSnapshot, setOrderSnapshot] = useState<{ userId: string; orders: OfflineOrder[] }>({ userId: '', orders: [] })
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const syncingRef = useRef(false)

  const refresh = useCallback(async () => {
    try {
      const orders = await listOfflineOrders()
      setOrderSnapshot({ userId: userId ?? '', orders: orders.filter((order) => order.userId === userId) })
      setError(null)
    } catch (loadError: unknown) {
      const message = getErrorMessage(loadError)
      setError(message)
      throw new Error(message, { cause: loadError })
    }
  }, [userId])

  const recordSyncEvent = useCallback(async (
    action: 'sync_started' | 'sync_succeeded' | 'sync_failed',
    orderId: string,
    pendingCount: number,
    errorCode?: string,
  ) => {
    const { error: logError } = await requireSupabaseClient().rpc('record_system_event', {
      p_action: action,
      p_module: 'sync',
      p_resource_type: 'offline_order',
      p_resource_id: orderId,
      p_details: {
        pending_count: pendingCount,
        ...(errorCode ? { error_code: errorCode } : {}),
      },
    })
    if (logError) throw new Error(`The synchronization activity could not be logged: ${logError.message}`)
  }, [])

  const syncPending = useCallback(async (notifyUser = false) => {
    if (syncingRef.current || !navigator.onLine || !userId || !authenticated) return
    syncingRef.current = true
    setSyncing(true)
    setError(null)
    try {
      const orders = await listOfflineOrders()
      const pendingOrders = orders.filter((order) => order.status === 'pending' && order.userId === userId)
      const otherAccountPending = orders.some((order) => order.status === 'pending' && order.userId !== userId)
      if (otherAccountPending) {
        setError('Some saved orders belong to another account and will sync when that cashier signs in.')
      }
      let syncedCount = 0
      let failedCount = 0

      for (const order of pendingOrders) {
        try {
          await recordSyncEvent('sync_started', order.id, pendingOrders.length)
        } catch (logError: unknown) {
          setError(getErrorMessage(logError))
        }

        let result: Awaited<ReturnType<typeof syncQueuedOrder>>
        try {
          result = await syncQueuedOrder(order)
        } catch (networkError: unknown) {
          const message = getErrorMessage(networkError)
          failedCount += 1
          await saveOfflineOrder({ ...order, errorMessage: message })
          setError(`Order ${order.id} is saved locally and will retry when connectivity returns.`)
          try {
            await recordSyncEvent('sync_failed', order.id, pendingOrders.length, 'network_error')
          } catch (logError: unknown) {
            setError(getErrorMessage(logError))
          }
          continue
        }

        if (result.error) {
          failedCount += 1
          const statusCode = 'status' in result.error && typeof result.error.status === 'number' ? result.error.status : null
          const transient = statusCode !== null && (statusCode >= 500 || statusCode === 408 || statusCode === 429)
          const failedOrder: OfflineOrder = {
            ...order,
            status: transient ? 'pending' : 'failed',
            errorMessage: result.error.message,
          }
          await saveOfflineOrder(failedOrder)
          const code = /^[A-Za-z0-9._-]+$/.test(result.error.code) ? result.error.code : 'server_rejected'
          try {
            await recordSyncEvent('sync_failed', order.id, pendingOrders.length, code)
          } catch (logError: unknown) {
            setError(getErrorMessage(logError))
          }
          setError(transient
            ? `Order ${order.id} remains queued; the server is temporarily unavailable.`
            : `Order ${order.id} needs attention: ${result.error.message}`)
          continue
        }

        const syncResult = result.data?.[0]
        if (!syncResult) {
          failedCount += 1
          const failedOrder: OfflineOrder = { ...order, status: 'failed', errorMessage: 'The server returned no order confirmation.' }
          await saveOfflineOrder(failedOrder)
          setError(`Order ${order.id} was not confirmed by the server.`)
          continue
        }

        await saveOfflineOrder({
          ...order,
          status: 'synced',
          orderNumberSeq: syncResult.order_number_seq,
          totalMinorUnits: syncResult.total_minor_units,
          errorMessage: null,
        })
        syncedCount += 1
        try {
          await recordSyncEvent('sync_succeeded', order.id, pendingOrders.length)
        } catch (logError: unknown) {
          setError(getErrorMessage(logError))
        }
      }

      const latestOrders = await listOfflineOrders()
      setOrderSnapshot({ userId, orders: latestOrders.filter((order) => order.userId === userId) })
      if (notifyUser && failedCount > 0) {
        toastError(
          'Some orders still need attention',
          `${syncedCount} synchronized; ${failedCount} remain queued or failed.`,
        )
      } else if (notifyUser && syncedCount > 0) {
        toastSuccess(
          syncedCount === 1 ? 'Order synchronized' : 'Orders synchronized',
          `${syncedCount} saved ${syncedCount === 1 ? 'order is' : 'orders are'} now on the server.`,
        )
      }
    } catch (syncError: unknown) {
      const message = getErrorMessage(syncError)
      setError(message)
      if (notifyUser) toastError('Order synchronization failed', message)
    } finally {
      syncingRef.current = false
      setSyncing(false)
    }
  }, [authenticated, recordSyncEvent, toastError, toastSuccess, userId])

  const checkout = useCallback(async (order: NewOfflineOrder) => {
    if (!userId) throw new Error('Sign in before completing a sale.')
    const queuedOrder: OfflineOrder = {
      ...order,
      userId,
      deviceId: await getDeviceId(),
      status: 'pending',
      orderNumberSeq: null,
      errorMessage: null,
    }
    await saveOfflineOrder(queuedOrder)
    await refresh()
    if (navigator.onLine) await syncPending()
    const savedOrders = await listOfflineOrders()
    const savedOrder = savedOrders.find((candidate) => candidate.id === order.id)
    if (!savedOrder) throw new Error('The saved order could not be loaded from offline storage.')
    return savedOrder
  }, [refresh, syncPending, userId])

  const retry = useCallback(async (orderId: string) => {
    const orders = await listOfflineOrders()
    const order = orders.find((candidate) => candidate.id === orderId)
    if (!order) throw new Error('The offline order could not be found.')
    if (order.userId !== userId) throw new Error('Only the cashier who created this order can retry synchronization.')
    await saveOfflineOrder({ ...order, status: 'pending', errorMessage: null })
    await refresh()
    await syncPending()
    const updatedOrders = await listOfflineOrders()
    const updatedOrder = updatedOrders.find((candidate) => candidate.id === orderId)
    if (!updatedOrder) throw new Error('The retried order could not be loaded from offline storage.')
    return updatedOrder
  }, [refresh, syncPending, userId])

  useEffect(() => {
    if (!authenticated) return

    let active = true
    async function initialize() {
      setLoading(true)
      try {
        await refresh()
        if (active && navigator.onLine) await syncPending(true)
      } catch {
        if (active) setError((current) => current ?? 'Offline order storage could not be initialized.')
      } finally {
        if (active) setLoading(false)
      }
    }
    const handleOnline = () => { void syncPending(true) }
    const handleOffline = () => {
      if (authenticated) toastInfo('You are offline', 'Cash orders will be saved here and synchronized when you reconnect.')
    }
    void initialize()
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    const client = requireSupabaseClient()
    const dataChannel = client.channel('order-data-cache')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        invalidateCachedRequests('dashboard:', 'reports:', 'transactions:', 'transaction-detail:')
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'refunds' }, () => {
        invalidateCachedRequests('dashboard:', 'reports:', 'transactions:', 'transaction-detail:')
      })
      .subscribe()
    return () => {
      active = false
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      void client.removeChannel(dataChannel)
    }
  }, [authenticated, refresh, syncPending, toastInfo, userId])

  const value = useMemo<OfflineOrderSyncContextValue>(() => ({
    localOrders: authenticated && orderSnapshot.userId === userId ? orderSnapshot.orders : [],
    loading: authenticated ? loading : status === 'loading',
    syncing,
    error: authenticated ? error : null,
    refresh,
    checkout,
    retry,
    syncPending,
  }), [orderSnapshot, userId, loading, syncing, error, refresh, checkout, retry, syncPending, authenticated, status])

  return <OfflineOrderSyncContext.Provider value={value}>{children}</OfflineOrderSyncContext.Provider>
}
