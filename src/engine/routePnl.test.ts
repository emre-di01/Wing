import { describe, expect, it } from 'vitest'
import { aircraftTypes, airportByIata, costConfig, demandConfig } from './data'
import { airportSizeClass, landingFee } from './costs'
import { aircraftNeeded, priceDemandFactor, referenceFare, routePnl } from './routePnl'

// Startwerte-Tests: geprüft werden Regeln und weite Bänder, keine echten Marktzahlen.

const ap = (iata: string) => {
  const a = airportByIata.get(iata)
  if (!a) throw new Error(`Flughafen ${iata} fehlt`)
  return a
}
const type = (id: string) => {
  const t = aircraftTypes.find((x) => x.id === id)
  if (!t) throw new Error(`Typ ${id} fehlt`)
  return t
}
const pnl = (from: string, to: string, id: string, rotations: number, price?: number, month = 3) => {
  const r = routePnl({ origin: ap(from), destination: ap(to), aircraft: type(id), month, rotationsPerWeek: rotations, price }, demandConfig, costConfig)
  if (!r.operable) throw new Error(r.reason)
  return r
}

describe('Flughafengebühren', () => {
  it('A320neo: Landung im Adana-Raum (COV) grob 1.500 €, in Istanbul (IST) grob 4.500 € (Design-Dokument)', () => {
    const a320 = type('A20N')
    expect(landingFee(a320, ap('COV'), costConfig)).toBeGreaterThan(900)
    expect(landingFee(a320, ap('COV'), costConfig)).toBeLessThan(2600)
    expect(landingFee(a320, ap('IST'), costConfig)).toBeGreaterThan(3000)
    expect(landingFee(a320, ap('IST'), costConfig)).toBeLessThan(6500)
  })

  it('große Flughäfen haben höhere Größenklassen und Gebühren als kleine', () => {
    expect(airportSizeClass(ap('IST'), costConfig)).toBeGreaterThan(airportSizeClass(ap('PAD'), costConfig))
    expect(landingFee(type('A20N'), ap('IST'), costConfig)).toBeGreaterThan(landingFee(type('A20N'), ap('PAD'), costConfig))
  })

  it('schwerere Flugzeuge zahlen mehr Landegebühr', () => {
    expect(landingFee(type('B77W'), ap('FRA'), costConfig)).toBeGreaterThan(landingFee(type('A20N'), ap('FRA'), costConfig))
  })
})

describe('Preis und Nachfrage', () => {
  it('Referenzpreis steigt mit der Distanz, aber flacher auf der Langstrecke', () => {
    expect(referenceFare(2000, costConfig)).toBeGreaterThan(referenceFare(500, costConfig))
    const shortSlope = (referenceFare(1500, costConfig) - referenceFare(500, costConfig)) / 1000
    const longSlope = (referenceFare(8000, costConfig) - referenceFare(2000, costConfig)) / 6000
    expect(longSlope).toBeLessThan(shortSlope)
  })

  it('beim Referenzpreis ist der Preisfaktor 1, höhere Preise senken die Nachfrage', () => {
    expect(priceDemandFactor(200, 200, costConfig)).toBeCloseTo(1, 9)
    expect(priceDemandFactor(300, 200, costConfig)).toBeLessThan(1)
    expect(priceDemandFactor(100, 200, costConfig)).toBeGreaterThan(1)
  })

  it('Gewinn über den Preis hat ein Maximum innerhalb des Preisbereichs (nicht am Rand)', () => {
    for (const [from, to, id, rot] of [['FRA', 'IST', 'A20N', 14], ['FRA', 'JFK', 'B789', 7], ['BCN', 'PMI', 'A20N', 28]] as const) {
      const ref = pnl(from, to, id, rot).refFare
      const [lo, hi] = costConfig.pricing.priceFactorRange
      let best = { f: lo, profit: -Infinity }
      for (let f = lo; f <= hi + 1e-9; f += 0.05) {
        const profit = pnl(from, to, id, rot, ref * f).profit
        if (profit > best.profit) best = { f, profit }
      }
      expect(best.f, `${from}–${to}: Gewinnmaximum bei ${best.f.toFixed(2)}× Referenzpreis`).toBeGreaterThan(lo + 0.05)
      expect(best.f, `${from}–${to}: Gewinnmaximum bei ${best.f.toFixed(2)}× Referenzpreis`).toBeLessThan(hi - 0.05)
    }
  })
})

describe('Flugzeugbedarf', () => {
  it('mehr Frequenz, als ein Flugzeug fliegen kann, braucht ein zweites', () => {
    const a320 = type('A20N')
    const r = pnl('FRA', 'IST', 'A20N', 7)
    expect(r.aircraftNeeded).toBe(1) // ein tägliches Paar reicht für ein Flugzeug
    expect(aircraftNeeded(a320, r.distanceKm, 0, costConfig)).toBe(0)
    // Umlauf = 2 × Blockzeit + 2 × Bodenzeit; Obergrenze = maxBlockHoursPerDay × 7 Tage
    const rotationHours = 2 * r.blockHours + 2 * (40 / 60)
    const maxPerAircraft = Math.floor((costConfig.operations.maxBlockHoursPerDay * 7) / rotationHours)
    expect(aircraftNeeded(a320, r.distanceKm, maxPerAircraft, costConfig)).toBe(1)
    expect(aircraftNeeded(a320, r.distanceKm, maxPerAircraft + 1, costConfig)).toBe(2)
  })

  it('ein zweites Flugzeug erhöht die festen Kosten', () => {
    const fixed = (rot: number) => { const r = pnl('FRA', 'IST', 'A20N', rot); return r.costs.lease + r.costs.insuranceOverhead }
    expect(fixed(14)).toBeCloseTo(2 * fixed(7), 6)
  })
})

describe('Routen-GuV', () => {
  it('Erlös und Kosten sind in sich stimmig', () => {
    const r = pnl('FRA', 'IST', 'A20N', 14)
    const sum = Object.values(r.costs).reduce((s, v) => s + v, 0)
    expect(r.totalCost).toBeCloseTo(sum, 6)
    expect(r.profit).toBeCloseTo(r.revenue - r.totalCost, 6)
    expect(r.paxPerWeek).toBeLessThanOrEqual(r.seatsPerWeek + 1e-9)
    expect(r.loadFactor).toBeGreaterThan(0)
    expect(r.loadFactor).toBeLessThanOrEqual(1)
    for (const v of Object.values(r.costs)) expect(v).toBeGreaterThan(0)
  })

  it('Kosten je Sitzkilometer (CASK) fallen mit der Streckenlänge', () => {
    const short = pnl('FRA', 'MAD', 'A20N', 14).caskCent // ca. 1.400 km
    const mid = pnl('FRA', 'IST', 'A20N', 14).caskCent // ca. 1.800 km
    const long = pnl('FRA', 'DXB', 'B789', 14).caskCent // ca. 4.800 km
    expect(short).toBeGreaterThan(long)
    expect(mid).toBeGreaterThan(long)
  })

  it('auf der Langstrecke hat das größere Flugzeug die niedrigeren Kosten je Sitzkilometer', () => {
    const big = pnl('FRA', 'SIN', 'A359', 7).caskCent
    const small = pnl('FRA', 'SIN', 'A339', 7).caskCent
    expect(big).toBeLessThan(small)
    const b777 = pnl('FRA', 'SIN', 'B77W', 7).caskCent
    const b789 = pnl('FRA', 'SIN', 'B789', 7).caskCent
    expect(b777).toBeLessThan(b789)
  })

  it('mehr Frequenz bringt mehr Passagiere', () => {
    expect(pnl('FRA', 'IST', 'A20N', 14).demandPerWeek).toBeGreaterThan(pnl('FRA', 'IST', 'A20N', 3).demandPerWeek)
  })

  it('zu kurze und zu weite Strecken sind nicht fliegbar', () => {
    const short = routePnl({ origin: ap('FRA'), destination: ap('HHN'), aircraft: type('A20N'), month: 3, rotationsPerWeek: 7 }, demandConfig, costConfig)
    expect(short.operable).toBe(false)
    const far = routePnl({ origin: ap('SYD'), destination: ap('JFK'), aircraft: type('A20N'), month: 3, rotationsPerWeek: 7 }, demandConfig, costConfig)
    expect(far.operable).toBe(false)
  })
})
