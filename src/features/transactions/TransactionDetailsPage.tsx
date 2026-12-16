import { ArrowLeft, Printer, ReceiptText, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import FormField from '@/components/shared/FormField'
import PageHeading from '@/components/shared/PageHeading'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, Badge, Button, Card, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, useToast } from '@/components/ui'
import { useAuth } from '@/features/auth/useAuth'
import { getCurrentBranchContext } from '@/lib/branch-context'
import { requireSupabaseClient } from '@/lib/supabase'
import { fetchCachedRequest, invalidateCachedRequests, readCachedRequest } from '@/lib/request-cache'
import type { Json } from '@/types/database.types'
import { formatPesoFromMinorUnits, parsePesoToMinorUnits } from '@/utils/currency'

type RefundMethod = 'cash' | 'gcash' | 'maya' | 'bank_transfer'

const REFUND_METHODS: Array<{ value: RefundMethod; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'gcash', label: 'GCash' },
  { value: 'maya', label: 'Maya' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
]

interface ReceiptData {
  id: string
  orderNumber: string
  status: string
  orderType: string
  cashier: string
  completedAt: string
  total: number
  net: number
  originalPaymentMethod: string
  tendered: number
  change: number
  items: Array<{
    id: string
    name: string
    description: string
    category: string
    options: Record<string, string>
    unitPrice: number
    quantity: number
    refundableQuantity: number
    lineTotal: number
  }>
  refunds: Array<{
    id: string
    amount: number
    method: RefundMethod
    status: string
    reason: string
    remarks: string
    createdAt: string
    externalTransferConfirmedAt: string | null
    externalTransferConfirmedBy: string | null
  }>
  shopName: string
  receiptHeader: string
  receiptFooter: string
}

function parseOptions(value: Json): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Transaction options are invalid.')
  }
  const options: Record<string, string> = {}
  for (const [name, option] of Object.entries(value)) {
    if (typeof option !== 'string') throw new Error('Transaction options contain an invalid value.')
    options[name] = option
  }
  return options
}

function parseRefundMethod(value: string): RefundMethod {
  const method = REFUND_METHODS.find((candidate) => candidate.value === value)
  if (!method) throw new Error(`Unsupported refund method returned by the database: ${value}`)
  return method.value
}

export default function TransactionDetailsPage() {
  const { transactionId } = useParams()
  const location = useLocation()
  const { status, user, profile, modulePermissions } = useAuth()
  const { success: toastSuccess, error: toastError } = useToast()
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refundOpen, setRefundOpen] = useState(false)
  const [confirmRefundOpen, setConfirmRefundOpen] = useState(false)
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('cash')
  const [refundAmount, setRefundAmount] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [refundRemarks, setRefundRemarks] = useState('')
  const [refundItemQuantities, setRefundItemQuantities] = useState<Record<string, string>>({})
  const [externalTransferComplete, setExternalTransferComplete] = useState(false)
  const [refundError, setRefundError] = useState('')
  const [submittingRefund, setSubmittingRefund] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [refreshVersion, setRefreshVersion] = useState(0)
  const refundRequest = useRef<{ fingerprint: string; id: string } | null>(null)

  useEffect(() => {
    if ((status !== 'authenticated' && status !== 'developer') || !transactionId) return
    const orderId = transactionId
    const cacheKey = `transaction-detail:${user?.id}:${orderId}`

    let active = true
    async function loadDetails() {
      setError('')
      const cached = readCachedRequest<ReceiptData>(cacheKey)
      if (cached) setReceipt(cached.data)
      if (cached?.isFresh) {
        setLoading(false)
        return
      }
      setLoading(true)
      try {
        const client = requireSupabaseClient()
        const { branch, settings } = await getCurrentBranchContext()
        const [orderResult, sourceOrderResult, itemResult, paymentResult, refundResult] = await Promise.all([
          client.from('v_transaction_history')
            .select('order_number, order_type, cashier_name_snapshot, completed_at, received_at, total_minor_units, net_sales_minor_units, amount_tendered_minor_units, change_minor_units')
            .eq('order_id', orderId)
            .eq('branch_id', branch.id)
            .maybeSingle(),
          client.from('orders').select('status').eq('id', orderId).eq('branch_id', branch.id).maybeSingle(),
          client.from('order_items')
            .select('id, product_name_snapshot, product_description_snapshot, category_snapshot, selected_options_snapshot, unit_price_minor_units, quantity, line_total_minor_units')
            .eq('order_id', orderId),
          client.from('payments')
            .select('method, amount_tendered_minor_units, change_minor_units')
            .eq('order_id', orderId)
            .maybeSingle(),
          client.from('refunds')
            .select('id, amount_minor_units, method, status, reason, remarks, created_at, external_transfer_confirmed_at, external_transfer_confirmed_by')
            .eq('order_id', orderId)
            .order('created_at', { ascending: false }),
        ])
        const queryError = orderResult.error ?? sourceOrderResult.error ?? itemResult.error ?? paymentResult.error ?? refundResult.error
        if (queryError) throw queryError
        if (!itemResult.data || !refundResult.data) throw new Error('Transaction details returned incomplete data.')
        if (!orderResult.data) {
          if (active) setError('This transaction could not be found in the current branch.')
          return
        }
        if (!sourceOrderResult.data) throw new Error('The original transaction status could not be loaded.')

        const completedRefundIds = refundResult.data.filter((refund) => refund.status === 'completed').map((refund) => refund.id)
        let refundItemRows: Array<{ order_item_id: string; quantity: number }> = []
        if (completedRefundIds.length > 0) {
          const refundItemResult = await client.from('refund_items')
            .select('order_item_id, quantity')
            .in('refund_id', completedRefundIds)
          if (refundItemResult.error) throw refundItemResult.error
          refundItemRows = refundItemResult.data
        }
        const refundedQuantities = new Map<string, number>()
        for (const refundItem of refundItemRows) {
          refundedQuantities.set(refundItem.order_item_id, (refundedQuantities.get(refundItem.order_item_id) ?? 0) + refundItem.quantity)
        }
        const items = itemResult.data.map((item) => ({
          id: item.id,
          name: item.product_name_snapshot,
          description: item.product_description_snapshot,
          category: item.category_snapshot,
          options: parseOptions(item.selected_options_snapshot),
          unitPrice: item.unit_price_minor_units,
          quantity: item.quantity,
          refundableQuantity: Math.max(0, item.quantity - (refundedQuantities.get(item.id) ?? 0)),
          lineTotal: item.line_total_minor_units ?? item.unit_price_minor_units * item.quantity,
        }))
        const refunds = refundResult.data.map((refund) => ({
          id: refund.id,
          amount: refund.amount_minor_units,
          method: parseRefundMethod(refund.method),
          status: refund.status,
          reason: refund.reason,
          remarks: refund.remarks,
          createdAt: refund.created_at,
          externalTransferConfirmedAt: refund.external_transfer_confirmed_at,
          externalTransferConfirmedBy: refund.external_transfer_confirmed_by,
        }))
        const nextReceipt: ReceiptData = {
          id: orderId,
          orderNumber: orderResult.data.order_number ?? 'Order number unavailable',
          status: sourceOrderResult.data.status,
          orderType: orderResult.data.order_type === 'dine_in' ? 'Dine-in' : orderResult.data.order_type === 'takeout' ? 'Takeout' : 'Unknown',
          cashier: orderResult.data.cashier_name_snapshot ?? 'Unknown cashier',
          completedAt: orderResult.data.completed_at ?? orderResult.data.received_at ?? '',
          total: orderResult.data.total_minor_units ?? 0,
          net: orderResult.data.net_sales_minor_units ?? 0,
          originalPaymentMethod: paymentResult.data?.method ?? 'Unknown',
          tendered: paymentResult.data?.amount_tendered_minor_units ?? orderResult.data.amount_tendered_minor_units ?? 0,
          change: paymentResult.data?.change_minor_units ?? orderResult.data.change_minor_units ?? 0,
          items,
          refunds,
          shopName: branch.name,
          receiptHeader: settings?.receipt_header ?? '',
          receiptFooter: settings?.receipt_footer ?? '',
        }
        await fetchCachedRequest(cacheKey, async () => nextReceipt)
        if (active) setReceipt(nextReceipt)
      } catch (loadError: unknown) {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load transaction details.')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadDetails()
    return () => { active = false }
  }, [status, user?.id, transactionId, refreshVersion])

  useEffect(() => {
    const handleOnline = () => setOnline(true)
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const canProcessRefund = status === 'developer'
    || (profile?.role === 'manager' && modulePermissions.includes('transactions'))
  const selectedRefundItems = receipt?.items.flatMap((item) => {
    const rawQuantity = refundItemQuantities[item.id] || '0'
    if (!/^\d+$/.test(rawQuantity)) return []
    const quantity = Number(rawQuantity)
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return []
    return [{
      order_item_id: item.id,
      quantity,
      amount_minor_units: item.unitPrice * quantity,
    }]
  }) ?? []
  const selectedItemsAmount = selectedRefundItems.reduce((total, item) => total + item.amount_minor_units, 0)
  const amountMinorUnits = parsePesoToMinorUnits(refundAmount)
  const refundStatus = !receipt || receipt.status === 'voided'
    ? 'Not applicable'
    : receipt.net >= receipt.total
    ? 'Not Refunded'
    : receipt.net > 0
      ? 'Partially Refunded'
      : 'Fully Refunded'

  function startRefund() {
    if (!online) {
      setRefundError('Refunds require an active connection and are not queued offline.')
      return
    }
    setRefundMethod('cash')
    setRefundAmount('')
    setRefundReason('')
    setRefundRemarks('')
    setRefundItemQuantities({})
    setExternalTransferComplete(false)
    setRefundError('')
    refundRequest.current = null
    setRefundOpen(true)
  }

  function updateRefundItemQuantity(itemId: string, value: string) {
    const nextQuantities = { ...refundItemQuantities, [itemId]: value }
    setRefundItemQuantities(nextQuantities)
    const amount = receipt?.items.reduce((total, item) => {
      const quantity = nextQuantities[item.id] || '0'
      return /^\d+$/.test(quantity) ? total + item.unitPrice * Number(quantity) : total
    }, 0) ?? 0
    if (amount > 0) setRefundAmount((amount / 100).toFixed(2))
    else setRefundAmount('')
  }

  function validateRefund() {
    if (!receipt || !amountMinorUnits || amountMinorUnits <= 0 || amountMinorUnits > receipt.net) {
      return 'Enter a refund amount greater than zero and no more than the remaining refundable balance.'
    }
    if (!refundReason.trim()) return 'Enter a refund reason.'
    if (refundMethod !== 'cash' && !externalTransferComplete) {
      return 'Complete the transfer outside the POS and confirm it before processing this refund.'
    }
    for (const item of receipt.items) {
      const rawQuantity = refundItemQuantities[item.id] || '0'
      if (!/^\d+$/.test(rawQuantity)) return `Enter a whole quantity for ${item.name}.`
      const quantity = Number(rawQuantity)
      if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > item.refundableQuantity) {
        return `Refund quantity for ${item.name} exceeds the remaining purchased quantity.`
      }
    }
    if (selectedRefundItems.length > 0 && selectedItemsAmount !== amountMinorUnits) {
      return 'The refund amount must equal the value of the selected products and quantities.'
    }
    return null
  }

  async function submitRefund() {
    const validationError = validateRefund()
    if (validationError || !receipt || amountMinorUnits === null) {
      setRefundError(validationError ?? 'The refund details are incomplete.')
      return
    }
    const payload = {
      p_order_id: receipt.id,
      p_amount_minor_units: amountMinorUnits,
      p_reason: refundReason.trim(),
      p_items: selectedRefundItems,
      p_method: refundMethod,
      p_remarks: refundRemarks.trim(),
      p_external_transfer_completed: externalTransferComplete,
    }
    const fingerprint = JSON.stringify(payload)
    if (refundRequest.current?.fingerprint !== fingerprint) {
      refundRequest.current = { fingerprint, id: crypto.randomUUID() }
    }

    setSubmittingRefund(true)
    setRefundError('')
    try {
      const { error: saveError } = await requireSupabaseClient().rpc('record_refund', {
        p_refund_id: refundRequest.current.id,
        ...payload,
      })
      if (saveError) throw saveError
      invalidateCachedRequests(`transaction-detail:${user?.id}:${receipt.id}`)
      toastSuccess('Refund recorded', `${formatPesoFromMinorUnits(amountMinorUnits)} was recorded by ${refundMethod.replace('_', ' ')}.`)
      setConfirmRefundOpen(false)
      setRefundOpen(false)
      refundRequest.current = null
      setRefreshVersion((current) => current + 1)
    } catch (saveError: unknown) {
      const message = saveError instanceof Error ? saveError.message : 'Unable to record the refund.'
      setRefundError(message)
      toastError('Refund could not be recorded', message)
    } finally {
      setSubmittingRefund(false)
    }
  }

  return (
    <>
      <PageHeading
        title="Transaction details"
        description="Historical product, option, price, payment, and refund snapshots."
        action={<Button asChild variant="outline"><Link to={`/transactions${location.search}`}><ArrowLeft /> Back to transactions</Link></Button>}
      />
      {error && <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">Loading transaction…</p>
      ) : receipt ? (
        <Card className="mx-auto max-w-3xl p-5 sm:p-8">
          <div className="mb-6 flex items-start justify-between gap-4 print:hidden">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-lg bg-secondary text-primary"><ReceiptText /></span>
              <div><h2 className="font-semibold">{receipt.orderNumber}</h2><p className="text-xs text-muted-foreground">ID: {transactionId}</p></div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={receipt.status === 'completed' ? 'success' : receipt.status === 'voided' ? 'destructive' : 'warning'}>{receipt.status.replace(/_/g, ' ')}</Badge>
              {canProcessRefund && receipt.status !== 'voided' && receipt.net > 0 && (
                <Button type="button" variant="outline" disabled={!online} onClick={startRefund}>
                  <RotateCcw /> Refund
                </Button>
              )}
              <Button type="button" variant="outline" onClick={() => window.print()}><Printer /> Print</Button>
            </div>
          </div>
          <div className="receipt-print mx-auto max-w-sm">
            <header className="border-b border-dashed border-border pb-4 text-center">
              <img src="/hidden-cafe.jpg" alt="Hidden Cafe · Alfresco by the Road" className="mx-auto mb-2 h-20 w-20 object-contain" />
              <h1 className="text-xl font-bold">{receipt.shopName || 'Hidden Cafe'}</h1>
              <p className="mt-1 text-xs text-muted-foreground">Alfresco by the Road</p>
              {receipt.receiptHeader && <p className="mt-2 text-sm">{receipt.receiptHeader}</p>}
            </header>
            <dl className="grid grid-cols-2 gap-y-1 border-b border-dashed border-border py-4 text-xs">
              <dt>Order</dt><dd className="text-right font-semibold">{receipt.orderNumber}</dd>
              <dt>Date &amp; time</dt><dd className="text-right">{receipt.completedAt ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(receipt.completedAt)) : '—'}</dd>
              <dt>Cashier</dt><dd className="text-right">{receipt.cashier}</dd>
              <dt>Order type</dt><dd className="text-right">{receipt.orderType}</dd>
              <dt>Original payment</dt><dd className="text-right capitalize">{receipt.originalPaymentMethod.replace('_', ' ')}</dd>
              <dt>Refund status</dt><dd className="text-right">{refundStatus}</dd>
            </dl>
            <div className="space-y-3 border-b border-dashed border-border py-4">
              {receipt.items.map((item, index) => (
                <div key={`${item.name}-${index}`} className="text-sm">
                  <div className="flex justify-between gap-3"><span>{item.quantity} × {item.name}</span><span>{formatPesoFromMinorUnits(item.lineTotal)}</span></div>
                  {Object.values(item.options).length > 0 && <p className="mt-0.5 text-xs text-muted-foreground">{Object.values(item.options).join(' · ')}</p>}
                  {item.description && <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>}
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{item.category} · {formatPesoFromMinorUnits(item.unitPrice)} each</p>
                </div>
              ))}
            </div>
            <dl className="grid grid-cols-2 gap-y-2 py-4 text-sm">
              <dt>Total</dt><dd className="text-right font-bold">{formatPesoFromMinorUnits(receipt.total)}</dd>
              {receipt.originalPaymentMethod === 'cash' && <>
                <dt>Cash tendered</dt><dd className="text-right">{formatPesoFromMinorUnits(receipt.tendered)}</dd>
                <dt>Change</dt><dd className="text-right">{formatPesoFromMinorUnits(receipt.change)}</dd>
              </>}
              {receipt.refunds.map((refund) => (
                <div key={refund.id} className="col-span-2 grid grid-cols-2 gap-y-1 border-t border-border pt-2">
                  <dt>{refund.method.replace('_', ' ')} refund</dt>
                  <dd className="text-right">−{formatPesoFromMinorUnits(refund.amount)}</dd>
                  <dt className="text-xs text-muted-foreground">Reason</dt>
                  <dd className="text-right text-xs text-muted-foreground">{refund.reason}</dd>
                  <dt className="text-xs text-muted-foreground">Recorded</dt>
                  <dd className="text-right text-xs text-muted-foreground">
                    {refund.status.replace(/_/g, ' ')} · {new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(refund.createdAt))}
                  </dd>
                  {refund.remarks && <>
                    <dt className="text-xs text-muted-foreground">Remarks</dt>
                    <dd className="text-right text-xs text-muted-foreground">{refund.remarks}</dd>
                  </>}
                </div>
              ))}
              <dt className="border-t border-border pt-2 font-semibold">Net sales</dt><dd className="border-t border-border pt-2 text-right font-semibold">{formatPesoFromMinorUnits(receipt.net)}</dd>
            </dl>
            {receipt.receiptFooter && <footer className="border-t border-dashed border-border pt-4 text-center text-xs">{receipt.receiptFooter}</footer>}
            <p className="mt-4 text-center text-xs text-muted-foreground">Thank you for visiting Hidden Cafe.</p>
          </div>
          <Dialog open={refundOpen} onOpenChange={(open) => {
            if (!submittingRefund) {
              setRefundOpen(open)
              if (!open) setConfirmRefundOpen(false)
            }
          }}>
            <DialogContent className="max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Refund {receipt.orderNumber}</DialogTitle>
                <DialogDescription>Remaining refundable amount: {formatPesoFromMinorUnits(receipt.net)}. The original payment will remain unchanged.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3">
                <FormField label="Refund method">{(id) => (
                  <Select value={refundMethod} onValueChange={(value) => {
                    const selectedMethod = REFUND_METHODS.find((method) => method.value === value)
                    if (selectedMethod) setRefundMethod(selectedMethod.value)
                    setExternalTransferComplete(false)
                  }}>
                    <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {REFUND_METHODS.map((method) => <SelectItem key={method.value} value={method.value}>{method.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}</FormField>
                {receipt.items.some((item) => item.refundableQuantity > 0) && (
                  <fieldset className="grid gap-2 rounded-lg border border-border p-3">
                    <legend className="px-1 text-sm font-medium">Products and quantities (optional)</legend>
                    {receipt.items.filter((item) => item.refundableQuantity > 0).map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{item.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatPesoFromMinorUnits(item.unitPrice)} each · {item.refundableQuantity} remaining
                          </p>
                        </div>
                        <Input
                          className="w-20"
                          aria-label={`Quantity to refund for ${item.name}`}
                          type="number"
                          min={0}
                          max={item.refundableQuantity}
                          step={1}
                          value={refundItemQuantities[item.id] ?? '0'}
                          onChange={(event) => updateRefundItemQuantity(item.id, event.currentTarget.value)}
                        />
                      </div>
                    ))}
                  </fieldset>
                )}
                <FormField label="Refund amount (PHP)" hint={selectedRefundItems.length ? 'Calculated from the selected products and quantities.' : undefined}>
                  {(id) => <Input
                    id={id}
                    type="number"
                    min="0.01"
                    max={(receipt.net / 100).toFixed(2)}
                    step="0.01"
                    value={refundAmount}
                    readOnly={selectedRefundItems.length > 0}
                    onChange={(event) => setRefundAmount(event.currentTarget.value)}
                    placeholder="Enter refund amount"
                  />}
                </FormField>
                <FormField label="Refund reason">{(id) => <Input id={id} value={refundReason} onChange={(event) => setRefundReason(event.currentTarget.value)} placeholder="Enter refund reason" />}</FormField>
                <FormField label="Remarks (optional)">{(id) => <Input id={id} value={refundRemarks} onChange={(event) => setRefundRemarks(event.currentTarget.value)} placeholder="Add internal remarks" />}</FormField>
                {refundMethod !== 'cash' && (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-700/20 bg-amber-700/5 p-3 text-sm text-amber-900">
                    <input
                      type="checkbox"
                      className="mt-1 accent-primary"
                      checked={externalTransferComplete}
                      onChange={(event) => setExternalTransferComplete(event.currentTarget.checked)}
                    />
                    <span>Complete the {REFUND_METHODS.find((method) => method.value === refundMethod)?.label} transfer outside the POS first, then confirm it here.</span>
                  </label>
                )}
                {refundError && <p role="alert" className="text-sm text-destructive">{refundError}</p>}
                {!online && <p role="status" className="text-sm text-destructive">Refunds cannot be processed offline.</p>}
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" disabled={submittingRefund} onClick={() => setRefundOpen(false)}>Cancel</Button>
                <Button type="button" disabled={!online || submittingRefund} onClick={() => {
                  const validationError = validateRefund()
                  setRefundError(validationError ?? '')
                  if (!validationError) setConfirmRefundOpen(true)
                }}>Review refund</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <AlertDialog open={confirmRefundOpen} onOpenChange={(open) => {
            if (!submittingRefund) setConfirmRefundOpen(open)
          }}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Confirm refund?</AlertDialogTitle>
                <AlertDialogDescription>
                  Record {amountMinorUnits === null ? '—' : formatPesoFromMinorUnits(amountMinorUnits)} as a {REFUND_METHODS.find((method) => method.value === refundMethod)?.label} refund for {receipt.orderNumber}.
                  {refundMethod === 'cash' ? ' Cash will be recorded as leaving the drawer.' : ' The completed external transfer will be recorded without changing the cash drawer.'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="grid gap-1 text-sm">
                <p><span className="font-medium">Reason:</span> {refundReason}</p>
                {selectedRefundItems.map((item) => {
                  const product = receipt.items.find((candidate) => candidate.id === item.order_item_id)
                  return <p key={item.order_item_id} className="text-muted-foreground">{item.quantity} × {product?.name ?? 'Product'}</p>
                })}
              </div>
              {refundError && <p role="alert" className="text-sm text-destructive">{refundError}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={submittingRefund}>Back</AlertDialogCancel>
                <Button type="button" disabled={submittingRefund} onClick={() => { void submitRefund() }}>
                  {submittingRefund ? 'Recording…' : 'Confirm refund'}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </Card>
      ) : !error ? (
        <Card className="mx-auto grid max-w-2xl justify-items-center gap-3 p-8 text-center">
          <ReceiptText size={30} className="text-muted-foreground" />
          <h2 className="font-semibold">Transaction not found</h2>
          <p className="text-sm text-muted-foreground">No transaction record is available for this ID.</p>
        </Card>
      ) : null}
    </>
  )
}
