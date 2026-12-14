# NYTransit

An interactive **3D map of New York City transit** — the subway shown at its
estimated depth below the streets, the PATH tubes crossing under the Hudson to New
Jersey, surface buses on the ground, and the Manhattan skyline above — all
viewed from the harbor, from the vantage of the Statue of Liberty.

Choose **Lines** to isolate a mapped segment. Drag along the profile or
use its arrows to highlight a station, then select its name for a 3D section.
The dashed reference represents local street level. The profile connects
station estimates and does not represent surveyed grades or service patterns.

Open **Times Square** to rotate the four platform levels. Select a platform
or route badge to highlight it. The grid represents the street. Platform
furniture, rails and dimensions are schematic.

Use **Search map** to explore by station, borough, route or bridge name. The optional
intro groups modern lines by era in an illustrative sequence. It skips
automatically when reduced motion is enabled. The map uses static data.

![NYTransit](docs/preview.png)

## What you're looking at

- **Terrain** — interpolated elevation samples with 10 m contours and stronger
  50 m contours. Borough polygons refine the shoreline around NYC. Elevation
  samples trace neighboring land outside the city. Narrow channels and piers
  smaller than the roughly 42 m coastal grid may still be simplified.
- **Subway lines** — real MTA route geometry and official colors, draped at each
  station's modeled depth and diving into the under-river tubes.
- **PATH** — the trans-Hudson tubes to Jersey City, Hoboken and Newark
  (dashed cyan), descending ~97 ft below sea level mid-river.
- **Bridges & the Roosevelt Island Tram** — the East River, Harlem River and
  Hudson crossings use schematic centerlines, terrain-aware approaches and
  individual suspension, cantilever, arch and aerial tram models. RFK depicts
  the Queens suspension span. Search for **bridge** to inspect the spans.
  Mapped subway paths that use the Manhattan and Williamsburg bridges share
  deck geometry. The GWB deck is raised to meet the exaggerated Palisades.
- **Water and riverbeds** — the water surface and ground share a shoreline.
  Where elevation samples lack depth, the map estimates a sloping riverbed
  from distance to shore. Section cuts the same terrain along the L train
  crossing between Manhattan and Brooklyn. Tunnel clearance is modeled and
  vertical distances are exaggerated.
- **Stations** — colored by their elevation vs. sea level. Hover (or tap) for
  lines, structure, depth below street, and elevation.
- **Buildings** — Vite generates two skyline samples from the full footprint
  dataset, keeping tall towers and neighborhood high points. Buildings load
  progressively after the map starts. The terrain is exaggerated, but building
  heights use the same scale as horizontal distances. Skyline view uses
  opaque buildings. City view keeps them translucent for subway exploration.
  Restart Vite after rebuilding the data.
- **Landmarks** use nine hand-modeled silhouettes. Setbacks, facade details
  and crowns are approximations. Reference material includes
  [One World Trade Center](https://www.som.com/projects/one-world-trade-center/),
  [Empire State Building](https://www.esbnyc.com/about/facts-figures),
  [Edge](https://www.kpf.com/project/edge) and
  [432 Park Avenue](https://www.vinoly.com/works/432-park-avenue/).
- **Station levels** — platforms are schematic, aligned to nearby route
  geometry where available. Vertical distances are exaggerated relative
  to the local street. White bars indicate street height. Times Square
  and Grand Central use published platform depths. Most others are estimates.

## Run locally

```bash
npm install
npm run dev
```

## Build for production

```bash
node --test        # station finder regression tests
npm run build      # -> dist/  (static, self-contained)
node scripts/standalone.mjs  # optional offline dist/NYTransit.html
npm run preview
```

Deploys to **Vercel** as a static site with no backend — all data is pre-baked
into `public/data/*.json`, so the browser only requests same-origin static files.
`vercel.json` sets a strict Content-Security-Policy and hardening headers.

## Regenerating the data (optional)

The committed `public/data/*.json` is all the app needs. To rebuild it from
source (requires network):

```bash
npm run data       # or run individually:
node scripts/build-terrain.mjs     # DEM elevation tiles         -> terrain.json
node scripts/build-buildings.mjs   # NYC + NJ building footprints -> buildings.json
node scripts/build-bridges.mjs     # bridge & tram geometry       -> crossings.json
node scripts/build-data.mjs        # MTA + GTFS + PATH            -> transit.json
```

## Data sources

- MTA Subway Stations (data.ny.gov) — structure type, coordinates, routes
- MTA GTFS static feed — line shapes and official colors
- Terrarium DEM elevation tiles (AWS `elevation-tiles-prod`)
- NYC Open Data Building Footprints (`5zhs-2jue`) — footprints + roof heights
- OpenStreetMap (via Overpass) — New Jersey buildings
- Bridge references include [NYC DOT](https://www.nyc.gov/html/dot/html/infrastructure/queensboro-bridge.shtml),
  [Port Authority](https://www.panynj.gov/bridges-tunnels/en/george-washington-bridge/facts-info.html)
  and [STRUCTURE](https://www.structuremag.org/article/engineering-history-gustav-lindenthals-new-york-city-hell-gate-bridge-1917/).
- Depths — Wikipedia (deep stations & river tunnels) + a cut-and-cover heuristic

Depths, ground elevations and building heights are **approximate** — this is a
visualization, not an engineering reference.
