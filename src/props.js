import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCheckeredFlagTex(c1, c2) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 192;
  const ctx = c.getContext('2d');
  const cols = 4;
  const rows = 12;
  const cw = c.width / cols;
  const ch = c.height / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? c1 : c2;
      ctx.fillRect(x * cw, y * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/**
 * Instanced environmental props: palm trees in yellow planters, leafy trees,
 * vertical checkered banner poles, bollards, promenade light poles, beach umbrellas,
 * and the coastal harbor crane landmark.
 */
export function createEnvironmentProps(parkHalf, avoid) {
  const group = new THREE.Group();
  const rand = mulberry32(77);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  // --- 1. Stylized Palm Trees in Yellow Circular Planters around Plaza & Waterfront ---
  const palmSpots = [
    [-51, -51],
    [51, -51],
    [-46, -61],
    [-18, -61],
    [18, -61],
    [46, -61],
    [-64, -36],
    [64, -36],
    [-64, 36],
    [64, 36],
    [-36, 62],
    [36, 62],
  ];

  const planterGeo = new THREE.CylinderGeometry(2.3, 2.5, 0.72, 16).translate(0, 0.36, 0);
  const planterMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.75 });
  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 7.6, 8).translate(0, 3.8, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 });
  const frondGeo = new THREE.ConeGeometry(1.15, 4.4, 5);
  frondGeo.scale(1, 1, 0.25);
  frondGeo.translate(0, 2.2, 0);
  const frondMat = new THREE.MeshStandardMaterial({ color: 0x2e8540, roughness: 0.85, flatShading: true });

  const planters = new THREE.InstancedMesh(planterGeo, planterMat, palmSpots.length);
  const palmTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmSpots.length);
  const frondsPerPalm = 6;
  const palmFronds = new THREE.InstancedMesh(frondGeo, frondMat, palmSpots.length * frondsPerPalm);

  palmSpots.forEach(([px, pz], i) => {
    const s = 0.88 + rand() * 0.24;
    m.makeTranslation(px, 0, pz);
    planters.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(px, 0.5, pz), q.setFromEuler(e.set((rand() - 0.5) * 0.08, rand() * 6.28, (rand() - 0.5) * 0.08)), sc.set(s, s, s));
    palmTrunks.setMatrixAt(i, m);

    for (let f = 0; f < frondsPerPalm; f++) {
      const a = (f / frondsPerPalm) * Math.PI * 2 + rand() * 0.2;
      e.set(1.12, a, 0, 'YXZ');
      m.compose(new THREE.Vector3(px, 0.5 + 7.5 * s, pz), q.setFromEuler(e), sc.set(s, s, s));
      palmFronds.setMatrixAt(i * frondsPerPalm + f, m);
    }
  });
  planters.castShadow = palmTrunks.castShadow = palmFronds.castShadow = true;
  group.add(planters, palmTrunks, palmFronds);

  // --- 2. Outer Ring Green Foliage Trees (InstancedMesh) ---
  const trees = [];
  for (let i = 0; i < 850 && trees.length < 165; i++) {
    const a = rand() * Math.PI * 2;
    const r = 112 + Math.pow(rand(), 1.5) * 38;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.8)) continue;
    if (avoid(x, z, 2.5)) continue;
    trees.push({ x, z, s: 0.85 + rand() * 0.85, g: rand() });
  }
  const treeTrunkGeo = new THREE.CylinderGeometry(0.3, 0.42, 2.8, 6).translate(0, 1.4, 0);
  const treeTrunks = new THREE.InstancedMesh(treeTrunkGeo, new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.95 }), trees.length);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0, envMapIntensity: 0.15 });
  const lowGeo = new THREE.DodecahedronGeometry(2.3, 0).translate(0, 4.2, 0);
  const topGeo = new THREE.DodecahedronGeometry(1.65, 0).translate(0, 6.2, 0);
  const lows = new THREE.InstancedMesh(lowGeo, leafMat, trees.length);
  const tops = new THREE.InstancedMesh(topGeo, leafMat, trees.length);
  trees.forEach((t, i) => {
    q.setFromAxisAngle(up, t.g * 6.28);
    sc.set(t.s, t.s * (0.9 + t.g * 0.25), t.s);
    m.compose(new THREE.Vector3(t.x, 0, t.z), q, sc);
    treeTrunks.setMatrixAt(i, m);
    lows.setMatrixAt(i, m);
    tops.setMatrixAt(i, m);
    col.setHSL(0.32 + t.g * 0.06, 0.56, 0.26 + t.g * 0.1);
    lows.setColorAt(i, col);
    col.offsetHSL(0, 0, 0.06);
    tops.setColorAt(i, col);
  });
  for (const mesh of [treeTrunks, lows, tops]) mesh.frustumCulled = false;
  group.add(treeTrunks, lows, tops);

  // --- 3. Tall Checkered Double-Banner Poles along the Plaza & Quay (Screenshots 1, 10, 14) ---
  const bannerSpots = [
    [-34, -60.5],
    [34, -60.5],
    [-55, -24],
    [55, -24],
    [-26, 56],
    [26, 56],
  ];
  const bPoleGeo = new THREE.CylinderGeometry(0.12, 0.14, 9.2, 8).translate(0, 4.6, 0);
  const bArmGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6).rotateZ(Math.PI / 2).translate(0, 8.9, 0);
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x262d38, roughness: 0.45, metalness: 0.7 });
  const bPoles = new THREE.InstancedMesh(bPoleGeo, steelDark, bannerSpots.length);
  const bArms = new THREE.InstancedMesh(bArmGeo, steelDark, bannerSpots.length);

  const clothGeo = new THREE.PlaneGeometry(1.15, 4.4, 1, 5);
  const flagLeftMat = new THREE.MeshStandardMaterial({
    map: makeCheckeredFlagTex('#dc2626', '#22c55e'),
    side: THREE.DoubleSide,
    roughness: 0.7,
  });
  const flagRightMat = new THREE.MeshStandardMaterial({
    map: makeCheckeredFlagTex('#f8fafc', '#14532d'),
    side: THREE.DoubleSide,
    roughness: 0.7,
  });
  const flagLeft = new THREE.InstancedMesh(clothGeo, flagLeftMat, bannerSpots.length);
  const flagRight = new THREE.InstancedMesh(clothGeo, flagRightMat, bannerSpots.length);

  bannerSpots.forEach(([bx, bz], i) => {
    m.makeTranslation(bx, 0, bz);
    bPoles.setMatrixAt(i, m);
    bArms.setMatrixAt(i, m);
  });
  bPoles.castShadow = true;
  group.add(bPoles, bArms, flagLeft, flagRight);

  // --- 4. Architectural Bollards & Ring-Road Street Lamps ---
  const bollardGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.95, 10).translate(0, 0.475, 0);
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.4, metalness: 0.6 });
  const bollardPositions = [];
  for (let i = -48; i <= 48; i += 12) {
    bollardPositions.push([i, -62.5], [i, 62.5]);
  }
  const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardPositions.length);
  bollardPositions.forEach(([bx, bz], i) => {
    m.makeTranslation(bx, 0, bz);
    bollards.setMatrixAt(i, m);
  });
  group.add(bollards);

  const lampCount = 30;
  const poleGeo = new THREE.CylinderGeometry(0.15, 0.2, 8, 6).translate(0, 4, 0);
  const poles = new THREE.InstancedMesh(poleGeo, steelDark, lampCount);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x4a4840 });
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 10, 8), bulbMat, lampCount);
  const poolGeo = new THREE.CircleGeometry(7, 20).rotateX(-Math.PI / 2);
  const poolCanvas = document.createElement('canvas');
  poolCanvas.width = poolCanvas.height = 64;
  const pctx = poolCanvas.getContext('2d');
  const pgrad = pctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  pgrad.addColorStop(0, 'rgba(255,255,255,1)');
  pgrad.addColorStop(1, 'rgba(255,255,255,0)');
  pctx.fillStyle = pgrad;
  pctx.fillRect(0, 0, 64, 64);
  const poolMat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(poolCanvas),
    color: 0xffc777,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lampCount);
  for (let i = 0; i < lampCount; i++) {
    const a = ((i + 0.5) / lampCount) * Math.PI * 2;
    const x = Math.cos(a) * 108.5;
    const z = Math.sin(a) * 108.5;
    m.makeTranslation(x, 0, z);
    poles.setMatrixAt(i, m);
    m.makeTranslation(x, 8.3, z);
    bulbs.setMatrixAt(i, m);
    m.makeTranslation(Math.cos(a) * 105, 0.0, Math.sin(a) * 105);
    pools.setMatrixAt(i, m);
  }
  group.add(poles, bulbs, pools);

  // --- 5. Coastal Beach Umbrellas on the Sandy Shoreline (Screenshot 14) ---
  const umbrellaSpots = [
    [-46, -116],
    [-22, -118],
    [18, -117],
    [48, -115],
  ];
  const uPoleGeo = new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6).translate(0, 1.6, 0);
  const uCapGeo = new THREE.ConeGeometry(2.2, 1.0, 8).translate(0, 3.3, 0);
  const uPoles = new THREE.InstancedMesh(uPoleGeo, steelDark, umbrellaSpots.length);
  const uCaps = new THREE.InstancedMesh(uCapGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), umbrellaSpots.length);
  const uColors = [0x2563eb, 0xe11d48, 0x0ea5e9, 0x95bf47];
  umbrellaSpots.forEach(([ux, uz], i) => {
    q.setFromEuler(e.set(0.08, rand() * 3, -0.06));
    m.compose(v.set(ux, -0.15, uz), q, sc.set(1, 1, 1));
    uPoles.setMatrixAt(i, m);
    uCaps.setMatrixAt(i, m);
    uCaps.setColorAt(i, col.setHex(uColors[i % uColors.length]));
  });
  group.add(uPoles, uCaps);

  // --- 6. Red Coastal Harbor Crane Landmark (Screenshots 11 & 12) ---
  const crane = new THREE.Group();
  crane.position.set(112, -0.4, -128);
  crane.rotation.y = -0.6;
  const craneMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.55, metalness: 0.35 });
  const cranePed = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 16, 8), craneMat);
  cranePed.position.y = 8;
  const craneCab = new THREE.Mesh(new THREE.BoxGeometry(5.5, 4.5, 6.2), craneMat);
  craneCab.position.set(0, 18, 0);
  const craneBoom = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.8, 22), craneMat);
  craneBoom.position.set(0, 23.5, 9);
  craneBoom.rotation.x = -0.34;
  crane.add(cranePed, craneCab, craneBoom);
  group.add(crane);

  function update(elapsed, wind = 1, lightsOn = 0) {
    const gust = Math.min(1.5, 0.5 + wind * 0.25);
    bannerSpots.forEach(([bx, bz], i) => {
      const sway = Math.sin(elapsed * (1.8 + gust) + i * 1.1) * 0.14 * gust;
      q.setFromEuler(e.set(sway, 0, Math.cos(elapsed * 1.4 + i) * 0.04));
      m.compose(v.set(bx - 0.85, 6.6, bz), q, sc.set(1, 1, 1));
      flagLeft.setMatrixAt(i, m);
      m.compose(v.set(bx + 0.85, 6.6, bz), q, sc.set(1, 1, 1));
      flagRight.setMatrixAt(i, m);
    });
    flagLeft.instanceMatrix.needsUpdate = true;
    flagRight.instanceMatrix.needsUpdate = true;
    poolMat.opacity = lightsOn * 0.32;
  }

  return { group, leafMat, bulbMat, poolMat, update };
}
