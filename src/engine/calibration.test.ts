import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { baseDemand } from './demand'
import { airportByIata, airports, demandConfig } from './data'

// Kalibrierung der Nachfrageformel.
// Referenz: echte Passagierzahlen je Flughafenpaar 2024 aus Eurostat (data-src/referenceRoutes.json,
// erzeugt von scripts/build-reference-routes.mjs). Das sind nur Strecken, die tatsächlich beflogen
// werden, überwiegend in und ab Europa; sie zeigen also eher die Untergrenze des möglichen Marktes.
// Außerdem Regeln, die unabhängig von den genauen Zahlen gelten.
// Ausgabe der Listen in eine Datei: DEBUG_CALIBRATION=/pfad/zur/datei.txt npx vitest run src/engine/calibration

const ap = (iata: string) => {
  const a = airportByIata.get(iata)
  if (!a) throw new Error(`Flughafen ${iata} fehlt`)
  return a
}
const pax = (a: string, b: string, month = 6) => baseDemand(ap(a), ap(b), month, demandConfig).paxPerDay

describe('Kalibrierung', () => {
  const debugFile = process.env.DEBUG_CALIBRATION
  if (debugFile) {
    it('Top 20 aller Strecken und Referenzstrecken (nur Ausgabe)', () => {
      const pairs: { von: string; nach: string; km: number; paxProTag: number }[] = []
      for (let i = 0; i < airports.length; i++) {
        for (let j = i + 1; j < airports.length; j++) {
          const r = baseDemand(airports[i], airports[j], 3, demandConfig)
          pairs.push({ von: airports[i].iata, nach: airports[j].iata, km: Math.round(r.distanceKm), paxProTag: Math.round(r.paxPerDay) })
        }
      }
      pairs.sort((a, b) => b.paxProTag - a.paxProTag)
      const lines: string[] = ['Top 25 (April):']
      for (const p of pairs.slice(0, 25)) lines.push(`${p.von}-${p.nach} ${p.km} km ${p.paxProTag}`)
      lines.push('', 'Referenzstrecken (April):')
      const ref = [
        ['FRA', 'LHR'], ['FRA', 'IST'], ['FRA', 'AYT'], ['FRA', 'MAD'], ['FRA', 'JFK'], ['LHR', 'JFK'],
        ['SYD', 'JFK'], ['FRA', 'DEL'], ['FRA', 'SIN'], ['PAD', 'COV'], ['FRA', 'HHN'], ['DUS', 'CGN'],
        ['LHR', 'LGW'], ['JFK', 'EWR'], ['JFK', 'LAX'], ['HND', 'ICN'], ['HND', 'CTS'], ['DXB', 'LHR'],
      ]
      for (const [a, b] of ref) lines.push(`${a}-${b} ${Math.round(baseDemand(ap(a), ap(b), 3, demandConfig).distanceKm)} km ${Math.round(pax(a, b, 3))}`)
      writeFileSync(debugFile, lines.join('\n') + '\n')
    })
  }

  it('sehr kurze Strecken und Paare derselben Stadt bekommen keine Luftverkehrsnachfrage', () => {
    for (const [a, b] of [['FRA', 'HHN'], ['JFK', 'EWR'], ['JFK', 'LGA'], ['LHR', 'LGW'], ['HND', 'NRT'], ['SVO', 'DME'], ['DUS', 'CGN']]) {
      expect(pax(a, b), `${a}–${b}`).toBeLessThan(50)
    }
  })

  it('die stärksten Strecken sind große Märkte, keine Nachbarflughäfen auf dem Festland', () => {
    const pairs: { a: string; b: string; km: number; pax: number; share: number }[] = []
    for (let i = 0; i < airports.length; i++) {
      for (let j = i + 1; j < airports.length; j++) {
        const r = baseDemand(airports[i], airports[j], 3, demandConfig)
        pairs.push({ a: airports[i].iata, b: airports[j].iata, km: r.distanceKm, pax: r.paxPerDay, share: r.airShare })
      }
    }
    pairs.sort((x, y) => y.pax - x.pax)
    for (const p of pairs.slice(0, 20)) {
      // Kurze Strecken nur über Wasser (z. B. Manchester–Dublin) dürfen vorn liegen, Festland-Kurzstrecken nicht.
      expect(p.km > 400 || p.share === 1, `${p.a}–${p.b}`).toBe(true)
    }
  })

  it('große Märkte schlagen kleine auf ähnlicher Distanz', () => {
    expect(pax('LHR', 'JFK')).toBeGreaterThan(pax('FRA', 'JFK'))
    expect(pax('FRA', 'LHR')).toBeGreaterThan(pax('PAD', 'LHR'))
    expect(pax('FRA', 'IST')).toBeGreaterThan(pax('PAD', 'COV'))
  })

  it('Nachfrage fällt mit der Distanz bei gleichen Märkten (oberhalb der Kurzstrecken-Rampe)', () => {
    const near = { ...ap('FRA'), iata: 'N1' }
    const far = (lat: number) => ({ ...ap('IST'), iata: 'F1', lat, lon: near.lon })
    const d = (lat: number) => baseDemand(near, far(lat), 3, demandConfig).paxPerDay
    expect(d(near.lat - 10)).toBeGreaterThan(d(near.lat - 25))
  })

  describe('gegen Eurostat-Referenzstrecken (2024)', () => {
    const routes = (JSON.parse(readFileSync('data-src/referenceRoutes.json', 'utf8')).routes as { a: string; b: string; paxPerYear: number }[])
      .filter((r) => r.paxPerYear >= 100_000)
      .map((r) => ({ ...r, perDay: r.paxPerYear / 365 }))
    const rows = routes
      .map((r) => ({ r, d: baseDemand(ap(r.a), ap(r.b), 3, demandConfig) }))
      .filter((x) => x.d.paxPerDay > 0)
      .map((x) => ({ ...x, err: Math.log(x.d.paxPerDay / x.r.perDay) }))

    it('hat genug Referenzstrecken', () => {
      expect(rows.length).toBeGreaterThan(1000)
    })

    it('Modell liegt typischerweise innerhalb Faktor 2 (Median der Abweichung)', () => {
      const abs = rows.map((x) => Math.abs(x.err)).sort((p, q) => p - q)
      const median = abs[Math.floor(abs.length / 2)]
      expect(median).toBeLessThan(Math.log(2))
    })

    it('Inselstrecken unter 700 km liegen im Mittel höchstens Faktor 2 daneben', () => {
      const isl = rows.filter((x) => x.d.airShare === 1 && x.d.distanceKm < 700)
      expect(isl.length).toBeGreaterThan(30)
      const mean = isl.reduce((s, x) => s + x.err, 0) / isl.length
      expect(Math.abs(mean), `mittlerer Fehler ${mean.toFixed(2)}`).toBeLessThan(Math.log(2))
    })

    it('kein Distanzbereich liegt im Mittel mehr als Faktor 1,7 daneben', () => {
      const classes: [string, number, number][] = [['<600 km', 0, 600], ['600–1.500 km', 600, 1500], ['1.500–3.000 km', 1500, 3000], ['3.000–6.000 km', 3000, 6000], ['>6.000 km', 6000, Infinity]]
      for (const [name, lo, hi] of classes) {
        const v = rows.filter((x) => x.d.distanceKm >= lo && x.d.distanceKm < hi).map((x) => x.err)
        expect(v.length, name).toBeGreaterThan(20)
        const mean = v.reduce((s, e) => s + e, 0) / v.length
        expect(Math.abs(mean), `${name}: mittlerer Fehler ${mean.toFixed(2)}`).toBeLessThan(Math.log(1.7))
      }
    })
  })
})
