import * as THREE from 'three';
import { TRACKS, trackPoint } from './race.js';

/*
 * Themed arenas. Each one replaces the stadium's skate obstacles, centrepiece and grandstands
 * with its own set, built from a small vocabulary the physics understands:
 *   ramps    – one-way wedges you launch off
 *   boxes    – solid blocks with a grind edge along the top
 *   mounds   – smooth round hills you ride over
 *   pyramids – four-sided, flat-topped
 *   pillars  – solid round columns you have to steer around
 *   rails    – free-standing grind rails
 */

const ARENAS = {
  ice: {
    wallColor: 0xbfe4f7,
    ramps: [
      { x: -9, z: 50, wid: 8, len: 8, h: 2.4, dir: 'x+' },
      { x: 9, z: 50, wid: 8, len: 8, h: 2.4, dir: 'x-' },
      { x: -66, z: 30, wid: 7, len: 9, h: 2.2, dir: 'z+' },
      { x: 66, z: -30, wid: 7, len: 9, h: 2.2, dir: 'z-' },
    ],
    boxes: [
      { x: 0, z: 36, w: 13, l: 2.4, h: 0.9 },
      { x: 0, z: -36, w: 13, l: 2.4, h: 0.9 },
      { x: -64, z: -52, w: 2.4, l: 12, h: 0.9 },
      { x: 64, z: 52, w: 2.4, l: 12, h: 0.9 },
    ],
    mounds: [
      { x: -40, z: 0, r: 11, h: 3.2 },
      { x: 40, z: 0, r: 11, h: 3.2 },
      { x: -58, z: 62, r: 9, h: 2.4 },
      { x: 58, z: -62, r: 9, h: 2.4 },
    ],
    pyramids: [{ x: 0, z: -52, half: 9, top: 2.6, h: 2.3 }],
    pillars: [
      { x: 66, z: 66, r: 3.2, h: 11 },
      { x: 60, z: 72, r: 2.2, h: 7 },
      { x: -66, z: -66, r: 3.2, h: 11 },
      { x: -72, z: -60, r: 2.2, h: 7 },
      { x: 30, z: 66, r: 2.4, h: 8 },
      { x: -30, z: -68, r: 2.4, h: 8 },
    ],
    rails: [
      { x1: -18, z1: 64, x2: 18, z2: 64, y: 1.05 },
      { x1: -16, z1: -68, x2: 16, z2: -68, y: 1.05 },
      { x1: -72, z1: -10, x2: -72, z2: 12, y: 1.05 },
      { x1: 72, z1: -12, x2: 72, z2: 10, y: 1.05 },
    ],
    letters: [
      [0, 4.6, 50], [-40, 6.4, 0], [40, 6.4, 0], [0, 2.8, 64], [0, 2.8, -68], [0, 3.4, 36], [0, 3.4, -36],
      [0, 5.2, -52], [-58, 5.4, 62], [58, 5.4, -62], [-72, 2.8, 1], [72, 2.8, -1], [-66, 5.0, 36.5], [66, 5.0, -36.5],
    ],
  },
  desert: {
    wallColor: 0xc8814a,
    ramps: [
      { x: 40, z: 30, wid: 8, len: 8, h: 2.4, dir: 'x+' },
      { x: 52, z: 30, wid: 8, len: 8, h: 2.4, dir: 'x-' },
      { x: -36, z: 2, wid: 7, len: 9, h: 2.2, dir: 'z-' },
    ],
    boxes: [
      { x: 8, z: -12, w: 2.4, l: 13, h: 0.9 },
      { x: -36, z: 42, w: 13, l: 2.4, h: 0.9 },
      { x: 48, z: -34, w: 2.4, l: 11, h: 0.9 },
    ],
    mounds: [
      { x: -38, z: -20, r: 14, h: 3.6 },
      { x: 0, z: 38, r: 12, h: 3.0 },
      { x: 4, z: -62, r: 10, h: 2.6 },
      { x: -70, z: -66, r: 8, h: 2.2 },
    ],
    pyramids: [{ x: 48, z: -10, half: 9, top: 2.4, h: 3.2 }],
    pillars: [
      { x: -36, z: 22, r: 5, h: 7 },
      { x: 8, z: -34, r: 5, h: 8 },
      { x: 70, z: 66, r: 4, h: 6 },
      { x: -72, z: 70, r: 3.4, h: 5 },
      { x: 72, z: -68, r: 3.6, h: 6 },
    ],
    rails: [
      { x1: -43, z1: -44, x2: -30, z2: -44, y: 1.05 },
      { x1: 14, z1: 34, x2: 28, z2: 34, y: 1.05 },
      { x1: -8, z1: -70, x2: 16, z2: -70, y: 1.05 },
    ],
    letters: [
      [46, 4.6, 30], [-38, 6.8, -20], [0, 6.2, 38], [48, 6.0, -10], [8, 3.4, -12], [-36, 3.4, 42], [-36.5, 2.8, -44],
      [21, 2.8, 34], [4, 2.8, -70], [4, 5.8, -62], [-36, 4.8, -4], [48, 3.4, -34], [-70, 5.4, -66],
    ],
  },
};

const R = 0.65; // skater radius used for collisions

function rampBox(k) {
  const along = k.dir[0] === 'z';
  const hx = (along ? k.wid : k.len) / 2;
  const hz = (along ? k.len : k.wid) / 2;
  return { minX: k.x - hx, maxX: k.x + hx, minZ: k.z - hz, maxZ: k.z + hz };
}

function rampHeight(k, x, z) {
  const b = rampBox(k);
  if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return 0;
  let t = 0;
  if (k.dir === 'z+') t = (z - b.minZ) / k.len;
  else if (k.dir === 'z-') t = (b.maxZ - z) / k.len;
  else if (k.dir === 'x+') t = (x - b.minX) / k.len;
  else t = (b.maxX - x) / k.len;
  return Math.max(0, Math.min(1, t)) * k.h;
}

function iceMaterials() {
  return {
    ramp: new THREE.MeshStandardMaterial({ color: 0x8fd0f2, roughness: 0.12, metalness: 0.25, flatShading: true }),
    box: new THREE.MeshStandardMaterial({ color: 0x6fbde8, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.9 }),
    mound: new THREE.MeshStandardMaterial({ color: 0xf6fbff, roughness: 0.95, flatShading: true }),
    pyramid: new THREE.MeshStandardMaterial({ color: 0xa8dcf7, roughness: 0.15, metalness: 0.2, flatShading: true }),
    pillar: new THREE.MeshStandardMaterial({ color: 0x9fdcff, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.86, emissive: 0x2b6f9c, emissiveIntensity: 0.3, flatShading: true }),
    rail: new THREE.MeshStandardMaterial({ color: 0xe8f6ff, roughness: 0.12, metalness: 0.9, emissive: 0x7fd4ff, emissiveIntensity: 0.25 }),
    post: new THREE.MeshStandardMaterial({ color: 0x5b7f96, roughness: 0.4, metalness: 0.6 }),
  };
}

function desertMaterials() {
  return {
    ramp: new THREE.MeshStandardMaterial({ color: 0xb8683a, roughness: 0.85, flatShading: true }),
    box: new THREE.MeshStandardMaterial({ color: 0xcaa272, roughness: 0.95 }),
    mound: new THREE.MeshStandardMaterial({ color: 0xe6c487, roughness: 1, flatShading: true }),
    pyramid: new THREE.MeshStandardMaterial({ color: 0xd3a05c, roughness: 0.9, flatShading: true }),
    pillar: new THREE.MeshStandardMaterial({ color: 0xa9603a, roughness: 0.95, flatShading: true }),
    rail: new THREE.MeshStandardMaterial({ color: 0x8a5a36, roughness: 0.5, metalness: 0.7, emissive: 0xff9a3c, emissiveIntensity: 0.12 }),
    post: new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 0.8 }),
  };
}

function wedgeGeometry(wid, len, h) {
  // rises along +z
  const hw = wid / 2;
  const hl = len / 2;
  const v = [
    -hw, 0, -hl, hw, 0, -hl, hw, h, hl, -hw, 0, -hl, hw, h, hl, -hw, h, hl, // slope
    -hw, 0, hl, hw, h, hl, hw, 0, hl, -hw, 0, hl, -hw, h, hl, hw, h, hl, // back
    -hw, 0, -hl, -hw, h, hl, -hw, 0, hl, // left
    hw, 0, -hl, hw, 0, hl, hw, h, hl, // right
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

function moundGeometry(r, h) {
  const seg = 18;
  const g = new THREE.PlaneGeometry(r * 2, r * 2, seg, seg);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const d = Math.hypot(p.getX(i), p.getZ(i));
    p.setY(i, d < r ? h * (0.5 + 0.5 * Math.cos((Math.PI * d) / r)) - 0.03 : -0.03);
  }
  g.computeVertexNormals();
  return g;
}

/** Build one themed arena: its meshes plus the height, collision and grind queries for it. */
export function createArena(id, parkHalf) {
  const def = ARENAS[id];
  const track = TRACKS[id];
  const group = new THREE.Group();
  group.visible = false;
  const mats = id === 'ice' ? iceMaterials() : desertMaterials();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const rnd = (i) => Math.abs(Math.sin(i * 12.9898 + id.length) * 43758.5453) % 1;
  const shadow = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // boxes carry a grind edge down their long axis
  const rails = [
    ...def.rails,
    ...def.boxes.map((b) =>
      b.w > b.l
        ? { x1: b.x - b.w / 2, z1: b.z, x2: b.x + b.w / 2, z2: b.z, y: b.h + 0.06 }
        : { x1: b.x, z1: b.z - b.l / 2, x2: b.x, z2: b.z + b.l / 2, y: b.h + 0.06 }
    ),
  ];

  /* ---------- skateable pieces ---------- */
  for (const k of def.ramps) {
    const mesh = shadow(new THREE.Mesh(wedgeGeometry(k.wid, k.len, k.h), mats.ramp));
    mesh.position.set(k.x, 0, k.z);
    mesh.rotation.y = { 'z+': 0, 'x+': Math.PI / 2, 'z-': Math.PI, 'x-': -Math.PI / 2 }[k.dir];
    group.add(mesh);
  }
  for (const b of def.boxes) {
    const mesh = shadow(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.l), mats.box));
    mesh.position.set(b.x, b.h / 2, b.z);
    group.add(mesh);
  }
  for (const d of def.mounds) {
    const mesh = shadow(new THREE.Mesh(moundGeometry(d.r, d.h), mats.mound));
    mesh.position.set(d.x, 0, d.z);
    group.add(mesh);
  }
  for (const p of def.pyramids) {
    const geo = new THREE.CylinderGeometry(p.top * Math.SQRT2, p.half * Math.SQRT2, p.h, 4, id === 'desert' ? 4 : 1);
    geo.rotateY(Math.PI / 4);
    const mesh = shadow(new THREE.Mesh(geo, mats.pyramid));
    mesh.position.set(p.x, p.h / 2, p.z);
    group.add(mesh);
  }
  def.pillars.forEach((p, i) => {
    const geo =
      id === 'ice'
        ? new THREE.ConeGeometry(p.r, p.h, 6).translate(0, p.h / 2, 0)
        : new THREE.CylinderGeometry(p.r * 0.78, p.r, p.h, 7).translate(0, p.h / 2, 0);
    const mesh = shadow(new THREE.Mesh(geo, mats.pillar));
    mesh.position.set(p.x, 0, p.z);
    mesh.rotation.y = rnd(i) * 6;
    group.add(mesh);
    if (id === 'desert') {
      // a flat cap makes it read as a mesa
      const cap = shadow(new THREE.Mesh(new THREE.CylinderGeometry(p.r * 0.95, p.r * 0.8, p.h * 0.14, 7), mats.pillar));
      cap.position.set(p.x, p.h * 1.02, p.z);
      group.add(cap);
    }
  });
  for (const r of rails) {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 10), mats.rail);
    bar.position.set((r.x1 + r.x2) / 2, r.y, (r.z1 + r.z2) / 2);
    bar.rotation.z = Math.PI / 2;
    bar.rotation.y = -Math.atan2(dz, dx);
    bar.castShadow = true;
    group.add(bar);
    if (r.y > 0.99 + 0.07 || r.y === 1.05) {
      for (const t of [0.06, 0.94]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, r.y, 6), mats.post);
        post.position.set(r.x1 + dx * t, r.y / 2, r.z1 + dz * t);
        group.add(post);
      }
    }
  }

  /* ---------- queries ---------- */
  function height(x, z) {
    let h = 0;
    for (const k of def.ramps) h = Math.max(h, rampHeight(k, x, z));
    for (const b of def.boxes) if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.l / 2) h = Math.max(h, b.h);
    for (const d of def.mounds) {
      const dist = Math.hypot(x - d.x, z - d.z);
      if (dist < d.r) h = Math.max(h, d.h * (0.5 + 0.5 * Math.cos((Math.PI * dist) / d.r)));
    }
    for (const p of def.pyramids) {
      const dist = Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
      if (dist < p.half) h = Math.max(h, Math.min(p.h, ((p.half - dist) * p.h) / (p.half - p.top)));
    }
    return h;
  }

  function collide(x, y, z) {
    const pushOut = (minX, maxX, minZ, maxZ, openSide) => {
      if (x <= minX - R || x >= maxX + R || z <= minZ - R || z >= maxZ + R) return;
      const surface = height(Math.max(minX, Math.min(maxX, x)), Math.max(minZ, Math.min(maxZ, z)));
      if (y >= surface - 0.55) return;
      const options = [
        openSide !== 'x-' ? [x - (minX - R), minX - R, z] : null,
        openSide !== 'x+' ? [maxX + R - x, maxX + R, z] : null,
        openSide !== 'z-' ? [z - (minZ - R), x, minZ - R] : null,
        openSide !== 'z+' ? [maxZ + R - z, x, maxZ + R] : null,
      ].filter(Boolean);
      options.sort((a, b) => a[0] - b[0]);
      x = options[0][1];
      z = options[0][2];
    };
    for (const k of def.ramps) {
      const b = rampBox(k);
      // the low end is the way in
      const open = { 'z+': 'z-', 'z-': 'z+', 'x+': 'x-', 'x-': 'x+' }[k.dir];
      pushOut(b.minX, b.maxX, b.minZ, b.maxZ, open);
    }
    for (const b of def.boxes) pushOut(b.x - b.w / 2, b.x + b.w / 2, b.z - b.l / 2, b.z + b.l / 2, null);
    for (const p of def.pillars) {
      const dx = x - p.x;
      const dz = z - p.z;
      const dist = Math.hypot(dx, dz);
      const reach = p.r + R;
      if (dist < reach && y < p.h) {
        const k = reach / (dist || 1);
        x = p.x + (dist ? dx * k : reach);
        z = p.z + dz * k;
      }
    }
    return { x, z };
  }

  function rail(x, y, z) {
    for (const r of rails) {
      const vx = r.x2 - r.x1;
      const vz = r.z2 - r.z1;
      const lenSq = vx * vx + vz * vz;
      const t = Math.max(0, Math.min(1, ((x - r.x1) * vx + (z - r.z1) * vz) / lenSq));
      const px = r.x1 + vx * t;
      const pz = r.z1 + vz * t;
      if (Math.hypot(x - px, z - pz) < 1.15 && Math.abs(y - r.y) < 0.75) {
        const len = Math.sqrt(lenSq);
        return { rail: r, px, pz, t, dirX: vx / len, dirZ: vz / len };
      }
    }
    return null;
  }

  /** True when something solid or raised sits within `rad` of the point (used to place dressing). */
  function occupied(x, z, rad = 0) {
    if (height(x, z) > 0.05) return true;
    for (const k of def.ramps) {
      const b = rampBox(k);
      if (x > b.minX - rad && x < b.maxX + rad && z > b.minZ - rad && z < b.maxZ + rad) return true;
    }
    for (const b of def.boxes) if (Math.abs(x - b.x) < b.w / 2 + rad && Math.abs(z - b.z) < b.l / 2 + rad) return true;
    for (const d of def.mounds) if (Math.hypot(x - d.x, z - d.z) < d.r + rad) return true;
    for (const p of def.pyramids) if (Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) < p.half + rad) return true;
    for (const p of def.pillars) if (Math.hypot(x - p.x, z - p.z) < p.r + rad) return true;
    for (const r of rails) {
      const vx = r.x2 - r.x1;
      const vz = r.z2 - r.z1;
      const t = Math.max(0, Math.min(1, ((x - r.x1) * vx + (z - r.z1) * vz) / (vx * vx + vz * vz)));
      if (Math.hypot(x - (r.x1 + vx * t), z - (r.z1 + vz * t)) < 1 + rad) return true;
    }
    return false;
  }

  const laneDistance = (x, z) => {
    let best = 1e9;
    for (const p of track.pts) best = Math.min(best, (p.x - x) ** 2 + (p.z - z) ** 2);
    return Math.sqrt(best);
  };

  /* ---------- surroundings: a ring of cliffs in place of the grandstands ---------- */
  const wallGeo = id === 'ice' ? new THREE.IcosahedronGeometry(1, 0) : new THREE.DodecahedronGeometry(1, 0);
  const wallMat = new THREE.MeshStandardMaterial({ color: def.wallColor, roughness: id === 'ice' ? 0.35 : 0.95, metalness: id === 'ice' ? 0.15 : 0, flatShading: true });
  const wallSpots = [];
  const edge = parkHalf + 9;
  for (let s = -edge; s <= edge; s += 7) {
    wallSpots.push([s, -edge], [s, edge], [-edge, s], [edge, s]);
    wallSpots.push([s + 3.5, -edge - 9], [s + 3.5, edge + 9], [-edge - 9, s + 3.5], [edge + 9, s + 3.5]);
  }
  const walls = new THREE.InstancedMesh(wallGeo, wallMat, wallSpots.length);
  const tint = new THREE.Color();
  wallSpots.forEach(([x, z], i) => {
    const back = i % 2;
    const hgt = (back ? 15 : 9) + rnd(i) * (back ? 14 : 8);
    sc.set(6 + rnd(i + 1) * 4, hgt, 6 + rnd(i + 2) * 4);
    q.setFromAxisAngle(yAxis, rnd(i + 3) * 6);
    m.compose(v.set(x + (rnd(i + 4) - 0.5) * 3, hgt * 0.3, z + (rnd(i + 5) - 0.5) * 3), q, sc);
    walls.setMatrixAt(i, m);
    walls.setColorAt(i, tint.setScalar(0.8 + rnd(i + 6) * 0.3));
  });
  walls.castShadow = true;
  walls.receiveShadow = true;
  walls.frustumCulled = false;
  group.add(walls);

  /* ---------- theme dressing inside the arena ---------- */
  const free = (x, z, rad) => Math.max(Math.abs(x), Math.abs(z)) < parkHalf - 4 && !occupied(x, z, rad) && laneDistance(x, z) > 8 + rad;
  const scatter = (count, rad, seed) => {
    const out = [];
    for (let i = 0; i < 4000 && out.length < count; i++) {
      const x = (rnd(seed + i * 2.13) - 0.5) * 2 * (parkHalf - 6);
      const z = (rnd(seed + i * 3.71 + 9) - 0.5) * 2 * (parkHalf - 6);
      if (free(x, z, rad) && !out.some((o) => Math.hypot(o[0] - x, o[1] - z) < rad * 2 + 3)) out.push([x, z, rnd(seed + i)]);
    }
    return out;
  };

  const pillars = []; // extra solid dressing gets added to collisions too
  if (id === 'ice') {
    // snowy pines
    const pines = scatter(34, 1.6, 11);
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.36, 1.8, 6).translate(0, 0.9, 0);
    const lowGeo = new THREE.ConeGeometry(2.1, 3.6, 7).translate(0, 3.2, 0);
    const midGeo = new THREE.ConeGeometry(1.6, 3.0, 7).translate(0, 5.0, 0);
    const capGeo = new THREE.ConeGeometry(1.0, 2.2, 7).translate(0, 6.6, 0);
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x2f6b55, roughness: 0.95, flatShading: true });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf6fbff, roughness: 0.95, flatShading: true });
    const meshes = [
      new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }), pines.length),
      new THREE.InstancedMesh(lowGeo, pineMat, pines.length),
      new THREE.InstancedMesh(midGeo, pineMat, pines.length),
      new THREE.InstancedMesh(capGeo, snowMat, pines.length),
    ];
    pines.forEach(([x, z, r], i) => {
      const s = 0.8 + r * 0.7;
      m.compose(v.set(x, 0, z), q.setFromAxisAngle(yAxis, r * 6), sc.set(s, s, s));
      for (const mesh of meshes) mesh.setMatrixAt(i, m);
      pillars.push({ x, z, r: 0.5, h: 6 });
    });
    for (const mesh of meshes) {
      mesh.castShadow = true;
      group.add(mesh);
    }
    // igloos
    const igloos = scatter(4, 3.4, 71);
    const domeGeo = new THREE.SphereGeometry(3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const doorGeo = new THREE.CylinderGeometry(1.1, 1.1, 2.2, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
    const iglooMat = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, roughness: 0.7, flatShading: true });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x14212b, roughness: 1 });
    igloos.forEach(([x, z, r]) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = Math.atan2(-x, -z);
      g.add(shadow(new THREE.Mesh(domeGeo, iglooMat)));
      const door = new THREE.Mesh(doorGeo, doorMat);
      door.position.set(0, 0, 2.5);
      g.add(door);
      group.add(g);
      pillars.push({ x, z, r: 3, h: 3 });
    });
    // a frozen pond glint in the south-east
    const ponds = scatter(3, 5, 133);
    const pondMat = new THREE.MeshStandardMaterial({ color: 0x5fb6e6, roughness: 0.02, metalness: 0.6, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -3 });
    ponds.forEach(([x, z, r]) => {
      const pond = new THREE.Mesh(new THREE.CircleGeometry(4 + r * 2.5, 9), pondMat);
      pond.rotation.x = -Math.PI / 2;
      pond.position.set(x, 0.03, z);
      group.add(pond);
    });
  } else {
    // saguaro cacti
    const cacti = scatter(30, 1.2, 17);
    const trunkGeo = new THREE.CylinderGeometry(0.45, 0.52, 4.2, 8).translate(0, 2.1, 0);
    const armGeo = new THREE.CylinderGeometry(0.25, 0.27, 1.7, 6).translate(0, 0.85, 0);
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x3f8f4f, roughness: 0.85, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkGeo, cactusMat, cacti.length);
    const arms = new THREE.InstancedMesh(armGeo, cactusMat, cacti.length * 2);
    cacti.forEach(([x, z, r], i) => {
      const s = 0.7 + r * 0.8;
      m.compose(v.set(x, 0, z), q.setFromAxisAngle(yAxis, r * 6), sc.set(s, s, s));
      trunks.setMatrixAt(i, m);
      for (const side of [-1, 1]) {
        m.compose(v.set(x + Math.cos(r * 6) * 0.8 * s * side, (1.4 + rnd(i + side) * 0.9) * s, z - Math.sin(r * 6) * 0.8 * s * side), q.identity(), sc.set(s, s, s));
        arms.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), m);
      }
      pillars.push({ x, z, r: 0.55, h: 4 });
    });
    trunks.castShadow = true;
    arms.castShadow = true;
    group.add(trunks, arms);
    // striped nomad tents
    const tents = scatter(5, 3.2, 53);
    const tentCols = [0xd6453c, 0x2f7d8f, 0xe2a13a, 0xf1ece0, 0x8f4fb3];
    tents.forEach(([x, z, r], i) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = r * 6;
      g.add(shadow(new THREE.Mesh(new THREE.ConeGeometry(3, 3.6, 6).translate(0, 1.8, 0), new THREE.MeshStandardMaterial({ color: tentCols[i % tentCols.length], roughness: 0.9, flatShading: true }))));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 5), new THREE.MeshStandardMaterial({ color: 0x4a3626 }));
      pole.position.y = 4.1;
      g.add(pole);
      group.add(g);
      pillars.push({ x, z, r: 2.6, h: 3.5 });
    });
    // an oasis: pool ringed with palms
    const oases = scatter(2, 6, 191);
    const poolMat = new THREE.MeshStandardMaterial({ color: 0x2aa7c9, roughness: 0.05, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -3 });
    const palmTrunk = new THREE.CylinderGeometry(0.22, 0.34, 5.5, 6).translate(0, 2.75, 0);
    const frond = new THREE.ConeGeometry(0.7, 3.4, 4).rotateZ(Math.PI / 2).translate(1.7, 0, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 1 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x3f9a4f, roughness: 0.9, flatShading: true });
    oases.forEach(([x, z, r]) => {
      const pool = new THREE.Mesh(new THREE.CircleGeometry(4.5, 14), poolMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(x, 0.035, z);
      group.add(pool);
      for (let k = 0; k < 4; k++) {
        const a = r * 6 + (k * Math.PI) / 2;
        const px = x + Math.cos(a) * 5.4;
        const pz = z + Math.sin(a) * 5.4;
        const palm = new THREE.Group();
        palm.position.set(px, 0, pz);
        palm.rotation.z = (rnd(k + r) - 0.5) * 0.25;
        palm.add(shadow(new THREE.Mesh(palmTrunk, trunkMat)));
        for (let f = 0; f < 6; f++) {
          const leaf = new THREE.Mesh(frond, frondMat);
          leaf.position.y = 5.5;
          leaf.rotation.y = (f / 6) * Math.PI * 2;
          leaf.rotation.z = -0.35;
          palm.add(leaf);
        }
        group.add(palm);
        pillars.push({ x: px, z: pz, r: 0.4, h: 5 });
      }
    });
    // half-buried ruin columns
    const ruins = scatter(8, 1.2, 251);
    const colGeo = new THREE.CylinderGeometry(0.7, 0.8, 1, 8).translate(0, 0.5, 0);
    const colMesh = new THREE.InstancedMesh(colGeo, new THREE.MeshStandardMaterial({ color: 0xd9c19a, roughness: 0.9, flatShading: true }), ruins.length);
    ruins.forEach(([x, z, r], i) => {
      const hgt = 1.5 + r * 4.5;
      m.compose(v.set(x, 0, z), q.identity(), sc.set(1, hgt, 1));
      colMesh.setMatrixAt(i, m);
      pillars.push({ x, z, r: 0.8, h: hgt });
    });
    colMesh.castShadow = true;
    group.add(colMesh);
  }
  def.pillars = [...def.pillars, ...pillars];

  /* ---------- coins and letter spots for this arena ---------- */
  const coins = [];
  for (let s = 5; s < track.length; s += 11) {
    const p = trackPoint(s, Math.sin(s * 0.13) * 2.4, track);
    coins.push([p.x, height(p.x, p.z) + 1.0, p.z]);
  }
  for (const k of def.ramps) {
    const d = { 'z+': [0, 1], 'z-': [0, -1], 'x+': [1, 0], 'x-': [-1, 0] }[k.dir];
    for (const t of [-2.5, 0.5, 6]) {
      const x = k.x + d[0] * t;
      const z = k.z + d[1] * t;
      coins.push([x, height(x, z) + (t > 5 ? 3.6 : 1.1), z]);
    }
  }
  for (const r of rails) for (const t of [0.15, 0.5, 0.85]) coins.push([r.x1 + (r.x2 - r.x1) * t, r.y + 1.0, r.z1 + (r.z2 - r.z1) * t]);
  for (const d of def.mounds) {
    coins.push([d.x, d.h + 1.2, d.z]);
    for (let a = 0; a < 4; a++) {
      const x = d.x + Math.cos(a * 1.57 + 0.6) * d.r * 0.55;
      const z = d.z + Math.sin(a * 1.57 + 0.6) * d.r * 0.55;
      coins.push([x, height(x, z) + 1.0, z]);
    }
  }
  for (const p of def.pyramids) coins.push([p.x, p.h + 1.2, p.z], [p.x + 5, height(p.x + 5, p.z) + 1, p.z], [p.x - 5, height(p.x - 5, p.z) + 1, p.z]);

  return { id, group, height, collide, rail, occupied, layout: { coins, letters: def.letters } };
}
