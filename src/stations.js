// Feet below local street. See the station layout / relative depths sections:
// https://en.wikipedia.org/wiki/Times_Square%E2%80%9342nd_Street_station
// https://en.wikipedia.org/wiki/Grand_Central%E2%80%9342nd_Street_station
const platformDepths = {
  'Times Sq-42 St': { S: 20, 1: 40, N: 50, 7: 60 },
  'Grand Central-42 St': { S: 20, 4: 50, 7: 80 },
};

export const surfaceScale = 3;
export const undergroundScale = 18;
export const worldY = y => y * (y < 0 ? undergroundScale : surfaceScale);

function platform(s) {
  const known = s.routes.map(r => platformDepths[s.name]?.[r]).find(Boolean);
  let depthFt = known ?? s.depthFt;
  // Estimated separation. The Canarsie line passes underneath the other two.
  if (s.name === '14 St-Union Sq' && s.routes.includes('L')) depthFt = 50;
  // The source's 105 ft estimate belongs to the IRT, not the IND.
  if (s.name === '168 St-Washington Hts' && s.routes.includes('1')) depthFt = 105;
  if (s.name === '168 St' && s.routes.includes('A')) depthFt = 25;
  // PATH source heights are relative to sea level.
  if (s.routes.includes('PATH') && s.y < 0) depthFt = Math.round((s.ground - s.y) / 0.3048);
  const y = depthFt ? s.ground - depthFt * 0.3048 : s.y;
  const street = worldY(s.ground);
  const height = street + (y - s.ground) * (depthFt ? undergroundScale : 8);
  return { ...s, depthFt, y, street, height, documented: !!known, angle: 0, distance: Infinity };
}

function routeCode(id) {
  if (id.startsWith('PATH-')) return 'PATH';
  if (['GS', 'FS', 'H'].includes(id)) return 'S';
  return id === 'SI' ? 'SIR' : id.replace(/X$/, '');
}

// Project onto segments, not just sampled vertices. Long straight stretches
// can have very few samples even when they pass directly through a station.
function project(s, points, lengths) {
  let best = { distance: Infinity };
  for (let i = 1; i < points.length; i++) {
    const [x,,z] = points[i-1], dx = points[i][0]-x, dz = points[i][2]-z;
    const length = lengths[i]-lengths[i-1];
    if (!length) continue;
    const t = Math.max(0, Math.min(1, ((s.x-x)*dx + (s.z-z)*dz) / (length*length)));
    const distance = Math.hypot(x + t*dx - s.x, z + t*dz - s.z);
    if (distance < best.distance) best = { distance, angle: Math.atan2(-dz, dx), at: lengths[i-1] + length*t };
  }
  return best;
}

export function stationModel(data) {
  const stations = data.stations.map(platform);
  const tracks = [...data.routes, ...data.path].map(route => {
    const points = route.points, lengths = [0];
    for (let i = 1; i < points.length; i++) {
      lengths.push(lengths[i-1] + Math.hypot(points[i][0]-points[i-1][0], points[i][2]-points[i-1][2]));
    }
    const stops = [];
    for (const s of stations) {
      if (!s.routes.includes(routeCode(route.id))) continue;
      const p = project(s, points, lengths);
      if (p.distance < s.distance) Object.assign(s, { angle: p.angle, distance: p.distance });
      if (p.distance < 95) stops.push({ at: p.at, station: s });
    }
    stops.sort((a,b) => a.at-b.at);
    // Add flat approaches at platforms and interpolate between adjacent
    // stops. Preserve the baked river crossings away from platforms.
    const samples = new Set(lengths);
    for (const { at } of stops) {
      for (const delta of [-90, -65, 0, 65, 90]) samples.add(Math.max(0, Math.min(lengths.at(-1), at+delta)));
    }
    let i = 1, j = 0;
    const path = [...samples].sort((a,b) => a-b).map(d => {
      while (lengths[i] < d) i++;
      while (j < stops.length && stops[j].at < d) j++;
      const a = points[i-1], b = points[i];
      const t = (d-lengths[i-1]) / (lengths[i]-lengths[i-1] || 1);
      const mix = k => a[k] + t*(b[k]-a[k]);
      const left = stops[j-1], right = stops[j];
      let y = worldY(mix(1));
      if (left || right) {
        const gap = Math.min(d-(left?.at ?? -Infinity), (right?.at ?? Infinity)-d);
        const f = left && right ? Math.max(0, Math.min(1, (d-left.at-90)/Math.max(1,right.at-left.at-180))) : 0;
        const start = (left || right).station.height;
        const level = start + f*((right || left).station.height-start);
        const blend = Math.max(0, Math.min(1, (gap-90)/220));
        if (left && right && right.at-left.at < 2000) y = Math.min(level, y);
        y = level + blend*(y-level);
      }
      return [mix(0), y, mix(2)];
    });
    return { ...route, points: path, stops };
  });
  // Some branches are missing from the representative route shapes.
  for (const s of stations) {
    if (s.distance < 95) continue;
    let nearest = Infinity;
    for (const other of stations) {
      if (other === s || !other.routes.some(r => s.routes.includes(r))) continue;
      const d = Math.hypot(other.x-s.x, other.z-s.z);
      if (d < nearest) { nearest = d; s.angle = Math.atan2(s.z-other.z, other.x-s.x); }
    }
  }
  return { stations, tracks };
}
