import { aircraftTypes, airportByIata, costConfig, demandConfig, gameConfig } from '../data'
import type { AircraftType, Airport, CostConfig, DemandConfig, GameConfig } from '../types'

/** Alles, was die Spielregeln brauchen und nicht im Spielstand steht. Der Spielstand verweist nur per Kennung darauf. */
export interface GameContext {
  airport: (iata: string) => Airport | undefined
  aircraftType: (id: string) => AircraftType | undefined
  demand: DemandConfig
  costs: CostConfig
  game: GameConfig
}

const typeById = new Map(aircraftTypes.map((t) => [t.id, t]))

export const defaultContext: GameContext = {
  airport: (iata) => airportByIata.get(iata),
  aircraftType: (id) => typeById.get(id),
  demand: demandConfig,
  costs: costConfig,
  game: gameConfig,
}
