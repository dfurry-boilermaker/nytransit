import * as THREE from 'three';
import { buildPlatforms } from './platforms.js';

// Draw the complex in its own coordinate system so surrounding tunnels and
// the ground mesh cannot obscure it. Keep bearings and horizontal offsets.
export function stationStudy(levels, routeColor) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141b21);
  scene.add(new THREE.HemisphereLight(0xf6fbff, 0x90a2b0, 1.8));
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(-1, 2, 1);
  scene.add(key);
  const cx = levels.reduce((sum,s) => sum+s.x,0)/levels.length;
  const cz = levels.reduce((sum,s) => sum+s.z,0)/levels.length;
  const local = levels.map(s => ({ ...s, x:s.x-cx, z:s.z-cz, street:0, height:s.height-s.street }));
  const grid = new THREE.GridHelper(520, 26, 0xefefef, 0xc6d5df);
  grid.material.transparent = true;
  grid.material.opacity = 0.25;
  grid.material.depthWrite = false;
  scene.add(grid);
  const bounds = new THREE.Box3().expandByPoint(new THREE.Vector3());
  const meshes = local.map(s => {
    const platform = buildPlatforms([s], [0], routeColor, true);
    platform.revealUntil(0);
    const mesh = platform.mesh;
    mesh.computeBoundingBox();
    bounds.union(mesh.boundingBox);
    scene.add(mesh);
    return mesh;
  });
  const anchor = new THREE.Vector3();
  return {
    anchor, scene, meshes, levels, bounds,
    highlight(s) {
      const point = local[levels.indexOf(s)];
      anchor.set(point.x, point.height + 16, point.z);
      meshes.forEach((mesh,i) => {
        const active = levels[i] === s;
        mesh.material.opacity = active ? 1 : 0.32;
        mesh.material.depthWrite = active;
        mesh.renderOrder = active ? 1 : 2;
      });
    },
    dispose() {
      for (const obj of [...meshes, grid]) {
        obj.dispose?.();
        obj.geometry.dispose();
        obj.material.dispose();
      }
    }
  };
}
