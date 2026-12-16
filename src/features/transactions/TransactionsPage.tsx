import { ArrowLeft, ArrowRight, CalendarDays, Search, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import PageHeading from '@/components/shared/PageHeading'
import SectionTitle from '@/components/shared/SectionTitle'
import StatCard from '@/components/shared/StatCard'
import { useAuth } from '@/features/auth/useAuth'
import { getBusinessDate, getCurrentBranchContext } from '@/lib/branch-context'
import { requireSupabaseClient } from '@/lib/supabase'
import { fetchCachedRequest, invalidateCachedRequests, readCachedRequest } from '@/lib/request-cache'
import { formatPesoFromMinorUnits } from '@/utils/currency'
import { Badge, Button, Card, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui'

const PAGE_SIZE = 20
type TransactionFilter = 'all' | 'completed' | 'partially_refunded' | 'refunded' | 'voided'

interface TransactionRow {
  id: string
  number: string
  completedAt: string
  cashier: string
  orderType: string
  total: number
  status: string
  transactionStatus: string
}

interface DailySummary {
  gross: number
  net: number
  refunds: number
  count: number
}

export default function TransactionsPage() {
  const { status, user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [transactions, setTransactions] = useState<TransactionRow[]>([])
  const [summary, setSummary] = useState<DailySummary | null>(null)
  const search = searchParams.get('search') ?? ''
  const searchFilter = search.trim()
  const rawStatusFilter = searchParams.get('status')
  const statusFilter: TransactionFilter = rawStatusFilter === 'completed'
    || rawStatusFilter === 'partially_refunded'
    || rawStatusFilter === 'refunded'
    || rawStatusFilter === 'voided'
    ? rawStatusFilter
    : 'all'
  const rawPage = Number.parseInt(searchParams.get('page') ?? '0', 10)
  const page = Number.isSafeInteger(rawPage) && rawPage >= 0 ? rawPage : 0
  const [debouncedSearch, setDebouncedSearch] = useState(searchFilter)
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshVersion, setRefreshVersion] = useState(0)

  function updateSearchParams(updates: { search?: string; status?: TransactionFilter; page?: number }) {
    const next = new URLSearchParams(searchParams)
    if (updates.search !== undefined) {
      if (updates.search) next.set('search', updates.search)
      else next.delete('search')
    }
    if (updates.status !== undefined) {
      if (updates.status === 'all') next.delete('status')
      else next.set('status', updates.status)
    }
    if (updates.page !== undefined) {
      if (updates.page === 0) next.delete('page')
      else next.set('page', String(updates.page))
    }
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchFilter), 250)
    return () => window.clearTimeout(timer)
  }, [searchFilter])

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'developer') return

    const client = requireSupabaseClient()
    let refreshTimer: number | undefined
    const keyPrefix = `transactions:${user?.id}:`
    const summaryPrefix = `transactions-summary:${user?.id}:`
    const scheduleRefresh = () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined
        invalidateCachedRequests(keyPrefix, summaryPrefix)
        setRefreshVersion((current) => current + 1)
      }, 100)
    }
    const channel = client.channel('transaction-history')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'refunds' }, scheduleRefresh)
      .subscribe()
    return () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      void client.removeChannel(channel)
    }
  }, [status, user?.id])

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'developer') return

    let active = true
    async function loadSummary() {
      try {
        const { branch, settings } = await getCurrentBranchContext()
        if (!settings?.timezone) throw new Error('Shop time zone is not configured.')
        const today = getBusinessDate(settings.timezone)
        const key = `transactions-summary:${user?.id}:${branch.id}:${today}`
        const cached = readCachedRequest<DailySummary>(key)
        if (cached && active) setSummary(cached.data)
        const nextSummary = await fetchCachedRequest(key, async () => {
          const { data, error: queryError } = await requireSupabaseClient()
            .from('v_daily_sales')
            .select('gross_sales_minor_units, net_sales_minor_units, refunds_minor_units, completed_transactions')
            .eq('branch_id', branch.id)
            .eq('business_date', today)
            .maybeSingle()
          if (queryError) throw queryError
          return {
            gross: data?.gross_sales_minor_units ?? 0,
            net: data?.net_sales_minor_units ?? 0,
            refunds: data?.refunds_minor_units ?? 0,
            count: data?.completed_transactions ?? 0,
          }
        })
        if (active) {
          setSummary(nextSummary)
          setError('')
        }
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load the daily transaction summary.')
      }
    }

    void loadSummary()
    return () => { active = false }
  }, [status, user?.id, refreshVersion])

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'developer') return

    let active = true
    async function loadTransactions() {
      try {
        const { branch } = await getCurrentBranchContext()
        const appliedSearch = debouncedSearch.trim()
        const key = `transactions:${user?.id}:${branch.id}:${appliedSearch.toLowerCase()}:${statusFilter}:${page}`
        const cached = readCachedRequest<{ rows: TransactionRow[]; count: number }>(key)
        if (cached && active) {
          setTransactions(cached.data.rows)
          setTotalCount(cached.data.count)
        }
        if (active) setLoading(!cached?.isFresh)

        const result = await fetchCachedRequest(key, async () => {
          const from = page * PAGE_SIZE
          let query = requireSupabaseClient().from('v_transaction_history')
            .select('order_id, order_number, completed_at, received_at, cashier_name_snapshot, order_type, total_minor_units, status', { count: 'exact' })
            .eq('branch_id', branch.id)
            .order('completed_at', { ascending: false })
            .range(from, from + PAGE_SIZE - 1)
          if (appliedSearch) query = query.ilike('order_number', `%${appliedSearch}%`)
          if (statusFilter !== 'all') query = query.eq('status', statusFilter)

          const { data, error: queryError, count } = await query
          if (queryError) throw queryError
          const orderIds = data.flatMap((row) => row.order_id ? [row.order_id] : [])
          const orderStatusResult = orderIds.length > 0
            ? await requireSupabaseClient().from('orders').select('id, status').in('id', orderIds)
            : { data: [], error: null }
          if (orderStatusResult.error) throw orderStatusResult.error
          const orderStatuses = new Map(orderStatusResult.data.map((order) => [order.id, order.status]))
          const rows = data.map((row): TransactionRow => {
            if (!row.order_id) throw new Error('A transaction record is missing its order ID.')
            const transactionStatus = orderStatuses.get(row.order_id)
            if (!transactionStatus) throw new Error('A transaction is missing its original status.')
            return {
              id: row.order_id,
              number: row.order_number ?? 'Order number unavailable',
              completedAt: row.completed_at ?? row.received_at ?? '',
              cashier: row.cashier_name_snapshot ?? 'Unknown cashier',
              orderType: row.order_type === 'dine_in' ? 'Dine-in' : row.order_type === 'takeout' ? 'Takeout' : 'Unknown',
              total: row.total_minor_units ?? 0,
              status: row.status ?? 'unknown',
              transactionStatus,
            }
          })
          return { rows, count: count ?? 0 }
        })
        if (active) {
          setTransactions(result.rows)
          setTotalCount(result.count)
          setError('')
        }
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load transaction records.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadTransactions()
    return () => { active = false }
  }, [status, user?.id, page, debouncedSearch, statusFilter, refreshVersion])

  const pageCount = Math.ceil(totalCount / PAGE_SIZE)

  return (
    <>
      <PageHeading title="Transactions" description="Review saved cash sales, order statuses, and the daily sales summary." />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Today's gross sales" value={summary ? formatPesoFromMinorUnits(summary.gross) : '—'} detail={summary ? `${formatPesoFromMinorUnits(summary.net)} net after refunds` : 'Shop business date'} icon={Wallet} />
        <StatCard label="Transactions" value={summary ? String(summary.count) : '—'} detail="Completed today" icon={CalendarDays} />
        <StatCard label="Refunds" value={summary ? formatPesoFromMinorUnits(summary.refunds) : '—'} detail="Refunded today" icon={CalendarDays} />
      </div>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <SectionTitle title="Transaction history" detail={`${totalCount} matching database records`} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative w-full sm:max-w-xs">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search order number" aria-label="Search order number" value={search} onChange={(event) => updateSearchParams({ search: event.currentTarget.value, page: 0 })} />
            </label>
              <Select value={statusFilter} onValueChange={(value) => {
                if (value === 'all' || value === 'completed' || value === 'partially_refunded' || value === 'refunded' || value === 'voided') {
                  updateSearchParams({ status: value, page: 0 })
                }
              }}>
              <SelectTrigger className="w-full sm:w-44" aria-label="Filter transaction status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem><SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="partially_refunded">Partially refunded</SelectItem><SelectItem value="refunded">Refunded</SelectItem>
                <SelectItem value="voided">Voided</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {loading ? (
          <div role="status" className="grid min-h-44 place-items-center border-t border-border text-sm text-muted-foreground">Loading transaction history…</div>
        ) : transactions.length === 0 ? (
          <div className="grid min-h-44 place-items-center border-t border-border px-5 text-center">
            <p className="text-sm text-muted-foreground">{totalCount ? 'No transactions match these filters.' : 'No transaction records are available yet.'}</p>
          </div>
        ) : (
          <div className="page-scrollbar overflow-x-auto">
            <Table className="mobile-table">
              <TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <TableRow><TableHead className="px-4">Order number</TableHead><TableHead className="px-4">Date &amp; time</TableHead><TableHead className="px-4">Cashier</TableHead><TableHead className="px-4">Order type</TableHead><TableHead className="px-4">Total</TableHead><TableHead className="px-4">Transaction / refund status</TableHead><TableHead className="px-4 text-right">Details</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((transaction) => (
                  <TableRow key={transaction.id}>
                    <TableCell className="px-4 font-semibold">{transaction.number}</TableCell>
                    <TableCell className="px-4">{transaction.completedAt ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(transaction.completedAt)) : '—'}</TableCell>
                    <TableCell className="px-4">{transaction.cashier}</TableCell>
                    <TableCell className="px-4">{transaction.orderType}</TableCell>
                    <TableCell className="px-4 font-semibold">{formatPesoFromMinorUnits(transaction.total)}</TableCell>
                    <TableCell className="px-4">
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={transaction.transactionStatus === 'completed' ? 'success' : 'destructive'}>{transaction.transactionStatus.replace(/_/g, ' ')}</Badge>
                        {transaction.transactionStatus !== 'voided' && (
                          <Badge variant={transaction.status === 'completed' ? 'secondary' : 'warning'}>
                            {transaction.status === 'completed'
                              ? 'Not refunded'
                              : transaction.status === 'refunded'
                                ? 'Fully refunded'
                                : transaction.status.replace(/_/g, ' ')}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 text-right">                    <Link to={`/transactions/${transaction.id}${searchParams.size ? `?${searchParams.toString()}` : ''}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">View <ArrowRight size={13} /></Link></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {!loading && pageCount > 1 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <span className="text-xs text-muted-foreground">Page {page + 1} of {pageCount}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => updateSearchParams({ page: page - 1 })}><ArrowLeft /> Previous</Button>
              <Button variant="outline" size="sm" disabled={page + 1 >= pageCount} onClick={() => updateSearchParams({ page: page + 1 })}>Next <ArrowRight /></Button>
            </div>
          </div>
        )}
      </Card>
    </>
  )
}
