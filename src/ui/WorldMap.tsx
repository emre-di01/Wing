import { useEffect, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerSource from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw'
import { greatCirclePoints } from '../engine/geo'
import type { Airport } from '../engine/types'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'

// MapLibre sucht seinen Worker relativ zur eigenen Datei; unter Vite klappt das nicht.
// Deshalb wird der Worker-Code unverändert eingebunden und als Blob-URL übergeben.
maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })))

interface Props {
  airports: Airport[]
  origin: Airport
  destination: Airport
  onAirportClick: (iata: string) => void
}

function airportsGeoJson(airports: Airport[], origin: Airport, destination: Airport) {
  return {
    type: 'FeatureCollection' as const,
    features: airports.map((a) => ({
      type: 'Feature' as const,
      properties: {
        iata: a.iata,
        name: a.name,
        role: a.iata === origin.iata ? 'origin' : a.iata === destination.iata ? 'destination' : 'none',
        size: Math.sqrt(a.population),
      },
      geometry: { type: 'Point' as const, coordinates: [a.lon, a.lat] },
    })),
  }
}

function routeGeoJson(origin: Airport, destination: Airport) {
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: greatCirclePoints(origin, destination) },
  }
}

/** Karte so ausrichten, dass die Route neben dem Seitenpanel (bzw. darüber auf dem Handy) sichtbar ist. */
function fitRoute(m: maplibregl.Map, origin: Airport, destination: Airport) {
  const pts = greatCirclePoints(origin, destination)
  const bounds = pts.reduce(
    (b, p) => b.extend(p),
    new maplibregl.LngLatBounds(pts[0], pts[0]),
  )
  const mobile = window.innerWidth <= 640
  const padding = mobile
    ? { top: 40, bottom: window.innerHeight * 0.55 + 20, left: 30, right: 30 }
    : { top: 60, bottom: 60, left: 400, right: 60 }
  m.fitBounds(bounds, { padding, maxZoom: 5, duration: 800 })
}

export function WorldMap({ airports, origin, destination, onAirportClick }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const loaded = useRef(false)
  const clickRef = useRef(onAirportClick)
  const latest = useRef({ airports, origin, destination })
  useEffect(() => {
    clickRef.current = onAirportClick
    latest.current = { airports, origin, destination }
  })

  useEffect(() => {
    if (!container.current) return
    const m = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL,
      center: [20, 40],
      zoom: 2.2,
      attributionControl: { compact: true },
    })
    map.current = m

    m.on('load', () => {
      const { airports, origin, destination } = latest.current
      m.addSource('route', { type: 'geojson', data: routeGeoJson(origin, destination) })
      m.addLayer({
        id: 'route',
        type: 'line',
        source: 'route',
        paint: { 'line-color': '#2563eb', 'line-width': 3, 'line-dasharray': [2, 1] },
      })
      m.addSource('airports', { type: 'geojson', data: airportsGeoJson(airports, origin, destination) })
      m.addLayer({
        id: 'airports',
        type: 'circle',
        source: 'airports',
        paint: {
          'circle-radius': ['+', 3, ['*', 1.2, ['get', 'size']]],
          'circle-color': [
            'match', ['get', 'role'],
            'origin', '#2563eb',
            'destination', '#dc2626',
            '#475569',
          ],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.5,
        },
      })
      m.addLayer({
        id: 'airport-labels',
        type: 'symbol',
        source: 'airports',
        layout: {
          'text-field': ['get', 'iata'],
          'text-size': 11,
          'text-offset': [0, 1.2],
          'text-anchor': 'top',
          'text-font': ['Noto Sans Bold'],
        },
        paint: { 'text-color': '#0f172a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
      })
      m.on('click', 'airports', (e) => {
        const iata = e.features?.[0]?.properties?.iata
        if (typeof iata === 'string') clickRef.current(iata)
      })
      m.on('mouseenter', 'airports', () => (m.getCanvas().style.cursor = 'pointer'))
      m.on('mouseleave', 'airports', () => (m.getCanvas().style.cursor = ''))
      loaded.current = true
      fitRoute(m, origin, destination)
    })

    return () => {
      loaded.current = false
      m.remove()
    }
    // Karte nur einmal anlegen; Updates laufen über den zweiten Effekt.
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m || !loaded.current) return
    ;(m.getSource('route') as GeoJSONSource | undefined)?.setData(routeGeoJson(origin, destination))
    ;(m.getSource('airports') as GeoJSONSource | undefined)?.setData(
      airportsGeoJson(airports, origin, destination),
    )
    fitRoute(m, origin, destination)
  }, [airports, origin, destination])

  return <div ref={container} className="map" />
}
