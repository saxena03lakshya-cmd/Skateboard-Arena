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

function makeModernFacadeTextures(rows, seed, tintHex = '#dbeafe') {
  const rand = mulberry32(seed);
  const cols = 6;
  const cw = 16;
  const ch = 16;
  const w = cols * cw;
  const h = rows * ch;

  const mapC = document.createElement('canvas');
  const emC = document.createElement('canvas');
  mapC.width = emC.width = w;
  mapC.height = emC.height = h;
  const a = mapC.getContext('2d');
  const b = emC.getContext('2d');

  // Clean architectural concrete / cladding frame
  a.fillStyle = tintHex;
  a.fillRect(0, 0, w, h);
  b.fillStyle = '#000';
  b.fillRect(0, 0, w, h);

  const warmLights = ['#ffe8b0', '#93c5fd', '#bae6fd', '#fde68a'];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      // Crisp sky-reflective architectural curtain-wall glass
      a.fillStyle = (x + y) % 5 === 0 ? '#60a5fa' : '#3b82f6';
      a.fillRect(x * cw + 2, y * ch + 3, cw - 4, ch - 6);
      // Subtle top glass highlight
      a.fillStyle = 'rgba(255,255,255,0.22)';
      a.fillRect(x * cw + 2, y * ch + 3, cw - 4, 2);

      if (rand() < 0.36) {
        b.fillStyle = warmLights[Math.floor(rand() * warmLights.length)];
        b.fillRect(x * cw + 2, y * ch + 3, cw - 4, ch - 6);
      }
    }
  }

  const map = new THREE.CanvasTexture(mapC);
  map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(emC);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function createOffshoreTurbines(group) {
  const rand = mulberry32(909);
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45, metalness: 0.15 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });

  // Place sleek wind turbines out in the ocean channel (-z side after riverSide flip)
  const positions = [
    [-115, -185],
    [-42, -210],
    [34, -195],
    [108, -215],
    [168, -180],
    [-165, -205],
  ];

  const rotors = [];
  const mastGeo = new THREE.CylinderGeometry(0.45, 0.95, 34, 10);
  mastGeo.translate(0, 17, 0);
  const nacelleGeo = new THREE.BoxGeometry(1.6, 1.5, 3.2);
  const bladeGeo = new THREE.BoxGeometry(0.65, 13.5, 0.18);
  bladeGeo.translate(0, 6.75, 0);

  positions.forEach(([x, z], i) => {
    const turbine = new THREE.Group();
    turbine.position.set(x, -0.7, z);
    turbine.rotation.y = (rand() - 0.5) * 0.35;

    const mast = new THREE.Mesh(mastGeo, towerMat);
    mast.castShadow = false;
    const nacelle = new THREE.Mesh(nacelleGeo, towerMat);
    nacelle.position.set(0, 34.2, 0.4);

    const rotor = new THREE.Group();
    rotor.position.set(0, 34.2, 2.05);
    for (let b = 0; b < 3; b++) {
      const arm = new THREE.Group();
      arm.rotation.z = (b * Math.PI * 2) / 3;
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      arm.add(blade);
      rotor.add(arm);
    }

    turbine.add(mast, nacelle, rotor);
    group.add(turbine);
    rotors.push({ rotor, speed: 0.9 + (i % 3) * 0.22, phase: rand() * Math.PI * 2 });
  });

  return rotors;
}

function createRidge(radius, baseH, amp, seed) {
  const rand = mulberry32(seed);
  const n = 140;
  const s1 = rand() * 6.28;
  const s2 = rand() * 6.28;
  const s3 = rand() * 6.28;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const wave = 0.5 * Math.sin(3 * a + s1) + 0.3 * Math.sin(7 * a + s2) + 0.2 * Math.sin(13 * a + s3);
    const jag = i === n ? 0 : (rand() - 0.5) * 0.22;
    const h = baseH + amp * (0.5 + 0.5 * wave + jag);
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    pos.push(x, -4, z, x, h, z);
  }
  pos[(n * 2 + 1) * 3 + 1] = pos[4];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: 0x7cb7e8, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/**
 * Layered modern city skyline, offshore wind turbines, and distant horizon ridges.
 */
export function createCitySkyline(avoid) {
  const rand = mulberry32(2026);
  const group = new THREE.Group();

  const classes = [
    { rows: 6, hMin: 14, hMax: 28, tint: '#e2e8f0', list: [] },
    { rows: 11, hMin: 28, hMax: 52, tint: '#dbeafe', list: [] },
    { rows: 18, hMin: 50, hMax: 92, tint: '#bfdbfe', list: [] },
  ];

  const placed = [];
  const beacons = [];
  const crowns = [];

  for (let i = 0; i < 1200 && placed.length < 185; i++) {
    const a = rand() * Math.PI * 2;
    const r = 154 + rand() * 118;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Leave open ocean vista on the -z side (where turbines sit) except far edges
    if (z < -130 && Math.abs(x) < 155) continue;

    const w = 11 + rand() * 14;
    const d = 11 + rand() * 14;
    const rad = Math.max(w, d) * 0.78;
    if (placed.some((o) => Math.hypot(o.x - x, o.z - z) < o.rad + rad)) continue;
    if (avoid(x, z, rad)) continue;
    placed.push({ x, z, rad });

    const far = (r - 154) / 118;
    const pick = rand() * 0.6 + far * 0.55;
    const cls = pick > 0.76 ? classes[2] : pick > 0.38 ? classes[1] : classes[0];
    const h = THREE.MathUtils.lerp(cls.hMin, cls.hMax, rand());
    const rot = -a + (rand() - 0.5) * 0.4;
    cls.list.push({ x, z, w, d, h, rot, tint: 0.82 + rand() * 0.18 });

    if (cls === classes[2] && h > 62) {
      beacons.push(new THREE.Vector3(x, h + 6.5, z));
      crowns.push({ x, y: h, z, w: w * 0.55, d: d * 0.55, rot });
    }
  }

  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.75 });
  const wallMats = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();

  classes.forEach((cls, ci) => {
    if (!cls.list.length) return;
    const tex = makeModernFacadeTextures(cls.rows, 40 + ci, cls.tint);
    const wall = new THREE.MeshStandardMaterial({
      map: tex.map,
      emissive: 0xffffff,
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.08,
      roughness: 0.45,
      metalness: 0.25,
    });
    wallMats.push(wall);
    const mesh = new THREE.InstancedMesh(geo, [wall, wall, roofMat, roofMat, wall, wall], cls.list.length);
    cls.list.forEach((bld, i) => {
      q.setFromAxisAngle(up, bld.rot);
      m.compose(new THREE.Vector3(bld.x, 0, bld.z), q, new THREE.Vector3(bld.w, bld.h, bld.d));
      mesh.setMatrixAt(i, m);
      col.setRGB(bld.tint * 0.94, bld.tint * 0.97, bld.tint);
      mesh.setColorAt(i, col);
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  });

  // Architectural stepped crowns & spires on landmark towers
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.35 });
  const crownMesh = new THREE.InstancedMesh(geo, crownMat, Math.max(1, crowns.length));
  const spireGeo = new THREE.CylinderGeometry(0.18, 0.45, 6.0, 6).translate(0, 3.0, 0);
  const spireMesh = new THREE.InstancedMesh(spireGeo, crownMat, Math.max(1, crowns.length));
  crowns.forEach((cr, i) => {
    q.setFromAxisAngle(up, cr.rot);
    m.compose(new THREE.Vector3(cr.x, cr.y, cr.z), q, new THREE.Vector3(cr.w, 4.5, cr.d));
    crownMesh.setMatrixAt(i, m);
    m.makeTranslation(cr.x, cr.y + 4.5, cr.z);
    spireMesh.setMatrixAt(i, m);
  });
  crownMesh.count = crowns.length;
  spireMesh.count = crowns.length;
  crownMesh.frustumCulled = false;
  spireMesh.frustumCulled = false;
  group.add(crownMesh, spireMesh);

  // Rooftop beacons
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, fog: false });
  const beaconMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.85, 8, 6), beaconMat, Math.max(1, beacons.length));
  beacons.forEach((p, i) => {
    m.makeTranslation(p.x, p.y, p.z);
    beaconMesh.setMatrixAt(i, m);
  });
  beaconMesh.count = beacons.length;
  beaconMesh.frustumCulled = false;
  group.add(beaconMesh);

  // Offshore wind turbines & coastal horizon ridges
  const rotors = createOffshoreTurbines(group);
  const ridgeNear = createRidge(305, 10, 26, 3);
  const ridgeFar = createRidge(385, 22, 54, 8);
  group.add(ridgeNear.mesh, ridgeFar.mesh);

  function update(dt, elapsed, dayF, lightsOn, snowCover) {
    for (const mat of wallMats) mat.emissiveIntensity = 0.06 + lightsOn * 1.85;
    beaconMat.color.setRGB(1, 0.2, 0.16).multiplyScalar(Math.sin(elapsed * 2.4) > 0.2 ? 1 : 0.18);

    for (const r of rotors) {
      r.rotor.rotation.z = elapsed * r.speed + r.phase;
    }

    // Soft coastal blue ridges during daytime, deep slate at night, snowy tint in snow
    ridgeNear.mat.color
      .setRGB(0.05, 0.08, 0.12)
      .lerp(new THREE.Color(0x52a8e2), dayF)
      .lerp(new THREE.Color(0xdfe6ee), snowCover * 0.35);
    ridgeFar.mat.color
      .setRGB(0.07, 0.1, 0.16)
      .lerp(new THREE.Color(0x7cc5f5), dayF)
      .lerp(new THREE.Color(0xdfe6ee), snowCover * 0.5);
  }

  return { group, wallMats, roofMat, beaconMat, update };
}
