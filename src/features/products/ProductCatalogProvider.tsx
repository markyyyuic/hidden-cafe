import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Product, ProductCategory, ProductImageFit, ProductOptionGroup, ProductVariant } from '@/types/coffee-shop'
import { PRODUCT_CATEGORIES } from '@/types/coffee-shop'
import type { Json } from '@/types/database.types'
import { requireSupabaseClient } from '@/lib/supabase'
import { useAuth } from '@/features/auth/useAuth'
import { ProductCatalogContext, type ProductCatalogContextValue } from './ProductCatalogContext'

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unable to load the product catalog.'
}

function parseOptions(value: Json): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('A product variant contains invalid option data.')
  }

  const options: Record<string, string> = {}
  for (const [name, option] of Object.entries(value)) {
    if (typeof option !== 'string') throw new Error('A product variant contains an invalid option value.')
    options[name] = option
  }
  return options
}

function parseCategory(value: string): ProductCategory {
  if (!PRODUCT_CATEGORIES.some((category) => category === value)) {
    throw new Error(`Unsupported product category returned by the database: ${value}`)
  }
  return value as ProductCategory
}

export function ProductCatalogProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const userId = user?.id
  const authenticated = status === 'authenticated' || status === 'developer'
  const [snapshot, setSnapshot] = useState<{ userId: string; products: Product[] }>({ userId: '', products: [] })
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<{ userId: string; message: string } | null>(null)
  const error = loadError && loadError.userId === userId ? loadError.message : null
  const hasLoadedRef = useRef(false)
  const currentUserIdRef = useRef(userId)
  const refreshRequestRef = useRef<Promise<void> | null>(null)
  const suppressRealtimeUntilRef = useRef(0)

  const refresh = useCallback(async () => {
    if (!userId) throw new Error('Sign in before loading the product catalog.')
    if (refreshRequestRef.current) return refreshRequestRef.current

    const request = (async () => {
      if (!hasLoadedRef.current) setLoading(true)
      setLoadError(null)
      const client = requireSupabaseClient()
      const [productResult, groupResult, valueResult, variantResult, priceResult] = await Promise.all([
        client.from('products').select('id, name, category, description, is_available, status, image_storage_path, image_fit').order('name'),
        client.from('product_option_groups').select('id, product_id, name').eq('is_active', true).order('position'),
        client.from('product_option_values').select('group_id, value').eq('is_active', true).order('position'),
        client.from('product_variants').select('id, product_id, option_signature').eq('is_active', true),
        client.from('product_variant_prices').select('id, variant_id, price_minor_units').is('valid_until', null),
      ])
      const queryError = productResult.error ?? groupResult.error ?? valueResult.error ?? variantResult.error ?? priceResult.error
      if (queryError) throw queryError
      if (!productResult.data || !groupResult.data || !valueResult.data || !variantResult.data || !priceResult.data) {
        throw new Error('Product catalog queries returned incomplete data.')
      }

      const optionValues = new Map<string, string[]>()
      for (const value of valueResult.data) {
        const values = optionValues.get(value.group_id) ?? []
        values.push(value.value)
        optionValues.set(value.group_id, values)
      }

      const groupsByProduct = new Map<string, ProductOptionGroup[]>()
      for (const group of groupResult.data) {
        const groups = groupsByProduct.get(group.product_id) ?? []
        groups.push({ name: group.name, values: optionValues.get(group.id) ?? [] })
        groupsByProduct.set(group.product_id, groups)
      }

      const currentPrices = new Map(priceResult.data.map((price) => [price.variant_id, price]))
      const variantsByProduct = new Map<string, ProductVariant[]>()
      for (const variant of variantResult.data) {
        const price = currentPrices.get(variant.id)
        if (!price) throw new Error('An active product variant has no current price.')
        const variants = variantsByProduct.get(variant.product_id) ?? []
        variants.push({
          id: variant.id,
          priceVersionId: price.id,
          options: parseOptions(variant.option_signature),
          priceMinorUnits: price.price_minor_units,
        })
        variantsByProduct.set(variant.product_id, variants)
      }

      const imagePaths = [...new Set(productResult.data.flatMap((row) => row.image_storage_path ? [row.image_storage_path] : []))]
      const imageResult = imagePaths.length > 0
        ? await client.storage.from('product-images').createSignedUrls(imagePaths, 3600)
        : { data: [], error: null }
      if (imageResult.error) throw imageResult.error
      const imageUrls = new Map<string, string>()
      for (const image of imageResult.data) {
        if (image.error) throw new Error(image.error)
        if (image.path && image.signedUrl) imageUrls.set(image.path, image.signedUrl)
      }

      const catalog: Product[] = productResult.data.map((row) => {
        if (row.status !== 'active' && row.status !== 'archived') {
          throw new Error(`Unsupported product status returned by the database: ${row.status}`)
        }
        if (row.image_fit !== 'contain' && row.image_fit !== 'cover') {
          throw new Error(`Unsupported product image fit returned by the database: ${row.image_fit}`)
        }

        const imageUrl = row.image_storage_path ? imageUrls.get(row.image_storage_path) ?? null : null
        if (row.image_storage_path && !imageUrl) throw new Error('A product image URL could not be created.')

        return {
          id: row.id,
          name: row.name,
          category: parseCategory(row.category),
          description: row.description,
          available: row.is_available,
          status: row.status,
          optionGroups: groupsByProduct.get(row.id) ?? [],
          variants: variantsByProduct.get(row.id) ?? [],
          imagePath: row.image_storage_path,
          imageUrl,
          imageFile: null,
          imageFit: row.image_fit as ProductImageFit,
        }
      })
      if (currentUserIdRef.current === userId) {
        setSnapshot({ userId, products: catalog })
        hasLoadedRef.current = true
      }
    })()
    refreshRequestRef.current = request
    try {
      await request
    } catch (loadError: unknown) {
      const message = getErrorMessage(loadError)
      if (currentUserIdRef.current === userId) setLoadError({ userId, message })
      throw new Error(message, { cause: loadError })
    } finally {
      if (refreshRequestRef.current === request) {
        refreshRequestRef.current = null
        if (currentUserIdRef.current === userId) setLoading(false)
      }
    }
  }, [userId])

  const saveProduct = useCallback(async (product: Product, imageFile: File | null, removeImage: boolean, isNew: boolean) => {
    const client = requireSupabaseClient()
    let uploadedPath: string | null = null
    let imageStoragePath = product.imagePath
    if (imageFile) {
      const { data: branchId, error: branchError } = await client.rpc('current_employee_branch_id')
      if (branchError) throw branchError
      if (!branchId) throw new Error('The active branch could not be resolved.')

      const extension = imageFile.type === 'image/png' ? 'png' : imageFile.type === 'image/webp' ? 'webp' : 'jpg'
      uploadedPath = `${branchId}/${product.id}/${crypto.randomUUID()}.${extension}`
      const { error: uploadError } = await client.storage
        .from('product-images')
        .upload(uploadedPath, imageFile, { contentType: imageFile.type, upsert: false })
      if (uploadError) throw uploadError
      imageStoragePath = uploadedPath
    } else if (removeImage) {
      imageStoragePath = null
    }

    const payload = {
      id: isNew ? null : product.id,
      name: product.name,
      category: product.category,
      description: product.description,
      is_available: product.available,
      status: product.status,
      image_storage_path: imageStoragePath,
      image_fit: product.imageFit,
      option_groups: product.optionGroups.map((group) => ({
        name: group.name,
        values: group.values,
        is_required: true,
      })),
      variants: product.variants.map((variant) => ({
        options: variant.options,
        price_minor_units: variant.priceMinorUnits,
      })),
    }
    const { error: saveError } = await client.rpc('save_product_catalog_item', { p_product: payload })
    if (saveError) {
      if (uploadedPath) {
        const { error: cleanupError } = await client.storage.from('product-images').remove([uploadedPath])
        if (cleanupError) {
          throw new Error(`Product save failed: ${saveError.message}. Uploaded image cleanup failed: ${cleanupError.message}`)
        }
      }
      throw saveError
    }

    await refresh()
    suppressRealtimeUntilRef.current = Date.now() + 500

    if (product.imagePath && product.imagePath !== imageStoragePath) {
      const { error: cleanupError } = await client.storage.from('product-images').remove([product.imagePath])
      if (cleanupError) throw new Error(`Product was saved, but its previous image could not be removed: ${cleanupError.message}`)
    }
  }, [refresh])

  useEffect(() => {
    currentUserIdRef.current = userId
    hasLoadedRef.current = false
    refreshRequestRef.current = null
  }, [userId])

  useEffect(() => {
    if (!authenticated) return

    let active = true
    let refreshTimer: number | undefined
    const load = async () => {
      try {
        await refresh()
      } catch {
        if (!active) return
      }
    }
    void load()
    const client = requireSupabaseClient()
    const scheduleRefresh = () => {
      if (Date.now() < suppressRealtimeUntilRef.current) return
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      refreshTimer = window.setTimeout(() => {
        refreshTimer = undefined
        if (Date.now() < suppressRealtimeUntilRef.current) return
        void refresh().catch(() => undefined)
      }, 100)
    }
    const channel = client.channel('product-catalog')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_option_groups' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_option_values' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variants' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_variant_prices' }, scheduleRefresh)
      .subscribe()
    return () => {
      active = false
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
      void client.removeChannel(channel)
    }
  }, [authenticated, refresh])

  const value = useMemo<ProductCatalogContextValue>(() => ({
    products: authenticated && snapshot.userId === userId ? snapshot.products : [],
    loading: authenticated
      ? snapshot.userId === userId ? loading : error === null
      : status === 'loading',
    error: authenticated ? error : null,
    refresh,
    saveProduct,
    getProduct: (productId) => snapshot.userId === userId && authenticated
      ? snapshot.products.find((product) => product.id === productId)
      : undefined,
  }), [snapshot, userId, loading, error, refresh, saveProduct, authenticated, status])

  return <ProductCatalogContext.Provider value={value}>{children}</ProductCatalogContext.Provider>
}
