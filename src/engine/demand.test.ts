import { describe, expect, it } from 'vitest'
import { airShareFactor, baseDemand, pairAirShare } from './demand'
import { airportByIata, demandConfig } from './data'
import { distanceKm, greatCirclePoints } from './geo'
import type { Airport, DemandConfig } from './types'

const ap = (iata: string) => {
  const a = airportByIata.get(iata)
  if (!a) throw new Error(`Flughafen ${iata} fehlt`)
  return a
}

const base: Airport = {
  iata: 'AAA', icao: 'XAAA', name: 'Test A', country: 'XX', lat: 50, lon: 8,
  population: 5, gdpPerCapita: 40, runwayLength: 3000, season: 'standard',
}
const other = (patch: Partial<Airport>): Airport => ({ ...base, iata: 'BBB', lat: 40, lon: 20, ...patch })

describe('Geo', () => {
  it('FRA–IST ist etwa 1.860 km lang', () => {
    expect(distanceKm(ap('FRA'), ap('IST'))).toBeGreaterThan(1800)
    expect(distanceKm(ap('FRA'), ap('IST'))).toBeLessThan(1920)
  })

  it('Großkreis beginnt und endet an den Flughäfen und springt nicht über die Datumsgrenze', () => {
    const pts = greatCirclePoints(ap('SYD'), ap('JFK'))
    expect(pts[0][0]).toBeCloseTo(ap('SYD').lon, 5)
    expect(pts.at(-1)![1]).toBeCloseTo(ap('JFK').lat, 5)
    for (let i = 1; i < pts.length; i++) {
      expect(Math.abs(pts[i][0] - pts[i - 1][0])).toBeLessThan(30)
    }
  })
})

describe('Nachfrage (Gravitationsmodell)', () => {
  it('ist symmetrisch: A→B = B→A', () => {
    const ab = baseDemand(ap('FRA'), ap('IST'), 6, demandConfig).paxPerDay
    const ba = baseDemand(ap('IST'), ap('FRA'), 6, demandConfig).paxPerDay
    expect(ab).toBeCloseTo(ba, 9)
  })

  it('sinkt mit der Distanz', () => {
    const near = baseDemand(base, other({ lat: 48 }), 0, demandConfig).paxPerDay
    const far = baseDemand(base, other({ lat: 20 }), 0, demandConfig).paxPerDay
    expect(far).toBeLessThan(near)
  })

  it('steigt mit Einwohnern und Wirtschaftskraft', () => {
    const small = baseDemand(base, other({}), 0, demandConfig).paxPerDay
    expect(baseDemand(base, other({ population: 10 }), 0, demandConfig).paxPerDay).toBeGreaterThan(small)
    expect(baseDemand(base, other({ gdpPerCapita: 80 }), 0, demandConfig).paxPerDay).toBeGreaterThan(small)
  })

  it('folgt genau der Formel mit α und β aus der Konfiguration', () => {
    const cfg: DemandConfig = { ...demandConfig, k: 1, alpha: 1, beta: 1, countryPairFactors: [] }
    const b = other({})
    const r = baseDemand(base, b, 3, cfg) // April: Standardprofil = 1,0
    const expected = (base.population * base.gdpPerCapita) * (b.population * b.gdpPerCapita) / r.distanceKm
    expect(r.paxPerDay).toBeCloseTo(expected, 6)

    const steeper = baseDemand(base, b, 3, { ...cfg, beta: 2 }).paxPerDay
    expect(steeper).toBeCloseTo(expected / r.distanceKm, 6)
  })

  it('Ferienziele sind im Sommer stärker als im Winter', () => {
    const july = baseDemand(ap('FRA'), ap('AYT'), 6, demandConfig).paxPerDay
    const jan = baseDemand(ap('FRA'), ap('AYT'), 0, demandConfig).paxPerDay
    expect(july).toBeGreaterThan(jan * 1.5)
  })

  it('Diaspora-Faktor DE–TR wirkt', () => {
    expect(baseDemand(ap('FRA'), ap('COV'), 0, demandConfig).pairFactor).toBe(1.6)
    expect(baseDemand(ap('FRA'), ap('MAD'), 0, demandConfig).pairFactor).toBe(1)
  })

  it('liefert plausible Größenordnungen (Passagiere pro Tag)', () => {
    const fraIst = baseDemand(ap('FRA'), ap('IST'), 3, demandConfig).paxPerDay
    expect(fraIst).toBeGreaterThan(1000)
    expect(fraIst).toBeLessThan(10000)
    const padCov = baseDemand(ap('PAD'), ap('COV'), 3, demandConfig).paxPerDay
    expect(padCov).toBeLessThan(fraIst / 5)
  })

  it('Luftverkehrs-Anteil: 0 auf Kurzstrecken, steigt linear bis 1', () => {
    const cfg = { ...demandConfig, airShare: { zeroBelowKm: 200, fullAboveKm: 1000 } }
    expect(airShareFactor(50, cfg)).toBe(0)
    expect(airShareFactor(200, cfg)).toBe(0)
    expect(airShareFactor(600, cfg)).toBeCloseTo(0.5, 9)
    expect(airShareFactor(1000, cfg)).toBe(1)
    expect(airShareFactor(8000, cfg)).toBe(1)
  })

  it('Inselstrecken: Luftverkehrs-Anteil 1 trotz kurzer Distanz, Festland-Kurzstrecken bleiben 0', () => {
    const share = (a: string, b: string) => {
      const A = ap(a), B = ap(b)
      return pairAirShare(A, B, baseDemand(A, B, 3, demandConfig).distanceKm, demandConfig)
    }
    expect(share('BCN', 'PMI')).toBe(1) // ca. 200 km über das Meer
    expect(share('PMI', 'IBZ')).toBe(1) // verschiedene Inseln
    expect(share('ACE', 'LPA')).toBe(1)
    expect(share('CTA', 'PMO')).toBeLessThan(1) // dieselbe Insel: normale Distanzregel
    expect(share('FRA', 'HHN')).toBe(0) // Festland, unter der Distanzgrenze
  })

  it('Alle Flughäfen in den Inselgruppen existieren', () => {
    for (const codes of Object.values(demandConfig.islands)) {
      for (const iata of codes) expect(airportByIata.has(iata), iata).toBe(true)
    }
  })
})
