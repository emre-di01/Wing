import { blockHours, canOperate } from './aircraft'
import {
  aircraftFixedCostPerWeek,
  atcFee,
  crewCost,
  fuelCost,
  landingFee,
  maintenanceCost,
  passengerFee,
  turnaroundHours,
} from './costs'
import { baseDemand } from './demand'
import type { AircraftType, Airport, CostConfig, DemandConfig } from './types'

/** Referenzpreis in € (Economy, einfache Strecke): Basis + Satz × Distanz, ab longHaulFromKm flacher. */
export function referenceFare(distanceKm: number, config: CostConfig): number {
  const p = config.pricing
  const short = Math.min(distanceKm, p.longHaulFromKm)
  const long = Math.max(distanceKm - p.longHaulFromKm, 0)
  return p.baseFareEur + p.perKmEur * short + p.perKmEurLongHaul * long
}

/** Faktor auf die Nachfrage durch den Preis: 1 beim Referenzpreis, fällt mit (Preis / Referenzpreis)^(−Elastizität). */
export function priceDemandFactor(price: number, refFare: number, config: CostConfig): number {
  return (price / refFare) ** -config.pricing.elasticity
}

/** Stunden, die ein Umlauf (hin und zurück) ein Flugzeug bindet: zwei Flüge plus zwei Bodenzeiten. */
export function rotationHours(type: AircraftType, distanceKm: number, config: CostConfig): number {
  return 2 * blockHours(type, distanceKm) + 2 * turnaroundHours(type, config)
}

/** Stunden, die ein Flugzeug pro Woche höchstens im Einsatz sein darf. */
export function maxHoursPerWeek(config: CostConfig): number {
  return config.operations.maxBlockHoursPerDay * 7
}

/** Wie viele Flugzeuge braucht ein Flugplan mit rotationsPerWeek Umläufen (hin und zurück) bei maximaler Tagesauslastung? */
export function aircraftNeeded(
  type: AircraftType,
  distanceKm: number,
  rotationsPerWeek: number,
  config: CostConfig,
): number {
  if (rotationsPerWeek <= 0) return 0
  const hoursPerWeek = rotationsPerWeek * rotationHours(type, distanceKm, config)
  return Math.max(1, Math.ceil(hoursPerWeek / maxHoursPerWeek(config)))
}

export interface RoutePnlInput {
  origin: Airport
  destination: Airport
  aircraft: AircraftType
  /** Monat 0 (Januar) … 11 */
  month: number
  /** Umläufe pro Woche: je ein Flug hin und einer zurück */
  rotationsPerWeek: number
  /** Ticketpreis in € (Economy, einfache Strecke); ohne Angabe der Referenzpreis */
  price?: number
}

export interface CostBreakdown {
  fuel: number
  airportFees: number
  atc: number
  crew: number
  maintenance: number
  passengerService: number
  lease: number
  insuranceOverhead: number
}

export type RoutePnl =
  | { operable: false; reason: string }
  | {
      operable: true
      distanceKm: number
      blockHours: number
      rotationsPerWeek: number
      flightsPerWeek: number
      aircraftNeeded: number
      seatsPerWeek: number
      /** Passagiere pro Woche, die der Spieler bei diesem Preis und dieser Frequenz bekommen würde (vor Kapazitätsgrenze) */
      demandPerWeek: number
      paxPerWeek: number
      loadFactor: number
      refFare: number
      price: number
      revenue: number
      costs: CostBreakdown
      totalCost: number
      profit: number
      /** Verfügbare Sitzkilometer pro Woche */
      askPerWeek: number
      /** Ertrag je Sitzkilometer in Cent */
      raskCent: number
      /** Kosten je Sitzkilometer in Cent */
      caskCent: number
      /** Auslastung, bei der Ertrag und Kosten gleich sind (mit den aktuellen Kosten bei der aktuellen Auslastung gerechnet) */
      breakEvenLoadFactor: number
    }

export type VariableCosts = Omit<CostBreakdown, 'lease' | 'insuranceOverhead'>

export interface Assignment {
  aircraft: AircraftType
  /** Umläufe pro Woche dieses Flugzeugs auf der Strecke */
  rotationsPerWeek: number
}

export interface RouteWeekInput {
  origin: Airport
  destination: Airport
  month: number
  assignments: Assignment[]
  /** Ticketpreis in € (Economy, einfache Strecke); ohne Angabe der Referenzpreis */
  price?: number
}

export type RouteWeek =
  | { operable: false; reason: string }
  | {
      operable: true
      distanceKm: number
      refFare: number
      price: number
      rotationsPerWeek: number
      flightsPerWeek: number
      seatsPerWeek: number
      demandPerWeek: number
      paxPerWeek: number
      loadFactor: number
      revenue: number
      /** Nur Kosten, die mit den Flügen anfallen; Flugzeug-Fixkosten (Leasing, Versicherung) gehören zur Flotte. */
      variableCosts: VariableCosts
      variableCost: number
      askPerWeek: number
    }

/**
 * Eine Woche auf einer Strecke mit beliebig vielen Flugzeugen (auch gemischte Typen).
 * Gemeinsame Rechnung für Planer und Spiel: Nachfrage und Frequenzgewicht richten sich nach den Umläufen der
 * ganzen Strecke, die Sitze sind die Summe über alle Zuweisungen.
 */
export function routeWeek(
  input: RouteWeekInput,
  demandConfig: DemandConfig,
  config: CostConfig,
): RouteWeek {
  const { origin, destination, month } = input
  const demand = baseDemand(origin, destination, month, demandConfig)
  const d = demand.distanceKm
  if (input.assignments.some((a) => !canOperate(a.aircraft, origin, destination, d))) {
    return { operable: false, reason: 'Reichweite oder Pistenlänge reichen nicht' }
  }
  if (demand.airShare === 0) {
    return { operable: false, reason: 'Zu kurze Strecke: Hier fliegt niemand (Bahn und Auto sind besser)' }
  }

  const assignments = input.assignments.map((a) => ({ ...a, rotationsPerWeek: Math.max(0, a.rotationsPerWeek) }))
  const rot = assignments.reduce((sum, a) => sum + a.rotationsPerWeek, 0)
  const flights = 2 * rot
  const refFare = referenceFare(d, config)
  const price = input.price ?? refFare

  // Nachfrage: Markt × Preiseffekt × Anteil des Spielers × Frequenzgewicht (Ersatz für die KI-Konkurrenz, siehe costs.json)
  const m = config.playerMarket
  const frequencyWeight = rot / (rot + m.frequencyHalfSaturationRotationsPerWeek)
  const demandPerWeek =
    demand.paxPerDay * 7 * priceDemandFactor(price, refFare, config) * m.share * (rot > 0 ? frequencyWeight : 0)
  const seatsPerWeek = assignments.reduce((sum, a) => sum + 2 * a.rotationsPerWeek * a.aircraft.seats, 0)
  const paxPerWeek = Math.min(seatsPerWeek, demandPerWeek)

  let fuel = 0
  let landing = 0
  let atc = 0
  let crew = 0
  let maintenance = 0
  for (const { aircraft: type, rotationsPerWeek } of assignments) {
    const f = 2 * rotationsPerWeek
    const block = blockHours(type, d)
    fuel += f * fuelCost(type, d, config)
    // Eine Landung je Flug an jedem der beiden Flughäfen (hin und zurück)
    landing += rotationsPerWeek * (landingFee(type, origin, config) + landingFee(type, destination, config))
    atc += f * atcFee(type, d, config)
    crew += f * crewCost(type, block, config)
    maintenance += f * maintenanceCost(type, block, config)
  }
  const variableCosts: VariableCosts = {
    fuel,
    // Die Passagiergebühr zahlt jeder abfliegende Passagier (beide Richtungen gleich verteilt)
    airportFees: landing + (paxPerWeek / 2) * (passengerFee(origin, config) + passengerFee(destination, config)),
    atc,
    crew,
    maintenance,
    passengerService: paxPerWeek * config.passengerService.eurPerPassenger,
  }

  return {
    operable: true,
    distanceKm: d,
    refFare,
    price,
    rotationsPerWeek: rot,
    flightsPerWeek: flights,
    seatsPerWeek,
    demandPerWeek,
    paxPerWeek,
    loadFactor: seatsPerWeek > 0 ? paxPerWeek / seatsPerWeek : 0,
    revenue: paxPerWeek * price,
    variableCosts,
    variableCost: Object.values(variableCosts).reduce((sum, v) => sum + v, 0),
    askPerWeek: seatsPerWeek * d,
  }
}

/**
 * Wochen-GuV einer Strecke für einen Flugzeugtyp, eine Frequenz und einen Ticketpreis (Planer).
 * Die Flugzeuge werden geschätzt (aircraftNeeded) und mit ihren Fixkosten belastet; im Spiel gehören
 * diese Fixkosten dagegen zur Flotte und fallen je Flugzeug nur einmal an.
 */
export function routePnl(
  input: RoutePnlInput,
  demandConfig: DemandConfig,
  config: CostConfig,
): RoutePnl {
  const { origin, destination, aircraft: type, month } = input
  const rot = Math.max(0, input.rotationsPerWeek)
  const week = routeWeek(
    { origin, destination, month, price: input.price, assignments: [{ aircraft: type, rotationsPerWeek: rot }] },
    demandConfig,
    config,
  )
  if (!week.operable) return week

  const d = week.distanceKm
  const aircraftCount = aircraftNeeded(type, d, rot, config)
  const fixed = aircraftFixedCostPerWeek(type, config)
  const costs: CostBreakdown = {
    ...week.variableCosts,
    lease: aircraftCount * fixed.lease,
    insuranceOverhead: aircraftCount * fixed.insuranceOverhead,
  }
  const totalCost = Object.values(costs).reduce((sum, v) => sum + v, 0)
  const ask = week.askPerWeek

  return {
    operable: true,
    distanceKm: d,
    blockHours: blockHours(type, d),
    rotationsPerWeek: rot,
    flightsPerWeek: week.flightsPerWeek,
    aircraftNeeded: aircraftCount,
    seatsPerWeek: week.seatsPerWeek,
    demandPerWeek: week.demandPerWeek,
    paxPerWeek: week.paxPerWeek,
    loadFactor: week.loadFactor,
    refFare: week.refFare,
    price: week.price,
    revenue: week.revenue,
    costs,
    totalCost,
    profit: week.revenue - totalCost,
    askPerWeek: ask,
    raskCent: ask > 0 ? (week.revenue / ask) * 100 : 0,
    caskCent: ask > 0 ? (totalCost / ask) * 100 : 0,
    breakEvenLoadFactor: week.seatsPerWeek * week.price > 0 ? totalCost / (week.seatsPerWeek * week.price) : 0,
  }
}
