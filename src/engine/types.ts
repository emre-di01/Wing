export type SeasonProfile = 'standard' | 'sommer' | 'winter'

export interface Airport {
  iata: string
  icao: string
  name: string
  country: string
  lat: number
  lon: number
  /** Einwohner im Einzugsgebiet, Mio. */
  population: number
  /** BIP pro Kopf, Tsd. USD */
  gdpPerCapita: number
  /** Längste Piste, m */
  runwayLength: number
  season: SeasonProfile
}

export interface AircraftType {
  id: string
  name: string
  seats: number
  rangeKm: number
  speedKmh: number
  /** kg Kerosin pro Blockstunde */
  fuelBurnPerHour: number
  /** m */
  minRunway: number
  crewCockpit: number
  crewCabin: number
  /** Listenpreis, Mio. € */
  price: number
  /** Maximales Startgewicht, t */
  mtowT: number
  availableFrom: number
}

export interface CountryPairFactor {
  countries: [string, string]
  factor: number
  grund?: string
}

export interface DemandConfig {
  k: number
  alpha: number
  beta: number
  /** Anteil des Luftverkehrs an der Gesamtnachfrage nach Distanz: 0 bis zeroBelowKm, linear bis 1 bei fullAboveKm (Bahn und Auto konkurrieren auf Kurzstrecken). */
  airShare: { zeroBelowKm: number; fullAboveKm: number }
  /** Inselgruppen: Name → IATA-Codes der Flughäfen derselben Insel. Zwischen verschiedenen Landmassen ohne Landverbindung ist der Luftverkehrs-Anteil 1. */
  islands: Record<string, string[]>
  seasonProfiles: Record<SeasonProfile, number[]>
  countryPairFactors: CountryPairFactor[]
}

export interface CostConfig {
  fuel: { priceEurPerKg: number; takeoffEquivalentHours: number }
  airportFees: {
    referenceMtowT: number
    landingEurByClass: number[]
    perPassengerEurByClass: number[]
    sizeClassMaxPopulationMio: number[]
    priceLevel: { referenceGdpPerCapita: number; exponent: number; min: number; max: number }
  }
  atc: { eurPerKm: number; referenceMtowT: number }
  crew: { cockpitEurPerBlockHour: number; cabinEurPerBlockHour: number }
  maintenance: {
    eurPerBlockHourBase: number
    eurPerBlockHourPerListPriceMio: number
    eurPerFlightBase: number
    eurPerFlightPerListPriceMio: number
  }
  passengerService: { eurPerPassenger: number }
  aircraftFixed: {
    leaseMonthlyFractionOfListPrice: number
    insuranceMonthlyFractionOfListPrice: number
    overheadEurPerAircraftMonth: number
    weeksPerMonth: number
  }
  operations: {
    maxBlockHoursPerDay: number
    turnaroundMinutesBySeats: { maxSeats: number; minutes: number }[]
  }
  pricing: {
    baseFareEur: number
    perKmEur: number
    longHaulFromKm: number
    perKmEurLongHaul: number
    elasticity: number
    priceFactorRange: [number, number]
  }
  playerMarket: { share: number; frequencyHalfSaturationRotationsPerWeek: number }
}

export interface GameConfig {
  start: {
    date: string
    scenarios: Record<string, { label: string; cash: number; creditLimit: number; description: string }>
  }
  bases: { openingEurByClass: number[]; monthlyEurByClass: number[] }
  fleet: {
    purchasePriceFractionOfList: number
    depreciationYears: number
    residualFraction: number
    resaleFractionOfBookValue: number
    leaseDepositMonths: number
    minLeaseWeeks: number
  }
  finance: { creditInterestPerYear: number; emergencyLoanPenaltyFraction: number; weeksPerMonth: number }
}
