export interface OfflineOrderLine {
  product_id: string
  variant_id: string
  price_version_id: string
  quantity: number
  unit_price_minor_units: number
  product_name_snapshot: string
  product_description_snapshot: string
  category_snapshot: string
  selected_options_snapshot: Record<string, string>
}

export type OfflineOrderStatus = 'pending' | 'synced' | 'failed'

export interface OfflineOrder {
  id: string
  userId: string
  deviceId: string
  orderType: 'dine_in' | 'takeout'
  createdAt: string
  lines: OfflineOrderLine[]
  amountTenderedMinorUnits: number
  totalMinorUnits: number
  status: OfflineOrderStatus
  orderNumberSeq: number | null
  errorMessage: string | null
}

const DATABASE_NAME = 'hidden-cafe-pos'
const STORE_NAME = 'offline-orders'
const DATABASE_VERSION = 1
const DEVICE_ID_KEY = 'hidden-cafe-device-id'

function openDatabase(): Promise<IDBDatabase> {
  if (!('indexedDB' in window)) return Promise.reject(new Error('This browser does not support offline order storage.'))

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Unable to open offline order storage.'))
    request.onblocked = () => reject(new Error('Offline order storage upgrade is blocked by another open tab.'))
  })
}

export async function getDeviceId(): Promise<string> {
  let deviceId: string | null
  try {
    deviceId = window.localStorage.getItem(DEVICE_ID_KEY)
    if (!deviceId) {
      deviceId = crypto.randomUUID()
      window.localStorage.setItem(DEVICE_ID_KEY, deviceId)
    }
  } catch (error: unknown) {
    throw new Error(error instanceof Error ? `Unable to access the device identifier: ${error.message}` : 'Unable to access the device identifier.', { cause: error })
  }
  return deviceId
}

export async function listOfflineOrders(): Promise<OfflineOrder[]> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly')
      const request = transaction.objectStore(STORE_NAME).getAll() as IDBRequest<OfflineOrder[]>
      request.onsuccess = () => resolve(request.result.sort((left, right) => right.createdAt.localeCompare(left.createdAt)))
      request.onerror = () => reject(request.error ?? new Error('Unable to read offline orders.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Offline order read was interrupted.'))
    })
  } finally {
    database.close()
  }
}

export async function saveOfflineOrder(order: OfflineOrder): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite')
      transaction.objectStore(STORE_NAME).put(order)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error ?? new Error('Unable to save the offline order.'))
      transaction.onabort = () => reject(transaction.error ?? new Error('Offline order save was interrupted.'))
    })
  } finally {
    database.close()
  }
}
