const pesoFormatter = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatPeso(amountInPesos: number): string {
  return pesoFormatter.format(amountInPesos)
}

export function formatPesoFromMinorUnits(amountInMinorUnits: number): string {
  return pesoFormatter.format(amountInMinorUnits / 100)
}

export function parsePesoToMinorUnits(value: string): number | null {
  const normalized = value.trim()
  if (!/^\d+(?:\.\d{0,2})?$/.test(normalized)) return null

  const amount = Number(normalized)
  if (!Number.isFinite(amount) || amount > Number.MAX_SAFE_INTEGER / 100) return null

  return Math.round(amount * 100)
}
