import type { AircraftType, Airport, CostConfig } from './types'

/** Größenklasse 1–6 eines Flughafens. Ersatz über die Einwohner im Einzugsgebiet, solange keine Passagierzahlen vorliegen. */
export function airportSizeClass(airport: Airport, config: CostConfig): number {
  const limits = config.airportFees.sizeClassMaxPopulationMio
  const i = limits.findIndex((max) => airport.population < max)
  return (i === -1 ? limits.length : i) + 1
}

/** Preisniveau des Landes für Flughafengebühren, aus dem BIP pro Kopf. */
export function countryPriceLevel(airport: Airport, config: CostConfig): number {
  const { referenceGdpPerCapita, exponent, min, max } = config.airportFees.priceLevel
  const level = (airport.gdpPerCapita / referenceGdpPerCapita) ** exponent
  return Math.min(max, Math.max(min, level))
}

/** Landegebühr in € für eine Landung des Typs an diesem Flughafen. */
export function landingFee(type: AircraftType, airport: Airport, config: CostConfig): number {
  const base = config.airportFees.landingEurByClass[airportSizeClass(airport, config) - 1]
  return base * (type.mtowT / config.airportFees.referenceMtowT) * countryPriceLevel(airport, config)
}

/** Gebühr in € je abfliegendem Passagier an diesem Flughafen. */
export function passengerFee(airport: Airport, config: CostConfig): number {
  return config.airportFees.perPassengerEurByClass[airportSizeClass(airport, config) - 1] * countryPriceLevel(airport, config)
}

/** Flugsicherungsgebühr in € für einen Flug: Distanz × Satz × Gewichtsfaktor. */
export function atcFee(type: AircraftType, distanceKm: number, config: CostConfig): number {
  return distanceKm * config.atc.eurPerKm * Math.sqrt(type.mtowT / config.atc.referenceMtowT)
}

/** Kerosinkosten in € für einen Flug. */
export function fuelCost(type: AircraftType, distanceKm: number, config: CostConfig): number {
  const cruiseHours = distanceKm / type.speedKmh
  const kg = type.fuelBurnPerHour * (cruiseHours + config.fuel.takeoffEquivalentHours)
  return kg * config.fuel.priceEurPerKg
}

/** Mindestbodenzeit in Stunden je Flugzeuggröße. */
export function turnaroundHours(type: AircraftType, config: CostConfig): number {
  const rule = config.operations.turnaroundMinutesBySeats.find((r) => type.seats <= r.maxSeats)
  const minutes = rule?.minutes ?? config.operations.turnaroundMinutesBySeats.at(-1)!.minutes
  return minutes / 60
}

/** Crewkosten in € für einen Flug. */
export function crewCost(type: AircraftType, blockHours: number, config: CostConfig): number {
  return blockHours * (type.crewCockpit * config.crew.cockpitEurPerBlockHour + type.crewCabin * config.crew.cabinEurPerBlockHour)
}

/** Wartungskosten in € für einen Flug (nach Blockstunden und Zyklus, steigen mit dem Flugzeugwert). */
export function maintenanceCost(type: AircraftType, blockHours: number, config: CostConfig): number {
  const m = config.maintenance
  return (
    blockHours * (m.eurPerBlockHourBase + m.eurPerBlockHourPerListPriceMio * type.price) +
    (m.eurPerFlightBase + m.eurPerFlightPerListPriceMio * type.price)
  )
}

/** Feste Kosten je Flugzeug und Woche in €: Leasing, Versicherung und Overhead. */
export function aircraftFixedCostPerWeek(type: AircraftType, config: CostConfig): { lease: number; insuranceOverhead: number } {
  const f = config.aircraftFixed
  const listPriceEur = type.price * 1_000_000
  return {
    lease: (listPriceEur * f.leaseMonthlyFractionOfListPrice) / f.weeksPerMonth,
    insuranceOverhead: (listPriceEur * f.insuranceMonthlyFractionOfListPrice + f.overheadEurPerAircraftMonth) / f.weeksPerMonth,
  }
}
