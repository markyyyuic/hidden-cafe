import { Boxes, Download, Package, TrendingUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import PageHeading from '@/components/shared/PageHeading'
import SectionTitle from '@/components/shared/SectionTitle'
import { useAuth } from '@/features/auth/useAuth'
import { getBusinessDate, getCurrentBranchContext } from '@/lib/branch-context'
import { requireSupabaseClient } from '@/lib/supabase'
import { fetchCachedRequest, invalidateCachedRequests, readCachedRequest } from '@/lib/request-cache'
import { formatPesoFromMinorUnits } from '@/utils/currency'
import { Badge, Button, Card, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui'

type ReportPeriod = 'today' | '7' | '30'
interface ReportData {
  dailySales: Array<{ date: string; transactions: number; gross: number; refunds: number; net: number }>
  cashMovements: Array<{ date: string; cashIn: number; cashOut: number; net: number }>
  refundsByMethod: Array<{ date: string; method: string; count: number; amount: number }>
  products: Array<{ name: string; category: string; units: number; sales: number }>
  categories: Array<{ name: string; units: number; sales: number }>
  inventory: { total: number; low: number; out: number }
}

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function csvCell(value: string | number) {
  return `"${String(value).replace(/"/g, '""')}"`
}

export default function ReportsPage() {
  const { status, user } = useAuth()
  const [period, setPeriod] = useState<ReportPeriod>('7')
  const [data, setData] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'developer') return

    let active = true
    let refreshTimer: number | undefined
    const client = requireSupabaseClient()

    async function loadReports() {
      setError('')
      try {
        const { branch, settings } = await getCurrentBranchContext()
        if (!settings?.timezone) throw new Error('Shop time zone is not configured.')
        const today = getBusinessDate(settings.timezone)
        const periodDays = period === 'today' ? 1 : Number(period)
        const startDate = shiftDate(today, -(periodDays - 1))
        const key = `reports:${user?.id}:${branch.id}:${period}:${today}`
        const cached = readCachedRequest<ReportData>(key)
        if (active) {
          if (cached) setData(cached.data)
          setLoading(!cached?.isFresh)
        }

        const nextData = await fetchCachedRequest(key, async () => {
          const [dailyResult, cashResult, refundsResult, productsResult, categoriesResult, inventoryResult] = await Promise.all([
            client.from('v_daily_sales')
              .select('business_date, completed_transactions, gross_sales_minor_units, refunds_minor_units, net_sales_minor_units')
              .eq('branch_id', branch.id)
              .gte('business_date', startDate)
              .lte('business_date', today)
              .order('business_date'),
            client.from('v_daily_cash_movements')
              .select('business_date, cash_in_minor_units, cash_out_minor_units, net_cash_movement_minor_units')
              .eq('branch_id', branch.id)
              .gte('business_date', startDate)
              .lte('business_date', today)
              .order('business_date'),
            client.from('v_daily_refunds_by_method')
              .select('business_date, method, refund_count, refunded_minor_units')
              .eq('branch_id', branch.id)
              .gte('business_date', startDate)
              .lte('business_date', today)
              .order('business_date'),
            client.from('v_product_performance')
              .select('product_name_snapshot, category_snapshot, units_sold, gross_sales_minor_units')
              .eq('branch_id', branch.id)
              .order('units_sold', { ascending: false })
              .limit(10),
            client.from('v_category_performance')
              .select('category_snapshot, units_sold, gross_sales_minor_units')
              .eq('branch_id', branch.id)
              .order('gross_sales_minor_units', { ascending: false }),
            client.from('v_inventory_status')
              .select('stock_status')
              .eq('branch_id', branch.id),
          ])
          const queryError = dailyResult.error ?? cashResult.error ?? refundsResult.error ?? productsResult.error ?? categoriesResult.error ?? inventoryResult.error
          if (queryError) throw queryError
          if (!dailyResult.data || !cashResult.data || !refundsResult.data || !productsResult.data || !categoriesResult.data || !inventoryResult.data) {
            throw new Error('Report queries returned incomplete data.')
          }

          return {
            dailySales: dailyResult.data.map((row) => ({
              date: row.business_date ?? '',
              transactions: row.completed_transactions ?? 0,
              gross: row.gross_sales_minor_units ?? 0,
              refunds: row.refunds_minor_units ?? 0,
              net: row.net_sales_minor_units ?? 0,
            })),
            cashMovements: cashResult.data.map((row) => ({
              date: row.business_date ?? '',
              cashIn: row.cash_in_minor_units ?? 0,
              cashOut: row.cash_out_minor_units ?? 0,
              net: row.net_cash_movement_minor_units ?? 0,
            })),
            refundsByMethod: refundsResult.data.map((row) => ({
              date: row.business_date ?? '',
              method: row.method ?? 'unknown',
              count: row.refund_count ?? 0,
              amount: row.refunded_minor_units ?? 0,
            })),
            products: productsResult.data.map((row) => ({
              name: row.product_name_snapshot ?? 'Unknown product',
              category: row.category_snapshot ?? '',
              units: row.units_sold ?? 0,
              sales: row.gross_sales_minor_units ?? 0,
            })),
            categories: categoriesResult.data.map((row) => ({
              name: row.category_snapshot ?? 'Uncategorized',
              units: row.units_sold ?? 0,
              sales: row.gross_sales_minor_units ?? 0,
            })),
            inventory: {
              total: inventoryResult.data.length,
              low: inventoryResult.data.filter((row) => row.stock_status === 'low_stock').length,
              out: inventoryResult.data.filter((row) => row.stock_status === 'out_of_stock').length,
            },
          }
        })
        if (active) {
          setData(nextData)
          setError('')
        }
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load reports.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadReports()
    const refreshLiveData = () => {
      invalidateCachedRequests(`reports:${user?.id}:`)
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined
        void loadReports()
      }, 100)
    }
    const channel = client.channel('reports-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, refreshLiveData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'refunds' }, refreshLiveData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'inventory_items' }, refreshLiveData)
      .subscribe()
    return () => {
      active = false
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      void client.removeChannel(channel)
    }
  }, [status, user?.id, period])

  function exportReport() {
    if (!data) return
    const reportDates = [...new Set([
      ...data.dailySales.map((row) => row.date),
      ...data.cashMovements.map((row) => row.date),
      ...data.refundsByMethod.map((row) => row.date),
    ])].sort()
    const salesByDate = new Map(data.dailySales.map((row) => [row.date, row]))
    const cashByDate = new Map(data.cashMovements.map((row) => [row.date, row]))
    const rows = [
      ['Business date', 'Transactions', 'Gross sales (minor units)', 'Refunds (minor units)', 'Net sales (minor units)', 'Cash in (minor units)', 'Cash out (minor units)', 'Net cash movement (minor units)'],
      ...reportDates.map((date) => {
        const sales = salesByDate.get(date)
        const cash = cashByDate.get(date)
        return [date, sales?.transactions ?? 0, sales?.gross ?? 0, sales?.refunds ?? 0, sales?.net ?? 0, cash?.cashIn ?? 0, cash?.cashOut ?? 0, cash?.net ?? 0]
      }),
    ]
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
    const objectUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = `hidden-cafe-sales-${period}.csv`
    link.click()
    URL.revokeObjectURL(objectUrl)
  }

  const maxSales = Math.max(...(data?.dailySales.map((row) => row.gross) ?? [0]), 1)
  const salesTotals = data?.dailySales.reduce((totals, row) => ({
    gross: totals.gross + row.gross,
    refunds: totals.refunds + row.refunds,
    net: totals.net + row.net,
  }), { gross: 0, refunds: 0, net: 0 })

  return (
    <>
      <PageHeading
        title="Reports"
        description="Live sales, product performance, category, and inventory reports."
        action={<Button variant="outline" type="button" onClick={exportReport} disabled={!data || (!data.dailySales.length && !data.cashMovements.length && !data.refundsByMethod.length)}><Download size={15} /> Export sales CSV</Button>}
      />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Sales report period</p>
        <Select value={period} onValueChange={(value) => {
          if (value === 'today' || value === '7' || value === '30') setPeriod(value)
        }}>
          <SelectTrigger className="w-40" aria-label="Report period"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="today">Today</SelectItem><SelectItem value="7">Last 7 days</SelectItem><SelectItem value="30">Last 30 days</SelectItem></SelectContent>
        </Select>
      </div>
      {loading && <p role="status" className="mb-4 text-sm text-muted-foreground">Loading reports…</p>}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs text-muted-foreground">Gross sales</p><p className="mt-1 text-lg font-bold">{salesTotals ? formatPesoFromMinorUnits(salesTotals.gross) : '—'}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Refunds</p><p className="mt-1 text-lg font-bold">{salesTotals ? formatPesoFromMinorUnits(salesTotals.refunds) : '—'}</p></Card>
        <Card className="p-4"><p className="text-xs text-muted-foreground">Net sales</p><p className="mt-1 text-lg font-bold">{salesTotals ? formatPesoFromMinorUnits(salesTotals.net) : '—'}</p></Card>
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="p-5">
          <SectionTitle title="Sales report" detail="Daily gross sales · selected period" />
          {data?.dailySales.length ? (
            <>
              <div className="mt-6 flex h-48 items-end gap-3 border-b border-l border-border px-3 sm:gap-5">
                {data.dailySales.map(({ date, gross }) => <div key={date} className="flex h-full flex-1 items-end"><div className="w-full rounded-t-md bg-primary/75" style={{ height: `${Math.max((gross / maxSales) * 100, 2)}%` }} title={`${date}: ${formatPesoFromMinorUnits(gross)}`} /></div>)}
              </div>
              <div className="mt-2 flex justify-between pl-3 text-[11px] text-muted-foreground">{data.dailySales.map(({ date }) => <span key={date}>{new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}</span>)}</div>
            </>
          ) : <p className="grid min-h-48 place-items-center text-center text-sm text-muted-foreground">No sales recorded in this period.</p>}
        </Card>
        <Card className="p-5">
          <SectionTitle title="Refunds by method" detail="Completed refunds · selected period" />
          {data?.refundsByMethod.length ? (
            <div className="mt-3 divide-y divide-border">
              {data.refundsByMethod.map((refund) => (
                <div key={`${refund.date}-${refund.method}`} className="flex items-center justify-between gap-3 py-3">
                  <div><p className="text-sm font-medium capitalize">{refund.method.replace('_', ' ')}</p><p className="text-xs text-muted-foreground">{refund.date} · {refund.count} refund(s)</p></div>
                  <p className="text-sm font-semibold">{formatPesoFromMinorUnits(refund.amount)}</p>
                </div>
              ))}
            </div>
          ) : <p className="grid min-h-32 place-items-center text-center text-sm text-muted-foreground">No refunds recorded in this period.</p>}
        </Card>
        <Card className="p-5">
          <SectionTitle title="Daily cash movements" detail="Cash sales less cash refunds" />
          {data?.cashMovements.length ? (
            <div className="mt-3 max-h-72 overflow-y-auto divide-y divide-border">
              {data.cashMovements.map((movement) => (
                <div key={movement.date} className="grid grid-cols-4 gap-2 py-3 text-xs">
                  <span className="font-medium">{movement.date}</span>
                  <span><span className="block text-muted-foreground">Cash in</span>{formatPesoFromMinorUnits(movement.cashIn)}</span>
                  <span><span className="block text-muted-foreground">Refunds out</span>{formatPesoFromMinorUnits(movement.cashOut)}</span>
                  <span><span className="block text-muted-foreground">Net movement</span>{formatPesoFromMinorUnits(movement.net)}</span>
                </div>
              ))}
            </div>
          ) : <p className="grid min-h-32 place-items-center text-center text-sm text-muted-foreground">No cash movements recorded in this period.</p>}
        </Card>
        <Card className="p-5">
          <SectionTitle title="Product performance" detail="All-time units sold" />
          {data?.products.length ? (
            <div className="divide-y divide-border">
              {data.products.slice(0, 5).map((product, index) => (
                <div key={`${product.name}-${product.category}`} className="flex items-center gap-3 py-4 first:pt-1">
                  <span className="grid size-9 place-items-center rounded-lg bg-secondary text-sm font-bold text-secondary-foreground">{index + 1}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{product.name}</p><p className="mt-1 text-xs text-muted-foreground">{product.category} · {product.units} units</p></div>
                  <span className="text-sm font-semibold">{formatPesoFromMinorUnits(product.sales)}</span>
                </div>
              ))}
            </div>
          ) : <p className="grid min-h-36 place-items-center text-center text-sm text-muted-foreground">Product performance will appear after recorded sales.</p>}
        </Card>
        <Card className="p-5">
          <SectionTitle title="Sales by category" detail="All-time completed sales" />
          {data?.categories.length ? (
            <div className="divide-y divide-border">
              {data.categories.map((category) => <div key={category.name} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-medium">{category.name}</p><p className="text-xs text-muted-foreground">{category.units} units sold</p></div><p className="text-sm font-semibold">{formatPesoFromMinorUnits(category.sales)}</p></div>)}
            </div>
          ) : <p className="grid min-h-32 place-items-center text-center text-sm text-muted-foreground">No category sales are recorded yet.</p>}
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <SectionTitle title="Inventory report" detail="Current stock health" />
            <Badge variant={data?.inventory.low || data?.inventory.out ? 'warning' : 'secondary'}>Live inventory</Badge>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg bg-muted/50 p-4"><div className="flex items-center gap-2 text-primary"><Boxes size={16} /><span className="text-xs font-semibold text-muted-foreground">Tracked items</span></div><p className="mt-3 text-xl font-bold">{data?.inventory.total ?? '—'}</p></div>
            <div className="rounded-lg bg-muted/50 p-4"><div className="flex items-center gap-2 text-primary"><Package size={16} /><span className="text-xs font-semibold text-muted-foreground">Low stock</span></div><p className="mt-3 text-xl font-bold">{data?.inventory.low ?? '—'}</p></div>
            <div className="rounded-lg bg-muted/50 p-4"><div className="flex items-center gap-2 text-primary"><TrendingUp size={16} /><span className="text-xs font-semibold text-muted-foreground">Out of stock</span></div><p className="mt-3 text-xl font-bold">{data?.inventory.out ?? '—'}</p></div>
          </div>
        </Card>
      </div>
    </>
  )
}
