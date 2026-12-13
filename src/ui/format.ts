export const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
export const num = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
export const dec1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const pct = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 0 })

/** Große Beträge kurz: 12,3 Mio. € / 450 T€. */
export function eurShort(v: number): string {
  const sign = v < 0 ? '−' : ''
  const a = Math.abs(v)
  if (a >= 1_000_000) return `${sign}${dec1.format(a / 1_000_000)} Mio. €`
  if (a >= 1000) return `${sign}${num.format(a / 1000)} T€`
  return `${sign}${num.format(a)} €`
}

const DATE = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export function dateLabel(iso: string): string {
  return DATE.format(new Date(`${iso}T00:00:00Z`))
}
