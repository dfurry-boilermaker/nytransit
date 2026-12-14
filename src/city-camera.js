import { Vector3 } from 'three';

// Harbor panorama calibrated from the City reference at a 52° vertical FOV.
export function cityCamera([x, , z]) {
  const target = new Vector3(x, 125, z);
  const position = new Vector3()
    .setFromSphericalCoords(13625, Math.PI / 2 - 0.17929, -0.21081)
    .add(target);
  return { position, target };
}
