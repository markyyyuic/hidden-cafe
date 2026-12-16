import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '@/components/ui'
import { AuthProvider } from '@/features/auth/AuthProvider'
import RequireAuth from '@/features/auth/RequireAuth'
import RequireDeveloper from '@/features/auth/RequireDeveloper'
import RequireModuleAccess from '@/features/auth/RequireModuleAccess'

const AuthenticatedWorkspace = lazy(() => import('./components/layout/AuthenticatedWorkspace'))
const CompleteInvitePage = lazy(() => import('./features/auth/CompleteInvitePage'))
const LoginPage = lazy(() => import('./features/auth/LoginPage'))
const StaffManagementPage = lazy(() => import('./features/developer/StaffManagementPage'))
const SystemLogsPage = lazy(() => import('./features/developer/SystemLogsPage'))
const DashboardPage = lazy(() => import('./features/dashboard/DashboardPage'))
const EmployeesPage = lazy(() => import('./features/employees/EmployeesPage'))
const InventoryPage = lazy(() => import('./features/inventory/InventoryPage'))
const PosPage = lazy(() => import('./features/pos/PosPage'))
const ProductFormPage = lazy(() => import('./features/products/ProductFormPage'))
const ProductsPage = lazy(() => import('./features/products/ProductsPage'))
const ReportsPage = lazy(() => import('./features/reports/ReportsPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const TransactionDetailsPage = lazy(() => import('./features/transactions/TransactionDetailsPage'))
const TransactionsPage = lazy(() => import('./features/transactions/TransactionsPage'))

function PageFallback() {
  return <div role="status" className="grid min-h-48 place-items-center text-sm text-muted-foreground">Opening page…</div>
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Suspense fallback={<PageFallback />}><LoginPage /></Suspense>} />
            <Route path="/complete-invite" element={<Suspense fallback={<PageFallback />}><CompleteInvitePage /></Suspense>} />
            <Route element={<RequireAuth />}>
              <Route element={<Suspense fallback={<PageFallback />}><AuthenticatedWorkspace /></Suspense>}>
                <Route element={<RequireModuleAccess moduleKey="dashboard" />}><Route index element={<Suspense fallback={<PageFallback />}><DashboardPage /></Suspense>} /></Route>
                <Route element={<RequireModuleAccess moduleKey="pos" />}><Route path="pos" element={<Suspense fallback={<PageFallback />}><PosPage /></Suspense>} /></Route>
                <Route element={<RequireModuleAccess moduleKey="products" />}>
                  <Route path="products" element={<Suspense fallback={<PageFallback />}><ProductsPage /></Suspense>} />
                  <Route path="products/new" element={<Suspense fallback={<PageFallback />}><ProductFormPage mode="add" /></Suspense>} />
                  <Route path="products/:productId/edit" element={<Suspense fallback={<PageFallback />}><ProductFormPage mode="edit" /></Suspense>} />
                </Route>
                <Route element={<RequireModuleAccess moduleKey="inventory" />}><Route path="inventory" element={<Suspense fallback={<PageFallback />}><InventoryPage /></Suspense>} /></Route>
                <Route element={<RequireModuleAccess moduleKey="transactions" />}>
                  <Route path="transactions" element={<Suspense fallback={<PageFallback />}><TransactionsPage /></Suspense>} />
                  <Route path="transactions/:transactionId" element={<Suspense fallback={<PageFallback />}><TransactionDetailsPage /></Suspense>} />
                </Route>
                <Route element={<RequireModuleAccess moduleKey="employees" />}>
                  <Route path="employees" element={<Suspense fallback={<PageFallback />}><EmployeesPage /></Suspense>} />
                </Route>
                <Route element={<RequireModuleAccess moduleKey="reports" />}><Route path="reports" element={<Suspense fallback={<PageFallback />}><ReportsPage /></Suspense>} /></Route>
                <Route element={<RequireModuleAccess moduleKey="settings" />}><Route path="settings" element={<Suspense fallback={<PageFallback />}><SettingsPage /></Suspense>} /></Route>
                <Route element={<RequireDeveloper />}>
                  <Route path="staff-management" element={<Suspense fallback={<PageFallback />}><StaffManagementPage /></Suspense>} />
                  <Route path="system-logs" element={<Suspense fallback={<PageFallback />}><SystemLogsPage /></Suspense>} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  )
}
