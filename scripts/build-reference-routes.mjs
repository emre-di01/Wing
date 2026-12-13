#!/usr/bin/env node
// Baut data-src/referenceRoutes.json: echte Passagierzahlen je Flughafenpaar (2024) zum Kalibrieren
// der Nachfrageformel. Quelle: Eurostat, Datensätze avia_par_xx ("Air passenger transport routes
// between partner airports and main airports"), Einheit PAS, Maß PAS_CRD (Passagiere befördert).
//
// Rohdaten holen (je Land xx = de, fr, es, it, nl):
//   curl -s "https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/avia_par_xx/A.PAS.PAS_CRD.?startPeriod=2024&endPeriod=2024&format=SDMX-CSV" > avia_par_xx.csv
// Aufruf:
//   node scripts/build-reference-routes.mjs <ordner-mit-den-csv-dateien>

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = process.argv[2]
if (!dir) {
  console.error('Aufruf: node scripts/build-reference-routes.mjs <ordner-mit-avia_par_xx.csv>')
  process.exit(1)
}

const airports = JSON.parse(readFileSync(join(root, 'src/data/airports.json'), 'utf8')).airports
const icaoToIata = new Map(airports.map((a) => [a.icao, a.iata]))

// Je Flughafenpaar kommen Werte von beiden Seiten (z. B. DE meldet FRA–MAD, ES meldet MAD–FRA).
const values = new Map()
for (const file of readdirSync(dir).filter((f) => /^avia_par_.*\.csv$/.test(f))) {
  const lines = readFileSync(join(dir, file), 'utf8').split('\n')
  const header = lines[0].split(',')
  const iPair = header.indexOf('airp_pr')
  const iVal = header.indexOf('OBS_VALUE')
  for (const line of lines.slice(1)) {
    const cols = line.split(',')
    if (cols.length < header.length) continue
    // Format: LAND_ICAO_PARTNERLAND_ICAO, z. B. DE_EDDF_TR_LTFM
    const m = /^[A-Z]{2}_([A-Z0-9]{4})_[A-Z]{2}_([A-Z0-9]{4})$/.exec(cols[iPair])
    const pax = Number(cols[iVal])
    if (!m || !(pax > 0)) continue
    const a = icaoToIata.get(m[1])
    const b = icaoToIata.get(m[2])
    if (!a || !b || a === b) continue
    const key = [a, b].sort().join('-')
    if (!values.has(key)) values.set(key, [])
    values.get(key).push(pax)
  }
}

const routes = [...values.entries()]
  .map(([key, v]) => {
    const [a, b] = key.split('-')
    // Bei zwei Meldungen: Mittelwert (sie weichen wegen Rundung und Meldegrenzen leicht ab).
    return { a, b, paxPerYear: Math.round(v.reduce((s, x) => s + x, 0) / v.length), sources: v.length }
  })
  .sort((x, y) => y.paxPerYear - x.paxPerYear)

writeFileSync(
  join(root, 'data-src/referenceRoutes.json'),
  JSON.stringify(
    {
      _hinweis:
        'Erzeugt von scripts/build-reference-routes.mjs aus Eurostat avia_par_de/fr/es/it/nl (2024, Passagiere befördert, beide Richtungen). Nur Paare, bei denen beide Flughäfen im Spiel vorkommen. Umsteiger sind enthalten; Eurostat zählt je Flug, nicht je Reise.',
      routes,
    },
    null,
    1,
  ) + '\n',
)
console.log(`${routes.length} Strecken nach data-src/referenceRoutes.json geschrieben.`)
console.log(routes.slice(0, 12).map((r) => `${r.a}-${r.b} ${r.paxPerYear}`).join('\n'))
