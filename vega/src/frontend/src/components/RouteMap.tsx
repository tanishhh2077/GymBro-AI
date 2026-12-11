// The route on an OpenStreetMap map. The API already removed the GPS points
// within 200 m of the start and the end (they can reveal a home address), so
// the line starts and ends a little way from where the athlete really did.

import 'leaflet/dist/leaflet.css'
import type { LatLngTuple } from 'leaflet'
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet'
import { colors } from '../theme'

export default function RouteMap({ points }: { points: LatLngTuple[] }) {
  const lats = points.map((p) => p[0])
  const lons = points.map((p) => p[1])
  const bounds: [LatLngTuple, LatLngTuple] = [
    [Math.min(...lats), Math.min(...lons)],
    [Math.max(...lats), Math.max(...lons)],
  ]
  return (
    <MapContainer
      bounds={bounds}
      boundsOptions={{ padding: [20, 20] }}
      scrollWheelZoom={false}
      style={{ height: 280, width: '100%' }}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Polyline positions={points} pathOptions={{ color: colors.series1, weight: 4 }} />
      <CircleMarker center={points[0]} radius={6} pathOptions={{ color: colors.good, fillOpacity: 1 }}>
        <Tooltip>First point shown (the real start is hidden)</Tooltip>
      </CircleMarker>
      <CircleMarker center={points[points.length - 1]} radius={6} pathOptions={{ color: colors.critical, fillOpacity: 1 }}>
        <Tooltip>Last point shown (the real end is hidden)</Tooltip>
      </CircleMarker>
    </MapContainer>
  )
}
