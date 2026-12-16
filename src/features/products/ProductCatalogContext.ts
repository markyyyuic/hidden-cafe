import { createContext } from 'react'
import type { Product } from '@/types/coffee-shop'

export interface ProductCatalogContextValue {
  products: Product[]
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  saveProduct: (product: Product, imageFile: File | null, removeImage: boolean, isNew: boolean) => Promise<void>
  getProduct: (productId: string) => Product | undefined
}

export const ProductCatalogContext = createContext<ProductCatalogContextValue | null>(null)
