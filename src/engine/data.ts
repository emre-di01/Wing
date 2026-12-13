import airportsJson from '../data/airports.json'
import aircraftJson from '../data/aircraftTypes.json'
import countriesJson from '../data/countries.json'
import demandJson from '../config/demand.json'
import costsJson from '../config/costs.json'
import gameJson from '../config/game.json'
import type { AircraftType, Airport, CostConfig, DemandConfig, GameConfig } from './types'

const gdpByCountry = countriesJson.gdpPerCapita as Record<string, number>

/** Flughäfen aus airports.json, ergänzt um das BIP pro Kopf ihres Landes. */
export const airports: Airport[] = (airportsJson.airports as Omit<Airport, 'gdpPerCapita'>[]).map((a) => {
  const gdpPerCapita = gdpByCountry[a.country]
  if (gdpPerCapita === undefined) throw new Error(`BIP pro Kopf für ${a.country} fehlt in countries.json`)
  return { ...a, gdpPerCapita }
})
export const aircraftTypes = aircraftJson.aircraftTypes as AircraftType[]
export const demandConfig = demandJson as unknown as DemandConfig
export const costConfig = costsJson as unknown as CostConfig
export const gameConfig = gameJson as unknown as GameConfig

export const airportByIata = new Map(airports.map((a) => [a.iata, a]))
