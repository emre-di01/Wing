const WEEK_MS = 7 * 24 * 3600 * 1000

/** ISO-Datum (Montag) der Woche mit dem gegebenen Index. */
export function weekDate(startDate: string, week: number): string {
  const t = Date.parse(`${startDate}T00:00:00Z`) + week * WEEK_MS
  return new Date(t).toISOString().slice(0, 10)
}

/** Monat 0 (Januar) … 11 der Woche; bestimmt die Saison. */
export function weekMonth(startDate: string, week: number): number {
  return new Date(`${weekDate(startDate, week)}T00:00:00Z`).getUTCMonth()
}
