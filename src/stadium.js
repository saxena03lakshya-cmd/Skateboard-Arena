import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Procedural architectural concrete: fine grain, subtle expansion joints, and optional wheel scuffs.
 */
export function makeConcreteTextures({ base = [190, 178, 162], joints = 4, seed = 1, size = 1024, scuffs = true } = {}) {
  const rand = rng(seed);
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = c.height = b.width = b.height = size;
  const ctx = c.getContext('2d');
  const btx = b.getContext('2d');

  const img = ctx.createImageData(size, size);
  const bmp = btx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = (rand() - 0.5) * 14;
    img.data[i * 4] = base[0] + n;
    img.data[i * 4 + 1] = base[1] + n;
    img.data[i * 4 + 2] = base[2] + n;
    img.data[i * 4 + 3] = 255;
    const h = 128 + n * 1.8;
    bmp.data[i * 4] = bmp.data[i * 4 + 1] = bmp.data[i * 4 + 2] = h;
    bmp.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  btx.putImageData(bmp, 0, 0);

  for (let i = 0; i < 24; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 50 + rand() * 140;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,250,240,${0.03 + rand() * 0.04})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  if (joints > 0) {
    const stepPx = size / joints;
    for (let i = 0; i < joints; i++) {
      const p = i * stepPx;
      for (const t of [ctx, btx]) {
        t.fillStyle = t === ctx ? 'rgba(85,78,68,0.42)' : 'rgb(60,60,60)';
        t.fillRect(p - 1.5, 0, 3, size);
        t.fillRect(0, p - 1.5, size, 3);
      }
      ctx.fillStyle = 'rgba(255,250,242,0.18)';
      ctx.fillRect(p + 2, 0, 2, size);
      ctx.fillRect(0, p + 2, size, 2);
    }
  }

  if (scuffs) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 36; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const a = rand() * Math.PI * 2;
      const len = 25 + rand() * 90;
      ctx.strokeStyle = `rgba(60,55,48,${0.03 + rand() * 0.05})`;
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(b);
  for (const t of [map, bumpMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  return { map, bumpMap };
}

function makeHoardingTexture() {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 128;
  const ctx = c.getContext('2d');
  const panels = [
    ['PIXEL PLAZA', '#162636', '#b4e855'],
    ['DROP IN & SHRED', '#e11d48', '#ffffff'],
    ['SHRED BAY ARENA', '#f1ece0', '#1e293b'],
    ['HIGH AIR LIVE', '#0284c7', '#ffffff'],
    ['GRIND · FLIP', '#141820', '#facc15'],
    ['GLOBAL PARKS', '#15803d', '#f8fafc'],
  ];
  const w = c.width / panels.length;
  panels.forEach(([txt, bg, fg], i) => {
    ctx.fillStyle = bg;
    ctx.fillRect(i * w, 0, w, 128);
    ctx.fillStyle = fg;
    ctx.font = '900 46px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, i * w + w / 2, 66, w - 28);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(i * w, 0, 3, 128);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function makeBoardTexture(text, accent) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 224;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 224);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  for (let y = 4; y < 224; y += 8) for (let x = 4; x < 1024; x += 8) ctx.fillRect(x, y, 3, 3);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 1024, 12);
  ctx.fillRect(0, 212, 1024, 12);
  ctx.font = '900 96px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, 116, 940);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeStatBoardTexture(kicker, title, value, borderCol = '#38bdf8') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d');

  // Striped red/green/cream outer frame (matches Screenshot 2 "ORDERS PER MINUTE 61.2K")
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 512, 640);
  ctx.fillStyle = '#f5f2e8';
  ctx.fillRect(28, 28, 456, 584);

  // Inner accent border
  ctx.strokeStyle = borderCol;
  ctx.lineWidth = 14;
  ctx.strokeRect(35, 35, 442, 570);

  // Kicker badge
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(60, 72, 140, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(kicker, 130, 92);

  // Title
  ctx.fillStyle = '#15803d';
  ctx.font = '900 54px Inter, sans-serif';
  ctx.textAlign = 'left';
  title.split('\n').forEach((line, idx) => {
    ctx.fillText(line, 60, 175 + idx * 62);
  });

  // Big value
  ctx.fillStyle = '#14532d';
  ctx.font = '900 108px Inter, sans-serif';
  ctx.fillText(value, 60, 520);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeServerRackTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 512, 256);

  const rand = rng(707);
  const colors = ['#4ade80', '#38bdf8', '#fb923c', '#facc15'];
  for (let row = 0; row < 28; row++) {
    for (let col = 0; col < 16; col++) {
      if (rand() < 0.45) {
        ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
        ctx.fillRect(14 + col * 30, 12 + row * 8, 8 + rand() * 14, 3);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(235,242,255,0.45)');
  grad.addColorStop(1, 'rgba(200,220,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * Curved Blue-Glass "PIXEL PLAZA" Pavilion along the West stand.
 */
function buildPlazaPavilion(parent, concreteMat, steelMat) {
  const pav = new THREE.Group();
  pav.position.set(0, 0, -4.5);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.14,
    metalness: 0.55,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.18,
  });
  const whiteFacade = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.6 });
  const ivyMat = new THREE.MeshStandardMaterial({ color: 0x3b8c3e, roughness: 0.85, flatShading: true });

  // White architectural podium & curved upper fascia
  const wall = new THREE.Mesh(new THREE.BoxGeometry(92, 14, 10), whiteFacade);
  wall.position.set(0, 7, -4);
  wall.castShadow = true;
  wall.receiveShadow = true;
  pav.add(wall);

  // Blue glass curtain wall along front
  const glass = new THREE.Mesh(new THREE.BoxGeometry(74, 8.2, 0.5), glassMat);
  glass.position.set(-4, 4.3, 1.1);
  pav.add(glass);

  // Mullions across curtain wall
  const mullionGeo = new THREE.BoxGeometry(0.25, 8.4, 0.7);
  const mullions = new THREE.InstancedMesh(mullionGeo, steelMat, 14);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 14; i++) {
    m.makeTranslation(-38 + i * 5.4, 4.3, 1.15);
    mullions.setMatrixAt(i, m);
  }
  pav.add(mullions);

  // Cantilevered white roof & PIXEL PLAZA rooftop sign
  const roof = new THREE.Mesh(new THREE.BoxGeometry(96, 1.4, 13.5), whiteFacade);
  roof.position.set(0, 14.3, -2.5);
  roof.castShadow = true;
  pav.add(roof);

  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 5.2),
    new THREE.MeshBasicMaterial({ map: makeBoardTexture('PIXEL PLAZA · CLUB', '#b4e855') })
  );
  sign.position.set(0, 17.5, 2.2);
  pav.add(sign);

  // Organic clustered ivy vines draping down the white concrete wall (Screenshots 1, 5, 15)
  const rand = rng(303);
  const ivyGeo = new THREE.DodecahedronGeometry(0.95, 0);
  const ivyCount = 54;
  const ivy = new THREE.InstancedMesh(ivyGeo, ivyMat, ivyCount);
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  for (let i = 0; i < ivyCount; i++) {
    const clusterX = -44 + (i % 18) * 5.1 + (rand() - 0.5) * 2.2;
    const dropY = 12.8 - Math.floor(i / 18) * 2.4 - rand() * 1.4;
    s.set(0.75 + rand() * 0.75, 0.65 + rand() * 0.65, 0.45);
    m.compose(new THREE.Vector3(clusterX, dropY, 1.32), q, s);
    ivy.setMatrixAt(i, m);
  }
  pav.add(ivy);

  // Angled plaza canopy entrance
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(14, 0.45, 5.5), new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 }));
  canopy.position.set(36, 5.2, 2.8);
  pav.add(canopy, concreteMat ? new THREE.Group() : new THREE.Group());

  parent.add(pav);
}

/**
 * StadiumArena: Coastal architectural stadium surrounding the skatepark.
 * Everything sits strictly outside the skater's playable ±58 plaza so collisions stay unchanged.
 */
export function createStadiumArena(parkHalf = 58) {
  const group = new THREE.Group();
  const rand = rng(404);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();

  const standTex = makeConcreteTextures({ base: [198, 186, 170], joints: 8, seed: 7, size: 512, scuffs: false });
  standTex.map.repeat.set(14, 1);
  standTex.bumpMap.repeat.set(14, 1);
  const concreteMat = new THREE.MeshStandardMaterial({ map: standTex.map, bumpMap: standTex.bumpMap, bumpScale: 0.45, roughness: 0.86 });
  const wallConcreteMat = new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc2cbd4, roughness: 0.28, metalness: 0.88 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x2f3742, roughness: 0.45, metalness: 0.75 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42, metalness: 0.25, side: THREE.DoubleSide });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  const crowdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const stripMat = new THREE.MeshBasicMaterial({ color: 0x84cc16 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6b3b, roughness: 0.78 });
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x3b8c3e, roughness: 0.9, flatShading: true });
  const hoardingMat = new THREE.MeshStandardMaterial({ map: makeHoardingTexture(), roughness: 0.65 });
  hoardingMat.map.repeat.set(6, 1);
  const serverTex = makeServerRackTexture();

  // Shared instanced geometries
  const seatGeo = mergeGeometries([
    new THREE.BoxGeometry(0.62, 0.1, 0.5).translate(0, 0.42, 0.05),
    new THREE.BoxGeometry(0.62, 0.5, 0.08).translate(0, 0.72, -0.22),
    new THREE.BoxGeometry(0.08, 0.4, 0.08).translate(0, 0.2, 0),
  ]);
  const personGeo = mergeGeometries([
    new THREE.BoxGeometry(0.44, 0.58, 0.3).translate(0, 0.78, 0.02),
    new THREE.SphereGeometry(0.17, 7, 6).translate(0, 1.24, 0.02),
  ]);
  const benchGeo = mergeGeometries([
    new THREE.BoxGeometry(2.4, 0.1, 0.55).translate(0, 0.5, 0),
    new THREE.BoxGeometry(2.4, 0.45, 0.08).translate(0, 0.85, -0.26),
    new THREE.BoxGeometry(0.1, 0.5, 0.5).translate(-1.0, 0.25, 0),
    new THREE.BoxGeometry(0.1, 0.5, 0.5).translate(1.0, 0.25, 0),
  ]);
  const planterGeo = new THREE.BoxGeometry(2.2, 0.75, 1.1).translate(0, 0.375, 0);
  const shrubGeo = new THREE.DodecahedronGeometry(0.75, 0).translate(0, 1.15, 0);

  const sectionColors = [
    [0x2563eb, 0xeab308],
    [0xdc2626, 0xf1ece0],
    [0x0284c7, 0x84cc16],
    [0xdc2626, 0x2563eb],
  ];
  const shirts = [0xef4444, 0x3b82f6, 0xf8fafc, 0x1e293b, 0xfacc15, 0x22c55e, 0xa855f7, 0xf97316];
  const boards = [
    ['PIXEL PLAZA · LIVE', '#b4e855'],
    ['PEAK COMBO · 64X', '#38bdf8'],
    ['DROP IN & SHRED', '#facc15'],
    ['GRIND · FLIP · REPEAT', '#f97316'],
  ];

  const ROWS = 9;
  const RISE = 0.75;
  const RUN = 1.5;
  const BASE = 2.2;
  const LEN = parkHalf * 2 - 6;
  const flags = [];

  const sides = [
    { x: 0, z: -parkHalf - 4, rotY: 0, kind: 'open' },
    { x: 0, z: parkHalf + 4, rotY: Math.PI, kind: 'grandstand' },
    { x: -parkHalf - 4, z: 0, rotY: Math.PI / 2, kind: 'pavilion' },
    { x: parkHalf + 4, z: 0, rotY: -Math.PI / 2, kind: 'grandstand' },
  ];

  sides.forEach((s, si) => {
    const g = new THREE.Group();
    g.position.set(s.x, 0, s.z);
    g.rotation.y = s.rotY;
    group.add(g);

    // Perimeter printed hoarding just outside the playable ±58 border
    const hoard = new THREE.Mesh(new THREE.BoxGeometry(parkHalf * 2 - 0.4, 1.15, 0.3), hoardingMat);
    hoard.position.set(0, 0.575, 4.75);
    hoard.castShadow = true;
    g.add(hoard);

    if (s.kind === 'open') {
      // Waterfront promenade overlooking the turquoise ocean, bridges & viaduct
      const pr = new THREE.Mesh(new THREE.BoxGeometry(LEN, 0.08, 0.08), steelMat);
      pr.position.set(0, 1.05, -3.2);
      const pr2 = pr.clone();
      pr2.position.y = 0.55;
      g.add(pr, pr2);
      const pGeo = new THREE.BoxGeometry(0.08, 1.05, 0.08).translate(0, 0.525, 0);
      const pPosts = new THREE.InstancedMesh(pGeo, steelMat, 46);
      for (let i = 0; i < 46; i++) {
        m.makeTranslation(-LEN / 2 + 0.5 + (i * (LEN - 1)) / 45, 0, -3.2);
        pPosts.setMatrixAt(i, m);
      }
      const xs = [-44, -26, -8, 8, 26, 44];
      const pb = new THREE.InstancedMesh(benchGeo, woodMat, xs.length);
      const pp = new THREE.InstancedMesh(planterGeo, wallConcreteMat, xs.length);
      const ps = new THREE.InstancedMesh(shrubGeo, shrubMat, xs.length);
      xs.forEach((bx, i) => {
        m.makeRotationY(Math.PI);
        m.setPosition(bx, 0, -1.6);
        pb.setMatrixAt(i, m);
        m.makeTranslation(bx + 9, 0, -1.4);
        pp.setMatrixAt(i, m);
        ps.setMatrixAt(i, m);
      });
      pb.castShadow = true;
      g.add(pPosts, pb, pp, ps);
      return;
    }

    if (s.kind === 'pavilion') {
      buildPlazaPavilion(g, concreteMat, steelMat);
      return;
    }

    // Stepped concrete spectator grandstands
    for (let i = 0; i < ROWS; i++) {
      const h = BASE + RISE * i;
      const step = new THREE.Mesh(new THREE.BoxGeometry(LEN, h, RUN), concreteMat);
      step.position.set(0, h / 2, 0.5 - RUN * i - RUN / 2);
      step.receiveShadow = true;
      step.castShadow = i === ROWS - 1;
      g.add(step);
    }
    const backZ = 0.5 - RUN * ROWS;
    const topY = BASE + RISE * (ROWS - 1);

    // Neon Server-Room Vault Bays in the concourse tunnels (Screenshots 4, 6, 7, 8, 13)
    const serverMat = new THREE.MeshBasicMaterial({ map: serverTex });
    const neonFrameMat = new THREE.MeshBasicMaterial({ color: si === 1 ? 0x84cc16 : 0xf97316 });
    for (const tx of [-34, 0, 34]) {
      const rack = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.0), serverMat);
      rack.position.set(tx, 1.0, 0.54);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.12, 0.14), neonFrameMat);
      trim.position.set(tx, 2.02, 0.54);
      g.add(rack, trim);
    }

    // Vibrant spectator seating & crowd
    const pitch = 0.9;
    const perRow = Math.floor((LEN - 4) / pitch);
    const seatSlots = [];
    for (let i = 0; i < ROWS; i++) {
      for (let k = 0; k < perRow; k++) {
        if (k % 21 >= 19) continue;
        const x = -(LEN - 4) / 2 + k * pitch + pitch / 2;
        seatSlots.push({ x, y: BASE + RISE * i, z: 0.5 - RUN * i - RUN / 2 - 0.2, row: i, block: Math.floor(k / 21) });
      }
    }
    const seats = new THREE.InstancedMesh(seatGeo, seatMat, seatSlots.length);
    const people = [];
    seatSlots.forEach((slot, i) => {
      m.makeTranslation(slot.x, slot.y, slot.z);
      seats.setMatrixAt(i, m);
      const pal = sectionColors[si];
      col.setHex(slot.row >= ROWS - 2 ? 0xf1ece0 : pal[slot.block % 2]).multiplyScalar(0.86 + rand() * 0.14);
      seats.setColorAt(i, col);
      if (rand() < 0.52 - slot.row * 0.035) people.push(slot);
    });
    seats.receiveShadow = true;
    g.add(seats);

    const crowd = new THREE.InstancedMesh(personGeo, crowdMat, people.length);
    people.forEach((slot, i) => {
      v.set(1, 0.9 + rand() * 0.25, 1);
      m.compose(new THREE.Vector3(slot.x + (rand() - 0.5) * 0.1, slot.y, slot.z + 0.05), q, v);
      crowd.setMatrixAt(i, m);
      col.setHex(shirts[Math.floor(rand() * shirts.length)]).multiplyScalar(0.78 + rand() * 0.22);
      crowd.setColorAt(i, col);
    });
    g.add(crowd);

    // Front safety railing
    const rail = new THREE.Mesh(new THREE.BoxGeometry(LEN, 0.08, 0.08), steelMat);
    rail.position.set(0, BASE + 1.05, 0.42);
    const rail2 = rail.clone();
    rail2.position.y = BASE + 0.55;
    g.add(rail, rail2);
    const postGeo = new THREE.BoxGeometry(0.08, 1.05, 0.08).translate(0, 0.525, 0);
    const postN = 46;
    const posts = new THREE.InstancedMesh(postGeo, steelMat, postN);
    for (let i = 0; i < postN; i++) {
      m.makeTranslation(-LEN / 2 + 0.5 + (i * (LEN - 1)) / (postN - 1), BASE, 0.42);
      posts.setMatrixAt(i, m);
    }
    g.add(posts);

    // Back wall, columns, raking beams & cantilevered white stadium roof
    const wall = new THREE.Mesh(new THREE.BoxGeometry(LEN + 2, topY + 6.5, 0.6), wallConcreteMat);
    wall.position.set(0, (topY + 6.5) / 2, backZ - 0.3);
    wall.castShadow = true;
    g.add(wall);

    const roofY = topY + 7.2;
    const roofDepth = 16.5;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(LEN + 4, 0.4, roofDepth), roofMat);
    roof.position.set(0, roofY, backZ + roofDepth / 2 - 1);
    roof.rotation.x = 0.07;
    roof.castShadow = true;
    g.add(roof);

    const frontZ = backZ + roofDepth - 1;
    const frontY = roofY + Math.sin(0.07) * (roofDepth / 2);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(LEN + 4, 0.9, 0.28), darkSteelMat);
    fascia.position.set(0, frontY - 0.2, frontZ);
    g.add(fascia);

    const strip = new THREE.Mesh(new THREE.BoxGeometry(LEN, 0.16, 0.3), stripMat);
    strip.position.set(0, frontY - 0.75, frontZ - 0.6);
    g.add(strip);

    const bays = 9;
    const colGeo = new THREE.BoxGeometry(0.7, roofY, 0.7).translate(0, roofY / 2, 0);
    const cols = new THREE.InstancedMesh(colGeo, darkSteelMat, bays);
    const beamGeo = new THREE.BoxGeometry(0.4, 0.8, roofDepth - 0.5);
    const beams = new THREE.InstancedMesh(beamGeo, darkSteelMat, bays);
    const tieGeo = new THREE.BoxGeometry(0.22, 0.22, 1);
    const ties = new THREE.InstancedMesh(tieGeo, darkSteelMat, bays);
    const e = new THREE.Euler();
    for (let i = 0; i < bays; i++) {
      const x = -LEN / 2 + 1 + (i * (LEN - 2)) / (bays - 1);
      m.makeTranslation(x, 0, backZ - 0.9);
      cols.setMatrixAt(i, m);
      e.set(0.07, 0, 0);
      m.compose(new THREE.Vector3(x, roofY - 0.55, backZ + roofDepth / 2 - 1), q.setFromEuler(e), one);
      beams.setMatrixAt(i, m);
      const a = new THREE.Vector3(x, roofY - 5.5, backZ - 0.6);
      const b = new THREE.Vector3(x, roofY - 0.2, backZ + roofDepth * 0.62);
      const d = b.clone().sub(a);
      e.set(-Math.atan2(d.y, d.z), 0, 0);
      m.compose(a.add(b).multiplyScalar(0.5), q.setFromEuler(e), v.set(1, 1, d.length()));
      ties.setMatrixAt(i, m);
      flags.push({ side: si, rotY: s.rotY, x, y: topY + 6.5, z: backZ - 0.9, group: g, hue: (i + si * 2) % 4 });
    }
    q.identity();
    cols.castShadow = true;
    g.add(cols, beams, ties);

    // Scoreboard above roof edge with clean brushed-steel backing & struts
    const [txt, accent] = boards[si];
    const board = new THREE.Mesh(new THREE.PlaneGeometry(27, 5.9), new THREE.MeshBasicMaterial({ map: makeBoardTexture(txt, accent) }));
    board.position.set(0, frontY + 3.6, frontZ - 0.25);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(28, 6.9, 0.55), steelMat);
    frame.position.set(0, frontY + 3.6, frontZ - 0.58);
    const backSign = new THREE.Mesh(new THREE.PlaneGeometry(26.5, 5.4), new THREE.MeshBasicMaterial({ map: makeBoardTexture('PIXEL PLAZA', accent) }));
    backSign.position.set(0, frontY + 3.6, frontZ - 0.88);
    backSign.rotation.y = Math.PI;
    g.add(board, frame, backSign);

    // Concourse benches & planters
    const benchXs = [-46, -30, -12, 12, 30, 46];
    const benches = new THREE.InstancedMesh(benchGeo, woodMat, benchXs.length);
    benchXs.forEach((bx, i) => {
      m.makeTranslation(bx, 0, 1.2);
      benches.setMatrixAt(i, m);
    });
    benches.castShadow = true;
    g.add(benches);
  });

  // Angled Arena Stat Boards framing the waterfront promenade
  const statBoards = [
    { x: parkHalf * 0.45, z: -parkHalf - 0.5, rotY: -0.36, tex: makeStatBoardTexture('REPLAY', 'TRICKS\nPER MINUTE\nAT THE PEAK', '4.3K', '#22c55e') },
    { x: -parkHalf * 0.42, z: -parkHalf - 0.5, rotY: 0.34, tex: makeStatBoardTexture('LIVE', 'TOP CITY\nSKATE\nHUB', 'TOKYO', '#38bdf8') },
  ];
  for (const sb of statBoards) {
    const card = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 8.6, 0.45),
      new THREE.MeshBasicMaterial({ map: sb.tex })
    );
    card.position.set(sb.x, 4.7, sb.z);
    card.rotation.y = sb.rotY;
    card.castShadow = true;
    group.add(card);
  }

  // Checkered Archway landmark on the East concourse edge (Screenshot 12)
  const archTex = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
  const arch = new THREE.Mesh(new THREE.TorusGeometry(11, 1.15, 10, 28, Math.PI), archTex);
  arch.position.set(parkHalf, 0, -parkHalf * 0.48);
  arch.rotation.y = Math.PI / 2;
  group.add(arch);

  // Flags along grandstand roofs
  const flagPoleGeo = new THREE.CylinderGeometry(0.06, 0.06, 4.2, 5).translate(0, 2.1, 0);
  const flagGeo = new THREE.PlaneGeometry(2.3, 1.3, 4, 1).translate(1.2, 3.5, 0);
  const flagHues = [0xeab308, 0x0284c7, 0xdc2626, 0xf1ece0];
  const flagMeshes = sides.map((s, si) => {
    const list = flags.filter((f) => f.side === si);
    if (!list.length) return null;
    const poles = new THREE.InstancedMesh(flagPoleGeo, steelMat, list.length);
    const cloth = new THREE.InstancedMesh(flagGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), list.length);
    list.forEach((f, i) => {
      m.makeTranslation(f.x, f.y, f.z);
      poles.setMatrixAt(i, m);
      cloth.setMatrixAt(i, m);
      cloth.setColorAt(i, col.setHex(flagHues[f.hue]));
    });
    list[0].group.add(poles, cloth);
    return { cloth, list, rotY: s.rotY };
  });

  // Floodlight masts at the 4 corners
  const glowTex = makeGlowTexture();
  const glows = [];
  const mastH = 31;
  const legGeo = new THREE.CylinderGeometry(0.16, 0.2, mastH, 6).translate(0, mastH / 2, 0);
  const braceGeo = new THREE.BoxGeometry(1, 0.1, 0.1);
  const legs = new THREE.InstancedMesh(legGeo, darkSteelMat, 16);
  const braceLevels = 9;
  const braces = new THREE.InstancedMesh(braceGeo, darkSteelMat, 4 * braceLevels * 8);
  const lampGeo = new THREE.CircleGeometry(0.52, 12);
  const lampsPer = 18;
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, 4 * lampsPer);
  let li = 0;
  let bi = 0;
  let ki = 0;
  const yAxis = new THREE.Vector3(0, 1, 0);
  const d = parkHalf + 8;
  for (const [cx, cz] of [
    [-d, -d],
    [d, -d],
    [-d, d],
    [d, d],
  ]) {
    const w = 1.1;
    for (const [ox, oz] of [
      [-w, -w],
      [w, -w],
      [w, w],
      [-w, w],
    ]) {
      m.makeTranslation(cx + ox, 0, cz + oz);
      legs.setMatrixAt(li++, m);
    }
    for (let lvl = 0; lvl < braceLevels; lvl++) {
      const y = 2 + lvl * 3.4;
      for (let f = 0; f < 4; f++) {
        const ang = (f * Math.PI) / 2;
        const px = cx + Math.sin(ang) * w;
        const pz = cz + Math.cos(ang) * w;
        q.setFromAxisAngle(yAxis, ang);
        m.compose(new THREE.Vector3(px, y, pz), q, v.set(w * 2, 1, 1));
        braces.setMatrixAt(bi++, m);
        const eul = new THREE.Euler(0, ang, lvl % 2 ? 0.99 : -0.99, 'YXZ');
        m.compose(new THREE.Vector3(px, y + 1.7, pz), new THREE.Quaternion().setFromEuler(eul), v.set(4.0, 1, 1));
        braces.setMatrixAt(bi++, m);
      }
    }
    q.identity();
    const head = new THREE.Group();
    head.position.set(cx, mastH + 1.6, cz);
    head.lookAt(0, 4, 0);
    head.add(new THREE.Mesh(new THREE.BoxGeometry(8.4, 4.6, 0.5), darkSteelMat));
    head.updateMatrixWorld(true);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        v.set(-3.25 + c * 1.3, 1.3 - r * 1.3, 0.27).applyMatrix4(head.matrixWorld);
        m.compose(v, head.quaternion, one);
        lamps.setMatrixAt(ki++, m);
      }
    }
    group.add(head);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false })
    );
    glow.position.set(cx * 0.985, mastH + 1.6, cz * 0.985);
    glow.scale.setScalar(30);
    group.add(glow);
    glows.push(glow);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(4, 1.2, 4), wallConcreteMat);
    foot.position.set(cx, 0.6, cz);
    group.add(foot);
  }
  legs.castShadow = true;
  group.add(legs, braces, lamps);

  const lampOff = new THREE.Color(0x64748b);
  const lampOn = new THREE.Color(0xffffff);
  const stripOff = new THREE.Color(0x84cc16);
  const stripOn = new THREE.Color(0xbef264);
  const e2 = new THREE.Euler();

  function update(elapsed, wind = 1, lightsOn = 0) {
    lampMat.color.copy(lampOff).lerp(lampOn, lightsOn);
    stripMat.color.copy(stripOff).lerp(stripOn, lightsOn);
    for (const gl of glows) gl.material.opacity = lightsOn * 0.72;
    const gust = Math.min(1, wind / 6);
    for (const fm of flagMeshes) {
      if (!fm) continue;
      fm.list.forEach((f, i) => {
        const sway = Math.sin(elapsed * (1.6 + gust * 3) + f.x * 0.3) * (0.5 - gust * 0.3);
        e2.set(0, -fm.rotY + sway, Math.sin(elapsed * 2.3 + f.x) * 0.05 - (1 - gust) * 0.12);
        m.compose(v.set(f.x, f.y, f.z), q.setFromEuler(e2), one);
        fm.cloth.setMatrixAt(i, m);
      });
      fm.cloth.instanceMatrix.needsUpdate = true;
    }
    q.identity();
  }

  return { group, update };
}

export const createStadium = createStadiumArena;
