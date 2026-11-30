import * as THREE from 'three';
import { THEMES } from './themes.js';
import { TweenManager, Ease } from './tween.js';
import { SIZE, BLACK, WHITE, EMPTY, idx, rowOf, colOf, createInitialBoard, countDiscs } from './othello.js';

const CELL = 1;
const TILE_TOP_Y = 0.16;
const DISC_Y = TILE_TOP_Y + 0.075;

const CAM_PRESETS = {
  top: { r: 12.5, phi: 0.06, theta: 0 },
  player: { r: 10.6, phi: 1.04, theta: 0 },
  opponent: { r: 10.6, phi: 1.04, theta: Math.PI },
  sweep: { r: 12.8, phi: 0.72, theta: 0 },
};

function cellX(c) { return (c - (SIZE - 1) / 2) * CELL; }

function makeSquareRing(outer, inner) {
  const s = new THREE.Shape();
  s.moveTo(-outer, -outer);
  s.lineTo(outer, -outer);
  s.lineTo(outer, outer);
  s.lineTo(-outer, outer);
  s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-inner, -inner);
  hole.lineTo(-inner, inner);
  hole.lineTo(inner, inner);
  hole.lineTo(inner, -inner);
  hole.closePath();
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s);
}

function makePixelTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(3, 3, 10, 10);
  return new THREE.CanvasTexture(c);
}

function makeLabelSprite(text) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = 'bold 38px -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 7;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 32, 35);
  const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.85, depthWrite: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(0.38, 0.38, 1);
  return s;
}
function cellZ(r) { return (r - (SIZE - 1) / 2) * CELL; }
function cellPos(i) { return { x: cellX(colOf(i)), z: cellZ(rowOf(i)) }; }

function wait(ms) { return new Promise((res) => setTimeout(res, ms)); }

class Particles {
  constructor(scene, max = 500) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.11,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.cursor = 0;
    this.tmpColor = new THREE.Color();
  }

  spawn(x, y, z, colorHexes, count = 26, power = 3.2) {
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 0.9 + 0.25;
      const sp = power * (0.4 + Math.random() * 0.8);
      this.vel[i * 3] = Math.cos(a) * sp;
      this.vel[i * 3 + 1] = up * sp;
      this.vel[i * 3 + 2] = Math.sin(a) * sp;
      this.maxLife[i] = this.life[i] = 0.55 + Math.random() * 0.6;
      this.tmpColor.set(colorHexes[(Math.random() * colorHexes.length) | 0]);
      this.col[i * 3] = this.tmpColor.r;
      this.col[i * 3 + 1] = this.tmpColor.g;
      this.col[i * 3 + 2] = this.tmpColor.b;
    }
  }

  setPixel(on, tex) {
    this.points.material.map = on ? tex : null;
    this.points.material.size = on ? 0.17 : 0.11;
    this.points.material.needsUpdate = true;
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -999;
        continue;
      }
      this.vel[i * 3 + 1] -= 7.5 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = this.life[i] / this.maxLife[i];
      this.col[i * 3] *= 0.985 + 0.015 * f;
      this.col[i * 3 + 1] *= 0.985 + 0.015 * f;
      this.col[i * 3 + 2] *= 0.985 + 0.015 * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

export function createView(canvas, opts = {}) {
  const tweens = new TweenManager();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x223322, 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -8;
  sun.shadow.camera.right = 8;
  sun.shadow.camera.top = 8;
  sun.shadow.camera.bottom = -8;
  sun.shadow.camera.far = 40;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.PointLight(0x88aaff, 12, 40, 1.8);
  fill.position.set(-6, 7, 6);
  scene.add(fill);

  scene.fog = new THREE.Fog(0x1a2418, 18, 42);
  scene.background = new THREE.Color(0x1a2418);

  const world = new THREE.Group();
  scene.add(world);
  const discsGroup = new THREE.Group();
  scene.add(discsGroup);
  const fxGroup = new THREE.Group();
  scene.add(fxGroup);
  const backdrop = new THREE.Group();
  scene.add(backdrop);

  const tileGeo = new THREE.BoxGeometry(0.94, TILE_TOP_Y, 0.94);
  const tileMatA = new THREE.MeshStandardMaterial({ color: 0x2e7d46, roughness: 0.85, metalness: 0.04 });
  const tileMatB = new THREE.MeshStandardMaterial({ color: 0x2a7140, roughness: 0.85, metalness: 0.04 });
  const tiles = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const m = new THREE.Mesh(tileGeo, (r + c) % 2 === 0 ? tileMatA : tileMatB);
      const i = idx(r, c);
      m.position.set(cellX(c), TILE_TOP_Y / 2, cellZ(r));
      m.receiveShadow = true;
      m.userData.cell = i;
      world.add(m);
      tiles.push(m);
    }
  }

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.6, metalness: 0.15 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.34, 9.6), frameMat);
  frame.position.y = -0.03;
  frame.receiveShadow = true;
  world.add(frame);

  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0x8a6238, roughness: 0.4, metalness: 0.3, emissive: 0x000000, emissiveIntensity: 1,
  });
  const edgeGeo = new THREE.BoxGeometry(9.7, 0.1, 0.12);
  for (const [px, pz, rotY] of [[0, -4.8, 0], [0, 4.8, 0], [-4.8, 0, Math.PI / 2], [4.8, 0, Math.PI / 2]]) {
    const e = new THREE.Mesh(edgeGeo, edgeMat);
    e.position.set(px, 0.15, pz);
    e.rotation.y = rotY;
    world.add(e);
  }

  const tableMat = new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: 0.95, metalness: 0 });
  const table = new THREE.Mesh(new THREE.BoxGeometry(15, 0.8, 15), tableMat);
  table.position.y = -0.75;
  table.receiveShadow = true;
  world.add(table);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.2, 1.5, 24), tableMat);
  pedestal.position.y = -1.9;
  world.add(pedestal);

  const gridMat = new THREE.LineBasicMaterial({ color: 0x1c4a2c, transparent: true, opacity: 0.4 });
  {
    const pts = [];
    for (let k = 0; k <= SIZE; k++) {
      const p = -4 + k * CELL;
      pts.push(new THREE.Vector3(p, TILE_TOP_Y + 0.004, -4), new THREE.Vector3(p, TILE_TOP_Y + 0.004, 4));
      pts.push(new THREE.Vector3(-4, TILE_TOP_Y + 0.004, p), new THREE.Vector3(4, TILE_TOP_Y + 0.004, p));
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const lines = new THREE.LineSegments(g, gridMat);
    world.add(lines);
  }

  const labelMats = [];
  function addLabel(text, x, z) {
    const s = makeLabelSprite(text);
    s.position.set(x, 0.2, z);
    world.add(s);
    labelMats.push(s.material);
  }
  for (let c = 0; c < SIZE; c++) addLabel('ABCDEFGH'[c], cellX(c), -4.62);
  for (let r = 0; r < SIZE; r++) addLabel(String(r + 1), -4.62, cellZ(r));

  const discGeo = new THREE.CylinderGeometry(0.4, 0.43, 0.15, 36);
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.35, metalness: 0.25, emissive: 0x000000, emissiveIntensity: 1 });
  const blackFace = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.3, metalness: 0.3, emissive: 0x000000, emissiveIntensity: 1 });
  const whiteFace = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.35, metalness: 0.1, emissive: 0x000000, emissiveIntensity: 1 });
  const discs = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    const mesh = new THREE.Mesh(discGeo, [sideMat, blackFace, whiteFace]);
    const { x, z } = cellPos(i);
    mesh.position.set(x, DISC_Y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.userData.cell = i;
    mesh.userData.rot = 0;
    discsGroup.add(mesh);
    discs.push(mesh);
  }

  const markerMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
  const markerGeo = new THREE.RingGeometry(0.26, 0.35, 28);
  const markerGeoPixel = makeSquareRing(0.36, 0.26);
  const markers = [];
  for (let i = 0; i < SIZE * SIZE; i++) {
    const m = new THREE.Mesh(markerGeo, markerMat);
    const { x, z } = cellPos(i);
    m.position.set(x, TILE_TOP_Y + 0.01, z);
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    fxGroup.add(m);
    markers.push(m);
  }

  const hoverMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
  const hoverMesh = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.02, 0.96), hoverMat);
  hoverMesh.position.y = TILE_TOP_Y + 0.012;
  hoverMesh.visible = false;
  fxGroup.add(hoverMesh);

  const lastMat = new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
  const lastRingGeo = new THREE.RingGeometry(0.44, 0.5, 32);
  const lastSquareGeo = makeSquareRing(0.5, 0.44);
  const lastMesh = new THREE.Mesh(lastRingGeo, lastMat);
  lastMesh.rotation.x = -Math.PI / 2;
  lastMesh.position.y = TILE_TOP_Y + 0.012;
  lastMesh.visible = false;
  fxGroup.add(lastMesh);

  const skyline = new THREE.Group();
  {
    const neon = [0x00e5ff, 0xff2d78, 0xb967ff, 0x7df9ff];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
      const dist = 17 + Math.random() * 9;
      const h = 3 + Math.random() * 8;
      const w = 1.6 + Math.random() * 2.2;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, w),
        new THREE.MeshStandardMaterial({
          color: 0x0a0714,
          emissive: neon[i % neon.length],
          emissiveIntensity: 0.55 + Math.random() * 0.5,
          roughness: 1,
        })
      );
      m.position.set(Math.cos(a) * dist, h / 2 - 1.5, Math.sin(a) * dist);
      skyline.add(m);
    }
  }
  backdrop.add(skyline);

  const tronGrid = new THREE.GridHelper(70, 70, 0x00e5ff, 0x0a3a4a);
  tronGrid.position.y = -1.44;
  tronGrid.material.transparent = true;
  tronGrid.material.opacity = 0.4;
  backdrop.add(tronGrid);
  const tronGrid2 = new THREE.GridHelper(70, 14, 0xff2d78, 0x123048);
  tronGrid2.position.y = -1.43;
  tronGrid2.material.transparent = true;
  tronGrid2.material.opacity = 0.18;
  backdrop.add(tronGrid2);

  const room = new THREE.Group();
  backdrop.add(room);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x4a3520, roughness: 0.9, metalness: 0.05 });
  const roomFloor = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), floorMat);
  roomFloor.rotation.x = -Math.PI / 2;
  roomFloor.position.y = -1.45;
  roomFloor.receiveShadow = true;
  room.add(roomFloor);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x9c8b70, roughness: 0.95, metalness: 0 });
  const wallGeo = new THREE.PlaneGeometry(46, 9);
  for (const [px, pz, ry] of [[0, -14, 0], [0, 14, Math.PI], [-14, 0, Math.PI / 2], [14, 0, -Math.PI / 2]]) {
    const w = new THREE.Mesh(wallGeo, wallMat);
    w.position.set(px, 3.0, pz);
    w.rotation.y = ry;
    room.add(w);
  }
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.5, metalness: 0.2, emissive: 0x000000, emissiveIntensity: 1 });
  for (const [px, pz, ry] of [[0, -14, 0], [0, 14, 0], [-14, 0, Math.PI / 2], [14, 0, Math.PI / 2]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(46, 0.14, 0.14), trimMat);
    t.position.set(px, 7.4, pz);
    t.rotation.y = ry;
    room.add(t);
  }
  for (const [px, pz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 9, 0.2), trimMat);
    p.position.set(px, 4.5, pz);
    room.add(p);
  }

  const particles = new Particles(scene, 500);
  const pixelTex = makePixelTexture();

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  const cam = { r: CAM_PRESETS.player.r, phi: CAM_PRESETS.player.phi, theta: CAM_PRESETS.player.theta, tx: 0, ty: 0, tz: 0 };
  let camMode = 'player';
  let autoRotate = false;
  let inputEnabled = true;

  function applyCamera() {
    const sp = Math.sin(cam.phi);
    camera.position.set(
      cam.tx + cam.r * sp * Math.sin(cam.theta),
      cam.ty + cam.r * Math.cos(cam.phi),
      cam.tz + cam.r * sp * Math.cos(cam.theta)
    );
    camera.lookAt(cam.tx, cam.ty, cam.tz);
  }

  function goToPreset(name) {
    const p = CAM_PRESETS[name];
    if (!p) return;
    camMode = name;
    autoRotate = name === 'sweep';
    let thetaTarget = p.theta;
    while (thetaTarget - cam.theta > Math.PI) thetaTarget -= Math.PI * 2;
    while (thetaTarget - cam.theta < -Math.PI) thetaTarget += Math.PI * 2;
    const from = { ...cam };
    const to = { r: p.r, phi: p.phi, theta: thetaTarget, tx: 0, ty: 0, tz: 0 };
    tweens.add({
      dur: 1.15,
      ease: Ease.inOutCubic,
      onUpdate: (k) => {
        cam.r = from.r + (to.r - from.r) * k;
        cam.phi = from.phi + (to.phi - from.phi) * k;
        cam.theta = from.theta + (to.theta - from.theta) * k;
        cam.tx = from.tx + (to.tx - from.tx) * k;
        cam.ty = from.ty + (to.ty - from.ty) * k;
        cam.tz = from.tz + (to.tz - from.tz) * k;
      },
      onComplete: () => {
        cam.theta = p.theta;
        opts.onCameraChange?.(camMode);
      },
    });
    opts.onCameraChange?.(camMode);
  }

  const pointers = new Map();
  let pinchDist = 0;
  let downInfo = null;

  function eventPos(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  }

  function pickCell(e) {
    eventPos(e);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(tiles, false);
    if (hits.length > 0) return hits[0].object.userData.cell;
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TILE_TOP_Y);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, pt)) {
      const c = Math.round(pt.x / CELL + (SIZE - 1) / 2);
      const r = Math.round(pt.z / CELL + (SIZE - 1) / 2);
      if (r >= 0 && r < SIZE && c >= 0 && c < SIZE) return idx(r, c);
    }
    return -1;
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      downInfo = null;
    } else {
      downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse' && inputEnabled) {
        const cell = pickCell(e);
        setHover(cell);
        opts.onCellHover?.(cell);
      }
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      if (downInfo) downInfo.moved += Math.abs(dx) + Math.abs(dy);
      cam.theta -= dx * 0.0052;
      cam.phi = THREE.MathUtils.clamp(cam.phi - dy * 0.0052, 0.12, 1.5);
      if (downInfo && downInfo.moved > 8) {
        autoRotate = false;
        camMode = 'custom';
        opts.onCameraChange?.(camMode);
      }
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) {
        cam.r = THREE.MathUtils.clamp(cam.r * (pinchDist / d), 5.5, 22);
      }
      pinchDist = d;
    }
  });

  function endPointer(e) {
    const wasTap = downInfo && downInfo.moved <= 8 && performance.now() - downInfo.t < 500;
    pointers.delete(e.pointerId);
    downInfo = null;
    if (wasTap && inputEnabled) {
      const cell = pickCell(e);
      if (cell >= 0) opts.onCellClick?.(cell);
    }
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); downInfo = null; });

  function setHover(cell) {
    if (cell >= 0) {
      const { x, z } = cellPos(cell);
      hoverMesh.position.x = x;
      hoverMesh.position.z = z;
      hoverMesh.visible = true;
      hoverMat.opacity = 0.35;
    } else {
      hoverMesh.visible = false;
    }
  }

  let theme = THEMES.classic;
  let themeName = 'classic';
  const colorTargets = [];

  function registerColor(obj, prop, hex) {
    if (!obj[prop]) obj[prop] = new THREE.Color(hex);
    colorTargets.push({ obj: obj[prop], target: new THREE.Color(hex) });
  }

  function applyTheme(name, animate = true) {
    const t = THEMES[name];
    if (!t) return;
    theme = t;
    themeName = name;
    colorTargets.length = 0;
    registerColor(scene, 'background', t.bg);
    registerColor(scene.fog, 'color', t.fog);
    registerColor(hemi, 'color', t.hemiSky);
    registerColor(hemi, 'groundColor', t.hemiGround);
    registerColor(sun, 'color', t.sunColor);
    registerColor(fill, 'color', t.fillColor);
    registerColor(tileMatA, 'color', t.tileTop);
    registerColor(tileMatB, 'color', t.tileAlt);
    registerColor(frameMat, 'color', t.frame);
    registerColor(edgeMat, 'color', t.frameEdge);
    registerColor(edgeMat, 'emissive', t.frameEdge);
    registerColor(tableMat, 'color', t.table);
    registerColor(gridMat, 'color', t.gridLine);
    registerColor(markerMat, 'color', t.marker);
    registerColor(lastMat, 'color', t.lastMove);
    registerColor(hoverMat, 'color', t.hover);
    registerColor(blackFace, 'color', t.discBlack);
    registerColor(whiteFace, 'color', t.discWhite);
    registerColor(sideMat, 'color', t.discSide);
    registerColor(sideMat, 'emissive', t.discSide);
    for (const m of labelMats) registerColor(m, 'color', t.labelColor ?? 0xffffff);

    const scalarTargets = [
      { get: () => scene.fog.near, set: (v) => { scene.fog.near = v; }, target: t.fogNear },
      { get: () => scene.fog.far, set: (v) => { scene.fog.far = v; }, target: t.fogFar },
      { get: () => hemi.intensity, set: (v) => { hemi.intensity = v; }, target: t.hemiIntensity },
      { get: () => sun.intensity, set: (v) => { sun.intensity = v; }, target: t.sunIntensity },
      { get: () => fill.intensity, set: (v) => { fill.intensity = v; }, target: t.fillIntensity },
      { get: () => edgeMat.emissiveIntensity, set: (v) => { edgeMat.emissiveIntensity = v; }, target: t === THEMES.classic ? 0 : 1.4 },
      { get: () => sideMat.emissiveIntensity, set: (v) => { sideMat.emissiveIntensity = v; }, target: t.discEmissive },
      { get: () => renderer.toneMappingExposure, set: (v) => { renderer.toneMappingExposure = v; }, target: t.exposure },
      { get: () => gridMat.opacity, set: (v) => { gridMat.opacity = v; }, target: t.grid ? 0.55 : t.pixel ? 0.5 : 0.28 },
      { get: () => wallMat.opacity, set: (v) => { wallMat.opacity = v; }, target: t.roomGlass ? 0.18 : 1 },
      { get: () => trimMat.emissiveIntensity, set: (v) => { trimMat.emissiveIntensity = v; }, target: t === THEMES.classic ? 0.12 : 1.3 },
    ];

    const usePixel = !!t.pixel;
    for (const m of markers) m.geometry = usePixel ? markerGeoPixel : markerGeo;
    lastMesh.geometry = usePixel ? lastSquareGeo : lastRingGeo;
    particles.setPixel(usePixel, pixelTex);

    sun.position.set(...t.sunPos);

    skyline.visible = !!t.skyline;
    tronGrid.visible = !!t.grid;
    tronGrid2.visible = !!t.grid;
    roomFloor.visible = !t.grid;
    wallMat.transparent = !!t.roomGlass;
    registerColor(floorMat, 'color', t.roomFloor);
    registerColor(wallMat, 'color', t.roomWall);
    registerColor(trimMat, 'color', t.frameEdge);
    registerColor(trimMat, 'emissive', t.frameEdge);

    markerMat.blending = t === THEMES.classic ? THREE.NormalBlending : THREE.AdditiveBlending;
    lastMat.blending = markerMat.blending;

    const dur = animate ? 0.8 : 0;
    if (dur === 0) {
      for (const c of colorTargets) c.obj.set(c.target.getHex());
      for (const s of scalarTargets) s.set(s.target);
      return;
    }
    const fromColors = colorTargets.map((c) => c.obj.clone());
    const fromScalars = scalarTargets.map((s) => s.get());
    tweens.add({
      dur,
      ease: Ease.inOutCubic,
      onUpdate: (k) => {
        colorTargets.forEach((c, i) => c.obj.copy(fromColors[i]).lerp(c.target, k));
        scalarTargets.forEach((s, i) => s.set(fromScalars[i] + (s.target - fromScalars[i]) * k));
      },
    });
  }

  function tweenP(opts) {
    return new Promise((resolve) => {
      tweens.add({ ...opts, onComplete: () => { opts.onComplete?.(); resolve(); } });
    });
  }

  function placeDisc(i, color, { animate = true } = {}) {
    const mesh = discs[i];
    const { x, z } = cellPos(i);
    mesh.position.x = x;
    mesh.position.z = z;
    mesh.visible = true;
    const endRot = color === BLACK ? 0 : Math.PI;
    mesh.material = [sideMat, blackFace, whiteFace];
    if (!animate) {
      mesh.userData.rot = endRot;
      mesh.rotation.x = endRot;
      mesh.position.y = DISC_Y;
      return Promise.resolve();
    }
    mesh.userData.rot = endRot;
    mesh.rotation.x = endRot - Math.PI * 2;
    mesh.position.y = DISC_Y + 3.2;
    return tweenP({
      dur: 0.55,
      ease: Ease.linear,
      onUpdate: (k, raw) => {
        mesh.rotation.x = endRot - Math.PI * 2 + Math.PI * 2 * Ease.outCubic(raw);
        mesh.position.y = DISC_Y + (1 - Ease.outBounce(raw)) * 3.2;
      },
    });
  }

  function flipDisc(i) {
    const mesh = discs[i];
    const from = mesh.userData.rot;
    const to = from + Math.PI;
    mesh.userData.rot = to;
    return tweenP({
      dur: 0.42,
      ease: Ease.linear,
      onUpdate: (k, raw) => {
        mesh.rotation.x = from + Math.PI * Ease.inOutCubic(raw);
        mesh.position.y = DISC_Y + Math.sin(raw * Math.PI) * 0.55;
      },
      onComplete: () => {
        mesh.rotation.x = to % (Math.PI * 2);
        mesh.position.y = DISC_Y;
      },
    });
  }

  function burstAt(i, colors, count = 26) {
    const { x, z } = cellPos(i);
    particles.spawn(x, DISC_Y + 0.2, z, colors, count);
  }

  async function playMove(i, color, flips) {
    await placeDisc(i, color);
    burstAt(i, theme.particle, 20);
    await wait(90);
    for (let k = 0; k < flips.length; k++) {
      const f = flips[k];
      setTimeout(() => burstAt(f, theme.particle, 12), k * 70);
      flipDisc(f);
      await wait(80);
    }
    await wait(120);
  }

  function newGame() {
    for (const m of discs) {
      m.visible = false;
      m.userData.rot = 0;
      m.rotation.x = 0;
      m.position.y = DISC_Y;
    }
    clearMarkers();
    lastMesh.visible = false;
    const b = createInitialBoard();
    const jobs = [];
    for (let i = 0; i < discs.length; i++) {
      if (b[i] !== EMPTY) jobs.push(placeDisc(i, b[i]));
    }
    return Promise.all(jobs);
  }

  function setBoard(board) {
    for (let i = 0; i < discs.length; i++) {
      const v = board[i];
      if (v === EMPTY) {
        discs[i].visible = false;
      } else {
        discs[i].visible = true;
        discs[i].userData.rot = v === BLACK ? 0 : Math.PI;
        discs[i].rotation.x = discs[i].userData.rot;
        discs[i].position.y = DISC_Y;
        discs[i].material = [sideMat, blackFace, whiteFace];
      }
    }
  }

  function clearMarkers() {
    for (const m of markers) m.visible = false;
  }

  function setValidMoves(indices) {
    clearMarkers();
    for (const i of indices) markers[i].visible = true;
  }

  function setLastMove(i) {
    if (i == null || i < 0) {
      lastMesh.visible = false;
      return;
    }
    const { x, z } = cellPos(i);
    lastMesh.position.x = x;
    lastMesh.position.z = z;
    lastMesh.visible = true;
  }

  function celebrate(winnerColor) {
    const colors = theme.particle;
    for (let n = 0; n < 6; n++) {
      setTimeout(() => {
        for (let i = 0; i < SIZE * SIZE; i += 4) {
          const { x, z } = cellPos(i);
          particles.spawn(x + (Math.random() - 0.5), DISC_Y + 0.5, z + (Math.random() - 0.5), colors, 8, 4.5);
        }
      }, n * 160);
    }
    void winnerColor;
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let running = false;
  let lastT = 0;
  let animTime = 0;

  function loop(t) {
    if (!running) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;
    animTime += dt;
    if (autoRotate) cam.theta += dt * 0.18;
    tweens.update(dt);
    for (const m of markers) {
      if (m.visible) {
        const s = 1 + Math.sin(animTime * 4.2 + m.position.x) * 0.14;
        m.scale.set(s, s, 1);
        markerMat.opacity = 0.55 + Math.sin(animTime * 4.2) * 0.3;
      }
    }
    if (lastMesh.visible) {
      const s = 1 + Math.sin(animTime * 3) * 0.06;
      lastMesh.scale.set(s, s, 1);
    }
    particles.update(dt);
    applyCamera();
    renderer.render(scene, camera);
  }

  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));

  applyTheme('classic', false);

  return {
    renderer,
    scene,
    camera,
    start() {
      if (running) return;
      running = true;
      lastT = performance.now();
      requestAnimationFrame(loop);
    },
    stop() { running = false; },
    resize,
    setTheme: applyTheme,
    getTheme: () => themeName,
    newGame,
    setBoard,
    playMove,
    setValidMoves,
    clearMarkers,
    setLastMove,
    setHover,
    burstAt,
    celebrate,
    goToPreset,
    getCameraMode: () => camMode,
    setInputEnabled: (v) => { inputEnabled = v; if (!v) setHover(-1); },
    cellPos,
    countDiscs,
  };
}
