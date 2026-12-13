import type { CostBreakdown } from '../routePnl'

export type InsolvencyMode = 'gameOver' | 'emergencyLoan'

export interface Base {
  iata: string
  openedWeek: number
}

export interface FleetAircraft {
  /** Fortlaufende Nummer aus state.nextAircraftId (kein Zufall, damit Spielstände reproduzierbar bleiben) */
  id: number
  typeId: string
  kind: 'owned' | 'leased'
  acquiredWeek: number
  /** Gezahlter Kaufpreis in € (bei Leasing 0) */
  purchasePrice: number
  /** Hinterlegte Kaution in € (bei Kauf 0) */
  deposit: number
}

export interface RouteAssignment {
  aircraftId: number
  rotationsPerWeek: number
}

export interface Route {
  /** Sortiertes Flughafenpaar, z. B. "FRA-IST"; FRA–IST und IST–FRA sind dieselbe Strecke */
  id: string
  a: string
  b: string
  price: number
  assignments: RouteAssignment[]
}

export interface RouteWeekReport {
  routeId: string
  paxPerWeek: number
  seatsPerWeek: number
  loadFactor: number
  revenue: number
  variableCost: number
  /** Deckungsbeitrag: Erlös minus Kosten, die mit den Flügen anfallen (ohne Flugzeug-Fixkosten) */
  contribution: number
}

export interface WeekCosts extends CostBreakdown {
  bases: number
  interest: number
  emergencyPenalty: number
}

export interface WeekReport {
  week: number
  /** Montag der Woche, ISO-Datum */
  date: string
  month: number
  revenue: number
  costs: WeekCosts
  /** Summe aller Kosten, die in der Woche als Geld abfließen */
  cashCosts: number
  /** Abschreibung der gekauften Flugzeuge: Aufwand in der GuV, aber kein Geldabfluss */
  depreciation: number
  /** GuV-Ergebnis: Erlös − Barkosten − Abschreibung */
  operatingResult: number
  /** Notkredit, der in dieser Woche aufgenommen wurde (Zufluss) */
  emergencyLoan: number
  cashBefore: number
  cashAfter: number
  routes: RouteWeekReport[]
}

export interface HistoryEntry {
  week: number
  operatingResult: number
  cashAfter: number
}

export interface GameState {
  version: 1
  scenario: string
  insolvencyMode: InsolvencyMode
  /** Montag der Woche 0, ISO-Datum */
  startDate: string
  /** Wochen seit dem Start; Woche 0 ist noch nicht geflogen */
  week: number
  cash: number
  creditLimit: number
  /** Notkredite, die noch nicht zurückgezahlt sind */
  debt: number
  nextAircraftId: number
  bases: Base[]
  fleet: FleetAircraft[]
  routes: Route[]
  lastReport: WeekReport | null
  history: HistoryEntry[]
  gameOver: boolean
}

export type Result =
  | { ok: true; state: GameState; message?: string }
  | { ok: false; error: string }
