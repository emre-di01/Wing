import { describe, expect, it } from 'vitest'
import { airports } from './data'

describe('Flughafen-Datensatz', () => {
  it('hat eindeutige IATA-Codes', () => {
    expect(new Set(airports.map((a) => a.iata)).size).toBe(airports.length)
  })

  it('hat für jeden Flughafen Koordinaten, Piste, Einwohner und BIP', () => {
    for (const a of airports) {
      expect(Math.abs(a.lat), a.iata).toBeLessThanOrEqual(90)
      expect(Math.abs(a.lon), a.iata).toBeLessThanOrEqual(180)
      expect(a.runwayLength, a.iata).toBeGreaterThan(1000)
      expect(a.population, a.iata).toBeGreaterThan(0)
      expect(a.gdpPerCapita, a.iata).toBeGreaterThan(0)
    }
  })

  it('enthält die im Design-Dokument genannten Flughäfen', () => {
    const codes = new Set(airports.map((a) => a.iata))
    for (const iata of ['FRA', 'IST', 'SAW', 'AYT', 'COV', 'PAD', 'HHN', 'LHR', 'LEJ']) {
      expect(codes.has(iata), iata).toBe(true)
    }
  })
})
