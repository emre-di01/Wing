import { type GameContext, defaultContext } from './context'
import type { GameState } from './types'

export const SAVE_VERSION = 1

export function serializeGame(state: GameState): string {
  return JSON.stringify(state)
}

type Parsed = { ok: true; state: GameState } | { ok: false; error: string }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Liest einen Spielstand. Ein kaputter oder fremder Spielstand ergibt eine Fehlermeldung und stürzt nie ab:
 * Aufbau, Version und alle Verweise (Flugzeugtypen, Flughäfen, Flugzeug-Nummern) werden geprüft.
 */
export function parseGame(text: string | null, ctx: GameContext = defaultContext): Parsed {
  const bad = (why: string): Parsed => ({ ok: false, error: `Spielstand nicht lesbar (${why}).` })
  if (!text) return bad('leer')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return bad('kein gültiges JSON')
  }
  if (!isObject(raw)) return bad('falscher Aufbau')
  if (raw.version !== SAVE_VERSION) return bad(`Version ${String(raw.version)} wird nicht unterstützt`)
  const s = raw as Record<string, unknown>
  const numbers = ['week', 'cash', 'creditLimit', 'debt', 'nextAircraftId']
  if (numbers.some((k) => !isNum(s[k]))) return bad('Zahlenfelder fehlen')
  if (typeof s.startDate !== 'string' || Number.isNaN(Date.parse(s.startDate))) return bad('Startdatum fehlt')
  if (typeof s.scenario !== 'string' || !ctx.game.start.scenarios[s.scenario]) return bad('Szenario unbekannt')
  if (s.insolvencyMode !== 'gameOver' && s.insolvencyMode !== 'emergencyLoan') return bad('Insolvenzmodus fehlt')
  if (typeof s.gameOver !== 'boolean') return bad('Spielende-Feld fehlt')
  if (!Array.isArray(s.bases) || !Array.isArray(s.fleet) || !Array.isArray(s.routes) || !Array.isArray(s.history)) {
    return bad('Listen fehlen')
  }

  for (const b of s.bases) {
    if (!isObject(b) || typeof b.iata !== 'string' || !ctx.airport(b.iata) || !isNum(b.openedWeek)) return bad('Basis ungültig')
  }
  const ids = new Set<number>()
  for (const a of s.fleet) {
    if (!isObject(a) || !isNum(a.id) || typeof a.typeId !== 'string' || !ctx.aircraftType(a.typeId)) return bad('Flugzeug ungültig')
    if ((a.kind !== 'owned' && a.kind !== 'leased') || !isNum(a.acquiredWeek) || !isNum(a.purchasePrice) || !isNum(a.deposit)) {
      return bad('Flugzeug ungültig')
    }
    if (ids.has(a.id)) return bad('doppelte Flugzeug-Nummer')
    ids.add(a.id)
  }
  for (const r of s.routes) {
    if (!isObject(r) || typeof r.id !== 'string' || typeof r.a !== 'string' || typeof r.b !== 'string' || !isNum(r.price)) {
      return bad('Strecke ungültig')
    }
    if (!ctx.airport(r.a) || !ctx.airport(r.b) || !Array.isArray(r.assignments)) return bad('Strecke ungültig')
    for (const x of r.assignments) {
      if (!isObject(x) || !isNum(x.aircraftId) || !ids.has(x.aircraftId) || !isNum(x.rotationsPerWeek)) {
        return bad('Flugplan ungültig')
      }
    }
  }

  // lastReport und history sind abgeleitete Daten. Sind sie beschädigt, werden sie verworfen statt die Oberfläche zu gefährden.
  const costs = isObject(s.lastReport) ? s.lastReport.costs : undefined
  const reportOk =
    isObject(s.lastReport) &&
    isObject(costs) &&
    Object.values(costs).every(isNum) &&
    ['revenue', 'cashCosts', 'depreciation', 'operatingResult', 'emergencyLoan', 'cashBefore', 'cashAfter', 'week', 'month'].every((k) =>
      isNum((s.lastReport as Record<string, unknown>)[k]),
    ) &&
    typeof (s.lastReport as Record<string, unknown>).date === 'string' &&
    Array.isArray((s.lastReport as Record<string, unknown>).routes) &&
    ((s.lastReport as Record<string, unknown>).routes as unknown[]).every(
      (x) =>
        isObject(x) &&
        typeof x.routeId === 'string' &&
        ['paxPerWeek', 'seatsPerWeek', 'loadFactor', 'revenue', 'variableCost', 'contribution'].every((k) => isNum(x[k])),
    )
  const history = (s.history as unknown[]).filter(
    (h) => isObject(h) && isNum(h.week) && isNum(h.operatingResult) && isNum(h.cashAfter),
  )
  return {
    ok: true,
    state: { ...(raw as unknown as GameState), lastReport: reportOk ? (s.lastReport as GameState['lastReport']) : null, history: history as GameState['history'] },
  }
}
