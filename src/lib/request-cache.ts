interface CacheEntry {
  data?: unknown
  hasData: boolean
  expiresAt: number
  pending?: Promise<unknown>
}

export interface CachedRequestValue<T> {
  data: T
  isFresh: boolean
}

const requestCache = new Map<string, CacheEntry>()
const MAX_CACHE_ENTRIES = 100

export function readCachedRequest<T>(key: string): CachedRequestValue<T> | undefined {
  const entry = requestCache.get(key)
  if (!entry?.hasData) return undefined

  return {
    data: entry.data as T,
    isFresh: entry.expiresAt > Date.now(),
  }
}

export function fetchCachedRequest<T>(
  key: string,
  loader: () => Promise<T>,
  staleTimeMs = 15_000,
): Promise<T> {
  const existing = requestCache.get(key)
  if (existing?.pending) return existing.pending as Promise<T>
  if (existing?.hasData && existing.expiresAt > Date.now()) {
    return Promise.resolve(existing.data as T)
  }

  const entry: CacheEntry = {
    data: existing?.data,
    hasData: existing?.hasData ?? false,
    expiresAt: existing?.expiresAt ?? 0,
  }
  const pending = Promise.resolve().then(loader)
  entry.pending = pending
  requestCache.set(key, entry)

  void pending.then(
    (data) => {
      if (requestCache.get(key) !== entry) return
      entry.data = data
      entry.hasData = true
      entry.expiresAt = Date.now() + staleTimeMs
      entry.pending = undefined
      pruneRequestCache()
    },
    () => {
      if (requestCache.get(key) !== entry) return
      entry.pending = undefined
      if (!entry.hasData) requestCache.delete(key)
    },
  )

  return pending
}

export function invalidateCachedRequests(...keyPrefixes: string[]) {
  for (const key of requestCache.keys()) {
    if (keyPrefixes.some((prefix) => key.startsWith(prefix))) requestCache.delete(key)
  }
}

export function clearRequestCache() {
  requestCache.clear()
}

function pruneRequestCache() {
  const now = Date.now()
  for (const [key, entry] of requestCache) {
    if (!entry.pending && (!entry.hasData || entry.expiresAt <= now)) requestCache.delete(key)
  }
  while (requestCache.size > MAX_CACHE_ENTRIES) {
    const oldestAvailable = [...requestCache].find(([, entry]) => !entry.pending)
    if (!oldestAvailable) return
    requestCache.delete(oldestAvailable[0])
  }
}
