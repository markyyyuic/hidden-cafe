export const PRODUCT_CATEGORIES = [
  'Rice Bowls',
  'Coffee',
  'Signature Fusion Drinks',
  'Non-Coffee Refreshments',
  'Snacks & Bites',
  'Desserts',
] as const

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]
export type ProductImageFit = 'contain' | 'cover'

export interface ProductOptionGroup {
  name: string
  values: string[]
}

export interface ProductVariant {
  id: string
  priceVersionId: string
  options: Record<string, string>
  priceMinorUnits: number
}

export interface Product {
  id: string
  name: string
  category: ProductCategory
  description: string
  available: boolean
  status: 'active' | 'archived'
  optionGroups: ProductOptionGroup[]
  variants: ProductVariant[]
  imagePath: string | null
  imageUrl: string | null
  imageFile: File | null
  imageFit: ProductImageFit
}

export type InventoryMovementType = 'Stock In' | 'Stock Out' | 'Correction'

export interface InventoryItem {
  id: string
  name: string
  category: string
  quantity: number
  unit: string
  minimumStock: number
  lastUpdated: string
}

export interface InventoryMovement {
  id: string
  inventoryItemId: string
  itemName: string
  type: InventoryMovementType
  quantityChanged: number
  previousStock: number
  newStock: number
  reason: string
  remarks: string
  createdAt: string
  employeeName: string
}

export interface OfflineTransactionIdentity {
  id: string
  orderNumber: string | null
  syncStatus: 'pending' | 'synced'
}
