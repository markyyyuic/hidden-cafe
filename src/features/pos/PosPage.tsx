import { Image, Minus, Plus, Search, ShoppingBag, Trash2 } from 'lucide-react'
import { useMemo, type ChangeEvent } from 'react'
import FormField from '@/components/shared/FormField'
import PageHeading from '@/components/shared/PageHeading'
import { useAuth } from '@/features/auth/useAuth'
import { useProductCatalog } from '@/features/products/useProductCatalog'
import { useOfflineOrders } from '@/features/pos/useOfflineOrders'
import { usePosSession } from '@/features/pos/PosSessionContext'
import { PRODUCT_CATEGORIES, type Product, type ProductVariant } from '@/types/coffee-shop'
import { createOfflineTransactionIdentity, formatOrderNumber } from '@/utils/transaction-identity'
import { formatPesoFromMinorUnits, parsePesoToMinorUnits } from '@/utils/currency'
import { Badge, Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useToast } from '@/components/ui'

function ProductImage({ product }: { product: Product }) {
  if (product.imageUrl) return <img src={product.imageUrl} alt="" loading="lazy" decoding="async" className={`h-full w-full ${product.imageFit === 'cover' ? 'object-cover' : 'object-contain'}`} />
  return <Image size={32} strokeWidth={1.5} aria-label="Product image unavailable" />
}

export default function PosPage() {
  const { products, loading: productsLoading, error: productsError } = useProductCatalog()
  const { localOrders, syncing, error: syncError, checkout, retry } = useOfflineOrders()
  const { success: toastSuccess, error: toastError, info: toastInfo } = useToast()
  const { user } = useAuth()
  const {
    activeCategory,
    search,
    cart,
    customizing,
    selectedOptions,
    cashReceived,
    orderType,
    saving,
    checkoutError,
    completedOrder,
    setActiveCategory,
    setSearch,
    setCart,
    setCustomizing,
    setSelectedOptions,
    setCashReceived,
    setOrderType,
    setSaving,
    setCheckoutError,
    setCompletedOrder,
  } = usePosSession()

  const visibleProducts = useMemo(() => products.filter((product) => {
    const matchesCategory = activeCategory === 'All Products' || product.category === activeCategory
    const matchesSearch = `${product.name} ${product.category}`.toLowerCase().includes(search.toLowerCase())
    return matchesCategory && matchesSearch && product.status === 'active' && product.available && product.variants.length > 0
  }), [activeCategory, products, search])

  const selectedVariant = customizing?.variants.find((variant) =>
    customizing.optionGroups.every((group) => selectedOptions[group.name] && variant.options[group.name] === selectedOptions[group.name]),
  )

  const itemCount = cart.reduce((total, line) => total + line.quantity, 0)
  const subtotalMinorUnits = cart.reduce((total, line) => total + line.variant.priceMinorUnits * line.quantity, 0)
  const cashReceivedMinorUnits = parsePesoToMinorUnits(cashReceived)
  const changeMinorUnits = cashReceivedMinorUnits !== null && cashReceivedMinorUnits >= subtotalMinorUnits
    ? cashReceivedMinorUnits - subtotalMinorUnits
    : null
  const pendingOrders = localOrders.filter((order) => order.status !== 'synced')

  function addToCart(product: Product, variant: ProductVariant) {
    const key = `${product.id}:${variant.id}`
    setCart((current) => {
      const existing = current.find((line) => line.key === key)
      if (existing) return current.map((line) => line.key === key ? { ...line, quantity: line.quantity + 1 } : line)
      return [...current, { key, product, variant, quantity: 1 }]
    })
    setCustomizing(null)
    setSelectedOptions({})
  }

  function handleProductSelect(product: Product) {
    if (product.optionGroups.length > 0) {
      setCustomizing(product)
      setSelectedOptions({})
      return
    }
    const variant = product.variants[0]
    if (variant) addToCart(product, variant)
  }

  function updateQuantity(key: string, value: string) {
    const parsed = Number.parseInt(value, 10)
    if (!Number.isFinite(parsed)) return
    setCart((current) => current.map((line) => line.key === key
      ? { ...line, quantity: Math.max(1, parsed) }
      : line))
  }

  function handleCashChange(event: ChangeEvent<HTMLInputElement>) {
    const value = event.currentTarget.value
    if (value === '' || /^\d*\.?\d{0,2}$/.test(value)) setCashReceived(value)
  }

  async function completeSale() {
    setCheckoutError('')
    if (cart.length === 0 || cashReceivedMinorUnits === null || cashReceivedMinorUnits < subtotalMinorUnits) {
      setCheckoutError('Add products and enter enough cash to cover the order total.')
      return
    }
    if (cart.some(({ variant }) => !variant.priceVersionId)) {
      setCheckoutError('A current server price is missing for one or more items. Refresh the menu before checkout.')
      return
    }

    setSaving(true)
    try {
      const identity = createOfflineTransactionIdentity()
      const savedOrder = await checkout({
        id: identity.id,
        orderType,
        createdAt: new Date().toISOString(),
        amountTenderedMinorUnits: cashReceivedMinorUnits,
        totalMinorUnits: subtotalMinorUnits,
        lines: cart.map(({ product, variant, quantity }) => ({
          product_id: product.id,
          variant_id: variant.id,
          price_version_id: variant.priceVersionId,
          quantity,
          unit_price_minor_units: variant.priceMinorUnits,
          product_name_snapshot: product.name,
          product_description_snapshot: product.description,
          category_snapshot: product.category,
          selected_options_snapshot: variant.options,
        })),
      })
      setCompletedOrder(savedOrder)
      if (savedOrder.status === 'synced') {
        toastSuccess('Sale recorded', 'The order was confirmed by the server.')
      } else if (savedOrder.status === 'failed') {
        toastError('Order needs attention', savedOrder.errorMessage ?? 'The order could not be synchronized.')
      } else {
        toastInfo('Sale saved offline', 'It will synchronize when the connection is available.')
      }
      setCart([])
      setCashReceived('')
    } catch (saveError: unknown) {
      toastError('Sale could not be saved', saveError instanceof Error ? saveError.message : 'Unable to save the order.')
    } finally {
      setSaving(false)
    }
  }

  async function retryOrder(orderId: string) {
    try {
      const order = await retry(orderId)
      if (order.status === 'synced') {
        toastSuccess('Order synchronized', order.orderNumberSeq ? formatOrderNumber(order.orderNumberSeq) : 'The order is now on the server.')
      } else if (order.status === 'failed') {
        toastError('Order still needs attention', order.errorMessage ?? 'The server did not accept the order.')
      } else {
        toastInfo('Order remains queued', 'It will retry when a connection is available.')
      }
    } catch (retryError: unknown) {
      toastError('Could not retry synchronization', retryError instanceof Error ? retryError.message : 'Unable to retry synchronization.')
    }
  }

  const ownPendingOrders = pendingOrders.filter((order) => order.userId === user?.id)

  return (
    <>
      <PageHeading title="Point of Sale" description="Hidden Cafe · Alfresco by the Road. Cash orders are saved securely and can queue offline." />
      {productsError && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{productsError}</p>}
      {syncError && <p role="status" className="mb-4 rounded-lg border border-amber-700/20 bg-amber-700/5 p-3 text-sm text-amber-900">{syncError}</p>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section>
          <div className="mb-4 grid gap-3">
            <label className="relative min-w-0">
              <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search products..." aria-label="Search products" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
            </label>
            <div className="page-scrollbar flex gap-2 overflow-x-auto pb-1">
              {['All Products', ...PRODUCT_CATEGORIES].map((category) => (
                <Button type="button" key={category} onClick={() => setActiveCategory(category)} className="shrink-0" variant={activeCategory === category ? 'default' : 'outline'} size="sm">
                  {category}
                </Button>
              ))}
            </div>
          </div>
          {productsLoading ? (
            <Card role="status" className="grid min-h-56 place-items-center p-6 text-sm text-muted-foreground">Loading saved menu…</Card>
          ) : visibleProducts.length === 0 ? (
            <Card className="grid min-h-56 place-items-center p-6 text-center">
              <div>
                <ShoppingBag size={28} className="mx-auto text-muted-foreground" />
                <p className="mt-3 text-sm font-medium">{products.length ? 'No matching available products' : 'Your menu is empty'}</p>
                <p className="mt-1 text-xs text-muted-foreground">Only active, available products with saved prices appear here.</p>
              </div>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {visibleProducts.map((product) => {
                const minPrice = Math.min(...product.variants.map((variant) => variant.priceMinorUnits))
                const maxPrice = Math.max(...product.variants.map((variant) => variant.priceMinorUnits))
                return (
                  <Card key={product.id} className="group overflow-hidden py-0 transition-shadow hover:shadow-md">
                    <button type="button" className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => handleProductSelect(product)} aria-label={product.optionGroups.length ? `Choose options for ${product.name}` : `Add ${product.name}`}>
                      <div className="grid aspect-[4/3] place-items-center overflow-hidden bg-muted/50 text-primary [&_img]:transition-transform [&_img]:duration-300 group-hover:[&_img]:scale-[1.03]"><ProductImage product={product} /></div>
                      <div className="p-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="line-clamp-1 min-w-0 font-semibold text-foreground">{product.name}</p>
                          <Badge className="shrink-0" variant="secondary">{product.category}</Badge>
                        </div>
                        {product.description && <p className="mt-1 line-clamp-2 text-xs leading-4 text-muted-foreground">{product.description}</p>}
                        {product.optionGroups.length > 0 && (
                          <div className="mt-1.5 grid gap-0.5 text-xs text-muted-foreground">
                            {product.optionGroups.map((group) => (
                              <p key={group.name} className="truncate"><span className="font-medium text-foreground">{group.name}:</span> {group.values.join(', ')}</p>
                            ))}
                          </div>
                        )}
                        <p className="mt-2 border-t border-border pt-2 text-sm font-bold text-primary">
                          {minPrice === maxPrice
                            ? formatPesoFromMinorUnits(minPrice)
                            : `${formatPesoFromMinorUnits(minPrice)}–${formatPesoFromMinorUnits(maxPrice)}`}
                        </p>
                      </div>
                    </button>
                  </Card>
                )
              })}
            </div>
          )}
        </section>

        <Card className="xl:sticky xl:top-[92px]">
          <div className="flex items-center justify-between border-b border-border p-5">
            <div><h2 className="font-semibold text-foreground">Current order</h2><p className="mt-1 text-xs text-muted-foreground">{itemCount} {itemCount === 1 ? 'item' : 'items'}</p></div>
            <span className="grid size-9 place-items-center rounded-lg bg-secondary text-primary"><ShoppingBag size={18} /></span>
          </div>
          <div className="grid gap-4 p-5">
            <FormField label="Order type">{(id) => (
              <Select value={orderType} onValueChange={(value) => { if (value === 'dine_in' || value === 'takeout') setOrderType(value) }}>
                <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="dine_in">Dine-in</SelectItem><SelectItem value="takeout">Takeout</SelectItem></SelectContent>
              </Select>
            )}</FormField>
            {cart.length === 0 ? (
              <div className="grid min-h-36 place-items-center rounded-lg border border-dashed border-border bg-muted/20 px-4 text-center">
                <div><ShoppingBag size={25} className="mx-auto text-muted-foreground" /><p className="mt-2 text-sm font-medium">Your order is empty</p><p className="mt-1 text-xs text-muted-foreground">Choose a product to add it here.</p></div>
              </div>
            ) : (
              <div className="max-h-[36vh] space-y-3 overflow-y-auto pr-1">
                {cart.map((line) => (
                  <div key={line.key} className="rounded-lg border border-border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><p className="truncate text-sm font-semibold">{line.product.name}</p>{Object.values(line.variant.options).length > 0 && <p className="mt-1 text-xs text-muted-foreground">{Object.values(line.variant.options).join(' · ')}</p>}</div>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${line.product.name}`} onClick={() => setCart((current) => current.filter((item) => item.key !== line.key))}><Trash2 /></Button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="icon-lg" className="size-11" aria-label={`Decrease ${line.product.name} quantity`} disabled={line.quantity <= 1} onClick={() => updateQuantity(line.key, String(line.quantity - 1))}><Minus /></Button>
                        <Input aria-label={`${line.product.name} quantity`} className="h-11 w-14 px-1 text-center" type="number" min={1} step={1} value={line.quantity} onChange={(event) => updateQuantity(line.key, event.currentTarget.value)} />
                        <Button type="button" variant="outline" size="icon-lg" className="size-11" aria-label={`Increase ${line.product.name} quantity`} onClick={() => updateQuantity(line.key, String(line.quantity + 1))}><Plus /></Button>
                      </div>
                      <span className="text-sm font-semibold">{formatPesoFromMinorUnits(line.variant.priceMinorUnits * line.quantity)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="grid gap-2 border-t border-border pt-4 text-sm">
              <div className="flex items-center justify-between"><span className="font-medium text-muted-foreground">Subtotal</span><span className="font-semibold">{formatPesoFromMinorUnits(subtotalMinorUnits)}</span></div>
              <div className="flex items-center justify-between"><span className="font-semibold">Total</span><span className="text-base font-bold">{formatPesoFromMinorUnits(subtotalMinorUnits)}</span></div>
            </div>
            <FormField label="Cash received (PHP)" hint="Cash payments only.">
              {(id) => <Input id={id} inputMode="decimal" value={cashReceived} onChange={handleCashChange} placeholder="Enter cash amount" />}
            </FormField>
            <div className="flex items-center justify-between text-sm"><span className="text-muted-foreground">Change</span><span className="font-semibold">{changeMinorUnits === null ? '—' : formatPesoFromMinorUnits(changeMinorUnits)}</span></div>
            {checkoutError && <p role="alert" className="text-sm text-destructive">{checkoutError}</p>}
            <Button className="w-full" disabled={saving || syncing || cart.length === 0 || cashReceivedMinorUnits === null || cashReceivedMinorUnits < subtotalMinorUnits} onClick={() => { void completeSale() }}>
              {saving ? 'Saving order…' : syncing ? 'Synchronizing…' : 'Complete cash sale'}
            </Button>
            <p className="text-center text-[11px] text-muted-foreground">Orders sync by stable UUID. Ingredient stock is not deducted until recipes are configured.</p>
          </div>
          {pendingOrders.length > 0 && (
            <div className="border-t border-border p-5">
              <h3 className="text-sm font-semibold">Saved order sync</h3>
              <p className="mt-1 text-xs text-muted-foreground">{ownPendingOrders.length} order(s) need synchronization.</p>
              {ownPendingOrders.slice(0, 3).map((order) => (
                <div key={order.id} className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-muted/50 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{order.id}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{order.status === 'failed' ? 'Needs attention' : 'Waiting to sync'}</p>
                  </div>
                  {order.status === 'failed' && <Button size="sm" variant="outline" onClick={() => { void retryOrder(order.id) }}>Retry</Button>}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Dialog open={customizing !== null} onOpenChange={(open) => { if (!open) setCustomizing(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Customize {customizing?.name}</DialogTitle><DialogDescription>Choose each configured option before adding the item.</DialogDescription></DialogHeader>
          <div className="grid gap-4">
            {customizing?.optionGroups.map((group) => (
              <FormField key={group.name} label={group.name}>{(id) => (
                <Select value={selectedOptions[group.name] ?? ''} onValueChange={(value) => setSelectedOptions((current) => ({ ...current, [group.name]: value }))}>
                  <SelectTrigger id={id} className="w-full"><SelectValue placeholder={`Select ${group.name.toLowerCase()}`} /></SelectTrigger>
                  <SelectContent>{group.values.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent>
                </Select>
              )}</FormField>
            ))}
            <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-sm"><span className="text-muted-foreground">Price</span><span className="font-semibold">{selectedVariant ? formatPesoFromMinorUnits(selectedVariant.priceMinorUnits) : 'Select options'}</span></div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCustomizing(null)}>Cancel</Button>
            <Button type="button" disabled={!selectedVariant || !customizing} onClick={() => { if (customizing && selectedVariant) addToCart(customizing, selectedVariant) }}>Add to order</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={completedOrder !== null} onOpenChange={(open) => { if (!open) setCompletedOrder(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{completedOrder?.status === 'synced' ? 'Sale recorded' : completedOrder?.status === 'failed' ? 'Order needs attention' : 'Order saved for synchronization'}</DialogTitle>
            <DialogDescription>Hidden Cafe · Alfresco by the Road</DialogDescription>
          </DialogHeader>
          {completedOrder && (
            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
                <div><p className="text-xs text-muted-foreground">Order number</p><p className="font-semibold">{completedOrder.orderNumberSeq ? formatOrderNumber(completedOrder.orderNumberSeq) : 'Assigned after sync'}</p></div>
                <Badge variant={completedOrder.status === 'synced' ? 'success' : completedOrder.status === 'failed' ? 'destructive' : 'warning'}>{completedOrder.status}</Badge>
              </div>
              {completedOrder.lines.map((line) => (
                <div key={`${line.product_id}-${line.variant_id}`} className="flex justify-between gap-3 text-sm">
                  <span>{line.quantity} × {line.product_name_snapshot}{Object.values(line.selected_options_snapshot).length ? ` · ${Object.values(line.selected_options_snapshot).join(' / ')}` : ''}</span>
                  <span>{formatPesoFromMinorUnits(line.unit_price_minor_units * line.quantity)}</span>
                </div>
              ))}
              <div className="grid gap-1 border-t border-border pt-3 text-sm">
                <div className="flex justify-between font-semibold"><span>Total</span><span>{formatPesoFromMinorUnits(completedOrder.totalMinorUnits)}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>Cash received</span><span>{formatPesoFromMinorUnits(completedOrder.amountTenderedMinorUnits)}</span></div>
                <div className="flex justify-between text-muted-foreground"><span>Change</span><span>{formatPesoFromMinorUnits(Math.max(0, completedOrder.amountTenderedMinorUnits - completedOrder.totalMinorUnits))}</span></div>
              </div>
              {completedOrder.errorMessage && <p role="alert" className="text-sm text-destructive">{completedOrder.errorMessage}</p>}
              <p className="text-xs text-muted-foreground">This order is stored locally with its unique ID. Do not create a replacement while it is pending or being reviewed.</p>
            </div>
          )}
          <DialogFooter><Button type="button" onClick={() => setCompletedOrder(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
