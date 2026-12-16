import { ArrowLeft, ArrowRight, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import PageHeading from '@/components/shared/PageHeading'
import { Badge, Button, Card, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui'
import { useAuth } from '@/features/auth/useAuth'
import { requireSupabaseClient } from '@/lib/supabase'
import type { Database } from '@/types/database.types'

type SystemLog = Pick<Database['public']['Tables']['system_logs']['Row'], 'id' | 'occurred_at' | 'actor_name_snapshot' | 'action' | 'module' | 'resource_type' | 'resource_id' | 'description' | 'details' | 'severity' | 'status'>
const PAGE_SIZE = 25
const actions = [
  'account_created', 'account_updated', 'account_activated', 'account_deactivated',
  'role_changed', 'permission_granted', 'permission_revoked', 'created', 'updated',
  'price_changed', 'stock_adjusted', 'completed', 'voided', 'refunded',
  'settings_updated', 'shop_information_updated', 'login', 'logout',
  'sync_started', 'sync_succeeded', 'sync_failed',
] as const
const modules = ['auth', 'employees', 'products', 'inventory', 'transactions', 'settings', 'sync'] as const

function getDateTime(value: string) {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

function getDateBoundary(value: string, endOfDay = false) {
  if (!value) return null
  const date = new Date(`${value}T00:00:00`)
  if (endOfDay) date.setDate(date.getDate() + 1)
  return date.toISOString()
}

export default function SystemLogsPage() {
  const { status, user } = useAuth()
  const [logs, setLogs] = useState<SystemLog[]>([])
  const [search, setSearch] = useState('')
  const [userFilter, setUserFilter] = useState('')
  const [actionFilter, setActionFilter] = useState('all')
  const [moduleFilter, setModuleFilter] = useState('all')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [page, setPage] = useState(0)
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const [debouncedUserFilter, setDebouncedUserFilter] = useState(userFilter)
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshVersion, setRefreshVersion] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search)
      setDebouncedUserFilter(userFilter)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search, userFilter])

  useEffect(() => {
    if (status !== 'developer') return

    let active = true
    async function loadLogs() {
      setLoading(true)
      setError('')
      try {
        const from = page * PAGE_SIZE
        let query = requireSupabaseClient().from('system_logs')
          .select('id, occurred_at, actor_name_snapshot, action, module, resource_type, resource_id, description, details, severity, status', { count: 'exact' })
          .order('occurred_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, from + PAGE_SIZE - 1)
        if (debouncedSearch.trim()) query = query.ilike('description', `%${debouncedSearch.trim()}%`)
        if (debouncedUserFilter.trim()) query = query.ilike('actor_name_snapshot', `%${debouncedUserFilter.trim()}%`)
        if (actionFilter !== 'all') query = query.eq('action', actionFilter)
        if (moduleFilter !== 'all') query = query.eq('module', moduleFilter)
        const start = getDateBoundary(startDate)
        const end = getDateBoundary(endDate, true)
        if (start) query = query.gte('occurred_at', start)
        if (end) query = query.lt('occurred_at', end)

        const { data, error: queryError, count } = await query
        if (queryError) throw queryError
        if (!active) return
        setLogs(data)
        setTotalCount(count ?? 0)
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load system logs.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadLogs()
    return () => { active = false }
  }, [status, user?.id, debouncedSearch, debouncedUserFilter, actionFilter, moduleFilter, startDate, endDate, page, refreshVersion])

  useEffect(() => {
    if (status !== 'developer') return

    const client = requireSupabaseClient()
    const channel = client.channel('developer-system-logs')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'system_logs' }, () => {
        setRefreshVersion((current) => current + 1)
      })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [status, user?.id])

  const pageCount = Math.ceil(totalCount / PAGE_SIZE)
  function resetPage() {
    setPage(0)
  }

  return (
    <>
      <PageHeading title="System Logs" description="Persistent application and administrative activity. Audit entries cannot be edited or deleted by staff." />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <Card className="overflow-hidden">
        <div className="grid gap-3 border-b border-border p-5 md:grid-cols-2 xl:grid-cols-3">
          <label className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search log description" aria-label="Search log description" value={search} onChange={(event) => { setSearch(event.currentTarget.value); resetPage() }} />
          </label>
          <Input aria-label="Filter by user" placeholder="Filter by user" value={userFilter} onChange={(event) => { setUserFilter(event.currentTarget.value); resetPage() }} />
          <Select value={actionFilter} onValueChange={(value) => { setActionFilter(value); resetPage() }}>
            <SelectTrigger aria-label="Filter by action"><SelectValue placeholder="All actions" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All actions</SelectItem>{actions.map((action) => <SelectItem key={action} value={action}>{action.replace(/_/g, ' ')}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={moduleFilter} onValueChange={(value) => { setModuleFilter(value); resetPage() }}>
            <SelectTrigger aria-label="Filter by module"><SelectValue placeholder="All modules" /></SelectTrigger>
            <SelectContent><SelectItem value="all">All modules</SelectItem>{modules.map((module) => <SelectItem key={module} value={module}>{module}</SelectItem>)}</SelectContent>
          </Select>
          <Input type="date" aria-label="Start date" value={startDate} onChange={(event) => { setStartDate(event.currentTarget.value); resetPage() }} />
          <Input type="date" aria-label="End date" value={endDate} onChange={(event) => { setEndDate(event.currentTarget.value); resetPage() }} />
        </div>
        <div className="flex items-center justify-between px-5 py-3">
          <p className="text-xs text-muted-foreground">{totalCount} matching log entries</p>
        </div>
        {loading ? (
          <div role="status" className="grid min-h-44 place-items-center border-t border-border text-sm text-muted-foreground">Loading system logs…</div>
        ) : logs.length === 0 ? (
          <div className="grid min-h-44 place-items-center border-t border-border px-5 text-center text-sm text-muted-foreground">No system activity matches these filters.</div>
        ) : (
          <div className="page-scrollbar overflow-x-auto">
            <Table className="mobile-table">
              <TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <TableRow><TableHead className="px-4">Date &amp; time</TableHead><TableHead className="px-4">User</TableHead><TableHead className="px-4">Action</TableHead><TableHead className="px-4">Module / resource</TableHead><TableHead className="px-4">Description</TableHead><TableHead className="px-4">Status</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => {
                  const hasDetails = JSON.stringify(log.details) !== '{}'
                  return <TableRow key={log.id}>
                    <TableCell className="whitespace-nowrap px-4 text-xs">{getDateTime(log.occurred_at)}</TableCell>
                    <TableCell className="px-4">{log.actor_name_snapshot}</TableCell>
                    <TableCell className="px-4"><Badge variant="secondary">{log.action.replace(/_/g, ' ')}</Badge></TableCell>
                    <TableCell className="px-4"><span className="capitalize">{log.module}</span><span className="block text-xs text-muted-foreground">{log.resource_type}{log.resource_id ? ` · ${log.resource_id}` : ''}</span></TableCell>
                    <TableCell className="min-w-60 px-4">
                      <p>{log.description}</p>
                      {hasDetails && <details className="mt-1 text-xs text-muted-foreground"><summary className="cursor-pointer">Details</summary><pre className="mt-1 whitespace-pre-wrap break-all">{JSON.stringify(log.details, null, 2)}</pre></details>}
                    </TableCell>
                    <TableCell className="px-4"><Badge variant={log.severity === 'error' ? 'destructive' : log.severity === 'warning' ? 'warning' : 'success'}>{log.status}</Badge></TableCell>
                  </TableRow>
                })}
              </TableBody>
            </Table>
          </div>
        )}
        {!loading && pageCount > 1 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <span className="text-xs text-muted-foreground">Page {page + 1} of {pageCount}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((current) => current - 1)}><ArrowLeft /> Previous</Button>
              <Button variant="outline" size="sm" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => current + 1)}>Next <ArrowRight /></Button>
            </div>
          </div>
        )}
      </Card>
    </>
  )
}
