import { useEffect, useState, type FormEvent } from 'react'
import { MailPlus, Pencil, ShieldCheck, UserRound, UserRoundX } from 'lucide-react'
import PageHeading from '@/components/shared/PageHeading'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from '@/components/ui'
import { callStaffManagementFunction, type StaffManagementData, type StaffMember } from '@/features/developer/staff-management-api'
import ModulePermissionFields from '@/features/developer/ModulePermissionFields'
import type { AppModule } from '@/types/access-control'

type EmployeeRole = StaffMember['role']
type EmployeeStatus = StaffMember['status']

function isEmployeeRole(value: string): value is EmployeeRole {
  return value === 'manager' || value === 'cashier' || value === 'barista'
}

const roleLabels: Record<EmployeeRole, string> = {
  manager: 'Manager',
  cashier: 'Cashier',
  barista: 'Barista',
}

const moduleLabels: Record<AppModule, string> = {
  dashboard: 'Dashboard',
  pos: 'Point of Sale',
  products: 'Products',
  inventory: 'Inventory',
  transactions: 'Transactions',
  employees: 'Employees',
  reports: 'Reports',
  settings: 'Settings',
}

export default function StaffManagementPage() {
  const { success: toastSuccess, error: toastError } = useToast()
  const [data, setData] = useState<StaffManagementData>({ branches: [], staff: [] })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [error, setError] = useState('')
  const [branchId, setBranchId] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<EmployeeRole>('cashier')
  const [moduleKeys, setModuleKeys] = useState<AppModule[]>([])
  const [newBranchName, setNewBranchName] = useState('')
  const [newBranchAddress, setNewBranchAddress] = useState('')
  const [newBranchPhone, setNewBranchPhone] = useState('')
  const [editing, setEditing] = useState<StaffMember | null>(null)
  const [editName, setEditName] = useState('')
  const [editRole, setEditRole] = useState<EmployeeRole>('cashier')
  const [editModuleKeys, setEditModuleKeys] = useState<AppModule[]>([])
  const [statusTarget, setStatusTarget] = useState<StaffMember | null>(null)

  useEffect(() => {
    let active = true
    async function loadStaff() {
      setLoading(true)
      try {
        const result = await callStaffManagementFunction<StaffManagementData>({ action: 'list-staff' })
        if (!active) return
        setData(result)
        setBranchId((current) => current || result.branches[0]?.id || '')
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load staff accounts.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadStaff()
    return () => { active = false }
  }, [refreshKey])

  function reload() {
    setRefreshKey((current) => current + 1)
  }

  async function handleCreateEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const result = await callStaffManagementFunction<{ message: string }>({
        action: 'create-employee',
        email,
        fullName,
        role: data.branches.length === 0 ? 'manager' : role,
        moduleKeys,
        ...(data.branches.length === 0
          ? {
              branchName: newBranchName,
              address: newBranchAddress,
              contactNumber: newBranchPhone,
            }
          : { branchId }),
      })
      toastSuccess('Invitation sent', result.message)
      setFullName('')
      setEmail('')
      setModuleKeys([])
      setNewBranchName('')
      setNewBranchAddress('')
      setNewBranchPhone('')
      reload()
    } catch (createError: unknown) {
      toastError('Invitation could not be sent', createError instanceof Error ? createError.message : 'Unable to invite this employee.')
    } finally {
      setSaving(false)
    }
  }

  function openEditDialog(employee: StaffMember) {
    setError('')
    setEditing(employee)
    setEditName(employee.full_name)
    setEditRole(employee.role)
    setEditModuleKeys(employee.module_keys)
  }

  async function handleUpdateEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    setError('')
    setSaving(true)
    try {
      await callStaffManagementFunction({
        action: 'update-employee',
        userId: editing.user_id,
        fullName: editName,
        role: editRole,
        moduleKeys: editModuleKeys,
      })
      setEditing(null)
      toastSuccess('Staff access updated', `Access for ${editName.trim()} was saved.`)
      reload()
    } catch (updateError: unknown) {
      toastError('Staff access was not updated', updateError instanceof Error ? updateError.message : 'Unable to update this employee.')
    } finally {
      setSaving(false)
    }
  }

  async function handleStatusChange() {
    if (!statusTarget) return
    const employee = statusTarget
    const nextStatus: EmployeeStatus = employee.status === 'active' ? 'inactive' : 'active'
    setError('')
    setSaving(true)
    try {
      const result = await callStaffManagementFunction<{ message: string }>({
        action: 'set-employee-status',
        userId: employee.user_id,
        status: nextStatus,
      })
      toastSuccess('Account status updated', result.message)
      setStatusTarget(null)
      reload()
    } catch (statusError: unknown) {
      toastError('Account status was not changed', statusError instanceof Error ? statusError.message : 'Unable to change this account status.')
      setStatusTarget(null)
      reload()
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeading
        title="Staff Management"
        description="Invite shop employees and control their roles, account status, and module access."
      />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</p>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.8fr)]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Registered staff</CardTitle>
            <CardDescription>Employee access is enforced by Supabase policies and the account service.</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {loading ? (
              <p role="status" className="px-5 py-8 text-sm text-muted-foreground">Loading staff accounts…</p>
            ) : data.staff.length === 0 ? (
              <div className="mx-5 rounded-xl border border-dashed border-border px-5 py-8 text-center">
                <UserRound className="mx-auto mb-2 size-6 text-muted-foreground" aria-hidden="true" />
                <p className="font-medium">No staff accounts yet</p>
                <p className="mt-1 text-sm text-muted-foreground">Create the first manager account to set up the shop.</p>
              </div>
            ) : (
              <div className="page-scrollbar overflow-x-auto">
                <Table className="min-w-[760px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Employee</TableHead>
                      <TableHead>Branch</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Modules</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="pr-5 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.staff.map((employee) => (
                      <TableRow key={employee.user_id}>
                        <TableCell className="pl-5">
                          <span className="block font-medium">{employee.full_name}</span>
                          <span className="text-xs text-muted-foreground">{employee.email}</span>
                        </TableCell>
                        <TableCell>{data.branches.find((branch) => branch.id === employee.branch_id)?.name ?? 'Unknown branch'}</TableCell>
                        <TableCell><Badge variant="brown">{roleLabels[employee.role]}</Badge></TableCell>
                        <TableCell className="max-w-52 whitespace-normal text-xs text-muted-foreground">
                          {employee.module_keys.length
                            ? employee.module_keys.map((module) => moduleLabels[module]).join(', ')
                            : 'No modules enabled'}
                        </TableCell>
                        <TableCell><Badge variant={employee.status === 'active' ? 'success' : 'secondary'}>{employee.status}</Badge></TableCell>
                        <TableCell className="pr-5 text-right">
                          <div className="flex justify-end gap-1">
                            <Button type="button" variant="ghost" size="sm" onClick={() => openEditDialog(employee)} aria-label={`Edit ${employee.full_name}`}>
                              <Pencil size={14} /> Edit
                            </Button>
                            <Button
                              type="button"
                              variant={employee.status === 'active' ? 'destructive' : 'outline'}
                              size="sm"
                              onClick={() => setStatusTarget(employee)}
                              aria-label={`${employee.status === 'active' ? 'Deactivate' : 'Activate'} ${employee.full_name}`}
                            >
                              {employee.status === 'active' ? <UserRoundX size={14} /> : <ShieldCheck size={14} />}
                              {employee.status === 'active' ? 'Deactivate' : 'Activate'}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><MailPlus size={18} /> Invite employee</CardTitle>
            <CardDescription>
              Supabase sends a secure invitation so the employee can set their own password. Passwords are never displayed here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(event) => { void handleCreateEmployee(event) }} className="space-y-4">
              <label className="block space-y-1.5 text-sm font-medium">
                Full name
                <Input value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" required maxLength={120} />
              </label>
              <label className="block space-y-1.5 text-sm font-medium">
                Login email
                <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
              </label>

              {data.branches.length === 0 ? (
                <div className="space-y-4 rounded-lg border border-border bg-muted/30 p-3">
                  <p className="text-sm font-semibold">Initial shop and manager setup</p>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Shop name
                    <Input value={newBranchName} onChange={(event) => setNewBranchName(event.target.value)} required maxLength={120} />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Shop address <span className="font-normal text-muted-foreground">(optional)</span>
                    <Input value={newBranchAddress} onChange={(event) => setNewBranchAddress(event.target.value)} maxLength={240} />
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Contact number <span className="font-normal text-muted-foreground">(optional)</span>
                    <Input value={newBranchPhone} onChange={(event) => setNewBranchPhone(event.target.value)} maxLength={40} />
                  </label>
                  <p className="text-xs text-muted-foreground">The first invited employee receives the Manager role.</p>
                </div>
              ) : (
                <>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Shop branch
                    <Select value={branchId} onValueChange={(value) => setBranchId(value ?? '')}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Choose a branch" /></SelectTrigger>
                      <SelectContent>
                        {data.branches.map((branch) => <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="block space-y-1.5 text-sm font-medium">
                    Employee role
                    <Select value={role} onValueChange={(value) => { if (value && isEmployeeRole(value)) setRole(value) }}>
                      <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(roleLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </label>
                </>
              )}

              <ModulePermissionFields value={moduleKeys} onChange={setModuleKeys} />
              <Button type="submit" className="w-full" disabled={saving || loading}>
                {saving ? 'Sending invitation…' : 'Send invitation'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open && !saving) setEditing(null) }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit employee access</DialogTitle>
            <DialogDescription>Update the employee profile and allowed modules. Login email is managed by Supabase Auth and is read-only here.</DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
          {editing && (
            <form onSubmit={(event) => { void handleUpdateEmployee(event) }} className="space-y-4">
              <div className="space-y-1.5 text-sm">
                <span className="font-medium">Login email</span>
                <p className="rounded-md bg-muted px-3 py-2 text-muted-foreground">{editing.email}</p>
              </div>
              <label className="block space-y-1.5 text-sm font-medium">
                Full name
                <Input value={editName} onChange={(event) => setEditName(event.target.value)} required maxLength={120} />
              </label>
              <label className="block space-y-1.5 text-sm font-medium">
                Employee role
                <Select value={editRole} onValueChange={(value) => { if (value && isEmployeeRole(value)) setEditRole(value) }}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(roleLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              <ModulePermissionFields value={editModuleKeys} onChange={setEditModuleKeys} />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
                <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={statusTarget !== null} onOpenChange={(open) => { if (!open && !saving) setStatusTarget(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{statusTarget?.status === 'active' ? 'Deactivate this account?' : 'Reactivate this account?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {statusTarget?.status === 'active'
                ? `${statusTarget.full_name} will lose access to the application and will not be able to sign in.`
                : `${statusTarget?.full_name} will be able to sign in again using their existing credentials.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => { event.preventDefault(); void handleStatusChange() }}
              variant={statusTarget?.status === 'active' ? 'destructive' : 'default'}
              disabled={saving}
            >
              {saving ? 'Updating…' : statusTarget?.status === 'active' ? 'Deactivate account' : 'Reactivate account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
