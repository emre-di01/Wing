const EARTH_RADIUS_KM = 6371
const toRad = (deg: number) => (deg * Math.PI) / 180
const toDeg = (rad: number) => (rad * 180) / Math.PI

export interface LatLon {
  lat: number
  lon: number
}

/** Großkreisdistanz in km (Haversine). */
export function distanceKm(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Punkte entlang des Großkreises von a nach b als [lon, lat].
 * Längengrade werden fortlaufend gehalten (auch über 180° hinaus),
 * damit Routen über die Datumsgrenze auf der Karte nicht springen.
 */
export function greatCirclePoints(a: LatLon, b: LatLon, segments = 64): [number, number][] {
  const φ1 = toRad(a.lat)
  const λ1 = toRad(a.lon)
  const φ2 = toRad(b.lat)
  const λ2 = toRad(b.lon)
  const δ = distanceKm(a, b) / EARTH_RADIUS_KM
  if (δ === 0) return [[a.lon, a.lat]]

  const points: [number, number][] = []
  for (let i = 0; i <= segments; i++) {
    const f = i / segments
    const A = Math.sin((1 - f) * δ) / Math.sin(δ)
    const B = Math.sin(f * δ) / Math.sin(δ)
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2)
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2)
    const z = A * Math.sin(φ1) + B * Math.sin(φ2)
    const lat = toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)))
    let lon = toDeg(Math.atan2(y, x))
    if (points.length > 0) {
      const prev = points[points.length - 1][0]
      while (lon - prev > 180) lon -= 360
      while (lon - prev < -180) lon += 360
    }
    points.push([lon, lat])
  }
  return points
}
