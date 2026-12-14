import * as THREE from 'three';
import { surfaceScale } from './stations.js';

// Local metres, +X east, +Z south. Heights above a site's ground are always
// 1:1, even though the relief beneath the buildings is exaggerated.
export function center(ring) {
  let x=0, z=0;
  for (const p of ring) { x+=p[0]; z+=p[1]; }
  return [x/ring.length,z/ring.length];
}

// Site coordinates identify a single source footprint, never a whole block.
// Horizontal sections are schematic. Each row gives height, full width,
// full depth and optional setbacks along the local street and avenue axes.
const sites = [
  { id:'wtc', x:-2966,z:5008, h:541.3, roof:417 },
  { id:'empire', x:-651,z:1060, h:443.2, podium:25,
    tiers:[[25,103,51],[51,86,49],[72,71,46],[91,57,43],[263,52,39],[288,42,33],[307,34,28],[320,28,24],[332,19,18],[370,11,11],[381,13,13]] },
  { id:'chrysler', x:223,z:710, h:319, podium:48,
    tiers:[[48,50,43],[80,43,39],[125,35,33],[213,31,30],[235,27,26],[245,23,23]] },
  { id:'vanderbilt', x:-46,z:560, h:427,
    slope:[[0,64,59],[44,64,59],[300,40,39],[358,34,33],[358,24,25,4],[381,23,24,4],[381,13,14,8],[397,12,13,8]] },
  { id:'park270', x:170,z:223, h:423,
    tiers:[[25,48,31],[135,111,58],[220,95,58],[297,78,57],[367,61,56],[423,44,54]] },
  { id:'edge', x:-1920,z:442,h:387,podium:40,
    slope:[[40,94,69],[90,88,67],[220,71,58,3],[334,57,51,6],[367,54,48,6],[387,40,4,0,-21]] },
  { id:'park432',x:510,z:-406,h:425.5,podium:14,tiers:[[425.5,28.35,28.35]] },
  { id:'steinway',x:37,z:-779,h:435.3,podium:58,
    tiers:[[238,18.3,31],[282,18.3,28,0,-1.5],[321,18.3,24,0,-3.5],
      [355,18.3,20,0,-5.5],[384,18.3,16,0,-7.5],[406,18.3,12,0,-9.5],
      [422,18.3,8,0,-11.5],[435.3,18.3,4,0,-13.5]] },
  { id:'centralPark',x:-261,z:-934,h:472.4,podium:32,
    tiers:[[87,39,44,-5],[217,51,44,1],[307,46,42,3],[401,42,40,5],[472.4,40,36,6]] }
];

export function matchSites(list) {
  const matches = new Map();
  for (const site of sites) {
    let best, score = Infinity;
    for (const b of list) {
      if (b.h < (site.id==='park270' ? 205 : site.h*0.74)) continue;
      const [x,z] = center(b.ring);
      const d = Math.hypot(x-site.x,z-site.z);
      if (d < score && d < (site.id==='edge' ? 85 : 43)) { best=b; score=d; }
    }
    if (best) matches.set(best,site);
  }
  return matches;
}

// Emit walls and roof directly, without allocating an ExtrudeGeometry and
// buffers per building. Earcut handles concave footprint polygons.
export function buildingGeometry(list, matches) {
  const vertices = [];
  for (const b of list) {
    const h = matches.has(b) ? matches.get(b).podium : b.h;
    if (!h || b.ring.length < 3) continue;
    const ring = b.ring.map(([x,z])=>new THREE.Vector2(x,z));
    if (!THREE.ShapeUtils.isClockWise(ring)) ring.reverse();
    const top = b.base*surfaceScale+h, bottom = b.base*surfaceScale-2;
    for (const [a,c,d] of THREE.ShapeUtils.triangulateShape(ring,[])) {
      // Earcut returns positive signed area in X/Z, which faces down in 3D.
      for (const i of [a,d,c]) vertices.push(ring[i].x,top,ring[i].y);
    }
    for (let i=0;i<ring.length;i++) {
      const a=ring[i], b=ring[(i+1)%ring.length];
      vertices.push(a.x,bottom,a.y,b.x,bottom,b.y,b.x,top,b.y,
                    a.x,bottom,a.y,b.x,top,b.y,a.x,top,a.y);
    }
  }
  return geometry(vertices);
}

function geometry(vertices) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.computeVertexNormals();
  return geo;
}

export function towerGeometry(site,base) {
  const vertices=[];
  const tri=(a,b,c)=>vertices.push(...a,...b,...c);
  const rect=([y,w,d,x=0,z=0])=>[[x-w/2,y,z-d/2],[x-w/2,y,z+d/2],
    [x+w/2,y,z+d/2],[x+w/2,y,z-d/2]];
  function join(lower,upper) {
    for (let i=0;i<lower.length;i++) {
      const j=(i+1)%lower.length;
      tri(lower[i],lower[j],upper[j]); tri(lower[i],upper[j],upper[i]);
    }
  }
  function cap(ring) {
    for (let i=1;i<ring.length-1;i++) tri(ring[0],ring[i],ring[i+1]);
  }
  function prism(from,to) {
    join(rect(from),rect(to));
    cap(rect(to));
  }
  function spire(y,top,r,rt) {
    const circle=(v,radius)=>Array.from({length:16},(_,i)=>{
      const angle=-i*Math.PI/8;
      return [radius*Math.cos(angle),v,radius*Math.sin(angle)];
    });
    join(circle(y,r),circle(top,rt));
    cap(circle(top,rt));
  }
  if (site.tiers) {
    let y=site.podium || 0;
    for (const tier of site.tiers) {
      prism([y,...tier.slice(1)],tier);
      y=tier[0];
    }
  }
  if (site.slope) {
    for (let i=1;i<site.slope.length;i++) join(rect(site.slope[i-1]),rect(site.slope[i]));
    cap(rect(site.slope.at(-1)));
  }
  if (site.id==='wtc') {
    // Four base corners and four roof corners form eight triangular planes.
    const baseRing=rect([56,61,61]);
    join(rect([0,61,61]),baseRing);
    const roof=baseRing.map(([x,,z],i)=>[(x+baseRing[(i+1)%4][0])/2,site.roof,(z+baseRing[(i+1)%4][2])/2]);
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      tri(baseRing[i],baseRing[j],roof[i]); tri(roof[i],baseRing[j],roof[j]);
    }
    cap(roof);
    spire(417,426,12,11); spire(426,site.h,2.6,0.65);
  }
  if (site.id==='chrysler') {
    for (let i=0;i<7;i++) spire(245+7*i,252+7*i,14-i*1.75,11-i*1.55);
    spire(294,site.h,2.6,0.2);
  }
  if (site.id==='empire') {
    spire(381,398,3.5,3); spire(398,423,2.2,1.5); spire(423,site.h,1,0.4);
  }
  if (site.id==='vanderbilt') prism([397,2,2,8],[site.h,0.6,0.6,8]);
  if (site.id==='edge') {
    const deck=[[24,335,25],[57,335,10],[24,335,-13]];
    const underside=deck.map(([x,y,z])=>[x,y-3,z]);
    join(underside,deck); cap(deck); cap(underside.reverse());
  }
  if (site.id==='park270') {
    for (const sign of [-1,1]) for (const x of [-43,-22,0,22,43]) {
      prism([0,2,2,x*0.5,14*sign],[25,3,3,x,27*sign]);
    }
  }
  if (site.id==='park432') {
    for (const y of [94,151,208,265,322,379]) prism([y,28.9,28.9],[y+2,28.9,28.9]);
  }
  const geo=geometry(vertices);
  geo.rotateY(-0.509);
  geo.translate(site.x,base*surfaceScale,site.z);
  return geo;
}
