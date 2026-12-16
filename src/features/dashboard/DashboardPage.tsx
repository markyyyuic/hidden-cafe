import { ArrowRight, Boxes, ShoppingBag, TrendingUp, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PageHeading from '@/components/shared/PageHeading'
import SectionTitle from '@/components/shared/SectionTitle'
import StatCard from '@/components/shared/StatCard'
import { useAuth } from '@/features/auth/useAuth'
import { getBusinessDate, getCurrentBranchContext } from '@/lib/branch-context'
import { requireSupabaseClient } from '@/lib/supabase'
import { fetchCachedRequest, invalidateCachedRequests, readCachedRequest } from '@/lib/request-cache'
import { formatPesoFromMinorUnits } from '@/utils/currency'
import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui'

interface DashboardData {
  todaySales: number
  todayTransactions: number
  averageOrder: number
  inventoryItems: number
  dailySales: Array<{ date: string; sales: number }>
  topProducts: Array<{ name: string; category: string; units: number; sales: number }>
  recentTransactions: Array<{
    id: string
    orderNumber: string
    cashier: string
    completedAt: string
    total: number
    status: string
  }>
}

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}

export default function DashboardPage() {
  const { profile, status, user } = useAuth()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'developer') return

    let active = true
    let refreshTimer: number | undefined
    const client = requireSupabaseClient()

    async function loadDashboard() {
      setError('')
      try {
        const { branch, settings } = await getCurrentBranchContext()
        const timezone = settings?.timezone
        if (!timezone) throw new Error('Shop time zone is not configured.')
        const today = getBusinessDate(timezone)
        const startDate = shiftDate(today, -6)
        const key = `dashboard:${user?.id}:${branch.id}:${today}`
        const cached = readCachedRequest<DashboardData>(key)
        if (active) {
          if (cached) setData(cached.data)
          setLoading(!cached?.isFresh)
        }

        const nextData = await fetchCachedRequest(key, async () => {
          const [weekResult, productsResult, transactionsResult, inventoryResult] = await Promise.all([
            client.from('v_daily_sales')
              .select('business_date, completed_transactions, gross_sales_minor_units')
              .eq('branch_id', branch.id)
              .gte('business_date', startDate)
              .lte('business_date', today)
              .order('business_date'),
            client.from('v_product_performance')
              .select('product_name_snapshot, category_snapshot, units_sold, gross_sales_minor_units')
              .eq('branch_id', branch.id)
              .order('units_sold', { ascending: false })
              .limit(3),
            client.from('v_transaction_history')
              .select('order_id, order_number, cashier_name_snapshot, completed_at, received_at, total_minor_units, status')
              .eq('branch_id', branch.id)
              .order('completed_at', { ascending: false })
              .limit(5),
            client.from('inventory_items').select('id', { count: 'exact', head: true }),
          ])
          const queryError = weekResult.error ?? productsResult.error ?? transactionsResult.error ?? inventoryResult.error
          if (queryError) throw queryError
          if (!weekResult.data || !productsResult.data || !transactionsResult.data) {
            throw new Error('Dashboard queries returned incomplete data.')
          }

          const todaySummary = weekResult.data.find((row) => row.business_date === today)
          const todaySales = todaySummary?.gross_sales_minor_units ?? 0
          const todayTransactions = todaySummary?.completed_transactions ?? 0
          return {
            todaySales,
            todayTransactions,
            averageOrder: todayTransactions > 0 ? Math.round(todaySales / todayTransactions) : 0,
            inventoryItems: inventoryResult.count ?? 0,
            dailySales: weekResult.data.map((row) => ({
              date: row.business_date ?? '',
              sales: row.gross_sales_minor_units ?? 0,
            })),
            topProducts: productsResult.data.map((row) => ({
              name: row.product_name_snapshot ?? 'Unknown product',
              category: row.category_snapshot ?? '',
              units: row.units_sold ?? 0,
              sales: row.gross_sales_minor_units ?? 0,
            })),
            recentTransactions: transactionsResult.data.map((row) => ({
              id: row.order_id ?? '',
              orderNumber: row.order_number ?? 'Pending number',
              cashier: row.cashier_name_snapshot ?? 'Unknown cashier',
              completedAt: row.completed_at ?? row.received_at ?? '',
              total: row.total_minor_units ?? 0,
              status: row.status ?? 'unknown',
            })),
          }
        })
        if (active) {
          setData(nextData)
          setError('')
        }
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load dashboard data.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadDashboard()
    const refreshLiveData = () => {
      invalidateCachedRequests(`dashboard:${user?.id}:`)
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined
        void loadDashboard()
      }, 100)
    }
    const channel = client.channel('dashboard-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, refreshLiveData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'refunds' }, refreshLiveData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory_items' }, refreshLiveData)
      .subscribe()
    return () => {
      active = false
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      void client.removeChannel(channel)
    }
  }, [status, user?.id])

  const displayName = profile?.full_name ?? (status === 'developer' ? 'Developer' : 'there')
  const maxSales = Math.max(...(data?.dailySales.map((day) => day.sales) ?? [0]), 1)

  return (
    <>
      <PageHeading title={`Welcome, ${displayName}`} description="Hidden Cafe — Alfresco by the Road. Live shop activity for today." />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Today's sales" value={data ? formatPesoFromMinorUnits(data.todaySales) : '—'} detail="Completed sales in shop time" icon={Wallet} />
        <StatCard label="Transactions" value={data ? String(data.todayTransactions) : '—'} detail="Completed today" icon={ShoppingBag} />
        <StatCard label="Average order" value={data ? formatPesoFromMinorUnits(data.averageOrder) : '—'} detail="Today's gross sales per transaction" icon={TrendingUp} />
        <StatCard label="Inventory items" value={data ? String(data.inventoryItems) : '—'} detail="Tracked stock items" icon={Boxes} />
      </div>
      {loading && <p role="status" className="mb-4 text-sm text-muted-foreground">Loading live dashboard data…</p>}
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <SectionTitle title="Sales summary" detail="Last 7 business days · gross sales" />
          {data?.dailySales.length ? (
            <>
              <div className="mt-5 flex h-48 items-end gap-3 border-b border-l border-border px-3 pb-0 sm:gap-5">
                {data.dailySales.map(({ date, sales }) => (
                  <div key={date} className="flex h-full flex-1 flex-col justify-end">
                    <div className="rounded-t-md bg-primary/75" style={{ height: `${Math.max((sales / maxSales) * 100, 2)}%` }} title={`${date}: ${formatPesoFromMinorUnits(sales)}`} />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between pl-3 text-[11px] text-muted-foreground">
                {data.dailySales.map(({ date }) => <span key={date}>{new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}</span>)}
              </div>
            </>
          ) : (
            <p className="grid min-h-48 place-items-center text-center text-sm text-muted-foreground">No sales recorded in this period.</p>
          )}
        </Card>
        <Card className="p-5">
          <SectionTitle title="Best-selling products" detail="All recorded sales" />
          {data?.topProducts.length ? (
            <div className="divide-y divide-border">
              {data.topProducts.map((product, index) => (
                <div key={`${product.name}-${product.category}`} className="flex items-center gap-3 py-3.5 first:pt-1">
                  <span className="grid size-9 place-items-center rounded-lg bg-secondary text-sm font-bold text-secondary-foreground">{String(index + 1).padStart(2, '0')}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{product.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{product.category} · {product.units} sold</p>
                  </div>
                  <span className="text-sm font-semibold">{formatPesoFromMinorUnits(product.sales)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="grid min-h-36 place-items-center text-center text-sm text-muted-foreground">Product performance will appear after recorded sales.</p>
          )}
        </Card>
        <Card className="overflow-hidden xl:col-span-2">
          <div className="flex items-center justify-between px-5 pt-5">
            <SectionTitle title="Recent transactions" detail="Latest completed and refunded orders" />
            <Link to="/transactions" className="mb-4 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">View all <ArrowRight size={14} /></Link>
          </div>
          <div className="page-scrollbar overflow-x-auto">
            <Table className="mobile-table">
              <TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <TableRow><TableHead className="px-5 py-3">Order</TableHead><TableHead className="px-5 py-3">Cashier</TableHead><TableHead className="px-5 py-3">Time</TableHead><TableHead className="px-5 py-3">Amount</TableHead><TableHead className="px-5 py-3">Status</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {data?.recentTransactions.length ? data.recentTransactions.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell className="px-5 py-3.5 font-semibold"><Link to={`/transactions/${transaction.id}`} className="hover:underline">{transaction.orderNumber}</Link></TableCell>
                    <TableCell className="px-5 py-3.5">{transaction.cashier}</TableCell>
                    <TableCell className="px-5 py-3.5">{transaction.completedAt ? formatTime(transaction.completedAt) : '—'}</TableCell>
                    <TableCell className="px-5 py-3.5 font-semibold">{formatPesoFromMinorUnits(transaction.total)}</TableCell>
                    <TableCell className="px-5 py-3.5"><Badge variant={transaction.status === 'completed' ? 'success' : 'warning'}>{transaction.status.replaceAll('_', ' ')}</Badge></TableCell>
                  </TableRow>
                )) : !loading && <TableRow><TableCell colSpan={5} className="h-24 text-center text-muted-foreground">No transactions recorded yet.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </Card>
      </div>
    </>
  )
}
