// The route's GPS points from an activity stream, without the hidden (null) ones.

import type { LatLngTuple } from 'leaflet'

export function routePoints(samples: Record<string, (number | null)[]>): LatLngTuple[] {
  const lat = samples.lat ?? []
  const lon = samples.lon ?? []
  const points: LatLngTuple[] = []
  for (let i = 0; i < Math.min(lat.length, lon.length); i++) {
    const a = lat[i]
    const b = lon[i]
    if (a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b)) points.push([a, b])
  }
  return points
}
