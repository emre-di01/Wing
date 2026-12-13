import { airportSizeClass } from '../costs'
import { canOperate } from '../aircraft'
import { baseDemand } from '../demand'
import { distanceKm } from '../geo'
import { referenceFare } from '../routePnl'
import { type GameContext, defaultContext } from './context'
import {
  aircraftHoursPerWeek,
  disposalProceeds,
  leaseDeposit,
  maxAircraftHoursPerWeek,
  purchasePrice,
} from './fleet'
import type { GameState, InsolvencyMode, Result } from './types'

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const fail = (error: string): Result => ({ ok: false, error })
const done = (state: GameState, message?: string): Result => ({ ok: true, state, message })

export const MAX_ROTATIONS_PER_WEEK = 56

export function routeId(a: string, b: string): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`
}

export function baseOpeningCost(iata: string, ctx: GameContext): number | undefined {
  const airport = ctx.airport(iata)
  if (!airport) return undefined
  return ctx.game.bases.openingEurByClass[airportSizeClass(airport, ctx.costs) - 1]
}

export function baseMonthlyCost(iata: string, ctx: GameContext): number {
  const airport = ctx.airport(iata)
  return airport ? ctx.game.bases.monthlyEurByClass[airportSizeClass(airport, ctx.costs) - 1] : 0
}

export interface NewGameOptions {
  scenario: string
  baseIata: string
  insolvencyMode?: InsolvencyMode
  /** Nur im Szenario "frei": Startkapital in € */
  cash?: number
}

export function newGame(options: NewGameOptions, ctx: GameContext = defaultContext): Result {
  const scenario = ctx.game.start.scenarios[options.scenario]
  if (!scenario) return fail('Unbekanntes Szenario.')
  const cash = options.scenario === 'frei' ? (options.cash ?? scenario.cash) : scenario.cash
  if (!Number.isFinite(cash) || cash < 1_000_000 || cash > 10_000_000_000) {
    return fail('Das Startkapital muss zwischen 1 Mio. und 10 Mrd. € liegen.')
  }
  const opening = baseOpeningCost(options.baseIata, ctx)
  if (opening === undefined) return fail('Unbekannter Flughafen.')
  if (opening > cash) return fail(`Die Basis kostet ${eur.format(opening)} und übersteigt das Startkapital.`)
  return done({
    version: 1,
    scenario: options.scenario,
    insolvencyMode: options.insolvencyMode ?? 'gameOver',
    startDate: ctx.game.start.date,
    week: 0,
    cash: cash - opening,
    creditLimit: scenario.creditLimit,
    debt: 0,
    nextAircraftId: 1,
    bases: [{ iata: options.baseIata, openedWeek: 0 }],
    fleet: [],
    routes: [],
    lastReport: null,
    history: [],
    gameOver: false,
  })
}

function ensurePlaying(state: GameState): Result | undefined {
  return state.gameOver ? fail('Das Spiel ist beendet.') : undefined
}

export function openBase(state: GameState, iata: string, ctx: GameContext = defaultContext): Result {
  const over = ensurePlaying(state)
  if (over) return over
  const cost = baseOpeningCost(iata, ctx)
  if (cost === undefined) return fail('Unbekannter Flughafen.')
  if (state.bases.some((b) => b.iata === iata)) return fail('Hier gibt es schon eine Basis.')
  if (cost > state.cash) return fail(`Die Basis kostet ${eur.format(cost)}, das Geld reicht nicht.`)
  return done(
    { ...state, cash: state.cash - cost, bases: [...state.bases, { iata, openedWeek: state.week }] },
    `Basis in ${iata} eröffnet (${eur.format(cost)}).`,
  )
}

/** Kauf (kind "owned") oder Leasing (kind "leased") eines neuen Flugzeugs. */
export function acquireAircraft(
  state: GameState,
  typeId: string,
  kind: 'owned' | 'leased',
  ctx: GameContext = defaultContext,
): Result {
  const over = ensurePlaying(state)
  if (over) return over
  const type = ctx.aircraftType(typeId)
  if (!type) return fail('Unbekannter Flugzeugtyp.')
  const upfront = kind === 'owned' ? purchasePrice(type, ctx) : leaseDeposit(type, ctx)
  if (upfront > state.cash) {
    return fail(
      `${kind === 'owned' ? 'Der Kaufpreis' : 'Die Kaution'} beträgt ${eur.format(upfront)}, das Geld reicht nicht.`,
    )
  }
  const aircraft = {
    id: state.nextAircraftId,
    typeId,
    kind,
    acquiredWeek: state.week,
    purchasePrice: kind === 'owned' ? upfront : 0,
    deposit: kind === 'leased' ? upfront : 0,
  }
  return done(
    { ...state, cash: state.cash - upfront, nextAircraftId: state.nextAircraftId + 1, fleet: [...state.fleet, aircraft] },
    kind === 'owned'
      ? `${type.name} gekauft (${eur.format(upfront)}).`
      : `${type.name} geleast (Kaution ${eur.format(upfront)}).`,
  )
}

/** Verkauft ein gekauftes Flugzeug oder gibt ein Leasingflugzeug zurück; entfernt es aus allen Flugplänen. */
export function removeAircraft(state: GameState, aircraftId: number, ctx: GameContext = defaultContext): Result {
  const over = ensurePlaying(state)
  if (over) return over
  const aircraft = state.fleet.find((a) => a.id === aircraftId)
  if (!aircraft) return fail('Flugzeug nicht gefunden.')
  const proceeds = disposalProceeds(aircraft, state.week, ctx)
  const message =
    aircraft.kind === 'owned'
      ? `Flugzeug verkauft (${eur.format(proceeds)}).`
      : proceeds > 0
        ? `Leasingflugzeug zurückgegeben, Kaution ${eur.format(proceeds)} zurück.`
        : `Leasingflugzeug vor Ablauf der Mindestlaufzeit zurückgegeben: Die Kaution (${eur.format(aircraft.deposit)}) verfällt.`
  return done(
    {
      ...state,
      cash: state.cash + proceeds,
      fleet: state.fleet.filter((a) => a.id !== aircraftId),
      routes: state.routes.map((r) => ({ ...r, assignments: r.assignments.filter((x) => x.aircraftId !== aircraftId) })),
    },
    message,
  )
}

/** Eröffnet eine Strecke. Sie muss an einer eigenen Basis beginnen oder enden. */
export function openRoute(state: GameState, a: string, b: string, ctx: GameContext = defaultContext): Result {
  const over = ensurePlaying(state)
  if (over) return over
  const from = ctx.airport(a)
  const to = ctx.airport(b)
  if (!from || !to) return fail('Unbekannter Flughafen.')
  if (a === b) return fail('Start und Ziel müssen verschieden sein.')
  if (!state.bases.some((base) => base.iata === a || base.iata === b)) {
    return fail('Eine Strecke muss an einer eigenen Basis beginnen oder enden.')
  }
  const id = routeId(a, b)
  if (state.routes.some((r) => r.id === id)) return fail('Diese Strecke gibt es schon.')
  const demand = baseDemand(from, to, 0, ctx.demand)
  if (demand.airShare === 0) return fail('Zu kurze Strecke: Hier fliegt niemand (Bahn und Auto sind besser).')
  const [first, second] = a < b ? [a, b] : [b, a]
  const price = Math.round(referenceFare(demand.distanceKm, ctx.costs))
  return done(
    { ...state, routes: [...state.routes, { id, a: first, b: second, price, assignments: [] }] },
    `Strecke ${first}–${second} eröffnet. Ordne ihr jetzt Flugzeuge zu.`,
  )
}

export function closeRoute(state: GameState, id: string): Result {
  const over = ensurePlaying(state)
  if (over) return over
  if (!state.routes.some((r) => r.id === id)) return fail('Strecke nicht gefunden.')
  return done({ ...state, routes: state.routes.filter((r) => r.id !== id) })
}

export function setRoutePrice(state: GameState, id: string, price: number, ctx: GameContext = defaultContext): Result {
  const over = ensurePlaying(state)
  if (over) return over
  const route = state.routes.find((r) => r.id === id)
  if (!route) return fail('Strecke nicht gefunden.')
  const from = ctx.airport(route.a)
  const to = ctx.airport(route.b)
  if (!from || !to || !Number.isFinite(price)) return fail('Ungültiger Preis.')
  const ref = referenceFare(distanceKm(from, to), ctx.costs)
  const [lo, hi] = ctx.costs.pricing.priceFactorRange
  if (price < ref * lo - 0.01 || price > ref * hi + 0.01) {
    return fail(`Der Preis muss zwischen ${eur.format(ref * lo)} und ${eur.format(ref * hi)} liegen.`)
  }
  return done({ ...state, routes: state.routes.map((r) => (r.id === id ? { ...r, price } : r)) })
}

/** Setzt die Umläufe pro Woche, die ein Flugzeug auf einer Strecke fliegt (0 nimmt es von der Strecke). */
export function assignAircraft(
  state: GameState,
  routeIdValue: string,
  aircraftId: number,
  rotationsPerWeek: number,
  ctx: GameContext = defaultContext,
): Result {
  const over = ensurePlaying(state)
  if (over) return over
  const route = state.routes.find((r) => r.id === routeIdValue)
  if (!route) return fail('Strecke nicht gefunden.')
  const aircraft = state.fleet.find((a) => a.id === aircraftId)
  if (!aircraft) return fail('Flugzeug nicht gefunden.')
  if (!Number.isInteger(rotationsPerWeek) || rotationsPerWeek < 0 || rotationsPerWeek > MAX_ROTATIONS_PER_WEEK) {
    return fail(`Die Umläufe pro Woche müssen eine ganze Zahl von 0 bis ${MAX_ROTATIONS_PER_WEEK} sein.`)
  }
  const type = ctx.aircraftType(aircraft.typeId)
  const from = ctx.airport(route.a)
  const to = ctx.airport(route.b)
  if (!type || !from || !to) return fail('Unbekannter Typ oder Flughafen.')
  if (rotationsPerWeek > 0) {
    if (!canOperate(type, from, to, distanceKm(from, to))) {
      return fail(`${type.name} kann diese Strecke nicht fliegen (Reichweite oder Pistenlänge).`)
    }
    const hours = aircraftHoursPerWeek(state, aircraftId, ctx, { routeId: route.id, rotationsPerWeek })
    const max = maxAircraftHoursPerWeek(ctx)
    if (hours > max + 1e-9) {
      return fail(
        `Das Flugzeug wäre ${hours.toFixed(1).replace('.', ',')} Stunden pro Woche gebunden, erlaubt sind ${max.toFixed(0)}.`,
      )
    }
  }
  const others = route.assignments.filter((x) => x.aircraftId !== aircraftId)
  const assignments = rotationsPerWeek > 0 ? [...others, { aircraftId, rotationsPerWeek }] : others
  assignments.sort((x, y) => x.aircraftId - y.aircraftId)
  return done({ ...state, routes: state.routes.map((r) => (r.id === route.id ? { ...r, assignments } : r)) })
}

/** Zahlt Notkredite zurück. */
export function repayDebt(state: GameState, amount: number): Result {
  const over = ensurePlaying(state)
  if (over) return over
  const pay = Math.min(amount, state.debt)
  if (!(pay > 0)) return fail('Es gibt nichts zurückzuzahlen.')
  if (pay > state.cash) return fail('Das Geld reicht nicht.')
  return done({ ...state, cash: state.cash - pay, debt: state.debt - pay }, `${eur.format(pay)} Notkredit zurückgezahlt.`)
}
