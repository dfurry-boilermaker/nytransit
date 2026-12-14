import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import data from '../public/data/buildings.json' with { type: 'json' };
import transit from '../public/data/transit.json' with { type: 'json' };
import { skylineSource, sampleSkyline } from '../scripts/skyline.mjs';
import { buildingGeometry, matchSites, towerGeometry } from '../src/buildings.js';
import { surfaceScale } from '../src/stations.js';

const source = skylineSource(data,transit.boroughs);
test('Lower Manhattan has only one World Trade Center footprint above 400m', () => {
  assert.equal(source.filter(({building,x,z}) =>
    building.h > 400 && Math.hypot(x+2966,z-5008)<80).length,1);
});

test('both footprint winding orders produce outward walls and upward roofs', () => {
  const ring = [[0,0],[10,0],[10,20],[0,20]];
  for (const points of [ring,ring.slice().reverse()]) {
    const geo = buildingGeometry([{ring:points,h:80,base:12}],new Map());
    const {normal,position} = geo.attributes;
    for (let i=0;i<position.count;i++) {
      if (normal.getY(i)) assert.equal(normal.getY(i),1);
      else assert.ok(normal.getX(i)*(position.getX(i)-5)+normal.getZ(i)*(position.getZ(i)-10)>0);
    }
    geo.computeBoundingBox();
    assert.equal(geo.boundingBox.max.y,12*surfaceScale+80);
  }
});

for (const mobile of [true,false]) {
  test((mobile?'mobile':'desktop')+' preserves all nine landmarks and physical heights', () => {
    const list = sampleSkyline(source,mobile);
    const matches = matchSites(list);
    assert.equal(matches.size,9);
    for (const [b,site] of matches) {
      const geo=towerGeometry(site,b.base);
      geo.computeBoundingBox();
      assert.ok(Math.abs(geo.boundingBox.max.y-b.base*surfaceScale-site.h)<0.001,site.id);
      assert.ok(geo.attributes.normal.array.every(Number.isFinite));
      const mesh = new THREE.Mesh(geo,new THREE.MeshBasicMaterial());
      const ray = new THREE.Raycaster(new THREE.Vector3(site.x,1000,site.z),new THREE.Vector3(0,-1,0));
      assert.ok(ray.intersectObject(mesh).length>0,site.id+' roof');
      const height = b.base*surfaceScale+site.h*0.4;
      ray.set(new THREE.Vector3(site.x,height,site.z+200),new THREE.Vector3(0,0,-1));
      const hit=ray.intersectObject(mesh)[0];
      assert.ok(hit && hit.distance<200,site.id+' front');
    }
    for (let i=0;i<list.length;i+=300) {
      const geo=buildingGeometry(list.slice(i,i+300),matches);
      assert.ok(geo.attributes.position.array.every(Number.isFinite));
    }
  });
}
