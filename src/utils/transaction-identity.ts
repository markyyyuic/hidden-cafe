import type { OfflineTransactionIdentity } from '@/types/coffee-shop'

export function createOfflineTransactionIdentity(): OfflineTransactionIdentity {
  return {
    id: crypto.randomUUID(),
    orderNumber: null,
    syncStatus: 'pending',
  }
}

export function formatOrderNumber(serverSequence: number): string {
  if (!Number.isSafeInteger(serverSequence) || serverSequence < 1) {
    throw new RangeError('The server order sequence must be a positive safe integer.')
  }

  return `Order-${String(serverSequence).padStart(4, '0')}`
}
