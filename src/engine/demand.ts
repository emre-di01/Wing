import { distanceKm } from './geo'
import type { Airport, DemandConfig } from './types'

/** Saisonfaktor S_ij(t): Mittel der Monatsfaktoren beider Flughäfen. month = 0 (Januar) … 11. */
export function seasonFactor(a: Airport, b: Airport, month: number, config: DemandConfig): number {
  const sa = config.seasonProfiles[a.season][month]
  const sb = config.seasonProfiles[b.season][month]
  return (sa + sb) / 2
}

/** Zusatzfaktor für Länderpaare, z. B. Diaspora-Verbindungen (DE–TR). Richtungsunabhängig. */
export function countryPairFactor(a: Airport, b: Airport, config: DemandConfig): number {
  const match = config.countryPairFactors.find(
    ({ countries: [x, y] }) =>
      (x === a.country && y === b.country) || (x === b.country && y === a.country),
  )
  return match?.factor ?? 1
}

/** Luftverkehrs-Anteil nach Distanz: unter zeroBelowKm 0, darüber linear steigend bis 1 bei fullAboveKm. */
export function airShareFactor(distance: number, config: DemandConfig): number {
  const { zeroBelowKm, fullAboveKm } = config.airShare
  if (distance <= zeroBelowKm) return 0
  if (distance >= fullAboveKm) return 1
  return (distance - zeroBelowKm) / (fullAboveKm - zeroBelowKm)
}

/**
 * Luftverkehrs-Anteil eines Flughafenpaars. Liegt mindestens ein Flughafen auf einer Insel und
 * die beiden auf verschiedenen Landmassen, gibt es keine Bahn- oder Auto-Alternative: Anteil 1.
 * Sonst gilt die Distanzregel.
 */
export function pairAirShare(a: Airport, b: Airport, distance: number, config: DemandConfig): number {
  const groupOf = (x: Airport) => Object.entries(config.islands).find(([, codes]) => codes.includes(x.iata))?.[0]
  const ga = groupOf(a)
  const gb = groupOf(b)
  if ((ga || gb) && ga !== gb) return 1
  return airShareFactor(distance, config)
}

export interface DemandResult {
  distanceKm: number
  /** Passagiere pro Tag, beide Richtungen zusammen */
  paxPerDay: number
  seasonFactor: number
  pairFactor: number
  airShare: number
}

/**
 * Basisnachfrage nach dem Gravitationsmodell aus dem Game Design Document:
 *   D_ij = k · (P_i·W_i)^α · (P_j·W_j)^α / d_ij^β · S_ij(t)
 * multipliziert mit Zusatzfaktoren (Länderpaare, Luftverkehrs-Anteil nach Distanz).
 * Der Luftverkehrs-Anteil ist 0 auf Kurzstrecken und für Nachbarflughäfen derselben Stadt,
 * sonst würden diese wegen 1/d^β die größten Märkte der Welt. Ausnahme: Inselstrecken.
 */
export function baseDemand(a: Airport, b: Airport, month: number, config: DemandConfig): DemandResult {
  const d = distanceKm(a, b)
  if (a.iata === b.iata) {
    return { distanceKm: 0, paxPerDay: 0, seasonFactor: 1, pairFactor: 1, airShare: 0 }
  }
  const mass = (x: Airport) => (x.population * x.gdpPerCapita) ** config.alpha
  const s = seasonFactor(a, b, month, config)
  const pair = countryPairFactor(a, b, config)
  const share = pairAirShare(a, b, d, config)
  const paxPerDay = ((config.k * mass(a) * mass(b)) / d ** config.beta) * s * pair * share
  return { distanceKm: d, paxPerDay, seasonFactor: s, pairFactor: pair, airShare: share }
}
