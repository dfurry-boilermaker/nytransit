import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import data from '../public/data/transit.json' with {type:'json'};
import { stationModel } from '../src/stations.js';
import { cityCamera } from '../src/city-camera.js';

test('City matches the harbor reference across the full viewport', () => {
  const { position, target } = cityCamera(data.meta.camera.center);
  const camera = new PerspectiveCamera(52, 1920 / 1049, 5, 400000);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const { stations } = stationModel(data);
  // Station centers measured in the 1917 x 1043 crop of the desktop view.
  for (const [name, route, x, y] of [
    ['Grove St (PATH)', 'PATH', 371, 706],
    ['Exchange Place (PATH)', 'PATH', 479, 738],
    ['South Ferry', '1', 712, 777],
    ['Clark St', '2', 1009, 823],
    ['Bergen St', 'F', 1112, 888],
    ['Hoyt-Schermerhorn Sts', 'A', 1186, 849],
    ['Lafayette Av', 'C', 1378, 850],
    ['Clinton-Washington Avs', 'C', 1540, 865],
    ['Franklin Av', 'C', 1703, 870],
    ['Nostrand Av', 'A', 1814, 871],
    ['Pelham Bay Park', '6', 1389, 431],
    ['Flushing-Main St', '7', 1792, 510],
  ]) {
    const s = stations.find(s => s.name === name && s.routes.includes(route));
    const p = new Vector3(s.x, s.height, s.z).project(camera);
    const error = Math.hypot(960 * (1 + p.x) - x, 522.5 - 524.5 * p.y - y);
    assert.ok(error < 2, name + ' off by ' + error + ' pixels');
  }
});
