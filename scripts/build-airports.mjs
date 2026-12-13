#!/usr/bin/env node
// Baut src/data/airports.json aus den OurAirports-Rohdaten und der manuellen Auswahl.
//
// Aufruf:
//   node scripts/build-airports.mjs <pfad/zu/airports.csv> <pfad/zu/runways.csv>
//
// Rohdaten (Public Domain): https://ourairports.com/data/
//   https://davidmegginson.github.io/ourairports-data/airports.csv
//   https://davidmegginson.github.io/ourairports-data/runways.csv
// Die CSV-Dateien gehören nicht ins Repository.

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const [airportsCsv, runwaysCsv] = process.argv.slice(2)
if (!airportsCsv || !runwaysCsv) {
  console.error('Aufruf: node scripts/build-airports.mjs <airports.csv> <runways.csv>')
  process.exit(1)
}

/** Einfacher CSV-Parser mit Anführungszeichen und "" als Escape. */
function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  const [header, ...data] = rows.filter((r) => r.length > 1 || r[0] !== '')
  return data.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}

const readCsv = (p) => parseCsv(readFileSync(p, 'utf8'))

// Manuelle Auswahl (Kommentarzeilen mit # überspringen)
const selectionText = readFileSync(join(root, 'data-src/airportSelection.csv'), 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .join('\n')
const selection = parseCsv(selectionText)
const countries = JSON.parse(readFileSync(join(root, 'src/data/countries.json'), 'utf8')).gdpPerCapita

const typeRank = { large_airport: 3, medium_airport: 2, small_airport: 1 }
const byIata = new Map()
for (const a of readCsv(airportsCsv)) {
  if (!a.iata_code) continue
  const prev = byIata.get(a.iata_code)
  const score = (x) => (x.scheduled_service === 'yes' ? 10 : 0) + (typeRank[x.type] ?? 0)
  if (!prev || score(a) > score(prev)) byIata.set(a.iata_code, a)
}

const longestRunwayFt = new Map()
for (const r of readCsv(runwaysCsv)) {
  if (r.closed === '1') continue
  const len = Number(r.length_ft)
  if (!Number.isFinite(len) || len <= 0) continue
  longestRunwayFt.set(r.airport_ref, Math.max(longestRunwayFt.get(r.airport_ref) ?? 0, len))
}

const problems = []
const notes = []
const seen = new Set()
const airports = []
for (const s of selection) {
  if (seen.has(s.iata)) { problems.push(`${s.iata}: doppelt in der Auswahl`); continue }
  seen.add(s.iata)
  const a = byIata.get(s.iata)
  if (!a) { problems.push(`${s.iata}: nicht in airports.csv`); continue }
  if (a.scheduled_service !== 'yes') problems.push(`${s.iata}: kein Linienverkehr laut OurAirports (${a.name})`)
  if (a.type !== 'large_airport') notes.push(`${s.iata}: ${a.type} (${a.name})`)
  if (!(a.iso_country in countries)) problems.push(`${s.iata}: Land ${a.iso_country} fehlt in countries.json`)
  if (!['standard', 'sommer', 'winter'].includes(s.season)) problems.push(`${s.iata}: unbekanntes Saisonprofil ${s.season}`)
  const population = Number(s.population)
  if (!(population > 0)) problems.push(`${s.iata}: ungültige Einwohnerzahl ${s.population}`)
  const runwayFt = longestRunwayFt.get(a.id)
  if (!runwayFt) problems.push(`${s.iata}: keine Pistenlänge in runways.csv`)

  airports.push({
    iata: s.iata,
    icao: a.icao_code || a.gps_code || a.ident,
    name: s.name,
    country: a.iso_country,
    lat: Math.round(Number(a.latitude_deg) * 1e4) / 1e4,
    lon: Math.round(Number(a.longitude_deg) * 1e4) / 1e4,
    population,
    runwayLength: runwayFt ? Math.round(runwayFt * 0.3048) : null,
    season: s.season,
  })
}

if (notes.length) console.log(`Hinweis – kein large_airport:\n  ${notes.join('\n  ')}`)
if (problems.length) {
  console.error(`Fehler:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}

const out = {
  _hinweis:
    'Erzeugt von scripts/build-airports.mjs – nicht von Hand bearbeiten. Koordinaten und Pisten: OurAirports (Public Domain), Stand 13.12.2026. Auswahl, Namen, Einwohner (Mio., Näherungswerte) und Saison: data-src/airportSelection.csv. BIP pro Kopf: src/data/countries.json.',
  airports,
}
writeFileSync(join(root, 'src/data/airports.json'), JSON.stringify(out, null, 1) + '\n')
console.log(`${airports.length} Flughäfen nach src/data/airports.json geschrieben.`)
