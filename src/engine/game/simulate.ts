import { aircraftFixedCostPerWeek } from '../costs'
import { type RouteWeek, routeWeek } from '../routePnl'
import { baseMonthlyCost } from './actions'
import { weekDate, weekMonth } from './calendar'
import { type GameContext, defaultContext } from './context'
import { weeklyDepreciation } from './fleet'
import type { GameState, Result, Route, RouteWeekReport, WeekCosts, WeekReport } from './types'

const HISTORY_WEEKS = 104

/** Eine Woche einer Strecke mit ihren aktuellen Flugzeugen und ihrem Preis; null, solange kein Flugzeug zugewiesen ist. */
export function routeWeekFor(state: GameState, route: Route, month: number, ctx: GameContext = defaultContext): RouteWeek | null {
  const origin = ctx.airport(route.a)
  const destination = ctx.airport(route.b)
  const assignments = route.assignments.flatMap((x) => {
    const aircraft = state.fleet.find((a) => a.id === x.aircraftId)
    const type = aircraft && ctx.aircraftType(aircraft.typeId)
    return type ? [{ aircraft: type, rotationsPerWeek: x.rotationsPerWeek }] : []
  })
  if (!origin || !destination || assignments.length === 0) return null
  return routeWeek({ origin, destination, month, price: route.price, assignments }, ctx.demand, ctx.costs)
}

/** Prognose für die nächste Woche: was die Strecke im aktuellen Monat mit den heutigen Einstellungen bringen würde. */
export function forecastRoute(state: GameState, routeId: string, ctx: GameContext = defaultContext): RouteWeek | null {
  const route = state.routes.find((r) => r.id === routeId)
  return route ? routeWeekFor(state, route, weekMonth(state.startDate, state.week), ctx) : null
}

/**
 * Simuliert eine Woche. Reine Funktion: gleicher Zustand und gleiche Regeln ergeben immer dasselbe Ergebnis.
 *
 * Streckenkosten (Flüge) kommen aus routeWeek, die gleiche Rechnung wie im Planer. Flugzeug-Fixkosten
 * (Leasing, Versicherung, Overhead) fallen je Flugzeug genau einmal an, egal auf wie vielen Strecken es fliegt.
 * Basiskosten und Zinsen sind Sache der Airline.
 */
export function simulateWeek(state: GameState, ctx: GameContext = defaultContext): Result {
  if (state.gameOver) return { ok: false, error: 'Das Spiel ist beendet.' }

  const month = weekMonth(state.startDate, state.week)
  const costs: WeekCosts = {
    fuel: 0,
    airportFees: 0,
    atc: 0,
    crew: 0,
    maintenance: 0,
    passengerService: 0,
    lease: 0,
    insuranceOverhead: 0,
    bases: 0,
    interest: 0,
    emergencyPenalty: 0,
  }
  let revenue = 0
  const routes: RouteWeekReport[] = []

  for (const route of state.routes) {
    const week = routeWeekFor(state, route, month, ctx)
    if (!week?.operable) continue
    revenue += week.revenue
    costs.fuel += week.variableCosts.fuel
    costs.airportFees += week.variableCosts.airportFees
    costs.atc += week.variableCosts.atc
    costs.crew += week.variableCosts.crew
    costs.maintenance += week.variableCosts.maintenance
    costs.passengerService += week.variableCosts.passengerService
    routes.push({
      routeId: route.id,
      paxPerWeek: week.paxPerWeek,
      seatsPerWeek: week.seatsPerWeek,
      loadFactor: week.loadFactor,
      revenue: week.revenue,
      variableCost: week.variableCost,
      contribution: week.revenue - week.variableCost,
    })
  }

  let depreciation = 0
  for (const aircraft of state.fleet) {
    const type = ctx.aircraftType(aircraft.typeId)
    if (!type) continue
    const fixed = aircraftFixedCostPerWeek(type, ctx.costs)
    if (aircraft.kind === 'leased') costs.lease += fixed.lease
    costs.insuranceOverhead += fixed.insuranceOverhead
    depreciation += weeklyDepreciation(aircraft, state.week, ctx)
  }

  for (const base of state.bases) {
    costs.bases += baseMonthlyCost(base.iata, ctx) / ctx.game.finance.weeksPerMonth
  }

  const borrowed = state.debt + Math.max(0, -state.cash)
  costs.interest = (borrowed * ctx.game.finance.creditInterestPerYear) / 52

  const baseCashCosts = sumCosts(costs)
  let cashAfter = state.cash + revenue - baseCashCosts
  let emergencyLoan = 0
  let gameOver = false
  let debt = state.debt

  if (cashAfter < -state.creditLimit) {
    if (state.insolvencyMode === 'gameOver') {
      gameOver = true
    } else {
      // Notkredit L, der den Fehlbetrag deckt und dessen Strafe (L × Strafsatz) gleich mit bezahlt
      const p = ctx.game.finance.emergencyLoanPenaltyFraction
      const shortfall = -state.creditLimit - cashAfter
      emergencyLoan = shortfall / (1 - p)
      costs.emergencyPenalty = emergencyLoan * p
      cashAfter = cashAfter + emergencyLoan - costs.emergencyPenalty
      debt += emergencyLoan
    }
  }

  const cashCosts = sumCosts(costs)
  const operatingResult = revenue - cashCosts - depreciation
  const report: WeekReport = {
    week: state.week,
    date: weekDate(state.startDate, state.week),
    month,
    revenue,
    costs,
    cashCosts,
    depreciation,
    operatingResult,
    emergencyLoan,
    cashBefore: state.cash,
    cashAfter,
    routes,
  }

  return {
    ok: true,
    state: {
      ...state,
      week: state.week + 1,
      cash: cashAfter,
      debt,
      gameOver,
      lastReport: report,
      history: [...state.history, { week: state.week, operatingResult, cashAfter }].slice(-HISTORY_WEEKS),
    },
  }
}

function sumCosts(c: WeekCosts): number {
  return Object.values(c).reduce((s, v) => s + v, 0)
}
