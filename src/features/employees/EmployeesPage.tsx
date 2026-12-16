import { Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import PageHeading from '@/components/shared/PageHeading'
import SectionTitle from '@/components/shared/SectionTitle'
import { Badge, Card, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui'
import { useAuth } from '@/features/auth/useAuth'
import { getCurrentBranchId } from '@/lib/branch-context'
import { requireSupabaseClient } from '@/lib/supabase'
import type { Database } from '@/types/database.types'

type Employee = Pick<Database['public']['Tables']['employee_profiles']['Row'], 'user_id' | 'full_name' | 'email' | 'role' | 'status'>

export default function EmployeesPage() {
  const { status, user } = useAuth()
  const [employees, setEmployees] = useState<Employee[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'developer') return

    let active = true
    const client = requireSupabaseClient()
    async function loadEmployees() {
      setLoading(true)
      setError('')
      try {
        const branchId = await getCurrentBranchId()
        const { data, error: queryError } = await client
          .from('employee_profiles')
          .select('user_id, full_name, email, role, status')
          .eq('branch_id', branchId)
          .neq('role', 'developer')
          .order('full_name')
        if (queryError) throw queryError
        if (active) setEmployees(data)
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load employee records.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadEmployees()
    const channel = client.channel('employee-directory')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'employee_profiles' }, () => { void loadEmployees() })
      .subscribe()
    return () => {
      active = false
      void client.removeChannel(channel)
    }
  }, [status, user?.id])

  const filteredEmployees = useMemo(() => employees.filter((employee) =>
    `${employee.full_name} ${employee.email} ${employee.role} ${employee.status}`.toLowerCase().includes(search.toLowerCase()),
  ), [employees, search])

  return (
    <>
      <PageHeading title="Employees" description="View employee profiles and their current roles and account status." />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <SectionTitle title="Team members" detail={`${employees.length} employee profiles`} />
          <label className="relative w-full sm:max-w-xs">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search employees" aria-label="Search employees" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
          </label>
        </div>
        {loading ? (
          <div role="status" className="grid min-h-40 place-items-center border-t border-border px-5 text-sm text-muted-foreground">Loading employee records…</div>
        ) : filteredEmployees.length === 0 ? (
          <div className="grid min-h-40 place-items-center border-t border-border px-5 text-center">
            <div>
              <p className="text-sm font-medium">{employees.length ? 'No matching employees' : 'No employee profiles found'}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {employees.length ? 'Try another search.' : 'Employee login accounts are created and managed in Developer Staff Management.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="page-scrollbar overflow-x-auto">
            <Table className="mobile-table">
              <TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <TableRow><TableHead className="px-5 py-3">Employee</TableHead><TableHead className="px-5 py-3">Role</TableHead><TableHead className="px-5 py-3">Status</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {filteredEmployees.map((employee) => {
                  const initials = employee.full_name.split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
                  return (
                    <TableRow key={employee.user_id}>
                      <TableCell className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="grid size-9 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground">{initials}</span>
                          <span><span className="block font-semibold">{employee.full_name}</span><span className="mt-0.5 block text-xs text-muted-foreground">{employee.email}</span></span>
                        </div>
                      </TableCell>
                      <TableCell className="px-5 py-3.5"><Badge variant="brown">{employee.role}</Badge></TableCell>
                      <TableCell className="px-5 py-3.5"><Badge variant={employee.status === 'active' ? 'success' : 'secondary'}>{employee.status}</Badge></TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </>
  )
}
