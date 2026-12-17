import * as THREE from 'three';
import { THEMES } from './themes.js';
import { TweenManager, Ease } from './tween.js';
import { Reflector } from '../vendor/Reflector.js';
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

function makeTextTexture(text, { w = 256, h = 128, fg = '#ffffff', bg = '', font = 'bold 44px Georgia, serif', sub = '' } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = fg;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = fg;
  ctx.shadowBlur = 16;
  ctx.fillText(text, w / 2, sub ? h / 2 - 16 : h / 2);
  if (sub) {
    ctx.font = 'bold 20px Georgia, serif';
    ctx.shadowBlur = 6;
    ctx.fillText(sub, w / 2, h / 2 + 24);
  }
  return new THREE.CanvasTexture(c);
}

function makeCanvasTex(size, draw, repeat = 4) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) * f));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 255) * f));
  const b = Math.min(255, Math.max(0, (n & 255) * f));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function planksTex(base) {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    const rows = 6;
    for (let r = 0; r < rows; r++) {
      const y = (r * s) / rows;
      ctx.fillStyle = shade(base, 0.88 + Math.random() * 0.24);
      ctx.fillRect(0, y + 1, s, s / rows - 2);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(s, y);
      ctx.stroke();
      for (let i = 0; i < 26; i++) {
        ctx.strokeStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.1})`;
        ctx.lineWidth = 1;
        const gy = y + 2 + Math.random() * (s / rows - 4);
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 0; x <= s; x += 16) ctx.lineTo(x, gy + Math.sin(x * 0.05 + r) * 2);
        ctx.stroke();
      }
      const seam = Math.random() * s;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.moveTo(seam, y);
      ctx.lineTo(seam, y + s / rows);
      ctx.stroke();
    }
  }, 5);
}

function speckleTex(base) {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const f = 0.75 + Math.random() * 0.5;
      ctx.fillStyle = shade(base, f);
      ctx.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 3, 1 + Math.random() * 2);
    }
  }, 5);
}

function panelsTex(base, accent) {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    const n = 4;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const x = (i * s) / n;
        const y = (j * s) / n;
        ctx.fillStyle = shade(base, 0.9 + ((i + j) % 2) * 0.12);
        ctx.fillRect(x + 3, y + 3, s / n - 6, s / n - 6);
        ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 1, y + 1, s / n - 2, s / n - 2);
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x + 8, y + 8, 3, 3);
        ctx.fillRect(x + s / n - 11, y + s / n - 11, 3, 3);
        ctx.globalAlpha = 1;
      }
    }
  }, 4);
}

function blocksTex(base) {
  return makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    const n = 4;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const x = (i * s) / n + 2;
        const y = (j * s) / n + 2;
        ctx.fillStyle = shade(base, 0.85 + Math.random() * 0.3);
        ctx.fillRect(x, y, s / n - 4, s / n - 4);
        ctx.strokeStyle = 'rgba(0,0,0,0.7)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, s / n - 4, s / n - 4);
      }
    }
  }, 4);
}

function makeNoiseTexture(size = 256, base = 232, vary = 22) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const img = x.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = base + (Math.random() * 2 - 1) * vary;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeWoodTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  x.fillStyle = '#e8e2d6';
  x.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    const w = Math.sin(y * 0.11) * 8 + Math.sin(y * 0.031 + 2) * 14 + (Math.random() * 2 - 1) * 6;
    x.fillStyle = `rgba(120, 96, 70, ${0.05 + Math.random() * 0.1})`;
    x.fillRect(0, y, size, 2);
    if (Math.random() < 0.06) {
      x.fillStyle = 'rgba(90, 66, 44, 0.16)';
      x.beginPath();
      x.ellipse(Math.random() * size, y, 6 + Math.random() * 10, 2.2, 0, 0, Math.PI * 2);
      x.fill();
    }
    void w;
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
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
  const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.85, depthWrite: false, depthTest: true });
  const s = new THREE.Sprite(mat);
  s.scale.set(0.33, 0.33, 1);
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
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    window.__showErr?.('WebGL context lost — ladda om appen');
  });
  canvas.addEventListener('webglcontextrestored', () => window.location.reload());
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
  const amb = new THREE.AmbientLight(0xffffff, 0.28);
  scene.add(amb);
  const fill = new THREE.DirectionalLight(0x88aaff, 0.55);
  fill.position.set(-6, 7, 6);
  scene.add(fill);
  const key = new THREE.SpotLight(0xffffff, 42, 45, 0.75, 0.55, 1.3);
  key.position.set(5, 11, 6);
  key.target.position.set(0, 0, 0);
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xffffff, 0.45);
  rim.position.set(-4, 6, -9);
  scene.add(rim);

  scene.fog = new THREE.Fog(0x1a2418, 18, 42);
  scene.background = new THREE.Color(0x1a2418);

  // Per-tema env-map (PMREM) — ger "reflektioner" i glans/metall utan extra render-pass
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envCache = new Map();
  function setEnv(name) {
    if (envCache.has(name)) {
      scene.environment = envCache.get(name);
      return;
    }
    const t = THEMES[name] || THEMES.classic;
    const es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: t.fog })));
    const strip = (color, w, h, x, y, z, ry) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color }));
      m.position.set(x, y, z);
      m.rotation.y = ry;
      es.add(m);
    };
    const acc = new THREE.Color(t.accentCss || '#ffffff');
    strip(acc.clone().multiplyScalar(1.5).getHex(), 30, 30, 0, 20, 0, 0);
    strip(0xfff1d6, 26, 18, -20, 5, 0, Math.PI / 2);
    if (Array.isArray(t.particle) && t.particle[0]) strip(t.particle[0], 26, 18, 20, 5, 0, -Math.PI / 2);
    strip(t.bg, 30, 20, 0, 4, -20, 0);
    const tex = pmrem.fromScene(es, 0.04).texture;
    envCache.set(name, tex);
    scene.environment = tex;
  }
  setEnv('classic');

  const world = new THREE.Group();
  scene.add(world);
  const discsGroup = new THREE.Group();
  scene.add(discsGroup);
  const fxGroup = new THREE.Group();
  scene.add(fxGroup);
  const backdrop = new THREE.Group();
  scene.add(backdrop);

  const tileGeo = new THREE.BoxGeometry(0.94, TILE_TOP_Y, 0.94);
  const feltTex = makeNoiseTexture(256, 236, 16);
  feltTex.repeat.set(1, 1);
  const tileMatA = new THREE.MeshStandardMaterial({ color: 0x2e7d46, map: feltTex, roughness: 0.9, metalness: 0.04 });
  const tileMatB = new THREE.MeshStandardMaterial({ color: 0x2a7140, map: feltTex, roughness: 0.9, metalness: 0.04 });
  // 64 rutor -> 2 InstancedMesh (1 draw call per paritet) istället för 64 meshes
  const tilesA = new THREE.InstancedMesh(tileGeo, tileMatA, 32);
  const tilesB = new THREE.InstancedMesh(tileGeo, tileMatB, 32);
  tilesA.userData.cells = [];
  tilesB.userData.cells = [];
  {
    const m4 = new THREE.Matrix4();
    let a = 0;
    let b = 0;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const i = idx(r, c);
        m4.makeTranslation(cellX(c), TILE_TOP_Y / 2, cellZ(r));
        if ((r + c) % 2 === 0) {
          tilesA.setMatrixAt(a, m4);
          tilesA.userData.cells[a] = i;
          a++;
        } else {
          tilesB.setMatrixAt(b, m4);
          tilesB.userData.cells[b] = i;
          b++;
        }
      }
    }
    tilesA.instanceMatrix.needsUpdate = true;
    tilesB.instanceMatrix.needsUpdate = true;
  }
  tilesA.receiveShadow = true;
  tilesB.receiveShadow = true;
  const tiles = [tilesA, tilesB];
  world.add(tilesA, tilesB);

  const woodTex = makeWoodTexture(256);
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, map: woodTex, roughness: 0.55, metalness: 0.12 });
  const frame = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.34, 9.6), frameMat);
  frame.position.y = -0.03;
  frame.receiveShadow = true;
  world.add(frame);

  const gridPts = [];
  for (let i = 0; i <= 8; i++) {
    const p = -4 + i;
    gridPts.push(new THREE.Vector3(p, 0, -4), new THREE.Vector3(p, 0, 4));
    gridPts.push(new THREE.Vector3(-4, 0, p), new THREE.Vector3(4, 0, p));
  }
  const gridMat = new THREE.LineBasicMaterial({ color: 0x1e5a34, transparent: true, opacity: 0.28 });
  const gridLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gridPts), gridMat);
  gridLines.position.y = TILE_TOP_Y + 0.005;
  world.add(gridLines);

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
  const capGeo = new THREE.SphereGeometry(0.15, 12, 8);
  for (const [cx, cz] of [[-4.85, -4.85], [4.85, -4.85], [-4.85, 4.85], [4.85, 4.85]]) {
    const c = new THREE.Mesh(capGeo, edgeMat);
    c.position.set(cx, 0.16, cz);
    world.add(c);
  }

  const labelMats = [];
  const cols = 'ABCDEFGH';
  for (let c = 0; c < SIZE; c++) {
    const s = makeLabelSprite(cols[c]);
    s.position.set(cellX(c), 0.155, 4.42);
    world.add(s);
    labelMats.push(s.material);
  }
  for (let r = 0; r < SIZE; r++) {
    const s = makeLabelSprite(String(r + 1));
    s.position.set(-4.42, 0.155, cellZ(r));
    world.add(s);
    labelMats.push(s.material);
  }

  const tableMat = new THREE.MeshPhysicalMaterial({ color: 0x3a2a18, map: woodTex, roughness: 0.9, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.5 });
  const table = new THREE.Mesh(new THREE.BoxGeometry(15, 0.8, 15), tableMat);
  table.position.y = -0.75;
  table.receiveShadow = true;
  world.add(table);
  const legGeo = new THREE.BoxGeometry(0.55, 0.32, 0.55);
  for (const [lx, lz] of [[-4.4, -4.4], [4.4, -4.4], [-4.4, 4.4], [4.4, 4.4]]) {
    const leg = new THREE.Mesh(legGeo, tableMat);
    leg.position.set(lx, -1.29, lz);
    leg.castShadow = true;
    world.add(leg);
  }
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.2, 1.5, 24), tableMat);
  pedestal.position.y = -1.9;
  world.add(pedestal);

  const poolCanvas = document.createElement('canvas');
  poolCanvas.width = poolCanvas.height = 256;
  {
    const pctx = poolCanvas.getContext('2d');
    const grad = pctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255,255,255,0.85)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.32)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    pctx.fillStyle = grad;
    pctx.fillRect(0, 0, 256, 256);
  }
  const poolMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(poolCanvas),
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const lightPool = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 13.5), poolMat);
  lightPool.rotation.x = -Math.PI / 2;
  lightPool.position.y = -0.34;
  world.add(lightPool);

  const isDesktopEarly = !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches && Math.min(window.innerWidth, window.innerHeight) > 600);
  const DUST_N = isDesktopEarly ? 160 : 90;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST_N * 3);
  for (let i = 0; i < DUST_N; i++) {
    dustPos[i * 3] = (Math.random() - 0.5) * 22;
    dustPos[i * 3 + 1] = Math.random() * 7 - 0.5;
    dustPos[i * 3 + 2] = (Math.random() - 0.5) * 22;
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ color: 0xffe9c4, size: 0.05, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  const dust = new THREE.Points(dustGeo, dustMat);
  world.add(dust);

  // Planar reflektion (äkta spegling) — bara på hög kvalitetnivå och i teman med reflect:true
  const reflector = new Reflector(new THREE.PlaneGeometry(15, 15), {
    clipBias: 0.003,
    textureWidth: 384,
    textureHeight: 384,
    color: 0x9aa5a8,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = -0.34;
  reflector.visible = false;
  world.add(reflector);

  const roundSideMat = new THREE.MeshStandardMaterial({ color: 0x5a3016, roughness: 0.45, metalness: 0.1 });
  const feltTopMat = new THREE.MeshStandardMaterial({ color: 0x1e6b3c, roughness: 0.95 });
  const roundTable = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 5.8, 0.7, 40), [roundSideMat, feltTopMat, roundSideMat]);
  roundTable.position.y = -0.55;
  roundTable.castShadow = true;
  roundTable.receiveShadow = true;
  roundTable.visible = false;
  world.add(roundTable);
  const roundFeet = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.55, 10), roundSideMat);
    foot.position.set(Math.cos(a) * 5.2, -1.175, Math.sin(a) * 5.2);
    foot.castShadow = true;
    roundFeet.add(foot);
  }
  roundFeet.visible = false;
  world.add(roundFeet);

  const discGeo = new THREE.CylinderGeometry(0.4, 0.43, 0.15, 40);
  function makeFaceTexture(base, ring) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 52, 8, 64, 64, 64);
    g.addColorStop(0, base.light);
    g.addColorStop(0.75, base.mid);
    g.addColorStop(1, base.dark);
    x.fillStyle = g;
    x.beginPath(); x.arc(64, 64, 63, 0, Math.PI * 2); x.fill();
    x.strokeStyle = ring;
    x.lineWidth = 5;
    x.beginPath(); x.arc(64, 64, 47, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,0.16)';
    x.lineWidth = 2;
    x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.stroke();
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }
  const blackFaceTex = makeFaceTexture({ light: '#3a3a44', mid: '#17171d', dark: '#08080c' }, 'rgba(255,255,255,0.20)');
  const whiteFaceTex = makeFaceTexture({ light: '#ffffff', mid: '#efece2', dark: '#c9c5b8' }, 'rgba(0,0,0,0.22)');
  const sideMat = new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.3, metalness: 0.45, emissive: 0x000000, emissiveIntensity: 1 });
  const blackFace = new THREE.MeshPhysicalMaterial({ map: blackFaceTex, color: 0xffffff, roughness: 0.28, metalness: 0.25, clearcoat: 0.7, clearcoatRoughness: 0.25, emissive: 0x000000, emissiveIntensity: 1 });
  const whiteFace = new THREE.MeshPhysicalMaterial({ map: whiteFaceTex, color: 0xffffff, roughness: 0.3, metalness: 0.08, clearcoat: 0.7, clearcoatRoughness: 0.3, emissive: 0x000000, emissiveIntensity: 1 });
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

  const shockPool = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.52, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = TILE_TOP_Y + 0.02;
    m.visible = false;
    fxGroup.add(m);
    shockPool.push(m);
  }

  function shockwave(i, colorHex) {
    const m = shockPool.find((x) => !x.visible) || shockPool[0];
    const { x, z } = cellPos(i);
    m.position.x = x;
    m.position.z = z;
    m.material.color.set(colorHex);
    m.visible = true;
    tweenP({
      dur: 0.6,
      ease: Ease.linear,
      onUpdate: (k, raw) => {
        const sc = 0.3 + 2.1 * Ease.outCubic(raw);
        m.scale.set(sc, sc, 1);
        m.material.opacity = 0.9 * (1 - raw);
      },
      onComplete: () => {
        m.visible = false;
      },
    });
  }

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
  const roomShell = new THREE.Group();
  room.add(roomShell);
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
    roomShell.add(w);
  }
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.5, metalness: 0.2, emissive: 0x000000, emissiveIntensity: 1 });
  for (const [px, pz, ry] of [[0, -14, 0], [0, 14, 0], [-14, 0, Math.PI / 2], [14, 0, Math.PI / 2]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(46, 0.14, 0.14), trimMat);
    t.position.set(px, 7.4, pz);
    t.rotation.y = ry;
    roomShell.add(t);
  }
  for (const [px, pz] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.2, 9, 0.2), trimMat);
    p.position.set(px, 4.5, pz);
    roomShell.add(p);
  }
  for (const [px, pz, ry] of [[0, -14, 0], [0, 14, 0], [-14, 0, Math.PI / 2], [14, 0, Math.PI / 2]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(46, 0.55, 0.14), trimMat);
    b.position.set(px, -1.17, pz);
    b.rotation.y = ry;
    roomShell.add(b);
  }

  const scenery = { western: new THREE.Group(), bar: new THREE.Group() };
  backdrop.add(scenery.western, scenery.bar);
  {
    const g = scenery.western;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3a2412, roughness: 0.85 });
    scenery.wGlow = [];
    for (const wx of [-5, 5]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(3.6, 4.6, 0.25), woodMat);
      frame.position.set(wx, 4.2, -13.85);
      g.add(frame);
      const glowMat = new THREE.MeshBasicMaterial({ color: 0xff9a3c });
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 4.0), glowMat);
      pane.position.set(wx, 4.2, -14.02);
      g.add(pane);
      scenery.wGlow.push(glowMat);
      const barV = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.0, 0.12), woodMat);
      barV.position.set(wx, 4.2, -13.78);
      g.add(barV);
      const barH = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 0.12), woodMat);
      barH.position.set(wx, 4.2, -13.78);
      g.add(barH);
    }
    const posterTex = makeTextTexture('WANTED', { w: 128, h: 170, fg: '#3a2412', bg: '#d8c9a3', font: 'bold 30px Georgia, serif', sub: 'DEAD OR ALIVE' });
    const posterMat = new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.9 });
    for (const [px, pz, ry] of [[-9, -13.85, 0], [9, -13.85, 0], [-13.85, 1, Math.PI / 2]]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.0), posterMat);
      p.position.set(px, 3.8, pz);
      p.rotation.y = ry;
      g.add(p);
    }
    const hornMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a3, roughness: 0.6 });
    for (const [px, pz, ry] of [[-13.85, -6, Math.PI / 2], [13.85, -6, -Math.PI / 2]]) {
      const horn = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.13, 8, 18, Math.PI), hornMat);
      horn.position.set(px, 5.2, pz);
      horn.rotation.y = ry;
      horn.rotation.z = Math.PI;
      g.add(horn);
    }
    const chandelier = new THREE.Group();
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, metalness: 0.8, roughness: 0.3, emissive: 0xffc46b, emissiveIntensity: 1.1 });
    chandelier.add(new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.09, 8, 28), ringMat));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.35, 8), new THREE.MeshStandardMaterial({ color: 0xf2e8c9, emissive: 0xffd9a0, emissiveIntensity: 2 }));
      candle.position.set(Math.cos(a) * 1.15, 0.15, Math.sin(a) * 1.15);
      chandelier.add(candle);
    }
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.6, 6), woodMat);
    chain.position.y = 2.5;
    chandelier.add(chain);
    chandelier.position.set(0, 6.6, 0);
    g.add(chandelier);
    scenery.chandelier = chandelier;
    const chandLight = new THREE.PointLight(0xffc46b, 60, 30, 1.5);
    chandLight.position.set(0, 6.2, 0);
    g.add(chandLight);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(7, 1.15, 1.7), woodMat);
    counter.position.set(9.5, -0.88, -9);
    counter.castShadow = true;
    g.add(counter);
    const bottleColors = [0xffb46b, 0x7ddc6a, 0xff9a3c, 0xc9a44b, 0x8fd18a, 0xe0b34b];
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.45, 10), new THREE.MeshStandardMaterial({ color: 0x223018, emissive: bottleColors[i], emissiveIntensity: 0.7, roughness: 0.2, transparent: true, opacity: 0.9 }));
      b.position.set(7 + i * 1.1, -0.08, -9);
      g.add(b);
    }
    const smokeCanvas = document.createElement('canvas');
    smokeCanvas.width = smokeCanvas.height = 128;
    const sctx = smokeCanvas.getContext('2d');
    const grad = sctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, 'rgba(200,190,175,0.55)');
    grad.addColorStop(1, 'rgba(200,190,175,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 128, 128);
    const smokeTex = new THREE.CanvasTexture(smokeCanvas);
    scenery.smoke = [];
    for (let i = 0; i < 7; i++) {
      const m = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.08, depthWrite: false });
      const s = new THREE.Sprite(m);
      const sc = 3 + Math.random() * 3;
      s.scale.set(sc, sc, 1);
      s.position.set(-6 + Math.random() * 12, 5.2 + Math.random() * 2, -6 + Math.random() * 12);
      g.add(s);
      scenery.smoke.push({ sprite: s, speed: 0.12 + Math.random() * 0.2, phase: Math.random() * 9 });
    }
  }
  {
    const g = scenery.bar;
    const neon1 = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.4), new THREE.MeshBasicMaterial({ map: makeTextTexture('NEON BAR', { fg: '#00e5ff', font: 'bold 52px Arial, sans-serif' }), transparent: true }));
    neon1.position.set(-4.5, 5.6, -13.9);
    g.add(neon1);
    const blinkMat = new THREE.MeshBasicMaterial({ map: makeTextTexture('MINDRE STÖRNING', { fg: '#ff2d78', font: 'bold 38px Arial, sans-serif' }), transparent: true });
    const neon2 = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 1.1), blinkMat);
    neon2.position.set(5, 5.6, -13.9);
    g.add(neon2);
    scenery.neonBlink = blinkMat;
    scenery.screens = [];
    for (const [px, pz, ry] of [[-13.9, -4, Math.PI / 2], [13.9, 3, -Math.PI / 2]]) {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 100;
      const tex = new THREE.CanvasTexture(c);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2.1), new THREE.MeshBasicMaterial({ map: tex }));
      scr.position.set(px, 4.4, pz);
      scr.rotation.y = ry;
      g.add(scr);
      scenery.screens.push({ canvas: c, ctx: c.getContext('2d'), tex });
    }
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b5, metalness: 1.0, roughness: 0.22 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.15, 7), chromeMat);
    counter.position.set(-9.5, -0.88, 8);
    counter.castShadow = true;
    g.add(counter);
    const neonBottle = [0x00e5ff, 0xff2d78, 0x7dff5a, 0xffe95a, 0xb967ff];
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.45, 10), new THREE.MeshStandardMaterial({ color: 0x101820, emissive: neonBottle[i], emissiveIntensity: 0.9, roughness: 0.2, transparent: true, opacity: 0.9 }));
      b.position.set(-9.5, -0.08, 5.5 + i * 1.1);
      g.add(b);
    }
    const ringMat2 = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.8 });
    const tableRing = new THREE.Mesh(new THREE.TorusGeometry(6.35, 0.05, 8, 48), ringMat2);
    tableRing.rotation.x = Math.PI / 2;
    tableRing.position.y = -0.19;
    g.add(tableRing);
    scenery.tableRing = tableRing;
    const RN = 220;
    const rpos = new Float32Array(RN * 6);
    for (let i = 0; i < RN; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 15 + Math.random() * 14;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = Math.random() * 12;
      rpos.set([x, y, z, x, y - 0.55, z], i * 6);
    }
    const rgeo = new THREE.BufferGeometry();
    rgeo.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
    const rain = new THREE.LineSegments(rgeo, new THREE.LineBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.35 }));
    g.add(rain);
    scenery.rain = rain;
  }

  function surfaceNoiseTex() {
    return makeCanvasTex(128, (ctx, s) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1800; i++) {
        const v = 230 + Math.random() * 25;
        ctx.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    }, 2);
  }
  const surfaceNoise = surfaceNoiseTex();
  tableMat.map = surfaceNoise;
  feltTopMat.map = surfaceNoise;
  roundSideMat.map = surfaceNoise;

  function rugTex(base, ring) {
    return makeCanvasTex(256, (ctx, s) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, s, s);
      for (let r = s / 2 - 4; r > 12; r -= 16) {
        ctx.strokeStyle = (r / 16) % 2 < 1 ? ring : base;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }, 1);
  }

  const props = {};
  const propsRoot = new THREE.Group();
  propsRoot.visible = false;
  backdrop.add(propsRoot);
  function addPropGroup(name) {
    const g = new THREE.Group();
    g.userData.floaters = [];
    props[name] = g;
    propsRoot.add(g);
    return g;
  }
  function propBox(w, h, d, color, opts = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({
      color, roughness: opts.rough ?? 0.8, metalness: opts.metal ?? 0,
      emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1,
    }));
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
  function addRug(g, base, ring) {
    const r = new THREE.Mesh(new THREE.CircleGeometry(7.4, 40), new THREE.MeshStandardMaterial({ map: rugTex(base, ring), roughness: 0.95 }));
    r.rotation.x = -Math.PI / 2;
    r.position.y = -1.44;
    r.receiveShadow = true;
    g.add(r);
  }
  {
    const g = addPropGroup('classic');
    addRug(g, '#5a1f1f', '#8a3a2a');
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 0.7, 12), new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.9 }));
    pot.position.set(-8.6, -1.1, 7.6);
    pot.castShadow = true;
    g.add(pot);
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.5 - i * 0.12, 1.6 - i * 0.3, 8), new THREE.MeshStandardMaterial({ color: 0x2f7a3d, roughness: 0.9 }));
      leaf.position.set(-8.6, -0.2 + i * 0.45, 7.6);
      g.add(leaf);
    }
    const c1 = propBox(1.3, 1.3, 1.3, 0x6b4a2a);
    c1.position.set(9.2, -0.8, -6.4);
    const c2 = propBox(0.9, 0.9, 0.9, 0x7d5a33);
    c2.position.set(9.0, -0.05, -5.2);
    g.add(c1, c2);
  }
  {
    const g = addPropGroup('western');
    addRug(g, '#7a5a2e', '#c9a44b');
    for (const [x, z] of [[8.6, 6.6], [9.4, 5.5]]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 1.05, 14), new THREE.MeshStandardMaterial({ color: 0x5a3a1a, roughness: 0.75 }));
      barrel.position.set(x, -0.92, z);
      barrel.castShadow = true;
      g.add(barrel);
      for (const by of [-1.25, -0.6]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.04, 6, 18), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.4 }));
        band.rotation.x = Math.PI / 2;
        band.position.set(x, by, z);
        g.add(band);
      }
    }
    const crate = propBox(1.25, 1.25, 1.25, 0x6b4a26);
    crate.position.set(-9, -0.82, -7);
    crate.rotation.y = 0.4;
    g.add(crate);
    const cactus = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.7, 10), new THREE.MeshStandardMaterial({ color: 0x3d7a3a, roughness: 0.9 }));
    cactus.position.set(-8.6, -0.6, 8.6);
    cactus.castShadow = true;
    g.add(cactus);
  }
  {
    const g = addPropGroup('cyberpunk');
    addRug(g, '#0d0a1a', '#ff2d78');
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x11141f, roughness: 0.5, metalness: 0.6 });
    for (const [y, z] of [[-1.32, -13.7], [-1.18, -13.75]]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 24, 8), cableMat);
      cable.rotation.z = Math.PI / 2;
      cable.position.set(0, y, z);
      g.add(cable);
    }
    const strip = propBox(9, 0.09, 0.06, 0x00e5ff, { emissive: 0x00e5ff, ei: 2.2, rough: 0.3 });
    strip.position.set(0, 6.95, -13.9);
    g.add(strip);
    const crate = propBox(1.4, 1.0, 1.0, 0x141b2e, { emissive: 0xff2d78, ei: 0.7 });
    crate.position.set(9.4, -0.95, 6.8);
    crate.rotation.y = -0.3;
    g.add(crate);
  }
  {
    const g = addPropGroup('tron');
    const cols = [0x00e5ff, 0xff2d78];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const r = 8.5 + (i % 3) * 1.6;
      const shard = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 + (i % 3) * 0.25, 0), new THREE.MeshBasicMaterial({ color: cols[i % 2], wireframe: true, transparent: true, opacity: 0.7 }));
      shard.position.set(Math.cos(a) * r, 2.6 + (i % 4) * 1.1, Math.sin(a) * r);
      shard.userData.baseY = shard.position.y;
      shard.userData.ph = i * 1.3;
      g.add(shard);
      g.userData.floaters.push(shard);
    }
  }
  {
    const g = addPropGroup('mistral');
    addRug(g, '#1a0d04', '#ff8205');
    const sizes = [[1.6, 9.2, -6.8], [1.1, 9.6, -5.6], [0.75, 8.9, -5.0]];
    for (const [sz, x, z] of sizes) {
      const b = propBox(sz, sz, sz, 0x2a1608, { emissive: 0xff8205, ei: 0.55, rough: 0.6 });
      b.position.set(x, -1.45 + sz / 2 + (sz === 1.6 ? 0 : sz === 1.1 ? 1.6 : 2.7), z);
      g.add(b);
    }
  }
  {
    const g = props.classic;
    const frame1 = propBox(2.2, 1.6, 0.1, 0x6b4a2a);
    frame1.position.set(0, 3.9, -13.9);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.3), new THREE.MeshStandardMaterial({
      map: makeCanvasTex(128, (ctx, s) => {
        const gr = ctx.createLinearGradient(0, 0, 0, s);
        gr.addColorStop(0, '#7fb069');
        gr.addColorStop(1, '#2e5d34');
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, s, s);
        ctx.fillStyle = '#e8d9a8';
        ctx.beginPath();
        ctx.arc(s / 2, s / 2, s / 4, 0, Math.PI * 2);
        ctx.fill();
      }, 1),
      roughness: 0.9,
    }));
    art.position.set(0, 3.9, -13.83);
    g.add(frame1, art);

    const gw = props.western;
    for (const dz of [-1.15, 1.15]) {
      const post = propBox(0.2, 3.5, 0.2, 0x4a2e14);
      post.position.set(13.9, 0.3, 3 + dz);
      gw.add(post);
    }
    const lintel = propBox(0.2, 0.3, 2.5, 0x4a2e14);
    lintel.position.set(13.9, 2.1, 3);
    gw.add(lintel);
    const posterMat2 = new THREE.MeshStandardMaterial({
      map: makeTextTexture('WANTED', { w: 128, h: 170, fg: '#3a2412', bg: '#cbb894', font: 'bold 30px Georgia, serif', sub: 'ALIVE ONLY' }),
      roughness: 0.9,
    });
    const poster2 = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.9), posterMat2);
    poster2.position.set(13.9, 3.6, -2);
    poster2.rotation.y = -Math.PI / 2;
    gw.add(poster2);

    const gb = props.cyberpunk;
    for (const [z, r] of [[-6, 0.11], [-5.4, 0.15], [-4.7, 0.07]]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 9, 10), new THREE.MeshStandardMaterial({ color: 0x1a2030, metalness: 0.85, roughness: 0.35 }));
      pipe.position.set(-13.85, 3, z);
      gb.add(pipe);
    }
    const floorNeon = propBox(0.07, 0.06, 40, 0xff2d78, { emissive: 0xff2d78, ei: 2.4, rough: 0.3 });
    floorNeon.position.set(13.92, -1.42, 0);
    gb.add(floorNeon);

    const gt = props.tron;
    for (let i = 0; i < 9; i++) {
      const line = propBox(0.045, 9, 0.045, 0x00e5ff, { emissive: 0x00e5ff, ei: 1.6, rough: 0.4 });
      line.position.set(-12 + i * 3, 3, -13.95);
      gt.add(line);
    }

    const gm = props.mistral;
    const mcols = [0xffd800, 0xff8205, 0xfa500f, 0xffaf00];
    for (let i = 0; i < 6; i++) {
      const sq = propBox(0.55, 0.55, 0.06, 0x2a1608, { emissive: mcols[i % 4], ei: 1.8 });
      sq.position.set(-8 + i * 3.2, 2.6 + (i % 3) * 1.4, -13.95);
      gm.add(sq);
    }

  }

  const TEX = {
    classic: { floor: planksTex('#4a3520'), wall: planksTex('#9c8b70') },
    western: { floor: speckleTex('#6b4a26'), wall: planksTex('#2e1c0e') },
    cyberpunk: { floor: panelsTex('#0a0714', '#00e5ff'), wall: panelsTex('#0d0a1a', '#ff2d78') },
    tron: { floor: null, wall: panelsTex('#030a12', '#00e5ff') },
    mistral: { floor: blocksTex('#241206'), wall: blocksTex('#1a0d04') },
  };

  const particles = new Particles(scene, 500);
  const pixelTex = makePixelTexture();

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TILE_TOP_Y);
  const pickPt = new THREE.Vector3();

  const cam = { r: CAM_PRESETS.player.r, phi: CAM_PRESETS.player.phi, theta: CAM_PRESETS.player.theta, tx: 0, ty: 0, tz: 0 };
  let camMode = 'player';
  let autoRotate = false;
  let inputEnabled = true;

  // Räkna ut kameravinkelns avstånd så att HELA spelplanen (med ram) alltid syns,
  // oavsett skärmformat/portrait/landscape. Tar hänsyn till HUD överst och knappar underst.
  const FIT_CORNER = 4.85; // halva brädets bredd inkl. träram (BoxGeometry 9.6)
  const FIT_MARGIN = 1.06;
  const _fitCam = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
  const _fitV = new THREE.Vector3();
  const _fitUp = new THREE.Vector3();
  const _fitRight = new THREE.Vector3();
  function fitRadius(name) {
    const p = CAM_PRESETS[name] || CAM_PRESETS.player;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const aspect = Math.max(0.3, w / h);
    const tanY = Math.tan((camera.fov * Math.PI) / 360) * Math.max(0.62, 1 - 130 / h); // marginal för HUD + knapprad
    const tanX = Math.tan((camera.fov * Math.PI) / 360) * aspect;
    const sp = Math.sin(p.phi);
    _fitCam.fov = camera.fov;
    _fitCam.aspect = aspect;
    _fitCam.position.set(10 * sp * Math.sin(p.theta), 10 * Math.cos(p.phi), 10 * sp * Math.cos(p.theta));
    _fitCam.lookAt(0, 0, 0);
    _fitCam.updateMatrixWorld();
    _fitUp.set(0, 1, 0).applyQuaternion(_fitCam.quaternion);
    _fitRight.set(1, 0, 0).applyQuaternion(_fitCam.quaternion);
    const ux = _fitCam.position.x / 10, uy = _fitCam.position.y / 10, uz = _fitCam.position.z / 10;
    let req = 0;
    for (const cx of [-FIT_CORNER, FIT_CORNER]) {
      for (const cz of [-FIT_CORNER, FIT_CORNER]) {
        _fitV.set(cx, 0.25, cz);
        const Cu = _fitV.x * ux + _fitV.y * uy + _fitV.z * uz;
        const upLen = Math.abs(_fitV.x * _fitUp.x + _fitV.y * _fitUp.y + _fitV.z * _fitUp.z);
        const rightLen = Math.abs(_fitV.x * _fitRight.x + _fitV.y * _fitRight.y + _fitV.z * _fitRight.z);
        req = Math.max(req, upLen / tanY + Cu, rightLen / tanX + Cu);
      }
    }
    return Math.max(p.r, req * FIT_MARGIN);
  }

  function applyCamera() {
    const sp = Math.sin(cam.phi);
    camera.position.set(
      cam.tx + cam.r * sp * Math.sin(cam.theta),
      cam.ty + cam.r * Math.cos(cam.phi),
      cam.tz + cam.r * sp * Math.cos(cam.theta)
    );
    if (camShake > 0) {
      const sh = camShake * 0.14;
      camera.position.x += (Math.random() - 0.5) * sh;
      camera.position.y += (Math.random() - 0.5) * sh;
      camera.position.z += (Math.random() - 0.5) * sh;
    }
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
    const to = { r: fitRadius(name), phi: p.phi, theta: thetaTarget, tx: 0, ty: 0, tz: 0 };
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
    if (hits.length > 0) {
      const cells = hits[0].object.userData.cells;
      return cells ? cells[hits[0].instanceId] : -1;
    }
    if (raycaster.ray.intersectPlane(boardPlane, pickPt)) {
      const c = Math.round(pickPt.x / CELL + (SIZE - 1) / 2);
      const r = Math.round(pickPt.z / CELL + (SIZE - 1) / 2);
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

  let hoverQueued = false;
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === 'mouse' && inputEnabled && !hoverQueued) {
        hoverQueued = true;
        requestAnimationFrame(() => {
          hoverQueued = false;
          const cell = pickCell(e);
          setHover(cell);
          opts.onCellHover?.(cell);
        });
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
  canvas.addEventListener('dblclick', (e) => {
    if (!inputEnabled) return;
    const cell = pickCell(e);
    if (cell >= 0) opts.onCellClick?.(cell);
  });
  canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); downInfo = null; });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.r = THREE.MathUtils.clamp(cam.r * (1 + e.deltaY * 0.0011), 5.5, 22);
    if (autoRotate) {
      autoRotate = false;
      camMode = 'custom';
      opts.onCameraChange?.(camMode);
    }
  }, { passive: false });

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
    registerColor(key, 'color', t.keyColor ?? 0xffffff);
    registerColor(rim, 'color', t.rimColor ?? 0xbfd4ff);
    setEnv(name);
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
      { get: () => scene.fog.near, set: (v) => { scene.fog.near = v; }, target: Math.max(t.fogNear, fitRadius(camMode) + 1.5) },
      { get: () => scene.fog.far, set: (v) => { scene.fog.far = v; }, target: Math.max(t.fogFar, fitRadius(camMode) + 28) },
      { get: () => hemi.intensity, set: (v) => { hemi.intensity = v; }, target: t.hemiIntensity },
      { get: () => sun.intensity, set: (v) => { sun.intensity = v; }, target: t.sunIntensity },
      { get: () => fill.intensity, set: (v) => { fill.intensity = v; }, target: t.fillIntensity },
      { get: () => key.intensity, set: (v) => { key.intensity = v; }, target: t.keyIntensity ?? 42 },
      { get: () => rim.intensity, set: (v) => { rim.intensity = v; }, target: t.rimIntensity ?? 0.45 },
      { get: () => edgeMat.metalness, set: (v) => { edgeMat.metalness = v; }, target: (name === 'classic' || name === 'western') ? 0.85 : 0.3 },
      { get: () => tableMat.clearcoat, set: (v) => { tableMat.clearcoat = v; }, target: (name === 'cyberpunk' || name === 'tron') ? 0.9 : name === 'classic' ? 0.35 : 0.15 },
      { get: () => edgeMat.emissiveIntensity, set: (v) => { edgeMat.emissiveIntensity = v; }, target: t === THEMES.classic ? 0 : 1.4 },
      { get: () => sideMat.emissiveIntensity, set: (v) => { sideMat.emissiveIntensity = v; }, target: t.discEmissive },
      { get: () => renderer.toneMappingExposure, set: (v) => { renderer.toneMappingExposure = v; }, target: t.exposure },
      { get: () => gridMat.opacity, set: (v) => { gridMat.opacity = v; }, target: t.scenery === 'tron' ? 0.55 : t.pixel ? 0.5 : 0.28 },
      { get: () => wallMat.opacity, set: (v) => { wallMat.opacity = v; }, target: t.roomGlass ? 0.18 : 1 },
      { get: () => trimMat.emissiveIntensity, set: (v) => { trimMat.emissiveIntensity = v; }, target: t === THEMES.classic ? 0.12 : 1.3 },
      { get: () => roundSideMat.metalness, set: (v) => { roundSideMat.metalness = v; }, target: t.scenery === 'bar' ? 0.95 : 0.1 },
      { get: () => roundSideMat.roughness, set: (v) => { roundSideMat.roughness = v; }, target: t.scenery === 'bar' ? 0.22 : 0.45 },
      { get: () => amb.intensity, set: (v) => { amb.intensity = v; }, target: t.ambIntensity ?? 0.25 },
      { get: () => tileMatA.opacity, set: (v) => { tileMatA.opacity = tileMatB.opacity = v; }, target: 1 },
      { get: () => tileMatA.roughness, set: (v) => { tileMatA.roughness = tileMatB.roughness = v; }, target: 0.85 },
      { get: () => frameMat.opacity, set: (v) => { frameMat.opacity = v; }, target: 1 },
      { get: () => scene.environmentIntensity, set: (v) => { scene.environmentIntensity = v; }, target: t.envIntensity ?? 0.5 },
    ];

    const usePixel = !!t.pixel;
    for (const m of markers) m.geometry = usePixel ? markerGeoPixel : markerGeo;
    lastMesh.geometry = usePixel ? lastSquareGeo : lastRingGeo;
    particles.setPixel(usePixel, pixelTex);

    sun.position.set(...t.sunPos);

    skyline.visible = false;
    tronGrid.visible = false;
    tronGrid2.visible = false;
    roomFloor.visible = true;
    wallMat.transparent = !!t.roomGlass;
    const reflectOn = reflectEnabled(t) && quality === 2;
    table.visible = !t.roundTable && !reflectOn;
    roundTable.visible = !!t.roundTable && !reflectOn;
    reflector.visible = reflectOn;
    reflector.position.y = t.roundTable ? -0.19 : -0.34;
    lightPool.position.y = t.roundTable ? -0.19 : -0.34;
    lightPool.visible = !reflectOn;
    registerColor(poolMat, 'color', t.poolColor ?? 0xffe9c4);
    registerColor(dustMat, 'color', t.poolColor ?? 0xffe9c4);
    roundFeet.visible = !!t.roundTable && !reflectOn;
    scenery.western.visible = false;
    scenery.bar.visible = false;
    for (const k in props) props[k].visible = false;
    activeFloaters = [];
    roomShell.visible = false;
    registerColor(floorMat, 'color', t.roomFloor);
    registerColor(wallMat, 'color', t.roomWall);
    registerColor(trimMat, 'color', t.frameEdge);
    registerColor(trimMat, 'emissive', t.frameEdge);
    registerColor(roundSideMat, 'color', t.tableRim);
    registerColor(feltTopMat, 'color', t.tableFelt);
    for (const m of scenery.wGlow) m.color.set(t.scenery === 'western' ? 0xff9a3c : 0x0a0616);
    const tex = TEX[name] || TEX.classic;
    floorMat.map = tex.floor;
    wallMat.map = tex.wall;
    floorMat.needsUpdate = true;
    wallMat.needsUpdate = true;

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
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        opts.onComplete?.();
        resolve();
      };
      tweens.add({ ...opts, onComplete: done });
      setTimeout(done, (opts.dur ?? 0.5) * 1000 + 2500);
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
    const r = rowOf(i);
    const c = colOf(i);
    const isCorner = (r === 0 || r === 7) && (c === 0 || c === 7);
    const isEdge = r === 0 || r === 7 || c === 0 || c === 7;
    if (isCorner) {
      shockwave(i, 0xffd700);
      burstAt(i, theme.particle, 44);
      camShakeAdd(0.2);
    } else if (isEdge) {
      shockwave(i, theme.lastMove);
      burstAt(i, theme.particle, 28);
    } else {
      burstAt(i, theme.particle, 20);
    }
    const combo = flips.length >= 5;
    if (combo) {
      shockwave(idx(3, 3), theme.marker);
      camShakeAdd(0.32);
    }
    await wait(90);
    for (let k = 0; k < flips.length; k++) {
      const f = flips[k];
      setTimeout(() => burstAt(f, theme.particle, combo ? 22 : 12), k * 70);
      flipDisc(f);
      await wait(80);
    }
    await wait(120);
  }

  const flyers = [];
  let camShake = 0;

  function rageQuitBurst() {
    camShake = 0.7;
    clearMarkers();
    setHover(-1);
    for (const mesh of discs) {
      if (!mesh.visible) continue;
      const { x, z } = cellPos(mesh.userData.cell);
      const a = Math.atan2(z, x) + (Math.random() - 0.5) * 1.4;
      const sp = 4 + Math.random() * 5.5;
      flyers.push({
        mesh,
        vx: Math.cos(a) * sp,
        vy: 6.5 + Math.random() * 7,
        vz: Math.sin(a) * sp,
        wx: (Math.random() - 0.5) * 14,
        wy: (Math.random() - 0.5) * 14,
        wz: (Math.random() - 0.5) * 14,
        life: 2.8,
      });
      particles.spawn(x, DISC_Y + 0.2, z, theme.particle, 12, 4);
    }
  }

  function newGame() {
    flyers.length = 0;
    camShake = 0;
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
    // Vid smal/portrait-skärm: vidga synfältet något så planen inte hamnar alltför långt bort
    camera.fov = camera.aspect < 0.8 ? Math.min(60, 45 + (0.8 - camera.aspect) * 20) : 45;
    camera.updateProjectionMatrix();
    // Anpassa avståndet så hela planen syns även efter rotationsbyte/storleksändring
    cam.r = fitRadius(camMode);
    // Håll dimman bakom planen även när kameran står långt bort (smal skärm)
    if (scene.fog) {
      scene.fog.near = Math.max(scene.fog.near, cam.r + 1.5);
      scene.fog.far = Math.max(scene.fog.far, cam.r + 28);
    }
  }

  let running = false;
  let lastT = 0;
  let animTime = 0;
  let lastScreenDraw = 0;
  let activeFloaters = [];
  function detectQuality() {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const rname = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      if (/apple/i.test(rname)) return 2; // Apple Silicon GPU — kör High
      if (/adreno 7|adreno 8|mali-g7|mali-g8|apple/i.test(rname)) return 2;
      if (/adreno 6|mali-g5|powervr/i.test(rname)) return 1;
      return window.devicePixelRatio >= 2 ? 2 : 1;
    } catch {
      return 1;
    }
  }

  const isDesktop = !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches && Math.min(window.innerWidth, window.innerHeight) > 600);
  let quality = detectQuality();
  let reflectMode = 'auto';
  let reducedMotion = false;
  let fpsAcc = 0;
  let fpsN = 0;

  function reflectEnabled(t) {
    if (!t) return false;
    if (reflectMode === 'on') return true;
    if (reflectMode === 'off') return false;
    return !!t.reflect;
  }

  function applyQuality() {
    const pr = quality === 2 ? (isDesktop ? 2 : 1.75) : quality === 1 ? 1.5 : 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pr));
    renderer.shadowMap.enabled = quality > 0;
    const wantShadow = quality === 2 && isDesktop ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== wantShadow) {
      sun.shadow.mapSize.set(wantShadow, wantShadow);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    if (!renderer.shadowMap.enabled) {
      scene.traverse((o) => {
        if (o.material) o.material.needsUpdate = true;
      });
    }
    rim.visible = quality === 2;
    if (theme) {
      const reflectOn = reflectEnabled(theme) && quality === 2;
      reflector.visible = reflectOn;
      table.visible = !theme.roundTable && !reflectOn;
      roundTable.visible = !!theme.roundTable && !reflectOn;
      roundFeet.visible = !!theme.roundTable && !reflectOn;
      lightPool.visible = !reflectOn;
    }
    resize();
  }
  applyQuality();

  function setQuality(q) {
    quality = q === 'auto' ? detectQuality() : (q === 'high' ? 2 : q === 'med' ? 1 : q === 'low' ? 0 : quality);
    applyQuality();
  }
  function setReflectMode(m) { reflectMode = m; applyQuality(); if (theme) applyTheme(themeName, false); }
  function setReducedMotion(b) { reducedMotion = !!b; }
  function camShakeAdd(v) { if (!reducedMotion) camShake = Math.max(camShake, v); }

  function drawNoise(sc) {
    const ctx = sc.ctx;
    ctx.fillStyle = '#05070f';
    ctx.fillRect(0, 0, sc.canvas.width, sc.canvas.height);
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = ['#00e5ff', '#ff2d78', '#b967ff', '#7dff5a'][(Math.random() * 4) | 0];
      ctx.globalAlpha = 0.25 + Math.random() * 0.6;
      ctx.fillRect(Math.random() * sc.canvas.width, Math.random() * sc.canvas.height, Math.random() * 60 + 8, 2 + Math.random() * 3);
    }
    ctx.globalAlpha = 1;
    sc.tex.needsUpdate = true;
  }

  function updateScenery(dt) {
    for (const f of activeFloaters) {
      f.rotation.y += dt * 0.4;
      f.rotation.x += dt * 0.13;
      f.position.y = f.userData.baseY + Math.sin(animTime * 0.8 + f.userData.ph) * 0.25;
    }
    if (scenery.western.visible) {
      scenery.chandelier.rotation.z = Math.sin(animTime * 0.9) * 0.045;
      scenery.chandelier.rotation.x = Math.cos(animTime * 0.7) * 0.03;
      for (const s of scenery.smoke) {
        s.sprite.position.y += dt * s.speed;
        s.sprite.position.x += Math.sin(animTime * 0.25 + s.phase) * dt * 0.25;
        if (s.sprite.position.y > 7.8) s.sprite.position.y = 5.2;
        s.sprite.material.opacity = 0.05 + 0.045 * (0.5 + 0.5 * Math.sin(animTime * 0.6 + s.phase));
      }
      for (const m of scenery.wGlow) m.color.setHSL(0.075, 0.95, 0.52 + 0.07 * Math.sin(animTime * 0.5));
    }
    if (scenery.bar.visible) {
      scenery.neonBlink.opacity = Math.sin(animTime * 9) > -0.75 ? 1 : 0.12;
      const rs = 1 + Math.sin(animTime * 2.4) * 0.02;
      scenery.tableRing.scale.set(rs, rs, 1);
      scenery.tableRing.material.opacity = 0.55 + 0.4 * Math.sin(animTime * 2.4);
      const pos = scenery.rain.geometry.attributes.position;
      const n = pos.count;
      for (let i = 0; i < n; i++) {
        let y = pos.getY(i * 2) - dt * (7 + (i % 5));
        if (y < 0) y = 12;
        pos.setY(i * 2, y);
        pos.setY(i * 2 + 1, y - 0.55);
      }
      pos.needsUpdate = true;
      if (animTime - lastScreenDraw > 0.15) {
        lastScreenDraw = animTime;
        for (const sc of scenery.screens) drawNoise(sc);
      }
    }
  }

  function loop(t) {
    if (!running) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;
    animTime += dt;
    fpsAcc += dt;
    fpsN++;
    if (fpsAcc >= 2) {
      if (fpsAcc / fpsN > 0.028 && quality > 0) {
        quality--;
        applyQuality();
      }
      fpsAcc = 0;
      fpsN = 0;
    }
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
    {
      const dp = dustGeo.attributes.position;
      for (let i = 0; i < DUST_N; i++) {
        let y = dp.getY(i) + dt * 0.12;
        if (y > 6.5) y = -0.5;
        dp.setY(i, y);
        dp.setX(i, dp.getX(i) + Math.sin(animTime * 0.7 + i * 1.7) * dt * 0.06);
      }
      dp.needsUpdate = true;
    }
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i];
      f.life -= dt;
      f.vy -= 9.8 * dt;
      f.mesh.position.x += f.vx * dt;
      f.mesh.position.y += f.vy * dt;
      f.mesh.position.z += f.vz * dt;
      f.mesh.rotation.x += f.wx * dt;
      f.mesh.rotation.y += f.wy * dt;
      f.mesh.rotation.z += f.wz * dt;
      if (f.life <= 0 || f.mesh.position.y < -1.5) {
        f.mesh.visible = false;
        flyers.splice(i, 1);
      }
    }
    if (camShake > 0) camShake = Math.max(0, camShake - dt * 1.1);
    particles.update(dt);
    updateScenery(dt);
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
    rageQuitBurst,
    goToPreset,
    getCameraMode: () => camMode,
    setInputEnabled: (v) => { inputEnabled = v; if (!v) setHover(-1); },
    setQuality,
    setReflectMode,
    setReducedMotion,
    isDesktop: () => isDesktop,
    cellPos,
    countDiscs,
  };
}

