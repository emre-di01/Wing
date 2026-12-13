import type { AircraftType, Airport } from './types'

/** Kann der Typ die Strecke nonstop fliegen und auf beiden Pisten starten/landen? */
export function canOperate(type: AircraftType, a: Airport, b: Airport, distanceKm: number): boolean {
  return (
    type.rangeKm >= distanceKm &&
    a.runwayLength >= type.minRunway &&
    b.runwayLength >= type.minRunway
  )
}

/** Blockzeit in Stunden: Reiseflug plus 0,5 h für Rollen, Start und Landung. */
export function blockHours(type: AircraftType, distanceKm: number): number {
  return distanceKm / type.speedKmh + 0.5
}
