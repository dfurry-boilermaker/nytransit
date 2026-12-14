import * as THREE from 'three';

// A single instanced batch for all stations. Local X follows the track.
// Dimensions are schematic so edges stay visible at neighborhood scale.
export function buildPlatforms(stations, reveal, colorForRoute, detailed = false) {
  const parts = [];
  const transform = new THREE.Object3D();
  const order = stations.map((s,i) => ({ s, time: reveal[i] })).sort((a,b) => a.time-b.time);
  for (const { s, time } of order) {
    const color = colorForRoute(s.routes[0]);
    function box(x, y, z, length, height, width, tint) {
      transform.position.set(s.x + Math.cos(s.angle)*x + Math.sin(s.angle)*z,
        s.height + y, s.z - Math.sin(s.angle)*x + Math.cos(s.angle)*z);
      transform.rotation.y = s.angle;
      transform.scale.set(length, height, width);
      transform.updateMatrix();
      parts.push({ matrix: transform.matrix.clone(), tint, time, station: s });
    }
    box(0,-10,0,166,6,52,0x263443);
    for (const side of [-1,1]) {
      box(0,-3,side*17,160,8,16,0xe6e9ef);
      box(0,1.5,side*10,160,1.2,2,0xffcf45);
      box(0,-6,side*26,164,5,2,color);
      for (const x of [-65,-32,0,32,65]) box(x,9,side*22,2,16,2,0x9aa8ba);
      box(0,18,side*22,156,3,4,color);
    }
    if (detailed) {
      for (let x = -80; x <= 80; x += 5) box(x,-5,0,1.6,1.4,16,0x56636d);
      for (const side of [-1,1]) {
        box(0,-3,side*5,212,2,1.4,0xdde6ef);
        box(0,16,side*20,150,1,1.5,0xfffce1);
        for (let x = -72; x <= 72; x += 12) box(x,1.15,side*18,0.35,0.3,13,0x76828c);
        for (const x of [-50, 42]) {
          box(x,3,side*19,12,1.5,4,0x536575);
          box(x,5,side*21,12,4,1,0x536575);
        }
      }
    }
    // A vertical datum and a short white bar indicate the street, not an entrance.
    const rise = s.street-s.height;
    if (Math.abs(rise) > 10) {
      box(-55,rise/2,19,3,Math.abs(rise),3,0xadc0d3);
      box(-55,rise,19,28,3,10,0xffffff);
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),
    new THREE.MeshStandardMaterial({ roughness: 0.85, transparent: true }), parts.length);
  const color = new THREE.Color();
  parts.forEach(({matrix,tint}, i) => {
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,color.set(tint));
  });
  mesh.renderOrder = 2;
  mesh.computeBoundingSphere();
  mesh.count = 0;
  return { mesh, stationAt: index => parts[index].station, revealUntil(time) {
    while (mesh.count < parts.length && parts[mesh.count].time <= time) mesh.count++;
  }};
}
