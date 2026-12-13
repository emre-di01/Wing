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

/** Wie viele Flugzeuge braucht ein Flugplan mit rotationsPerWeek Umläufen (hin und zurück) bei maximaler Tagesauslastung? */
export function aircraftNeeded(
  type: AircraftType,
  distanceKm: number,
  rotationsPerWeek: number,
  config: CostConfig,
): number {
  if (rotationsPerWeek <= 0) return 0
  const rotationHours = 2 * blockHours(type, distanceKm) + 2 * turnaroundHours(type, config)
  const hoursPerWeek = rotationsPerWeek * rotationHours
  return Math.max(1, Math.ceil(hoursPerWeek / (config.operations.maxBlockHoursPerDay * 7)))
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

/** Wochen-GuV einer Strecke für einen Flugzeugtyp, eine Frequenz und einen Ticketpreis. */
export function routePnl(
  input: RoutePnlInput,
  demandConfig: DemandConfig,
  config: CostConfig,
): RoutePnl {
  const { origin, destination, aircraft: type, month, rotationsPerWeek } = input
  const demand = baseDemand(origin, destination, month, demandConfig)
  const d = demand.distanceKm
  if (!canOperate(type, origin, destination, d)) {
    return { operable: false, reason: 'Reichweite oder Pistenlänge reichen nicht' }
  }
  if (demand.airShare === 0) {
    return { operable: false, reason: 'Zu kurze Strecke: Hier fliegt niemand (Bahn und Auto sind besser)' }
  }

  const rot = Math.max(0, rotationsPerWeek)
  const flights = 2 * rot
  const block = blockHours(type, d)
  const refFare = referenceFare(d, config)
  const price = input.price ?? refFare
  const aircraftCount = aircraftNeeded(type, d, rot, config)

  // Nachfrage: Markt × Preiseffekt × Anteil des Spielers × Frequenzgewicht (Ersatz für die KI-Konkurrenz, siehe costs.json)
  const m = config.playerMarket
  const frequencyWeight = rot / (rot + m.frequencyHalfSaturationRotationsPerWeek)
  const demandPerWeek =
    demand.paxPerDay * 7 * priceDemandFactor(price, refFare, config) * m.share * (rot > 0 ? frequencyWeight : 0)
  const seatsPerWeek = flights * type.seats
  const paxPerWeek = Math.min(seatsPerWeek, demandPerWeek)

  const fixed = aircraftFixedCostPerWeek(type, config)
  const costs: CostBreakdown = {
    fuel: flights * fuelCost(type, d, config),
    // Eine Landung je Flug am Zielflughafen; die Passagiergebühr zahlt jeder abfliegende Passagier (Richtungen gleich verteilt)
    airportFees:
      rot * (landingFee(type, origin, config) + landingFee(type, destination, config)) +
      (paxPerWeek / 2) * (passengerFee(origin, config) + passengerFee(destination, config)),
    atc: flights * atcFee(type, d, config),
    crew: flights * crewCost(type, block, config),
    maintenance: flights * maintenanceCost(type, block, config),
    passengerService: paxPerWeek * config.passengerService.eurPerPassenger,
    lease: aircraftCount * fixed.lease,
    insuranceOverhead: aircraftCount * fixed.insuranceOverhead,
  }
  const totalCost = Object.values(costs).reduce((s, v) => s + v, 0)
  const revenue = paxPerWeek * price
  const ask = seatsPerWeek * d

  return {
    operable: true,
    distanceKm: d,
    blockHours: block,
    rotationsPerWeek: rot,
    flightsPerWeek: flights,
    aircraftNeeded: aircraftCount,
    seatsPerWeek,
    demandPerWeek,
    paxPerWeek,
    loadFactor: seatsPerWeek > 0 ? paxPerWeek / seatsPerWeek : 0,
    refFare,
    price,
    revenue,
    costs,
    totalCost,
    profit: revenue - totalCost,
    askPerWeek: ask,
    raskCent: ask > 0 ? (revenue / ask) * 100 : 0,
    caskCent: ask > 0 ? (totalCost / ask) * 100 : 0,
    breakEvenLoadFactor: seatsPerWeek * price > 0 ? totalCost / (seatsPerWeek * price) : 0,
  }
}
