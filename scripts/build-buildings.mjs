// Real NYC building footprints WITH real roof heights, from NYC Open Data
// "Building Footprints" (5zhs-2jue): height_roof + ground_elevation (feet),
// the_geom (lon/lat MultiPolygon). We keep the tallest N so the skyline is
// accurate rather than a uniform field of boxes.
//
// Output: public/data/buildings.json  { count, dropped, buildings:[{ring,base,h}] }

import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '..', 'public', 'data', 'buildings.json');

const LAT0 = 40.758, LON0 = -73.978;
const M_PER_LAT = 111320, M_PER_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const projX = (lon) => (lon - LON0) * M_PER_LON;
const projZ = (lat) => -(lat - LAT0) * M_PER_LAT;
const FT = 0.3048;

// base each building on the same DEM the app renders, so they sit on the ground
const TERRAIN = JSON.parse(readFileSync(join(__dirname, '..', 'public', 'data', 'terrain.json'), 'utf8'));
function ground(x, z) {
  const { xMin, xMax, zMin, zMax, W, H, elev } = TERRAIN;
  const fx = ((x - xMin) / (xMax - xMin)) * (W - 1);
  const fz = ((z - zMin) / (zMax - zMin)) * (H - 1);
  if (fx < 0 || fx > W - 1 || fz < 0 || fz > H - 1) return 4;
  const x0 = Math.floor(fx), z0 = Math.floor(fz);
  const x1 = Math.min(W - 1, x0 + 1), z1 = Math.min(H - 1, z0 + 1);
  const tx = fx - x0, tz = fz - z0;
  const a = elev[z0 * W + x0], b = elev[z0 * W + x1], c = elev[z1 * W + x0], d = elev[z1 * W + x1];
  return Math.max(0, (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz);
}

// All five boroughs, fetched in overlapping regional tiles. A spatially
// balanced selection below keeps recognizable neighborhood density instead of
// retaining only Manhattan's tallest towers.
const REGIONS = [
  ['manhattan', 40.885, -74.030, 40.690, -73.900],
  ['bronx', 40.920, -73.940, 40.780, -73.750],
  ['queens', 40.825, -73.965, 40.535, -73.690],
  ['brooklyn', 40.745, -74.055, 40.560, -73.830],
];
const CAP = 38000;
const CACHE = '/tmp/nyc_buildings_all_boroughs_v2.json';

if (!existsSync(CACHE)) {
  const url = 'https://data.cityofnewyork.us/resource/5zhs-2jue.json';
  const all = new Map();
  console.log('Querying NYC building footprints across all boroughs…');
  for (const [name, n, w, s, e] of REGIONS) {
    for (let offset = 0; ; offset += 50000) {
      const tmp = `/tmp/nyc_${name}_${offset}.json`;
      const where = `height_roof>25 AND within_box(the_geom,${n},${w},${s},${e})`;
      const cmd = `curl -sSL -m 240 --compressed -G "${url}"` +
        ` --data-urlencode '$select=bin,the_geom,height_roof'` +
        ` --data-urlencode '$where=${where}'` +
        ` --data-urlencode '$limit=50000' --data-urlencode '$offset=${offset}' -o "${tmp}"`;
      let page = null;
      if (existsSync(tmp)) {
        try {
          const cached = JSON.parse(readFileSync(tmp, 'utf8'));
          if (Array.isArray(cached)) page = cached;
        } catch { /* refetch invalid partial response */ }
      }
      if (!page) {
        for (let a = 0; a < 5; a++) {
          try {
            execSync(cmd);
            page = JSON.parse(readFileSync(tmp, 'utf8'));
            if (Array.isArray(page)) break;
          } catch { page = null; }
        }
      }
      if (!page) throw new Error(`NYC building fetch failed for ${name}`);
      for (const row of page) all.set(row.bin || `${name}-${offset}-${all.size}`, row);
      console.log(`  ${name}: ${Math.min(offset + page.length, all.size)} rows processed`);
      if (page.length < 50000) break;
    }
  }
  writeFileSync(CACHE, JSON.stringify([...all.values()]));
}

const rows = JSON.parse(readFileSync(CACHE, 'utf8'));
console.log(`  ${rows.length} raw buildings`);

function shoelace(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return Math.abs(a) / 2;
}
function ringCenter(ring) {
  let x = 0, z = 0;
  for (const p of ring) { x += p[0]; z += p[1]; }
  return [x / ring.length, z / ring.length];
}

let builds = [];
for (const r of rows) {
  const h = parseFloat(r.height_roof) * FT; // ft -> m
  if (!(h > 3)) continue;
  const g = r.the_geom;
  if (!g || g.type !== 'MultiPolygon') continue;
  const outer = g.coordinates[0][0];
  if (!outer || outer.length < 4) continue;
  const ring = outer.map(([lon, lat]) => [projX(lon), projZ(lat)]);
  if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
  if (ring.length < 3) continue;
  const area = shoelace(ring);
  if (area < 60) continue;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  builds.push({ ring: ring.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]), base: +ground(cx, cz).toFixed(1), h: +h.toFixed(1) });
}

const total = builds.length;
builds.sort((a, b) => b.h - a.h);

// Preserve the globally important skyline, then retain the tallest buildings
// in every 500 m cell. This makes Upper Manhattan, the Bronx, Queens and
// Brooklyn continuous without sending hundreds of thousands of meshes.
const selected = new Set(builds.slice(0, 6500));
const cells = new Map();
for (const b of builds) {
  const [cx, cz] = ringCenter(b.ring);
  const key = `${Math.floor(cx / 500)},${Math.floor(cz / 500)}`;
  if (!cells.has(key)) cells.set(key, []);
  const bucket = cells.get(key);
  if (bucket.length < 14) bucket.push(b);
}
for (const bucket of cells.values()) for (const b of bucket) selected.add(b);
builds = [...selected].sort((a, b) => b.h - a.h).slice(0, CAP);
const dropped = Math.max(0, total - builds.length);

// --- New Jersey waterfront (OSM): Jersey City, Hoboken, Weehawken skylines ---
const NJ_CACHE = '/tmp/nj_buildings.json';
const NJ_BBOX = '40.700,-74.090,40.790,-74.010'; // S,W,N,E
if (!existsSync(NJ_CACHE)) {
  const q = `[out:json][timeout:120];(way[building](${NJ_BBOX}););out geom;`;
  writeFileSync('/tmp/nj_q.txt', q);
  for (const ep of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
    try { execSync(`curl -sSL -m 180 --data-urlencode "data@/tmp/nj_q.txt" "${ep}" -o "${NJ_CACHE}"`); if (readFileSync(NJ_CACHE, 'utf8').includes('"elements"')) break; } catch { /* retry */ }
  }
}
let nj = [];
try {
  const osm = JSON.parse(readFileSync(NJ_CACHE, 'utf8'));
  for (const el of osm.elements) {
    if (!el.geometry || el.geometry.length < 4) continue;
    const ring = el.geometry.map((g) => [projX(g.lon), projZ(g.lat)]);
    if (ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) ring.pop();
    if (ring.length < 3) continue;
    const area = shoelace(ring);
    if (area < 90) continue;
    const t = el.tags || {};
    let h = t.height ? parseFloat(t.height) : (t['building:levels'] ? parseFloat(t['building:levels']) * 3.5 : null);
    if (!h || !(h > 0)) h = Math.min(38, 6 + Math.sqrt(area) * 0.5);
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    nj.push({ ring: ring.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]), base: +ground(cx, cz).toFixed(1), h: +h.toFixed(1) });
  }
} catch { console.warn('NJ building fetch unavailable'); }
nj.sort((a, b) => b.h - a.h);
nj = nj.slice(0, 3500);
console.log(`  New Jersey buildings: ${nj.length}`);
builds = builds.concat(nj);

writeFileSync(OUT, JSON.stringify({ count: builds.length, nycCount: builds.length - nj.length, dropped, buildings: builds }));
const kb = (readFileSync(OUT).length / 1024).toFixed(0);
console.log(`Wrote ${OUT}  (${kb} KB)  ${builds.length} buildings kept, ${dropped} shorter ones dropped`);
console.log(`  tallest: ${builds[0].h} m, median-ish: ${builds[Math.floor(builds.length / 2)].h} m`);
