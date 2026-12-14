import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchStations } from '../src/search.js';

const { stations } = JSON.parse(readFileSync(new URL('../public/data/transit.json', import.meta.url)));
const search = query => searchStations(stations, query);

test('single route codes match only the selected line', () => {
  for (const route of ['7', 'A', 'PATH']) {
    const results = search(route.toLowerCase());
    assert.ok(results.length);
    assert.deepEqual(new Set(results), new Set(stations.filter(s => s.routes.includes(route))));
  }
});

test('street numbers, boroughs and common abbreviations', () => {
  assert.equal(search('191st Street Manhattan')[0].name, '191 St');
  assert.ok(search('7 Avenue').length);
  assert.ok(search('14 St').every(s => !s.name.includes('114 St')));
  assert.equal(search('Times Square').length, 4);
});

test('empty and unmatched searches', () => {
  assert.equal(search(' ').length, stations.length);
  assert.deepEqual(search('does not exist'), []);
});
