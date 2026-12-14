import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stationModel } from '../src/stations.js';
import { buildPlatforms } from '../src/platforms.js';

const data = JSON.parse(readFileSync(new URL('../public/data/transit.json', import.meta.url)));
const { stations, tracks } = stationModel(data);

test('every station has a finite transform and underground platforms sit below the street', () => {
  assert.equal(stations.length, data.stations.length);
  for (const s of stations) {
    assert.ok([s.x,s.z,s.angle,s.street,s.height].every(Number.isFinite), s.name);
    if (s.depthFt) assert.ok(s.height < s.street, s.name);
  }
  for (const track of tracks) assert.ok(track.points.flat().every(Number.isFinite), track.id);
});

test('midtown platforms stack and tracks meet the correct levels', () => {
  for (const [name, expected] of [['Times Sq-42 St',[20,40,50,60]], ['Grand Central-42 St',[20,50,80]]]) {
    const levels = stations.filter(s => s.name === name).sort((a,b) => b.height-a.height);
    assert.deepEqual(levels.map(s => s.depthFt), expected);
    for (const s of levels) {
      for (const route of s.routes) {
        const track = tracks.find(r => r.id === (route === 'S' ? 'GS' : route));
        assert.ok(track.points.some(([x,y,z]) => Math.hypot(s.x-x,s.z-z) < 30 && Math.abs(y-s.height) < 1), name + ' ' + route);
      }
    }
  }
});

test('platform instances reveal in order and can be selected individually', () => {
  const model = buildPlatforms(stations, stations.map((_,i) => i), () => '#00ffff');
  assert.equal(model.mesh.count,0);
  model.revealUntil(0);
  assert.equal(model.stationAt(model.mesh.count-1),stations[0]);
  model.revealUntil(Infinity);
  assert.equal(new Set(Array.from({ length:model.mesh.count }, (_,i) => model.stationAt(i))).size, stations.length);
  assert.ok(model.mesh.instanceMatrix.array.every(Number.isFinite));
  assert.ok(Number.isFinite(model.mesh.boundingSphere.radius));
});
