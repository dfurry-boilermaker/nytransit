// The bundled shapes are representative, not timetables. Keep each shuttle
// separate and avoid counting the same station twice at a crossing.
export function lineStops(track) {
  const seen = new Set();
  return track.stops.filter(({station}) => {
    if (seen.has(station)) return false;
    seen.add(station);
    return true;
  });
}

export function complexLevels(stations, station) {
  return stations.filter(s => s.name === station.name && s.borough === station.borough &&
    Math.hypot(s.x-station.x, s.z-station.z) < 400).sort((a,b) => a.depthFt-b.depthFt);
}
