import AppLayout from '@/components/layout/AppLayout'
import { InventoryProvider } from '@/features/inventory/InventoryProvider'
import { OfflineOrderSyncProvider } from '@/features/pos/OfflineOrderSyncProvider'
import { PosSessionProvider } from '@/features/pos/PosSessionProvider'
import { ProductCatalogProvider } from '@/features/products/ProductCatalogProvider'

export default function AuthenticatedWorkspace() {
  return (
    <OfflineOrderSyncProvider>
      <ProductCatalogProvider>
        <InventoryProvider>
          <PosSessionProvider>
            <AppLayout />
          </PosSessionProvider>
        </InventoryProvider>
      </ProductCatalogProvider>
    </OfflineOrderSyncProvider>
  )
}
