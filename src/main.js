import { cityCamera } from './city-camera.js';
import { relief,fitTunnels } from './earth.js';
import { riverSection } from './river-section.js';
import { landscape } from './landscape.js';
import { crossingsFor, routeOnDeck } from './crossings.js';
import { bridgeMesh } from './bridges.js';
import { complexLevels } from './atlas.js';
import { stationStudy } from './study.js';
import { setupLines, showProfile, routeBadge } from './line-panel.js';
import { borough, searchStations } from './search.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { buildingGeometry, towerGeometry, matchSites } from './buildings.js';

import { stationModel, surfaceScale as ABOVE, worldY as vy } from './stations.js';
import { buildPlatforms } from './platforms.js';

function colorForElevation(y) {
  const stops = [[150, 0xf2f4f8], [60, 0xffd24a], [8, 0x6fe0a6], [-10, 0x4aa3ff], [-35, 0xc56bff]];
  for (let i = 0; i < stops.length - 1; i++) {
    const [ya, ca] = stops[i], [yb, cb] = stops[i + 1];
    if (y <= ya && y >= yb) return new THREE.Color(ca).lerp(new THREE.Color(cb), (ya - y) / (ya - yb));
  }
  return new THREE.Color(y > 0 ? 0xf2f4f8 : 0xc56bff);
}

// Approximate first-service year per line, for the "network grows" animation.
const ROUTE_YEARS = {
  '1': 1904, '2': 1904, '3': 1904, '4': 1904, '5': 1905, '6': 1904, '6X': 1904, S: 1904, GS: 1904,
  '7': 1915, '7X': 1915, SI: 1925,
  N: 1918, Q: 1920, R: 1918, W: 1918, J: 1918, Z: 1918, L: 1924, FS: 1920, H: 1956,
  A: 1932, C: 1932, E: 1933, B: 1936, D: 1936, F: 1936, M: 1936, G: 1933,
  'PATH-NWK': 1911, 'PATH-HOB': 1909, 'PATH-JSQ': 1910,
};
const YEAR_MIN = 1904, YEAR_MAX = 1940, GROW_SPAN = 8.0, GROW_DUR = 1.7;
const timeForYear = (y) => Math.max(0, Math.min(GROW_SPAN, ((y - YEAR_MIN) / (YEAR_MAX - YEAR_MIN)) * GROW_SPAN));

// ===========================================================================
const canvas = document.getElementById('scene');
const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
function showError(message) {
  const loader = $('loader');
  loader.hidden = false;
  loader.classList.remove('hide');
  const retry = document.createElement('button');
  retry.textContent = 'Try again';
  retry.onclick = () => location.reload();
  loader.replaceChildren(message, retry);
  retry.focus();
}
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (error) {
  showError('This map needs WebGL 2. Check hardware acceleration or try another browser.');
  throw error;
}
canvas.addEventListener('webglcontextlost', () => showError('Graphics connection lost. Reload the map to continue.'));
const isMobile = matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 760px)').matches;
const pixelRatio = Math.min(devicePixelRatio, isMobile ? 1.5 : 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x050505, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x202020, 17000, 65000);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 5, 400000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.045;
controls.rotateSpeed = 0.58;
controls.zoomSpeed = 0.72;
controls.panSpeed = 0.68;
controls.maxDistance = 150000;
controls.minDistance = 250;
controls.maxPolarAngle = Math.PI * 0.99;

{ // sky dome
  const geo = new THREE.SphereGeometry(180000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(0x19232e) }, mid: { value: new THREE.Color(0x65717c) }, bot: { value: new THREE.Color(0x091019) } },
    vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot; void main(){ float h=normalize(vP).y; vec3 c=h>0.0?mix(mid,top,h):mix(mid,bot,-h); gl_FragColor=vec4(c,1.0);}',
  });
  scene.add(new THREE.Mesh(geo, mat));
}
scene.add(new THREE.HemisphereLight(0xffffff, 0x161616, 1.2));
scene.add(new THREE.AmbientLight(0x777777, 0.28));
const sun = new THREE.DirectionalLight(0xffffff, 1.42);
sun.position.set(-9000, 8000, 10000);
scene.add(sun);

let earth, sectionView, inSection=false;

const resolution = new THREE.Vector2(innerWidth, innerHeight);
const lineMaterials = [];
const depthLines = []; // { line, tube, segs, startT }
let META = null, stationData = [], platforms = null;
const uTime = { value: 0 };
let animStart = null;
let introEls = null, lastYear = -1, lastPhase = '';
// Camera paths use splines/eased transitions so presets and the intro never snap.
const introCam = {
  active: true,
  a0: new THREE.Vector3(), a1: new THREE.Vector3(),
  m0: new THREE.Vector3(), m1: new THREE.Vector3(),
  b0: new THREE.Vector3(), b1: new THREE.Vector3(),
  positionPath: null, targetPath: null,
};
let cameraTween = null;
const _tmpT = new THREE.Vector3();

// ===========================================================================
async function loadData(name) {
  const embedded = $('data-' + name);
  if (embedded) return JSON.parse(embedded.textContent);
  const response = await fetch('./data/' + name + '.json', { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(name + ' unavailable');
  return response.json();
}

async function boot() {
  const [data, terrain, crossings] = await Promise.all([
    loadData('transit'),
    loadData('terrain'),
    loadData('crossings').catch(() => null),
  ]);
  META = data.meta;

  const surface=relief(terrain,data.boroughs,4,data.stations);
  earth=landscape(surface);
  scene.add(earth.group);

  const spans = crossings?.length && crossings.every(c => c.samples && c.supports)
    ? crossings : crossingsFor(terrain,ABOVE);
  const model = stationModel(data);
  for (const track of model.tracks) {
    const path = track.id.startsWith('PATH-');
    const onDeck = routeOnDeck(track,spans);
    track.points = onDeck === track.points ? fitTunnels(track,surface) : onDeck;
    makeLine(track.points, path ? '#20c4d6' : track.color, path ? 2.2 : 2.4, 1, path,
      ROUTE_YEARS[track.id], path ? 5 : 7);
    depthLines.at(-1).track = track;
  }
  buildBuses(data.buses);
  for (const span of spans) scene.add(bridgeMesh(span,terrain));
  buildStations(model.stations);

  introEls = { root: document.getElementById('intro'), phase: document.getElementById('intro-phase'), year: document.getElementById('intro-year'), fill: document.getElementById('intro-fill') };
  setupAbout(data.meta);
  setupUI();
  setupPicking();
  setupIntroCam();
  setupFinder(spans);
  setupAtlas(model.tracks);
  document.querySelector('header').hidden = $('dock').hidden = $('skip').hidden = false;

  $('loader').classList.add('hide');
  setTimeout(() => { if ($('loader').classList.contains('hide')) $('loader').hidden = true; }, 650);
  animStart = performance.now();
  if (reduced.matches || location.hash !== '#timeline') {
    introEls.root.hidden = true;
    finishIntro();
    cameraTween.duration = 0;
  } else {
    history.replaceState(null,'',location.href.split('#')[0]);
  }
  animate();
  loadData(isMobile ? 'skyline-mobile' : 'skyline-desktop')
    .then(async list => {
      const matches = matchSites(list);
      buildLandmarks(matches);
      for (let i = 0; i < list.length; i += 300) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        buildBuildings(list.slice(i, i + 300),matches);
        dirty = true;
      }
    }).catch(error => console.warn('Skyline unavailable', error));
}

// ---- buildings ----
const blocks = new THREE.MeshStandardMaterial({
  color: 0xb4bec7, roughness: 0.87, flatShading: true, transparent: true, depthWrite: false,
});
const towers = new THREE.MeshStandardMaterial({
  color: 0xd2dae0, roughness: 0.51, metalness: 0.1, flatShading: true, transparent: true,
});
const outlines = new THREE.LineBasicMaterial({
  color: 0xe7eff5, transparent: true, depthWrite: false,
});

function buildLandmarks(matches) {
  for (const [building,site] of matches) {
    const geo = towerGeometry(site,building.base);
    const mesh = new THREE.Mesh(geo,towers);
    mesh.name = site.id;
    mesh.renderOrder = 0.4;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo,21),outlines);
    edges.renderOrder = 0.5;
    cityBuildings.add(mesh,edges);
  }
}

function buildBuildings(list,matches) {
  const geo = buildingGeometry(list,matches);
  if (geo.attributes.position.count) cityBuildings.add(new THREE.Mesh(geo,blocks));
}

function updateSkyline() {
  const skyline = $('view-skyline').classList.contains('active');
  const fade = activeLine ? 0 : THREE.MathUtils.smoothstep(camera.position.y, 0, skyline ? 155 : 550);
  cityBuildings.visible = fade > 0;
  blocks.opacity = fade*(skyline ? 1 : 0.32);
  blocks.depthWrite = skyline && fade > 0.9;
  towers.opacity = fade*(skyline ? 1 : 0.82);
  towers.depthWrite = blocks.depthWrite;
  stationPoints.material.depthTest = blocks.depthWrite;
  outlines.opacity = fade*0.33;
}

// Chaikin corner-cutting: rounds hard corners into smooth, runnable curves.
function chaikin(pts, iters) {
  let p = pts;
  for (let k = 0; k < iters; k++) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25, a[2] * 0.75 + b[2] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75, a[2] * 0.25 + b[2] * 0.75]);
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

// ---- lines (positions baked with the vy() transform) ----
function bakePositions(raw) {
  const out = new Array(raw.length * 3);
  for (let i = 0; i < raw.length; i++) { out[i * 3] = raw[i][0]; out[i * 3 + 1] = vy(raw[i][1]); out[i * 3 + 2] = raw[i][2]; }
  return out;
}
function makeTubeGeometry(raw, radius) {
  const points = raw.map((p) => new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const segments = Math.min(720, Math.max(28, raw.length - 1));
  return new THREE.TubeGeometry(curve, segments, radius, isMobile ? 5 : 6, false);
}
function makeLine(rawIn, color, width, opacity, dashed, year, tubeRadius = 0) {
  const raw = rawIn.length >= 3 ? chaikin(rawIn, isMobile ? 2 : 3) : rawIn; // smooth hard corners
  const geo = new LineGeometry();
  geo.setPositions(tubeRadius ? raw.flat() : bakePositions(raw));
  const mat = new LineMaterial({ color: new THREE.Color(color).getHex(), linewidth: width, transparent: true, opacity, worldUnits: false, dashed: !!dashed, dashSize: 55, gapSize: 35 });
  mat.resolution.copy(resolution);
  lineMaterials.push(mat);
  const line = new Line2(geo, mat);
  if (dashed) line.computeLineDistances();
  const segs = raw.length - 1;
  const startT = timeForYear(year ?? 1930);
  line.geometry.instanceCount = 0; // grow in during the intro animation
  let tube = null;
  if (tubeRadius > 0 && raw.length > 2) {
    const tubeGeo = makeTubeGeometry(raw, tubeRadius);
    const tubeColor = new THREE.Color(color);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: tubeColor,
      emissive: tubeColor,
      emissiveIntensity: 0.24,
      roughness: 0.42,
      metalness: 0.08,
      transparent: true,
      opacity: 0.94,
    });
    tube = new THREE.Mesh(tubeGeo, tubeMat);
    tube.renderOrder = 1;
    tube.geometry.setDrawRange(0, 0);
    scene.add(tube);
  }
  depthLines.push({ line, tube, segs, startT });
  scene.add(line);
  return line;
}
function buildBuses(buses) { for (const b of buses) if (b.points.length >= 2) makeLine(b.points, 0xb8b8b8, 1.25, 0.25, false, 1938); }

// ---- stations ----
function discTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(32, 32, 27, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
  g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.stroke();
  return new THREE.CanvasTexture(c);
}
function buildStations(stations) {
  stationData = stations;
  const n = stations.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), reveal = new Float32Array(n);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const s = stations[i];
    pos[i * 3] = s.x; pos[i * 3 + 1] = s.height; pos[i * 3 + 2] = s.z;
    c.copy(colorForElevation(s.y));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    const yr = Math.min(...s.routes.map((r) => ROUTE_YEARS[r] ?? 1930));
    reveal[i] = timeForYear(isFinite(yr) ? yr : 1930) + GROW_DUR * 0.5;
  }
  platforms = buildPlatforms(stations, reveal, routeColor);
  scene.add(platforms.mesh);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aReveal', new THREE.BufferAttribute(reveal, 1));
  const mat = new THREE.PointsMaterial({ size: isMobile ? 7 : 8, sizeAttenuation: false, vertexColors: true, map: discTexture(), alphaTest: 0.5, transparent: true, depthTest: false, depthWrite: false });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'attribute float aReveal;\nuniform float uTime;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n if (aReveal > uTime) { transformed += vec3(0.0, 1.0e9, 0.0); }');
  };
  const stationsPts = stationPoints = new THREE.Points(geo, mat);
  stationsPts.renderOrder = 3;
  scene.add(stationsPts);
}

let study = null, savedCamera = null, activeLine = null, stationPoints, probe;
const cityBuildings = new THREE.Group();
scene.add(cityBuildings);

function filterLine(track) {
  activeLine = track;
  scene.fog.far = track ? 180000 : 65000;
  for (const d of depthLines) {
    const show = !track || d.track === track;
    d.line.visible = show;
    if (d.tube) d.tube.visible = show;
    if (d.track) d.line.material.linewidth = track ? 4 : 2.4;
  }
  const allowed = track ? new Set(track.stops.map(p=>p.station)) : null;
  const indices = [];
  stationData.forEach((s,i) => { if (!allowed || allowed.has(s)) indices.push(i); });
  stationPoints.geometry.setIndex(indices);
  platforms.mesh.visible = !track;
  probe.visible = false;
  $('profile').hidden = !track;
  $('feature').hidden = !!track || !animDone;
  dirty = true;
}

function exploreLine(track) {
  setActive(null);
  filterLine(track);
  frameLine(track);
  showProfile(track,s => {
    probe.position.set(s.x,s.height,s.z);
    probe.visible = true;
    dirty = true;
  }, openStudy);
  fitMapPanel();
}

function frameLine(track) {
  const bounds = new THREE.Box3();
  for (const [x,y,z] of track.points) bounds.expandByPoint(new THREE.Vector3(x,y,z));
  const target = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const portrait = camera.aspect < 1;
  const distance = Math.max(1500, size.z*(portrait ? 2.1 : 1.35), size.x*1.35/camera.aspect);
  if (portrait && !phonePortrait.matches) target.z -= distance*0.12;
  if (!portrait) target.x -= distance*0.13;
  moveCamera(target.clone().add(new THREE.Vector3(0,distance, distance*0.18)),target,1.2);
}

function openStudy(s) {
  if (!study) {
    savedCamera = {
      pos: cameraTween?.toPosition.clone() ?? camera.position.clone(),
      target: cameraTween?.toTarget.clone() ?? controls.target.clone()
    };
    cancelCameraTween();
    study = stationStudy(complexLevels(stationData,s),routeColor);
    document.body.classList.add('studying');
    $('study-panel').hidden = false;
    fitMapPanel();
    $('study-name').textContent = s.name;
    $('study-levels').replaceChildren(...study.levels.map(level => {
      const b = document.createElement('button');
      const badges = document.createElement('span');
      badges.className = 'bullets';
      badges.append(...level.routes.map(r=>routeBadge(r,routeColor(r))));
      b.append(badges, level.depthFt ? (level.documented?'':'~')+level.depthFt+' ft down' : level.structure);
      b.onclick = () => openStudy(level);
      return b;
    }));
    $('back').focus();
    controls.minDistance = 75;
    fitStudy();
  }
  study.highlight(s);
  const label = $('section-dimension');
  label.textContent = s.depthFt ? (s.documented ? '' : '~') + s.depthFt + ' ft below street' : s.structure;
  label.style.borderColor = routeColor(s.routes[0]);
  [...$('study-levels').children].forEach((b,i) => {
    b.setAttribute('aria-pressed',String(study.levels[i]===s));
    if (study.levels[i] === s) b.scrollIntoView({block:'nearest', inline:'center'});
  });
  dirty = true;
}

function fitStudy() {
  const sphere = study.bounds.getBoundingSphere(new THREE.Sphere());
  const mobile = phonePortrait.matches;
  const size = study.bounds.getSize(new THREE.Vector3());
  const dist = Math.max(sphere.radius * (mobile ? 3.15 : 2.65),
    (size.x*0.89 + size.z*0.49)*1.2/camera.aspect + size.z*0.45);
  const target = sphere.center;
  const direction = new THREE.Vector3(0.55,0.37,1).normalize();
  const right = new THREE.Vector3().crossVectors(camera.up,direction).normalize();
  if (mobile) target.addScaledVector(new THREE.Vector3().crossVectors(direction,right), -dist*0.12);
  else target.addScaledVector(right, -dist*0.15);
  camera.position.copy(target).addScaledVector(direction,dist);
  controls.target.copy(target);
  controls.update();
  dirty = true;
}

function closeStudy() {
  if (!study) return;
  study.dispose();
  study = null;
  document.body.classList.remove('studying');
  $('study-panel').hidden = true;
  userMoved = false;
  fitMapPanel();
  $('section-dimension').hidden = true;
  controls.minDistance = 250;
  camera.position.copy(savedCamera.pos);
  controls.target.copy(savedCamera.target);
  controls.update();
  dirty = true;
  $(selected ? 'study' : activeLine ? 'inspect' : 'feature').focus();
}

function setupAtlas(tracks) {
  probe = new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3()]),
    new THREE.PointsMaterial({ size: 19, map: discTexture(), transparent:true, depthTest:false, sizeAttenuation:false }));
  probe.renderOrder = 5;
  probe.visible = false;
  scene.add(probe);
  setupLines(tracks,exploreLine);
  $('profile').querySelector('.x').onclick = frameCity;
  $('feature').onclick = () => openStudy(stationData.find(s=>s.name==='Times Sq-42 St' && s.routes.includes('7')));
  $('study').onclick = () => openStudy(selected);
  $('back').onclick = closeStudy;
  $('replay').hidden = reduced.matches;
  $('replay').onclick = () => {
    $('about').close();
    location.hash = 'timeline';
    location.reload();
  };
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    if (study) closeStudy();
    else if (selected) clearStation();
    else if (activeLine || inSection) frameCity();
  });
}

// ---- framing ----
function setActive(id) {
  clearStation();
  if (activeLine) filterLine(null);
  inSection=id==='view-cut';
  document.body.classList.toggle('river-section',inSection);
  scene.fog.far=id==='view-top' ? Math.max(180000, 145000 / camera.aspect) : 65000;
  for (const b of document.querySelectorAll('#dock .views button')) {
    b.classList.toggle('active', b.id === id);
    b.setAttribute('aria-pressed', String(b.id === id));
  }
  document.getElementById('section-key').classList.toggle('show', id === 'view-cut');
}
const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);
let userMoved = false;
function moveCamera(position, target, duration = 1.65) {
  userMoved = false;
  cameraTween = {
    started: performance.now(),
    duration: reduced.matches ? 0 : duration * 1000,
    fromPosition: camera.position.clone(),
    fromTarget: controls.target.clone(),
    toPosition: position.clone(),
    toTarget: target.clone(),
  };
  controls.enabled = false;
}
function updateCameraTween(now) {
  if (!cameraTween) return false;
  const p = !cameraTween.duration ? 1 : Math.min(1, (now - cameraTween.started) / cameraTween.duration);
  const e = smootherstep(p);
  camera.position.lerpVectors(cameraTween.fromPosition, cameraTween.toPosition, e);
  controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, e);
  camera.lookAt(controls.target);
  if (p === 1) {
    cameraTween = null;
    controls.enabled = true;
    controls.update();
  }
  return true;
}
function cancelCameraTween() {
  if (!cameraTween) return;
  cameraTween = null;
  controls.enabled = true;
  controls.update();
}
function frameCity() {
  const { position, target } = cityCamera(META.camera.center, camera.aspect);
  moveCamera(position, target);
  setActive('view-harbor');
}
function frameSkyline() {
  const [cx, , cz] = META.camera.center;
  moveCamera(
    new THREE.Vector3(cx - 3037, 245, cz + 2104),
    new THREE.Vector3(cx - 667, 175, cz + (camera.aspect < 1 ? 1430 : 874)),
    1.8,
  );
  setActive('view-skyline');
}
function frameTop() {
  const [cx, , cz] = META.camera.center;
  // shift toward the collective centroid so Staten Island fits, and pull up high
  moveCamera(
    new THREE.Vector3(cx - 4000, Math.max(56000, 49000 / camera.aspect), cz + 6001),
    new THREE.Vector3(cx - 4000, 0, cz + 6000),
    2,
  );
  setActive('view-top');
}
function frameCut() {
  const track=depthLines.find(d=>d.track?.id==='L').track;
  sectionView ??= riverSection(earth.ground,track);
  setActive('view-cut');
  cancelCameraTween();
  const distance=Math.max(720,sectionView.length*1.24/camera.aspect);
  controls.target.set(0,sectionView.bottom*0.43,-65);
  camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(0.08,0.19,1),distance);
  controls.update();
  dirty=true;
}
// Intro fly: begins high above the harbor, descends below the waterline as the
// network finishes drawing, ending on the plunging under-river tubes.
function setupIntroCam() {
  const [cx, , cz] = META.camera.center;           // middle of Manhattan
  const [tx, , tz] = META.camera.target;           // lower-Manhattan tip / harbor edge
  // A centripetal spline avoids the visible corner that a pair of linear
  // camera moves creates at the harbor edge.
  introCam.a0.set(cx - 6500, 9600, cz + 9500); introCam.a1.set(cx, 500, cz);
  introCam.m0.set(tx - 2600, -160, tz + 3200); introCam.m1.set(tx, -120, tz);        // at the edge, just underground
  introCam.b0.set(cx - 2400, -430, cz + 2600); introCam.b1.set(cx, -220, cz);        // under Midtown
  introCam.positionPath = new THREE.CatmullRomCurve3([
    introCam.a0,
    new THREE.Vector3(cx - 4700, 6100, cz + 7600),
    introCam.m0,
    introCam.b0,
  ], false, 'centripetal');
  introCam.targetPath = new THREE.CatmullRomCurve3([
    introCam.a1,
    new THREE.Vector3(cx - 900, 280, cz + 1800),
    introCam.m1,
    introCam.b1,
  ], false, 'centripetal');
  introCam.active = true;
  camera.position.copy(introCam.a0);
  controls.target.copy(introCam.a1);
  camera.lookAt(controls.target);
  controls.enabled = false;
  setActive('view-harbor');
}
function finishIntro() {
  if (animDone) return;
  for (const d of depthLines) {
    d.line.geometry.instanceCount = d.segs;
    if (d.tube) {
      const count = d.tube.geometry.index?.count ?? d.tube.geometry.attributes.position.count;
      d.tube.geometry.setDrawRange(0, count);
    }
  }
  uTime.value = 1e6;
  platforms.revealUntil(Infinity);
  animDone = true;
  introCam.active = false;
  frameCity();
  $('skip').hidden = true;
  $('feature').hidden = false;
  hideIntro();
}

function setupUI() {
  $('skip').onclick = finishIntro;
  controls.addEventListener('start', () => { userMoved = true; });
  controls.addEventListener('change', () => {
    if (userMoved && selected && !study) clearStation();
    dirty = true;
    $('tooltip').hidden = true;
  });
  document.getElementById('view-harbor').onclick = frameCity;
  document.getElementById('view-skyline').onclick = frameSkyline;
  document.getElementById('view-top').onclick = frameTop;
  document.getElementById('view-cut').onclick = frameCut;
  for (const event of ['pointerdown', 'wheel', 'touchstart']) {
    canvas.addEventListener(event, cancelCameraTween, { capture: true, passive: true });
  }
}

// ---- picking ----
function setupPicking() {
  const tip = document.getElementById('tooltip');
  const v = new THREE.Vector3();
  let last = -1;
  function handle(cx, cy, radius = 16) {
    let best = radius * radius, bi = -1;
    for (let i = 0; i < stationData.length; i++) {
      const s = stationData[i];
      if (activeLine && !activeLine.stops.some(p=>p.station===s)) continue;
      v.set(s.x, s.height, s.z).project(camera);
      if (v.z > 1 || v.z < -1) continue;
      const sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
      const dx = sx - cx, dy = sy - cy, d = dx * dx + dy * dy;
      if (d < best) { best = d; bi = i; }
    }
    if (bi >= 0) {
      if (bi !== last) { last = bi; renderTip(tip, stationData[bi]); }
      tip.hidden = false; tip.style.left = Math.max(8, Math.min(cx + 14, innerWidth - tip.offsetWidth - 8)) + 'px';
      tip.style.top = Math.max(8, cy + tip.offsetHeight + 20 > $('dock').offsetTop ? cy - tip.offsetHeight - 14 : cy + 14) + 'px';
      document.body.style.cursor = 'pointer'; return true;
    }
    tip.hidden = true; last = -1; document.body.style.cursor = ''; return false;
  }
  canvas.addEventListener('pointermove', e => {
    if (!inSection && !study && animDone && !cameraTween && !e.buttons && e.pointerType === 'mouse') handle(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => { tip.hidden = true; document.body.style.cursor = ''; });
  let down;
  canvas.addEventListener('pointerdown', e => { down = e.isPrimary ? e : null; });
  canvas.addEventListener('pointercancel', () => { down = null; });
  canvas.addEventListener('pointermove', e => {
    if (down && Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY) > 8) down = null;
  });
  canvas.addEventListener('click', e => {
    if (inSection || cameraTween || !down || Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY) > 6) return;
    if (!study && handle(e.clientX, e.clientY, down.pointerType === 'touch' ? 23 : 16)) {
      tip.hidden = true;
      if (activeLine) openStudy(stationData[last]);
      else selectStation(stationData[last]);
      return;
    }
    const ray = new THREE.Raycaster();
    ray.setFromCamera({ x: 2*e.clientX/innerWidth-1, y: 1-2*e.clientY/innerHeight }, camera);
    if (study) {
      const hit = ray.intersectObjects(study.meshes,false)[0];
      if (hit) openStudy(study.levels[study.meshes.indexOf(hit.object)]);
      return;
    }
    if (activeLine) return;
    const hit = ray.intersectObject(platforms.mesh, false)[0];
    if (hit) selectStation(platforms.stationAt(hit.instanceId));
  });
}

const ROUTE_COLORS = {
  '1': '#EE352E', '2': '#EE352E', '3': '#EE352E', '4': '#00933C', '5': '#00933C', '6': '#00933C', '7': '#B933AD',
  A: '#0039A6', C: '#0039A6', E: '#0039A6', B: '#FF6319', D: '#FF6319', F: '#FF6319', M: '#FF6319',
  G: '#6CBE45', J: '#996633', Z: '#996633', L: '#A7A9AC', N: '#FCCC0A', Q: '#FCCC0A', R: '#FCCC0A', W: '#FCCC0A',
  S: '#808183', SIR: '#0039A6', PATH: '#20c4d6',
};
const routeColor = (r) => ROUTE_COLORS[r] || '#6b7280';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function routeBadges(s) { return s.routes.map((r) => `<span class="bullet ${['N', 'Q', 'R', 'W', 'L', 'PATH', 'G', 'B', 'D', 'F', 'M'].includes(r) ? 'light' : ''}" style="background:${routeColor(r)}">${esc(r)}</span>`).join(''); }
function renderTip(tip, s) {
  const seaTxt = s.y >= 0 ? `${s.y.toFixed(0)} m above sea level` : `${Math.abs(s.y).toFixed(0)} m below sea level`;
  const bullets = routeBadges(s);
  const meta = esc(borough(s)) + ' · ' + esc(s.structure) + (s.depthFt > 0 ? ` · ${s.depthFt} ft below street${s.documented ? '' : ' (est.)'}` : '');
  tip.innerHTML = `<div class="name">${esc(s.name)}</div><div class="bullets">${bullets}</div><div class="meta">${meta}</div><div class="depth">${seaTxt}</div>`;
}

let selected = null;
function clearStation() {
  selected = null;
  $('selection').hidden = $('marker').hidden = $('tooltip').hidden = true;
  fitMapPanel();
}
function selectStation(s) {
  setActive(null);
  selected = s;
  const card = $('selection').firstElementChild;
  renderTip(card, s);
  const levels = complexLevels(stationData,s);
  if (levels.length > 1) {
    const list = document.createElement('div');
    list.className = 'levels';
    for (const stop of levels) {
      const button = document.createElement('button');
      button.setAttribute('aria-pressed', String(s === stop));
      button.innerHTML = '<span class="bullets">' + routeBadges(stop) + '</span>' +
        (stop.depthFt ? (stop.documented ? '' : '~') + stop.depthFt + ' ft down' : esc(stop.structure));
      button.onclick = () => selectStation(stop);
      list.append(button);
    }
    card.append(list);
  }
  $('selection').hidden = false;
  card.scrollTop = 0;
  const currentLevel = card.querySelector('[aria-pressed=true]');
  if (currentLevel) {
    const row = currentLevel.parentElement;
    row.scrollLeft = currentLevel.offsetLeft - row.offsetLeft - (row.clientWidth - currentLevel.offsetWidth)/2;
  }
  fitMapPanel();
  const target = new THREE.Vector3(s.x, s.height, s.z);
  const distance = Math.max(450, 320 / camera.aspect, Math.abs(s.street-s.height)*1.6);
  const angle = s.angle + 0.38;
  moveCamera(target.clone().add(new THREE.Vector3(Math.sin(angle), 0.42, Math.cos(angle)).multiplyScalar(distance)), target, 1);
}
function focusCrossing(span) {
  setActive(null);
  const mid=span.samples[Math.floor(span.samples.length/2)];
  const center=span.type==='tram'? -span.start/2 : 0;
  const target=new THREE.Vector3(span.x+span.u*center,mid[1]+18,span.z+span.v*center);
  const distance=Math.max(540,(span.span || 740)*1.15/Math.min(1.5,camera.aspect));
  const view=new THREE.Vector3(-span.v+span.u*0.42,0.32,span.u+span.v*0.42);
  moveCamera(target.clone().addScaledVector(view,distance),target,1.25);
}

function setupFinder(spans) {
  const modal = $('finder'), query = $('query'), results = $('results');
  // The keyboard can shrink the visible area without resizing the layout.
  function fitFinder() {
    if (!modal.open) return;
    const viewport = window.visualViewport;
    modal.style.setProperty('--available', (viewport?.height ?? innerHeight) + 'px');
    modal.style.setProperty('--keyboard-top', (viewport?.offsetTop ?? 0) + 'px');
  }
  window.visualViewport?.addEventListener('resize', fitFinder);
  window.visualViewport?.addEventListener('scroll', fitFinder);
  function update() {
    const term=query.value.trim().toLowerCase();
    const crossings=term.length>=2 ? spans.filter(span=>{
      const aliases={'br-rfk':'triborough kennedy','br-gwb':'gwb','br-qb':'59th street ed koch','br-vz':'verrazano'};
      return (span.name.toLowerCase()+' '+(aliases[span.id]||'')).includes(term);
    }) : [];
    const matches = [...crossings,...searchStations(stationData, query.value)];
    $('matches').textContent = matches.length ? matches.length + ' results' : 'No matches. Try a line, bridge or station name.';
    results.replaceChildren(...matches.map(s => {
      const button = document.createElement('button');
      if (crossings.includes(s)) {
        button.innerHTML = '<span>'+esc(s.name)+'<small>View crossing</small></span>↗';
        button.onclick = () => { modal.close(); focusCrossing(s); };
        return button;
      }
      button.innerHTML = '<span>' + esc(s.name) + '<small>' + esc(borough(s)) + '</small></span><span class="bullets">' + routeBadges(s) + '</span>';
      button.onclick = () => {
        modal.close();
        selectStation(s);
      };
      return button;
    }));
    results.scrollTop = 0;
  }
  $('find').onclick = () => {
    query.value = '';
    update();
    modal.showModal();
    fitFinder();
    query.focus({preventScroll:true});
  };
  query.oninput = update;
  query.onkeydown = e => {
    if (e.key === 'Enter') results.firstElementChild?.click();
    if (e.key === 'ArrowDown') { e.preventDefault(); results.firstElementChild?.focus(); }
  };
  modal.querySelector('.x').onclick = () => modal.close();
  modal.onclick = e => { if (e.target === modal) modal.close(); };
  $('selection').querySelector('.x').onclick = clearStation;
}

function setupAbout(meta) {
  document.getElementById('about-body').textContent = meta.disclaimer;
  document.getElementById('about-sources').innerHTML = meta.sources.map((s) => `<li>${s}</li>`).join('');
  const modal = document.getElementById('about');
  document.getElementById('about-btn').onclick = () => modal.showModal();
  document.getElementById('about-close').onclick = () => modal.close();
  for (const name of ['Times Square', 'Grand Central', 'Union Square']) {
    const item = document.createElement('li');
    item.textContent = name + ' station layout · Wikipedia';
    $('about-sources').append(item);
  }
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
}

// ---- loop (drives the network-grows-on-refresh animation) ----
function updateIntro(t) {
  if (!introEls) return;
  const total = GROW_SPAN + GROW_DUR;
  const p = Math.min(1, t / total);
  const year = Math.min(1940, Math.floor(1904 + p * (1940 - 1904)));
  if (year !== lastYear) { introEls.year.textContent = year; lastYear = year; }
  const phase = p < 0.15 ? 'Surveying the route' : p < 0.35 ? 'Digging tunnels'
    : p < 0.6 ? 'Laying track' : p < 0.8 ? 'Electrifying the third rail'
    : p < 0.97 ? 'Opening stations' : 'Now serving New York';
  if (phase !== lastPhase) { introEls.phase.textContent = phase; lastPhase = phase; }
  introEls.fill.style.width = (p * 100).toFixed(1) + '%';
}
function hideIntro() { if (introEls) { introEls.root.classList.add('hide'); setTimeout(() => { introEls.root.hidden = true; }, 900); } }

// Shift the optical center into the unobstructed space above the phone panel.
const phonePortrait = matchMedia('(max-width: 760px) and (orientation: portrait)');
function fitMapPanel() {
  const panel = selected ? $('selection') : activeLine ? $('profile') : null;
  if (phonePortrait.matches && panel && !study && !panel.hidden) {
    const center = (document.querySelector('header').getBoundingClientRect().bottom +
      panel.getBoundingClientRect().top) / 2;
    camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight/2 - center, innerWidth, innerHeight);
    $('marker').style.top = center + 'px';
  } else {
    camera.clearViewOffset();
    $('marker').style.top = '';
  }
  dirty = true;
}
const panelObserver = new ResizeObserver(fitMapPanel);
for (const id of ['profile','selection']) panelObserver.observe($(id));

let animDone = false, dirty = true;
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const t = (now - animStart) / 1000;
  if (!animDone) {
    uTime.value = t;
    platforms.revealUntil(t);
    for (const d of depthLines) {
      const p = Math.max(0, Math.min(1, (t - d.startT) / GROW_DUR));
      d.line.geometry.instanceCount = Math.ceil(p * d.segs);
      if (d.tube) {
        const count = d.tube.geometry.index?.count ?? d.tube.geometry.attributes.position.count;
        d.tube.geometry.setDrawRange(0, Math.floor(count * p));
      }
    }
    updateIntro(t);
    if (introCam.active) {
      const p = Math.min(1, t / (GROW_SPAN + GROW_DUR));
      const e = smootherstep(p);
      introCam.positionPath.getPointAt(e, camera.position);
      introCam.targetPath.getPointAt(e, _tmpT);
      controls.target.copy(_tmpT);
      camera.lookAt(controls.target);
    }
    if (t > GROW_SPAN + GROW_DUR + 0.4) finishIntro();
  }
  const moving = updateCameraTween(now);
  if (!introCam.active && !moving) controls.update();
  if (animDone && !moving && !dirty) return;
  dirty = false;
  $('marker').hidden = !selected || !!cameraTween;
  if (!study) { updateSkyline(); earth.update(camera.position.y); }
  if (study) {
    camera.updateMatrixWorld();
    const anchor = study.anchor.clone().project(camera);
    const label = $('section-dimension');
    const x = (1+anchor.x)*innerWidth/2, y = (1-anchor.y)*innerHeight/2;
    label.hidden = Math.abs(anchor.z)>1 || x<0 || x>innerWidth || y<0 || y>innerHeight;
    label.style.left = Math.max(88, Math.min(innerWidth-88,x))+'px';
    label.style.top = Math.max(40,y-18)+'px';
  }
  renderer.render(study?.scene ?? (inSection ? sectionView.scene : scene), camera);
}
// let the user skip the intro with any interaction
['pointerdown', 'wheel', 'touchstart', 'keydown'].forEach((ev) =>
  addEventListener(ev, () => { if (animStart !== null && !animDone) finishIntro(); }, { passive: true, capture: true }));
addEventListener('resize', () => {
  dirty = true;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  fitMapPanel();
  if (study) fitStudy();
  else if (inSection) frameCut();
  else if (animDone && !userMoved && !selected) {
    if ($('view-harbor').classList.contains('active')) frameCity();
    else if ($('view-top').classList.contains('active')) frameTop();
    else if ($('view-skyline').classList.contains('active')) frameSkyline();
    else if (activeLine) frameLine(activeLine);
    if (cameraTween) cameraTween.duration = 0;
  }
  renderer.setSize(innerWidth, innerHeight);
  resolution.set(innerWidth, innerHeight);
  for (const m of lineMaterials) m.resolution.copy(resolution);
});

boot().catch(error => {
  console.error(error);
  showError('Could not load the map. Check your connection and try again.');
});
