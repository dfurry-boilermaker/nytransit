import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../public/data/transit.json' with {type:'json'};
import terrain from '../public/data/terrain.json' with {type:'json'};
import spans from '../public/data/crossings.json' with {type:'json'};
import {relief,fitTunnels} from '../src/earth.js';
import {landscape} from '../src/landscape.js';
import {stationModel,worldY} from '../src/stations.js';
import {riverProfile,riverSection} from '../src/river-section.js';

const r=relief(terrain,data.boroughs,4,data.stations);
const {ground,group}=landscape(r);
const {tracks}=stationModel(data);

test('stations, bridge ends and Roosevelt Island remain dry across the river channels',()=>{
  for(const s of data.stations) assert.ok(r.at(s.x,s.z)>0,s.name);
  for(const span of spans) {
    for(const [x,,z] of [span.points[0],span.points.at(-1)]) assert.ok(r.at(x,z)>0,span.id);
  }
  assert.ok(r.at(2015,76)>0);
  for(const [x,z] of [[-4200,8200],[-2600,0],[900,3800]]) assert.ok(r.at(x,z)<0,String(x));
});

test('water covers only submerged triangles and shares the zero contour',()=>{
  const h=ground.attributes.elevation.array;
  const floor=ground.index.array;
  const sea=group.children[2].geometry.index.array;
  const shore=group.children[3].geometry.index.array;
  assert.ok(shore.length && sea.length);
  assert.ok(shore.every(i=>h[i]===0));
  assert.ok(sea.every(i=>h[i]<=0));
  let wet=0;
  for(let i=0;i<floor.length;i+=3) {
    const a=h[floor[i]],b=h[floor[i+1]],c=h[floor[i+2]];
    if(Math.min(a,b,c)<0) {
      assert.ok(Math.max(a,b,c)<=0);
      wet+=3;
    }
  }
  assert.equal(wet,sea.length);
});

test('tunnel samples stay below the modeled East River bed',()=>{
  for(const id of ['N','R','W','L']) {
    const points=fitTunnels(tracks.find(t=>t.id===id),r);
    const wet=points.filter(([x,,z])=>x>=-2500 && x<=3500 && z>=-1300 && z<=8300 && r.at(x,z)<0);
    assert.ok(wet.length,id);
    for(const [x,y,z] of wet) assert.ok(y<worldY(r.at(x,z)),id);
  }
});

test('section cuts both banks and renders a finite tunnel profile',()=>{
  const l=tracks.find(t=>t.id==='L');
  const track={...l,points:fitTunnels(l,r)};
  const {section,length,tube}=riverProfile(ground,track);
  assert.equal(section[0][0],-length/2);
  assert.equal(section.at(-1)[0],length/2);
  assert.ok(section[0][1]>0 && section.at(-1)[1]>0);
  assert.equal(section.filter(([,y])=>y===0).length,2);
  for(const [x,y] of section) {
    const i=tube.findIndex(([d])=>d>=x);
    if(i<=0) continue;
    const [a,b]=tube[i-1],[c,d]=tube[i];
    assert.ok(b+(d-b)*(x-a)/(c-a)<y);
  }
  const {scene}=riverSection(ground,track);
  for(const mesh of scene.children.filter(o=>o.isMesh)) {
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
});
