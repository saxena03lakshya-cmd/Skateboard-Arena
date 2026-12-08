import * as THREE from 'three';
import { makeConcreteTextures } from './stadium.js';

function makeCheckerTexture(colorA = '#2e44ff', colorB = '#dfd0b4', cells = 8) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const step = 256 / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? colorA : colorB;
      ctx.fillRect(x * step, y * step, step, step);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

function makeStripeTexture(colorA = '#e04f3e', colorB = '#2b3d5b') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = colorB;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = colorA;
  for (let i = -256; i < 512; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i - 112, 256);
    ctx.lineTo(i - 128, 256);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Playable skatepark plaza, checkered bowl track, quarter-pipes, kickers, and brushed-steel rails.
 * Preserves exact collision geometry, ground height queries, and parkHalf boundaries.
 */
export function createSkatepark() {
  const group = new THREE.Group();
  const parkHalf = 58;

  // Warm sandy architectural concrete plaza floor (matches reference Screenshots 1, 2, 3, 5, 10)
  const floorTex = makeConcreteTextures({ base: [198, 182, 162], joints: 4, seed: 3 });
  floorTex.map.repeat.set(7, 7);
  floorTex.bumpMap.repeat.set(7, 7);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(parkHalf * 2, parkHalf * 2),
    new THREE.MeshStandardMaterial({
      map: floorTex.map,
      bumpMap: floorTex.bumpMap,
      bumpScale: 0.45,
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Cobalt-blue & cream checkered skate track ring around the central globe (Screenshots 3, 10)
  const bowlCheckerTex = makeCheckerTexture('#2b3eff', '#dfd0b8', 6);
  bowlCheckerTex.repeat.set(6, 2);
  const trackRing = new THREE.Mesh(
    new THREE.RingGeometry(15.5, 22.5, 64),
    new THREE.MeshStandardMaterial({
      map: bowlCheckerTex,
      roughness: 0.72,
    })
  );
  trackRing.rotation.x = -Math.PI / 2;
  trackRing.position.y = 0.02;
  trackRing.receiveShadow = true;
  group.add(trackRing);

  // Crisp architectural accent track borders
  for (const [r, col] of [[15.5, 0x84cc16], [22.5, 0x2b3eff]]) {
    const border = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.2, r + 0.2, 64),
      new THREE.MeshBasicMaterial({ color: col })
    );
    border.rotation.x = -Math.PI / 2;
    border.position.y = 0.03;
    group.add(border);
  }

  // Quarter-pipe materials: cobalt-cream checkered & red-black checkered (Screenshots 3, 10, 15)
  const blueRampTex = makeCheckerTexture('#2e44ff', '#d8c5a8', 6);
  blueRampTex.repeat.set(0.16, 0.16);
  const blueRampMat = new THREE.MeshStandardMaterial({
    map: blueRampTex,
    roughness: 0.56,
    metalness: 0.06,
  });

  const redRampTex = makeCheckerTexture('#dc2626', '#1e242c', 6);
  redRampTex.repeat.set(0.16, 0.16);
  const redRampMat = new THREE.MeshStandardMaterial({
    map: redRampTex,
    roughness: 0.58,
    metalness: 0.06,
  });

  const copingMat = new THREE.MeshStandardMaterial({
    color: 0xd4dbe2,
    emissive: 0x84cc16,
    emissiveIntensity: 0.2,
    roughness: 0.2,
    metalness: 0.92,
  });

  // 4 Perimeter Quarter-pipes (collision math unchanged)
  const quarterPipes = [
    { x: 0, z: -48, rotY: 0, width: 34, depth: 10, height: 5.8, mat: blueRampMat },
    { x: 0, z: 48, rotY: Math.PI, width: 34, depth: 10, height: 5.8, mat: redRampMat },
    { x: -48, z: 0, rotY: Math.PI / 2, width: 34, depth: 10, height: 5.8, mat: blueRampMat },
    { x: 48, z: 0, rotY: -Math.PI / 2, width: 34, depth: 10, height: 5.8, mat: redRampMat },
  ];

  for (const qp of quarterPipes) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(qp.depth, 0);
    shape.lineTo(qp.depth, qp.height);
    const curveSteps = 16;
    for (let i = 1; i <= curveSteps; i++) {
      const t = 1 - i / curveSteps;
      shape.lineTo(t * qp.depth, t * t * qp.height);
    }

    const extrude = new THREE.ExtrudeGeometry(shape, {
      depth: qp.width,
      bevelEnabled: false,
      curveSegments: 16,
    });
    extrude.translate(-qp.depth / 2, 0, -qp.width / 2);
    const mesh = new THREE.Mesh(extrude, qp.mat);
    mesh.position.set(qp.x, 0, qp.z);
    mesh.rotation.y = qp.rotY + Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, qp.width, 12), copingMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, qp.height, -qp.depth / 2);
    const barWrap = new THREE.Group();
    barWrap.position.set(qp.x, 0, qp.z);
    barWrap.rotation.y = qp.rotY;
    barWrap.add(bar);
    group.add(barWrap);
  }

  // Kicker / funbox ramps (exact same coordinates & heights, coral-red & navy striped graphic from Screenshots 11 & 12)
  const kickers = [
    { x: -20, z: -18, w: 7, l: 10, h: 2.3, dir: 'z+' },
    { x: 20, z: 18, w: 7, l: 10, h: 2.3, dir: 'z-' },
    { x: 20, z: -18, w: 10, l: 7, h: 2.3, dir: 'x-' },
    { x: -20, z: 18, w: 10, l: 7, h: 2.3, dir: 'x+' },
  ];

  const kickerMat = new THREE.MeshStandardMaterial({
    map: makeStripeTexture('#e05a47', '#354a68'),
    roughness: 0.56,
    side: THREE.DoubleSide,
  });

  for (const k of kickers) {
    const geom = new THREE.BufferGeometry();
    const hw = k.w / 2;
    const hl = k.l / 2;
    const h = k.h;

    let verts;
    let uvs;
    if (k.dir === 'z+' || k.dir === 'z-') {
      const zLow = k.dir === 'z+' ? -hl : hl;
      const zHigh = k.dir === 'z+' ? hl : -hl;
      verts = new Float32Array([
        -hw, 0, zLow, hw, 0, zLow, hw, h, zHigh,
        -hw, 0, zLow, hw, h, zHigh, -hw, h, zHigh,
        -hw, 0, zHigh, hw, 0, zHigh, hw, h, zHigh,
        -hw, 0, zHigh, hw, h, zHigh, -hw, h, zHigh,
        -hw, 0, zLow, -hw, h, zHigh, -hw, 0, zHigh,
        hw, 0, zLow, hw, 0, zHigh, hw, h, zHigh,
      ]);
      uvs = new Float32Array([
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 1,
      ]);
    } else {
      const xLow = k.dir === 'x+' ? -hw : hw;
      const xHigh = k.dir === 'x+' ? hw : -hw;
      verts = new Float32Array([
        xLow, 0, -hl, xHigh, h, -hl, xHigh, h, hl,
        xLow, 0, -hl, xHigh, h, hl, xLow, 0, hl,
        xHigh, 0, -hl, xHigh, h, -hl, xHigh, h, hl,
        xHigh, 0, -hl, xHigh, h, hl, xHigh, 0, hl,
        xLow, 0, -hl, xHigh, 0, -hl, xHigh, h, -hl,
        xLow, 0, hl, xHigh, h, hl, xHigh, 0, hl,
      ]);
      uvs = new Float32Array([
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 1, 0,
      ]);
    }

    geom.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.computeVertexNormals();
    const mesh = new THREE.Mesh(geom, kickerMat);
    mesh.position.set(k.x, 0, k.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Grindable brushed-steel rails (exact coordinates preserved)
  const rails = [
    { x1: -14, z1: -28, x2: 14, z2: -28, y: 1.05 },
    { x1: -14, z1: 28, x2: 14, z2: 28, y: 1.05 },
    { x1: -28, z1: -14, x2: -28, z2: 14, y: 1.05 },
    { x1: 28, z1: -14, x2: 28, z2: 14, y: 1.05 },
  ];

  const railMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.18,
    metalness: 0.92,
    roughness: 0.16,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 });

  for (const r of rails) {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 12), railMat);
    bar.position.set((r.x1 + r.x2) / 2, r.y, (r.z1 + r.z2) / 2);
    bar.rotation.z = Math.PI / 2;
    bar.rotation.y = -Math.atan2(dz, dx);
    bar.castShadow = true;
    group.add(bar);

    for (const t of [0.06, 0.94]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, r.y, 8), postMat);
      post.position.set(r.x1 + dx * t, r.y / 2, r.z1 + dz * t);
      group.add(post);
    }
  }

  function getGroundHeight(x, z) {
    let h = 0;
    if (Math.abs(x) <= 17 && z <= -43 && z >= -53) {
      const t = Math.max(0, Math.min(1, (-43 - z) / 10));
      h = Math.max(h, t * t * 5.8);
    }
    if (Math.abs(x) <= 17 && z >= 43 && z <= 53) {
      const t = Math.max(0, Math.min(1, (z - 43) / 10));
      h = Math.max(h, t * t * 5.8);
    }
    if (Math.abs(z) <= 17 && x <= -43 && x >= -53) {
      const t = Math.max(0, Math.min(1, (-43 - x) / 10));
      h = Math.max(h, t * t * 5.8);
    }
    if (Math.abs(z) <= 17 && x >= 43 && x <= 53) {
      const t = Math.max(0, Math.min(1, (x - 43) / 10));
      h = Math.max(h, t * t * 5.8);
    }

    for (const k of kickers) {
      const dx = x - k.x;
      const dz = z - k.z;
      if (Math.abs(dx) <= k.w / 2 && Math.abs(dz) <= k.l / 2) {
        let t = 0;
        if (k.dir === 'z+') t = (dz + k.l / 2) / k.l;
        if (k.dir === 'z-') t = (k.l / 2 - dz) / k.l;
        if (k.dir === 'x+') t = (dx + k.w / 2) / k.w;
        if (k.dir === 'x-') t = (k.w / 2 - dx) / k.w;
        h = Math.max(h, Math.max(0, Math.min(1, t)) * k.h);
      }
    }
    return h;
  }

  function findNearbyRail(x, y, z) {
    for (const r of rails) {
      const vx = r.x2 - r.x1;
      const vz = r.z2 - r.z1;
      const lenSq = vx * vx + vz * vz;
      const t = Math.max(0, Math.min(1, ((x - r.x1) * vx + (z - r.z1) * vz) / lenSq));
      const px = r.x1 + vx * t;
      const pz = r.z1 + vz * t;
      const dist = Math.hypot(x - px, z - pz);
      if (dist < 1.15 && Math.abs(y - r.y) < 0.75) {
        return { rail: r, px, pz, t, dirX: vx / Math.sqrt(lenSq), dirZ: vz / Math.sqrt(lenSq) };
      }
    }
    return null;
  }

  function resolveCollisions(x, y, z) {
    const r = 0.65;

    const pushOutBox = (minX, maxX, minZ, maxZ, openSide) => {
      if (x <= minX - r || x >= maxX + r || z <= minZ - r || z >= maxZ + r) return;
      const surfaceH = getGroundHeight(
        Math.max(minX, Math.min(maxX, x)),
        Math.max(minZ, Math.min(maxZ, z))
      );
      if (y >= surfaceH - 0.55) return;

      const penLeft = x - (minX - r);
      const penRight = maxX + r - x;
      const penBackZ = z - (minZ - r);
      const penFrontZ = maxZ + r - z;
      const candidates = [
        openSide !== 'x-' ? [penLeft, minX - r, z] : null,
        openSide !== 'x+' ? [penRight, maxX + r, z] : null,
        openSide !== 'z-' ? [penBackZ, x, minZ - r] : null,
        openSide !== 'z+' ? [penFrontZ, x, maxZ + r] : null,
      ].filter(Boolean);

      candidates.sort((a, b) => a[0] - b[0]);
      if (candidates.length > 0) {
        x = candidates[0][1];
        z = candidates[0][2];
      }
    };

    // Solid side & back walls of the 4 perimeter quarter-pipes
    pushOutBox(-17, 17, -53, -43, 'z+');
    pushOutBox(-17, 17, 43, 53, 'z-');
    pushOutBox(-53, -43, -17, 17, 'x+');
    pushOutBox(43, 53, -17, 17, 'x-');

    // Solid side & back walls of kickers
    for (const k of kickers) {
      const hw = k.w / 2;
      const hl = k.l / 2;
      const openSide = k.dir === 'z+' ? 'z-' : k.dir === 'z-' ? 'z+' : k.dir === 'x+' ? 'x-' : 'x+';
      pushOutBox(k.x - hw, k.x + hw, k.z - hl, k.z + hl, openSide);
    }

    return { x, z };
  }

  return {
    group,
    floorMaterial: floor.material,
    parkHalf: parkHalf - 2.2,
    getGroundHeight,
    resolveCollisions,
    findNearbyRail,
  };
}
