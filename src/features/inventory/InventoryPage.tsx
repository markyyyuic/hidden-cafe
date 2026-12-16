import { AlertTriangle, Boxes, CircleDollarSign, PackagePlus, Plus, Search } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import FormField from '@/components/shared/FormField'
import PageHeading from '@/components/shared/PageHeading'
import SectionTitle from '@/components/shared/SectionTitle'
import StatCard from '@/components/shared/StatCard'
import { useInventory } from '@/features/inventory/useInventory'
import type { InventoryItem, InventoryMovementType } from '@/types/coffee-shop'
import { Badge, Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, useToast } from '@/components/ui'

type StockFilter = 'all' | 'available' | 'low' | 'out'

function getStockStatus(item: InventoryItem): 'In stock' | 'Low stock' | 'Out of stock' {
  if (item.quantity <= 0) return 'Out of stock'
  if (item.quantity <= item.minimumStock) return 'Low stock'
  return 'In stock'
}

function formatQuantity(quantity: number) {
  return Number.isInteger(quantity) ? String(quantity) : String(Number(quantity.toFixed(3)))
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function InventoryPage() {
  const { items: inventoryItems, movements, loading, error, createItem, adjustStock } = useInventory()
  const { success: toastSuccess, error: toastError } = useToast()
  const [search, setSearch] = useState('')
  const [stockFilter, setStockFilter] = useState<StockFilter>('all')
  const [addItemOpen, setAddItemOpen] = useState(false)
  const [adjustmentOpen, setAdjustmentOpen] = useState(false)
  const [confirmationOpen, setConfirmationOpen] = useState(false)
  const [selectedItemId, setSelectedItemId] = useState('')
  const [movementType, setMovementType] = useState<InventoryMovementType>('Stock In')
  const [quantityInput, setQuantityInput] = useState('')
  const [reason, setReason] = useState('')
  const [remarks, setRemarks] = useState('')
  const [adjustmentError, setAdjustmentError] = useState('')
  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newUnit, setNewUnit] = useState('')
  const [newQuantity, setNewQuantity] = useState('')
  const [newMinimum, setNewMinimum] = useState('')
  const [newItemError, setNewItemError] = useState('')

  const selectedItem = inventoryItems.find((item) => item.id === selectedItemId)
  const numericAdjustment = quantityInput === '' ? null : Number(quantityInput)
  const resultingStock = selectedItem && numericAdjustment !== null && Number.isFinite(numericAdjustment) && numericAdjustment >= 0
    ? movementType === 'Correction'
      ? numericAdjustment
      : movementType === 'Stock In'
        ? selectedItem.quantity + numericAdjustment
        : selectedItem.quantity - numericAdjustment
    : null
  const adjustmentIsValid = Boolean(
    selectedItem &&
    numericAdjustment !== null &&
    Number.isFinite(numericAdjustment) &&
    numericAdjustment >= 0 &&
    resultingStock !== null &&
    resultingStock >= 0 &&
    reason.trim(),
  )

  const filteredItems = useMemo(() => inventoryItems.filter((item) => {
    const matchesText = `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase())
    const status = getStockStatus(item)
    const matchesFilter = stockFilter === 'all'
      || (stockFilter === 'available' && status === 'In stock')
      || (stockFilter === 'low' && status === 'Low stock')
      || (stockFilter === 'out' && status === 'Out of stock')
    return matchesText && matchesFilter
  }), [inventoryItems, search, stockFilter])

  const lowStockCount = inventoryItems.filter((item) => getStockStatus(item) === 'Low stock').length
  const outOfStockCount = inventoryItems.filter((item) => getStockStatus(item) === 'Out of stock').length
  const availableCount = inventoryItems.filter((item) => item.quantity > 0).length

  function resetAdjustment() {
    setSelectedItemId('')
    setMovementType('Stock In')
    setQuantityInput('')
    setReason('')
    setRemarks('')
    setAdjustmentError('')
  }

  function openAdjustment(itemId?: string) {
    resetAdjustment()
    setSelectedItemId(itemId ?? '')
    setAdjustmentOpen(true)
  }

  async function addInventoryItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setNewItemError('')
    const quantity = Number(newQuantity)
    const minimum = Number(newMinimum)
    if (!newName.trim() || !newCategory.trim() || !newUnit.trim()) {
      setNewItemError('Enter an item name, category, and unit.')
      return
    }
    if (newQuantity === '' || !Number.isFinite(quantity) || quantity < 0 || newMinimum === '' || !Number.isFinite(minimum) || minimum < 0) {
      setNewItemError('Enter valid non-negative opening and minimum stock quantities.')
      return
    }

    const itemName = newName.trim()
    try {
      await createItem({
        id: crypto.randomUUID(),
        name: itemName,
        category: newCategory.trim(),
        quantity,
        unit: newUnit.trim(),
        minimumStock: minimum,
      })
    } catch (createError: unknown) {
      toastError('Inventory item was not added', createError instanceof Error ? createError.message : 'Unable to save the inventory item.')
      return
    }
    setNewName('')
    setNewCategory('')
    setNewUnit('')
    setNewQuantity('')
    setNewMinimum('')
    setAddItemOpen(false)
    toastSuccess('Inventory item added', `${itemName} is now in your stock list.`)
  }

  async function confirmStockAdjustment() {
    if (!selectedItem || resultingStock === null || !adjustmentIsValid) return

    try {
      await adjustStock({
        id: crypto.randomUUID(),
        itemId: selectedItem.id,
        type: movementType,
        quantity: numericAdjustment ?? 0,
        reason: reason.trim(),
        remarks: remarks.trim(),
      })
      toastSuccess('Stock adjustment recorded', `${selectedItem.name}: ${formatQuantity(resultingStock)} ${selectedItem.unit} now in stock.`)
      setConfirmationOpen(false)
      setAdjustmentOpen(false)
      resetAdjustment()
    } catch (adjustError: unknown) {
      toastError('Stock adjustment was not saved', adjustError instanceof Error ? adjustError.message : 'Unable to save the stock adjustment.')
    }
  }

  return (
    <>
      <PageHeading
        title="Inventory"
        description="Monitor live stock levels separately from menu products."
        action={<Button onClick={() => setAddItemOpen(true)}><Plus /> Add inventory item</Button>}
      />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Inventory items" value={String(inventoryItems.length)} detail="Manually managed stock items" icon={Boxes} />
        <StatCard label="Available stock" value={String(availableCount)} detail="Items with quantity above zero" icon={PackagePlus} />
        <StatCard label="Low stock" value={String(lowStockCount)} detail="At or below minimum stock level" icon={AlertTriangle} />
        <StatCard label="Out of stock" value={String(outOfStockCount)} detail="Items with no remaining stock" icon={CircleDollarSign} />
      </div>

      <Card className="mb-5 overflow-hidden">
        <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <SectionTitle title="Inventory list" detail="Stock quantities are managed independently of menu items." />
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="relative w-full sm:w-56">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Search inventory" aria-label="Search inventory" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
            </label>
            <Select value={stockFilter} onValueChange={(value) => setStockFilter(value as StockFilter)}>
              <SelectTrigger className="w-full sm:w-40" aria-label="Filter stock status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem><SelectItem value="available">In stock</SelectItem>
                <SelectItem value="low">Low stock</SelectItem><SelectItem value="out">Out of stock</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {loading ? (
          <div role="status" className="grid min-h-40 place-items-center border-t border-border px-5 text-sm text-muted-foreground">Loading inventory…</div>
        ) : filteredItems.length === 0 ? (
          <div className="grid min-h-40 place-items-center border-t border-border px-5 text-center">
            <div>
              <p className="text-sm font-medium">{inventoryItems.length ? 'No matching stock items' : 'No inventory items yet'}</p>
              <p className="mt-1 text-xs text-muted-foreground">Add ingredients or supplies here; menu products are not inventory records.</p>
            </div>
          </div>
        ) : (
          <div className="page-scrollbar overflow-x-auto">
            <Table className="mobile-table">
              <TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <TableRow><TableHead className="px-4">Item</TableHead><TableHead className="px-4">Category</TableHead><TableHead className="px-4">Current stock</TableHead><TableHead className="px-4">Unit</TableHead><TableHead className="px-4">Minimum</TableHead><TableHead className="px-4">Status</TableHead><TableHead className="px-4">Last updated</TableHead><TableHead className="px-4 text-right">Actions</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map((item) => {
                  const status = getStockStatus(item)
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="px-4 font-medium">{item.name}</TableCell>
                      <TableCell className="px-4">{item.category}</TableCell>
                      <TableCell className="px-4 tabular-nums">{formatQuantity(item.quantity)}</TableCell>
                      <TableCell className="px-4">{item.unit}</TableCell>
                      <TableCell className="px-4 tabular-nums">{formatQuantity(item.minimumStock)}</TableCell>
                      <TableCell className="px-4"><Badge variant={status === 'In stock' ? 'success' : status === 'Low stock' ? 'warning' : 'destructive'}>{status}</Badge></TableCell>
                      <TableCell className="px-4 text-muted-foreground">{formatDateTime(item.lastUpdated)}</TableCell>
                      <TableCell className="px-4 text-right"><Button variant="outline" size="sm" onClick={() => openAdjustment(item.id)}>Adjust stock</Button></TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="p-5"><SectionTitle title="Stock movement history" detail="Latest 100 database-recorded movements." /></div>
        {loading ? (
          <div role="status" className="grid min-h-32 place-items-center border-t border-border px-5 text-sm text-muted-foreground">Loading stock movement history…</div>
        ) : movements.length === 0 ? (
          <div className="grid min-h-32 place-items-center border-t border-border px-5 text-center text-sm text-muted-foreground">Stock adjustments will appear here.</div>
        ) : (
          <div className="page-scrollbar overflow-x-auto">
            <Table className="mobile-table">
              <TableHeader className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <TableRow><TableHead className="px-4">Item</TableHead><TableHead className="px-4">Movement</TableHead><TableHead className="px-4">Changed</TableHead><TableHead className="px-4">Previous</TableHead><TableHead className="px-4">New stock</TableHead><TableHead className="px-4">Reason</TableHead><TableHead className="px-4">Date &amp; time</TableHead><TableHead className="px-4">Employee</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((movement) => {
                  const item = inventoryItems.find((candidate) => candidate.id === movement.inventoryItemId)
                  const unit = item?.unit ?? ''
                  return (
                    <TableRow key={movement.id}>
                      <TableCell className="px-4 font-medium">{movement.itemName}</TableCell>
                      <TableCell className="px-4"><Badge variant={movement.type === 'Stock In' ? 'success' : 'secondary'}>{movement.type}</Badge></TableCell>
                      <TableCell className="px-4 tabular-nums">{movement.quantityChanged > 0 ? '+' : ''}{formatQuantity(movement.quantityChanged)} {unit}</TableCell>
                      <TableCell className="px-4 tabular-nums">{formatQuantity(movement.previousStock)} {unit}</TableCell>
                      <TableCell className="px-4 tabular-nums">{formatQuantity(movement.newStock)} {unit}</TableCell>
                      <TableCell className="px-4">{movement.reason}{movement.remarks ? <span className="block text-xs text-muted-foreground">{movement.remarks}</span> : null}</TableCell>
                      <TableCell className="px-4 text-muted-foreground">{formatDateTime(movement.createdAt)}</TableCell>
                      <TableCell className="px-4">{movement.employeeName}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Dialog open={addItemOpen} onOpenChange={setAddItemOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add inventory item</DialogTitle>
            <DialogDescription>Create a stock item independent from the product menu.</DialogDescription>
          </DialogHeader>
          <form id="add-inventory-item" className="grid gap-3" onSubmit={addInventoryItem}>
            <FormField label="Item name">{(id) => <Input id={id} value={newName} onChange={(event) => setNewName(event.currentTarget.value)} placeholder="e.g. Whole milk" required />}</FormField>
            <FormField label="Category">{(id) => <Input id={id} value={newCategory} onChange={(event) => setNewCategory(event.currentTarget.value)} placeholder="e.g. Dairy" required />}</FormField>
            <FormField label="Unit of measurement">{(id) => <Input id={id} value={newUnit} onChange={(event) => setNewUnit(event.currentTarget.value)} placeholder="e.g. L, kg, pcs" required />}</FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Opening stock">{(id) => <Input id={id} type="number" min="0" step="any" value={newQuantity} onChange={(event) => setNewQuantity(event.currentTarget.value)} required />}</FormField>
              <FormField label="Minimum stock">{(id) => <Input id={id} type="number" min="0" step="any" value={newMinimum} onChange={(event) => setNewMinimum(event.currentTarget.value)} required />}</FormField>
            </div>
            {newItemError && <p role="alert" className="text-sm text-destructive">{newItemError}</p>}
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddItemOpen(false)}>Cancel</Button>
            <Button type="submit" form="add-inventory-item">Add item</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={adjustmentOpen} onOpenChange={(open) => { setAdjustmentOpen(open); if (!open) resetAdjustment() }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adjust stock</DialogTitle>
            <DialogDescription>Review the resulting quantity before confirming the movement.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <FormField label="Inventory item">{(id) => (
              <Select value={selectedItemId} onValueChange={setSelectedItemId}>
                <SelectTrigger id={id} className="w-full"><SelectValue placeholder="Select item" /></SelectTrigger>
                <SelectContent>{inventoryItems.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent>
              </Select>
            )}</FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Current stock">{() => <Input readOnly value={selectedItem ? `${formatQuantity(selectedItem.quantity)} ${selectedItem.unit}` : '—'} />}</FormField>
              <FormField label="Adjustment type">{(id) => (
                <Select value={movementType} onValueChange={(value) => setMovementType(value as InventoryMovementType)}>
                  <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="Stock In">Stock In</SelectItem><SelectItem value="Stock Out">Stock Out</SelectItem><SelectItem value="Correction">Correction</SelectItem></SelectContent>
                </Select>
              )}</FormField>
            </div>
            <FormField label={movementType === 'Correction' ? 'Counted quantity' : 'Quantity to add or deduct'}>
              {(id) => <Input id={id} type="number" min="0" step="any" value={quantityInput} onChange={(event) => setQuantityInput(event.currentTarget.value)} placeholder="Enter quantity" />}
            </FormField>
            <FormField label="Reason">{(id) => <Input id={id} value={reason} onChange={(event) => setReason(event.currentTarget.value)} placeholder="e.g. Delivery, damaged, physical count" />}</FormField>
            <FormField label="Remarks (optional)">{(id) => <Input id={id} value={remarks} onChange={(event) => setRemarks(event.currentTarget.value)} placeholder="Additional notes" />}</FormField>
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              <p className="mb-2 font-semibold">Stock preview</p>
              <div className="flex justify-between text-muted-foreground"><span>Current</span><span>{selectedItem ? `${formatQuantity(selectedItem.quantity)} ${selectedItem.unit}` : '—'}</span></div>
              <div className="mt-1 flex justify-between text-muted-foreground"><span>Adjustment</span><span>{resultingStock !== null && selectedItem ? `${resultingStock - selectedItem.quantity > 0 ? '+' : ''}${formatQuantity(resultingStock - selectedItem.quantity)} ${selectedItem.unit}` : '—'}</span></div>
              <div className="mt-2 flex justify-between border-t border-border pt-2 font-semibold"><span>New stock</span><span>{resultingStock !== null && selectedItem ? `${formatQuantity(resultingStock)} ${selectedItem.unit}` : '—'}</span></div>
            </div>
            {adjustmentError && <p role="alert" className="text-sm text-destructive">{adjustmentError}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setAdjustmentOpen(false); resetAdjustment() }}>Cancel</Button>
            <Button type="button" onClick={() => {
              if (!adjustmentIsValid) {
                setAdjustmentError('Choose an item, enter a valid quantity and reason. Stock cannot become negative.')
                return
              }
              setAdjustmentError('')
              setConfirmationOpen(true)
            }}>Review adjustment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmationOpen} onOpenChange={setConfirmationOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm stock adjustment?</AlertDialogTitle>
            <AlertDialogDescription>
              {selectedItem && resultingStock !== null
                ? `${selectedItem.name}: ${formatQuantity(selectedItem.quantity)} ${selectedItem.unit} → ${formatQuantity(resultingStock)} ${selectedItem.unit}. This records a stock movement.`
                : 'Confirm this stock adjustment.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(event) => { event.preventDefault(); confirmStockAdjustment() }}>Confirm adjustment</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
