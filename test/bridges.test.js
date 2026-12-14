import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../public/data/transit.json' with {type:'json'};
import terrain from '../public/data/terrain.json' with {type:'json'};
import baked from '../public/data/crossings.json' with {type:'json'};
import {crossingsFor,routeOnDeck,groundAt} from '../src/crossings.js';
import {bridgeMesh} from '../src/bridges.js';
import {stationModel,surfaceScale} from '../src/stations.js';

test('snapshot matches the projected terrain and span definitions',()=>{
  const current=crossingsFor(terrain,surfaceScale);
  assert.deepEqual(baked,JSON.parse(JSON.stringify(current,(_,v)=>typeof v==='number'?+v.toFixed(6):v)));
});

test('all nine alignments cross water, progress continuously and land on both shores',()=>{
  assert.equal(baked.length,9);
  for(const c of baked){
    const [a,,b]=c.points[0], [x,,z]=c.points.at(-1);
    assert.ok(Math.hypot(x-a,z-b)>900,c.id);
    assert.ok(c.samples.every(([d],i)=> !i || d>c.samples[i-1][0]),c.id);
    assert.ok(c.points.some(([x,,z])=>groundAt(terrain,x,z)<2),c.id);
    for (const [x,y,z] of [c.points[0],c.points.at(-1)]) {
      const ground=groundAt(terrain,x,z)*surfaceScale;
      assert.ok(ground>0 && Math.abs(y-ground)<10,c.id);
    }
    for(const d of c.supports) assert.ok(c.samples.some(([x])=>x===d),c.id);
    const mesh=bridgeMesh(c,terrain);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite),c.id);
    assert.ok(mesh.boundingSphere.radius>450,c.id);
  }
});

test('bridge services follow the road axis above the deck in either direction',()=>{
  const changed=[];
  for(const track of stationModel(data).tracks) {
    const path=routeOnDeck(track,baked);
    if(path===track.points) continue;
    changed.push(track.id);
    const c=baked.find(s=>s.id===('BDQ'.includes(track.id)?'br-mn':'br-wb'));
    for(const [x,h,z] of c.points) {
      assert.ok(path.some(([a,y,b])=>Math.hypot(a-x,b-z)<c.width/2 && Math.abs(y-h-7)<0.01),track.id);
    }
  }
  assert.deepEqual(changed.sort(),['B','D','J','M','Q','Z']);
});
