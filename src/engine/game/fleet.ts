import { aircraftFixedCostPerWeek } from '../costs'
import { distanceKm } from '../geo'
import { maxHoursPerWeek, rotationHours } from '../routePnl'
import type { AircraftType } from '../types'
import type { GameContext } from './context'
import type { FleetAircraft, GameState } from './types'

export function purchasePrice(type: AircraftType, ctx: GameContext): number {
  return type.price * 1_000_000 * ctx.game.fleet.purchasePriceFractionOfList
}

/** Kaution beim Leasing: mehrere Monatsraten. */
export function leaseDeposit(type: AircraftType, ctx: GameContext): number {
  const weekly = aircraftFixedCostPerWeek(type, ctx.costs).lease
  return weekly * ctx.costs.aircraftFixed.weeksPerMonth * ctx.game.fleet.leaseDepositMonths
}

/** Abschreibung pro Woche in €; hört auf, wenn der Restwert erreicht ist. */
export function weeklyDepreciation(a: FleetAircraft, week: number, ctx: GameContext): number {
  if (a.kind !== 'owned') return 0
  const f = ctx.game.fleet
  const totalWeeks = f.depreciationYears * 52
  const age = week - a.acquiredWeek
  if (age >= totalWeeks) return 0
  return (a.purchasePrice * (1 - f.residualFraction)) / totalWeeks
}

/** Buchwert eines gekauften Flugzeugs nach linearer Abschreibung. */
export function bookValue(a: FleetAircraft, week: number, ctx: GameContext): number {
  if (a.kind !== 'owned') return 0
  const f = ctx.game.fleet
  const age = Math.min(Math.max(week - a.acquiredWeek, 0), f.depreciationYears * 52)
  const depreciated = (a.purchasePrice * (1 - f.residualFraction) * age) / (f.depreciationYears * 52)
  return a.purchasePrice - depreciated
}

/** Erlös beim Verkauf (Buchwert mit Abschlag) bzw. zurückerhaltene Kaution bei Rückgabe eines Leasingflugzeugs. */
export function disposalProceeds(a: FleetAircraft, week: number, ctx: GameContext): number {
  const f = ctx.game.fleet
  if (a.kind === 'owned') return bookValue(a, week, ctx) * f.resaleFractionOfBookValue
  return week - a.acquiredWeek >= f.minLeaseWeeks ? a.deposit : 0
}

/** Stunden, die ein Flugzeug pro Woche auf allen seinen Strecken gebunden ist. Mit override lässt sich eine Zuweisung durchspielen. */
export function aircraftHoursPerWeek(
  state: GameState,
  aircraftId: number,
  ctx: GameContext,
  override?: { routeId: string; rotationsPerWeek: number },
): number {
  const aircraft = state.fleet.find((a) => a.id === aircraftId)
  const type = aircraft && ctx.aircraftType(aircraft.typeId)
  if (!aircraft || !type) return 0
  let hours = 0
  for (const route of state.routes) {
    const rotations =
      override && override.routeId === route.id
        ? override.rotationsPerWeek
        : (route.assignments.find((x) => x.aircraftId === aircraftId)?.rotationsPerWeek ?? 0)
    if (rotations <= 0) continue
    const from = ctx.airport(route.a)
    const to = ctx.airport(route.b)
    if (!from || !to) continue
    hours += rotations * rotationHours(type, distanceKm(from, to), ctx.costs)
  }
  return hours
}

export function maxAircraftHoursPerWeek(ctx: GameContext): number {
  return maxHoursPerWeek(ctx.costs)
}
