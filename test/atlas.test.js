import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../public/data/transit.json' with { type: 'json' };
import { stationModel } from '../src/stations.js';
import { lineStops, complexLevels } from '../src/atlas.js';

const {tracks,stations} = stationModel(data);
test('each service has an ordered profile of stops on its own geometry', () => {
  for (const track of tracks) {
    const stops = lineStops(track);
    assert.ok(stops.length >= 2, track.id);
    assert.equal(new Set(stops.map(p => p.station)).size, stops.length);
    assert.ok(stops.every((p,i) => !i || p.at >= stops[i-1].at));
  }
});
test('42 Street shuttle is separate from other shuttle branches', () => {
  assert.deepEqual(lineStops(tracks.find(t=>t.id==='GS')).map(p=>p.station.name).sort(),
    ['Grand Central-42 St','Times Sq-42 St']);
});
test('station sections group nearby levels only', () => {
  const levels = name => complexLevels(stations,stations.find(s=>s.name===name));
  assert.deepEqual(levels('Times Sq-42 St').map(s=>s.depthFt),[20,40,50,60]);
  assert.ok(levels('23 St').length < stations.filter(s=>s.name==='23 St').length);
});

import { stationStudy } from '../src/study.js';
test('section aligns all street markers and highlights only the chosen platform', () => {
  const levels = complexLevels(stations, stations.find(s => s.name === 'Times Sq-42 St'));
  const section = stationStudy(levels, () => '#ffffff');
  for (const s of levels) {
    section.highlight(s);
    assert.equal(section.anchor.y, s.height-s.street+16);
    assert.equal(section.meshes.filter(m=>m.material.depthWrite).length,1);
    assert.ok(section.meshes.every(m=>m.boundingBox.max.y === 1.5));
  }
  section.dispose();
});
