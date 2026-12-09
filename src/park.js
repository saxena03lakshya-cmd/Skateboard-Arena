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
export function createSkatepark(parkHalf = 80) {
  const group = new THREE.Group();
  const QP_NEAR = parkHalf - 15; // where the perimeter quarter-pipes start to rise
  const QP_FAR = parkHalf - 5;
  const QP_HALF = 22;

  // Warm sandy architectural concrete plaza floor (matches reference Screenshots 1, 2, 3, 5, 10)
  const floorTex = makeConcreteTextures({ base: [198, 182, 162], joints: 4, seed: 3 });
  const floorRepeat = Math.round((7 * parkHalf) / 58);
  floorTex.map.repeat.set(floorRepeat, floorRepeat);
  floorTex.bumpMap.repeat.set(floorRepeat, floorRepeat);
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
    { x: 0, z: -(QP_NEAR + 5), rotY: 0, width: QP_HALF * 2, depth: 10, height: 5.8, mat: blueRampMat },
    { x: 0, z: QP_NEAR + 5, rotY: Math.PI, width: QP_HALF * 2, depth: 10, height: 5.8, mat: redRampMat },
    { x: -(QP_NEAR + 5), z: 0, rotY: Math.PI / 2, width: QP_HALF * 2, depth: 10, height: 5.8, mat: blueRampMat },
    { x: QP_NEAR + 5, z: 0, rotY: -Math.PI / 2, width: QP_HALF * 2, depth: 10, height: 5.8, mat: redRampMat },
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
    // Low jumps sitting on the race lane's two long straights
    { x: 28, z: 58, w: 8, l: 5, h: 1.5, dir: 'x+', lane: true },
    { x: -28, z: -58, w: 8, l: 5, h: 1.5, dir: 'x-', lane: true },
  ];

  // Grind ledges: solid blocks you can ollie onto, with a steel edge down the middle
  const ledges = [
    { x: -40, z: -42, w: 14, l: 2.4, h: 0.85 },
    { x: 40, z: 42, w: 14, l: 2.4, h: 0.85 },
    { x: 42, z: -40, w: 2.4, l: 14, h: 0.85 },
    { x: -42, z: 40, w: 2.4, l: 14, h: 0.85 },
  ];
  // Low manual pads with a flat bar across the top
  const pads = [
    { x: 0, z: -40, w: 13, l: 10, h: 0.45 },
    { x: 0, z: 40, w: 13, l: 10, h: 0.45 },
  ];
  // Four-sided pyramids with a flat top
  const pyramids = [
    { x: -40, z: 0, half: 8, top: 2.6, h: 2.0 },
    { x: 40, z: 0, half: 8, top: 2.6, h: 2.0 },
  ];

  const blockTex = makeConcreteTextures({ base: [176, 170, 160], joints: 2, seed: 21, size: 512, scuffs: true });
  const blockMat = new THREE.MeshStandardMaterial({ map: blockTex.map, bumpMap: blockTex.bumpMap, bumpScale: 0.4, roughness: 0.7 });
  const padMat = new THREE.MeshStandardMaterial({ map: makeCheckerTexture('#f2b233', '#2b3d5b', 8), roughness: 0.62 });
  const pyramidMat = new THREE.MeshStandardMaterial({ map: makeStripeTexture('#2b3eff', '#dfd0b8'), roughness: 0.6, flatShading: true });
  let ledgesOn = true;
  for (const b of [...ledges, ...pads]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.l), ledges.includes(b) ? blockMat : padMat);
    b.mesh = mesh;
    mesh.position.set(b.x, b.h / 2, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const p of pyramids) {
    const geo = new THREE.CylinderGeometry(p.top * Math.SQRT2, p.half * Math.SQRT2, p.h, 4, 1);
    geo.rotateY(Math.PI / 4);
    const mesh = new THREE.Mesh(geo, pyramidMat);
    mesh.position.set(p.x, p.h / 2, p.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const kickerMat = new THREE.MeshStandardMaterial({
    map: makeStripeTexture('#e05a47', '#354a68'),
    roughness: 0.56,
    side: THREE.DoubleSide,
  });

  let laneJumps = true;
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
    k.mesh = mesh;
    group.add(mesh);
  }

  // Grindable brushed-steel rails (exact coordinates preserved)
  const rails = [
    { x1: -14, z1: -28, x2: 14, z2: -28, y: 1.05 },
    { x1: -14, z1: 28, x2: 14, z2: 28, y: 1.05 },
    { x1: -28, z1: -14, x2: -28, z2: 14, y: 1.05 },
    { x1: 28, z1: -14, x2: 28, z2: 14, y: 1.05 },
    // ledge edges
    ...ledges.map((b) =>
      b.w > b.l
        ? { x1: b.x - b.w / 2, z1: b.z, x2: b.x + b.w / 2, z2: b.z, y: b.h + 0.06, ledge: true }
        : { x1: b.x, z1: b.z - b.l / 2, x2: b.x, z2: b.z + b.l / 2, y: b.h + 0.06, ledge: true }
    ),
    // flat bars over the manual pads
    ...pads.map((b) => ({ x1: b.x - 5, z1: b.z, x2: b.x + 5, z2: b.z, y: b.h + 0.85 })),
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
    r.meshes = [bar];

    for (const t of [0.06, 0.94]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, r.y, 8), postMat);
      post.position.set(r.x1 + dx * t, r.y / 2, r.z1 + dz * t);
      group.add(post);
      r.meshes.push(post);
    }
  }

  let arena = null; // a themed arena takes over the obstacles and their physics when set
  function getGroundHeight(x, z) {
    if (arena) return arena.height(x, z);
    let h = 0;
    // perimeter quarter-pipes: parabolic rise from QP_NEAR out to QP_FAR on each side
    const ax = Math.abs(x);
    const az = Math.abs(z);
    if (ax <= QP_HALF && az >= QP_NEAR && az <= QP_FAR) {
      const t = Math.min(1, (az - QP_NEAR) / 10);
      h = Math.max(h, t * t * 5.8);
    }
    if (az <= QP_HALF && ax >= QP_NEAR && ax <= QP_FAR) {
      const t = Math.min(1, (ax - QP_NEAR) / 10);
      h = Math.max(h, t * t * 5.8);
    }
    if (ledgesOn) for (const b of ledges) if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.l / 2) h = Math.max(h, b.h);
    for (const b of pads) if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.l / 2) h = Math.max(h, b.h);
    for (const p of pyramids) {
      const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
      if (d < p.half) h = Math.max(h, Math.min(p.h, ((p.half - d) * p.h) / (p.half - p.top)));
    }

    for (const k of kickers) {
      if (k.lane && !laneJumps) continue;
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
    if (arena) return arena.rail(x, y, z);
    for (const r of rails) {
      if (r.ledge && !ledgesOn) continue;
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
    if (arena) return arena.collide(x, y, z);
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
    pushOutBox(-QP_HALF, QP_HALF, -QP_FAR, -QP_NEAR, 'z+');
    pushOutBox(-QP_HALF, QP_HALF, QP_NEAR, QP_FAR, 'z-');
    pushOutBox(-QP_FAR, -QP_NEAR, -QP_HALF, QP_HALF, 'x+');
    pushOutBox(QP_NEAR, QP_FAR, -QP_HALF, QP_HALF, 'x-');

    // Grind ledges are solid from every side unless you are already above them
    if (ledgesOn) for (const b of ledges) pushOutBox(b.x - b.w / 2, b.x + b.w / 2, b.z - b.l / 2, b.z + b.l / 2, null);

    // Solid side & back walls of kickers
    for (const k of kickers) {
      if (k.lane && !laneJumps) continue;
      const hw = k.w / 2;
      const hl = k.l / 2;
      const openSide = k.dir === 'z+' ? 'z-' : k.dir === 'z-' ? 'z+' : k.dir === 'x+' ? 'x-' : 'x+';
      pushOutBox(k.x - hw, k.x + hw, k.z - hl, k.z + hl, openSide);
    }

    return { x, z };
  }

  const stadiumParts = group.children.filter((c) => c !== floor);

  return {
    group,
    floorMaterial: floor.material,
    /** Swap the stadium's own obstacles for a themed arena (or back, with null). */
    setArena(next) {
      arena = next;
      for (const part of stadiumParts) part.visible = !next;
      if (!next) {
        for (const k of kickers) if (k.lane) k.mesh.visible = laneJumps;
      }
    },
    occupied(x, z, rad = 0) {
      return arena ? arena.occupied(x, z, rad) : getGroundHeight(x, z) > 0.05;
    },
    /** The grind ledges step aside for circuits that run through their corners. */
    setLedges(on) {
      ledgesOn = on;
      for (const b of ledges) b.mesh.visible = on;
      for (const r of rails) if (r.ledge) for (const mesh of r.meshes) mesh.visible = on;
    },
    /** The two jumps on the stadium circuit only exist while that circuit is the one in use. */
    setLaneJumps(on) {
      laneJumps = on;
      for (const k of kickers) if (k.lane) k.mesh.visible = on;
    },
    parkHalf: parkHalf - 2.2,
    fullHalf: parkHalf,
    quarterPipe: { near: QP_NEAR, far: QP_FAR, half: QP_HALF },
    getGroundHeight,
    resolveCollisions,
    findNearbyRail,
  };
}
