import { Vector3 } from 'three';

// Harbor panorama calibrated from the City reference at a 52° vertical FOV.
export function cityCamera([x, , z], aspect = 1) {
  // Look along Manhattan in portrait so the harbor and uptown fit together.
  const portrait = Math.min(1, Math.max(0, (1 - aspect) / 0.48));
  const target = new Vector3(x - 450 * portrait, 125, z + 1500 * portrait);
  const position = new Vector3()
    .setFromSphericalCoords(13625 + 1800 * portrait, Math.PI / 2 - 0.17929 - 0.32 * portrait, -0.21081 - 0.155 * portrait)
    .add(target);
  return { position, target };
}
