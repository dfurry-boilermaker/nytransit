// Rebuild deterministic crossing geometry without relying on partial OSM ways.
import { readFileSync,writeFileSync } from 'node:fs';
import { crossingsFor } from '../src/crossings.js';
import { surfaceScale } from '../src/stations.js';
const dir=new URL('../public/data/',import.meta.url);
const terrain=JSON.parse(readFileSync(new URL('terrain.json',dir)));
const bridges=crossingsFor(terrain,surfaceScale);
writeFileSync(new URL('crossings.json',dir),JSON.stringify(bridges,(_,v)=>typeof v==='number'?+v.toFixed(6):v));
