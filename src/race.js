import * as THREE from 'three';
import { view } from './viewport.js';

const BASE_URL = (import.meta.env && import.meta.env.BASE_URL) || './';

export const LANE_WIDTH = 10;

/** Push a point of radius r out of any solid round prop it overlaps (props you can clear by jumping have a height). */
export function pushOutCircles(solids, x, y, z, r = 0.65) {
  for (const p of solids) {
    const dx = x - p.x;
    const dz = z - p.z;
    const reach = p.r + r;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach || y >= p.h) continue;
    const dist = Math.hypot(dx, dz);
    if (dist >= reach) continue;
    if (dist < 1e-4) {
      x = p.x + reach;
      continue;
    }
    x = p.x + (dx / dist) * reach;
    z = p.z + (dz / dist) * reach;
  }
  return { x, z };
}

/* ---------- Circuits ---------- */

function finish(raw) {
  // resample to ~1 unit spacing with tangents, and mark the tight bits as corners
  let length = 0;
  for (let i = 0; i < raw.length; i++) {
    const b = raw[(i + 1) % raw.length];
    length += Math.hypot(b.x - raw[i].x, b.z - raw[i].z);
  }
  const n = raw.length;
  const pts = raw.map((p, i) => {
    const a = raw[(i - 1 + n) % n];
    const b = raw[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: p.x, z: p.z, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len, corner: false };
  });
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 4 + n) % n];
    const b = pts[(i + 4) % n];
    pts[i].corner = a.tx * b.tx + a.tz * b.tz < 0.94;
  }
  return { pts, length, step: length / n };
}

/** Stadium: a rounded square lapping the outer band of the plaza. */
function stadiumLayout() {
  const HALF = 58;
  const RADIUS = 20;
  const raw = [];
  const inner = HALF - RADIUS;
  const line = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.round(len);
    for (let i = 0; i < n; i++) raw.push({ x: x1 + ((x2 - x1) * i) / n, z: z1 + ((z2 - z1) * i) / n });
  };
  const arc = (cx, cz, a0) => {
    const n = Math.round((Math.PI / 2) * RADIUS);
    for (let i = 0; i < n; i++) {
      const a = a0 - (i / n) * (Math.PI / 2);
      raw.push({ x: cx + Math.cos(a) * RADIUS, z: cz + Math.sin(a) * RADIUS });
    }
  };
  line(0, HALF, inner, HALF);
  arc(inner, inner, Math.PI / 2);
  line(HALF, inner, HALF, -inner);
  arc(inner, -inner, 0);
  line(inner, -HALF, -inner, -HALF);
  arc(-inner, -inner, -Math.PI / 2);
  line(-HALF, -inner, -HALF, inner);
  arc(-inner, inner, Math.PI);
  line(-inner, HALF, 0, HALF);
  return finish(raw);
}

/** Even ~1-unit spacing along any closed polyline. */
function resample(dense) {
  const lens = [0];
  for (let i = 0; i < dense.length; i++) {
    const b = dense[(i + 1) % dense.length];
    lens.push(lens[i] + Math.hypot(b.x - dense[i].x, b.z - dense[i].z));
  }
  const total = lens[dense.length];
  const n = Math.round(total);
  const out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = (i / n) * total;
    while (lens[j + 1] < d) j++;
    const a = dense[j];
    const b = dense[(j + 1) % dense.length];
    const t = (d - lens[j]) / (lens[j + 1] - lens[j] || 1);
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  return out;
}

/** Ice: a figure-eight lying east-west, crossing itself in the middle of the arena. */
function iceLayout() {
  const dense = [];
  const t0 = 0.3; // start on the straight run out of the crossing
  for (let i = 0; i < 2400; i++) {
    const t = t0 + (i / 2400) * Math.PI * 2;
    dense.push({ x: 60 * Math.sin(t), z: 40 * Math.sin(2 * t) });
  }
  return finish(resample(dense));
}

/** Desert: a winding canyon run that starts on the west side heading north and snakes through the middle. */
function desertLayout() {
  const ctrl = [
    [-62, 45], [-62, -35], [-48, -60], [-22, -58], [-12, -34], [-16, -6], [2, 14], [26, 8], [30, -18],
    [34, -46], [52, -62], [66, -44], [66, 20], [58, 52], [34, 64], [0, 60], [-34, 66], [-56, 60],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal');
  // begin a little way up the west straight rather than on a corner
  const dense = curve.getSpacedPoints(2400).slice(0, 2400).map((p) => ({ x: p.x, z: p.z }));
  const shift = 60;
  return finish(resample([...dense.slice(shift), ...dense.slice(0, shift)]));
}

/** Space: a three-leaf orbit around the central dome. */
function spaceLayout() {
  const dense = [];
  for (let i = 0; i < 2400; i++) {
    const t = (i / 2400) * Math.PI * 2;
    const r = 44 + 18 * Math.cos(3 * t);
    dense.push({ x: r * Math.sin(t), z: r * Math.cos(t) });
  }
  return finish(resample(dense));
}

/** Nature: an organic, wobbling loop through the woods around the lake. */
function natureLayout() {
  const dense = [];
  for (let i = 0; i < 2400; i++) {
    const t = (i / 2400) * Math.PI * 2 + 0.35;
    const r = 52 + 10 * Math.sin(2 * t) + 6 * Math.sin(5 * t + 1);
    dense.push({ x: r * Math.sin(t), z: r * Math.cos(t) });
  }
  return finish(resample(dense));
}

export const TRACKS = {
  space: {
    id: 'space',
    label: 'Moon Base',
    blurb: 'A three-leaf orbit round the dome in low gravity. Jumps hang for ages.',
    ...spaceLayout(),
    lane: ['#1d2340', '#00e5ff', '#9d7bff'],
    npcPace: 0.95,
    weather: { name: 'Clear', time: 0.97 },
    surface: { color: 0x4a4560, opacity: 1, roughness: 0.95, metalness: 0.05 },
  },
  nature: {
    id: 'nature',
    label: 'Lakeside Woods',
    blurb: 'A winding trail through the trees around the lake.',
    ...natureLayout(),
    lane: ['#8a6440', '#4f8f3a', '#d9c49a'],
    npcPace: 1,
    weather: { name: 'Clear', time: 0.58 },
    surface: { color: 0x7fb35a, opacity: 1, roughness: 1, metalness: 0 },
  },
  stadium: {
    id: 'stadium',
    label: 'Stadium',
    blurb: 'Grippy concrete, two lane jumps.',
    ...stadiumLayout(),
    lane: ['#28324d', '#e04f3e', '#f4efe2'],
    npcPace: 1,
    weather: null,
  },
  ice: {
    id: 'ice',
    label: 'Ice Ring',
    blurb: 'A figure-eight on bare ice. No grip: turn early and let it slide.',
    ...iceLayout(),
    lane: ['#6fb9e0', '#1f6fa8', '#ffffff'],
    npcPace: 0.86,
    weather: { name: 'Snow', time: 0.4 },
    surface: { color: 0xd6eefc, opacity: 0.62, roughness: 0.08, metalness: 0.35 },
    grip: 1.5, // how fast your direction of travel catches up with where the board points
    accel: 0.6,
    coast: 0.72,
  },
  desert: {
    id: 'desert',
    label: 'Desert Dunes',
    blurb: 'A winding canyon run. Stay on the packed line; loose sand drags.',
    ...desertLayout(),
    lane: ['#b9793f', '#7a3f1d', '#f3d9a4'],
    npcPace: 0.97,
    weather: { name: 'Clear', time: 0.52 },
    surface: { color: 0xe2bf7e, opacity: 0.8, roughness: 0.95, metalness: 0 },
    offLaneDrag: 0.55,
  },
};

/** The stadium circuit, kept as a named export for the coin trail. */
export const TRACK = TRACKS.stadium;

/** Point on a racing line at distance s (wraps), shifted sideways by `lat` (positive = outside). */
export function trackPoint(s, lat = 0, track = TRACK) {
  const n = track.pts.length;
  const f = (((s / track.step) % n) + n) % n;
  const i = Math.floor(f);
  const a = track.pts[i];
  const b = track.pts[(i + 1) % n];
  const t = f - i;
  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  return { x: a.x + (b.x - a.x) * t - tz * lat, z: a.z + (b.z - a.z) * t + tx * lat, tx, tz, corner: a.corner };
}

// who you race against on each themed map (default crew elsewhere)
const NPC_CAST = {
  space: [['space-Astronaut_RaeTheRedPanda', '@astro_rae'], ['space-Mech_FinnTheFrog', '@mech_finn'], ['space-Enemy_Flying', '@alien_flyer']],
  nature: [['blob-Dog', '@good_dog'], ['big-Bunny', '@big_bunny'], ['flying-Pigeon', '@sky_pigeon']],
};

export const DIFFICULTY = {
  easy: { label: 'Easy', speed: [21.5, 24.5], prize: [40, 20, 10, 5] },
  medium: { label: 'Medium', speed: [27.5, 30.5], prize: [80, 40, 20, 8] },
  hard: { label: 'Hard', speed: [32, 34.6], prize: [150, 75, 35, 12] },
};

function surfaceMap(surface) {
  if (!surface.map) return null;
  const t = new THREE.TextureLoader().load(`${BASE_URL}${surface.map}`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(surface.repeat || 1, surface.repeat || 1);
  t.anisotropy = 8;
  return t;
}

function laneTexture([base, stripeA, stripeB]) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    g.fillStyle = (y / 32) % 2 ? stripeB : stripeA;
    g.fillRect(0, y, 14, 32);
    g.fillRect(242, y, 14, 32);
  }
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = 12;
  g.beginPath();
  g.moveTo(88, 170);
  g.lineTo(128, 100);
  g.lineTo(168, 170);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function textTexture(text, bg, fg, w = 1024, h = 128) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  const cell = h / 4;
  for (let x = 0; x < w; x += cell) {
    for (const [row, y] of [[0, 0], [1, h - cell]]) {
      g.fillStyle = (x / cell + row) % 2 ? '#111' : '#fff';
      g.fillRect(x, y, cell, cell);
    }
  }
  g.fillStyle = fg;
  g.font = `900 ${h * 0.42}px Inter, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function padTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0b2f3a';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#5ff4ff';
  g.lineWidth = 12;
  for (const y of [100, 64, 28]) {
    g.beginPath();
    g.moveTo(24, y + 14);
    g.lineTo(64, y - 18);
    g.lineTo(104, y + 14);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Everything you can see for one circuit: surface, lane, gantry, pads and trackside dressing. */
function buildTrackVisuals(track, park, shared) {
  const group = new THREE.Group();
  const solids = []; // everything trackside you can crash into
  const { pts, length: L, step } = track;
  const N = pts.length;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const ground = (x, z) => park.getGroundHeight(x, z);

  // themed surface laid over the plaza floor
  if (track.surface) {
    const size = park.fullHalf * 2;
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({
        color: track.surface.color,
        map: surfaceMap(track.surface),
        transparent: track.surface.opacity < 1,
        opacity: track.surface.opacity,
        roughness: track.surface.roughness,
        metalness: track.surface.metalness,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.y = 0.012;
    sheet.receiveShadow = true;
    group.add(sheet);
  }

  // lane ribbon, draped over whatever it crosses
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= N; i++) {
    const hw = LANE_WIDTH / 2;
    const a = trackPoint(i * step, -hw, track);
    const b = trackPoint(i * step, hw, track);
    const lift = 0.04 + 0.03 * (i / N); // later laps of the ribbon sit a hair higher where the line crosses itself
    pos.push(a.x, ground(a.x, a.z) + lift, a.z, b.x, ground(b.x, b.z) + lift, b.z);
    uv.push(0, (i * step) / 10, 1, (i * step) / 10);
    if (i < N) {
      const k = i * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const laneGeo = new THREE.BufferGeometry();
  laneGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  laneGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  laneGeo.setIndex(idx);
  laneGeo.computeVertexNormals();
  const lane = new THREE.Mesh(
    laneGeo,
    new THREE.MeshStandardMaterial({
      map: laneTexture(track.lane),
      roughness: track.id === 'ice' ? 0.12 : 0.78,
      metalness: track.id === 'ice' ? 0.3 : 0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  lane.receiveShadow = true;
  group.add(lane);

  // start / finish
  const start = trackPoint(0, 0, track);
  const startYaw = Math.atan2(start.tx, start.tz);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(LANE_WIDTH, 2.2),
    new THREE.MeshBasicMaterial({ map: shared.checker, polygonOffset: true, polygonOffsetFactor: -4 })
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = startYaw;
  line.position.set(start.x, 0.05, start.z);
  group.add(line);

  const gantry = new THREE.Group();
  gantry.position.set(start.x, 0, start.z);
  gantry.rotation.y = startYaw;
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8, 0.6), shared.steel);
    post.position.set(side * (LANE_WIDTH / 2 + 0.8), 4, 0);
    const off = side * (LANE_WIDTH / 2 + 0.8);
    solids.push({ x: start.x + Math.cos(startYaw) * off, z: start.z - Math.sin(startYaw) * off, r: 0.45, h: 8 });
    post.castShadow = true;
    gantry.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(LANE_WIDTH + 2.8, 1.9, 0.5), shared.steel);
  beam.position.y = 7.4;
  beam.castShadow = true;
  gantry.add(beam);
  const bannerMat = new THREE.MeshBasicMaterial({ map: textTexture(`${track.label.toUpperCase()}  ·  START`, '#141a24', '#ffd166') });
  for (const zz of [0.27, -0.27]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(LANE_WIDTH + 2.4, 1.6), bannerMat);
    banner.position.set(0, 7.4, zz);
    if (zz < 0) banner.rotation.y = Math.PI;
    gantry.add(banner);
  }
  const lights = [];
  for (let i = 0; i < 3; i++) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshBasicMaterial({ color: 0x33161a }));
    bulb.position.set(-1.4 + i * 1.4, 6.0, -0.3);
    gantry.add(bulb);
    lights.push(bulb);
  }
  group.add(gantry);

  // boost pads
  const padS = [0.12, 0.37, 0.62, 0.87].map((f) => f * L);
  for (const s of padS) {
    const p = trackPoint(s, 0, track);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), shared.padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = Math.atan2(p.tx, p.tz) + Math.PI;
    pad.position.set(p.x, ground(p.x, p.z) + 0.07, p.z);
    group.add(pad);
  }

  // trackside dressing
  const inside = [];
  const outside = [];
  for (let i = 0; i < N; i++) {
    if (track.id === 'stadium') {
      if (pts[i].corner && i % 3 === 0) inside.push(trackPoint(i * step, -(LANE_WIDTH / 2 + 0.9), track));
      if (pts[i].corner && i % 5 === 0) outside.push(trackPoint(i * step, LANE_WIDTH / 2 + 1.4, track));
    } else {
      if (i % 9 === 0) inside.push(trackPoint(i * step, -(LANE_WIDTH / 2 + 1.6), track));
      if (i % 7 === 3) outside.push(trackPoint(i * step, LANE_WIDTH / 2 + 1.8, track));
    }
  }
  const rand = (i) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
  const clear = (p) => {
    if (ground(p.x, p.z) > 0.3 || Math.max(Math.abs(p.x), Math.abs(p.z)) > park.fullHalf - 3) return false;
    if (park.occupied(p.x, p.z, 1.5)) return false;
    // keep off any other stretch of the line (the figure-eight crosses itself)
    let near = 0;
    for (const o of pts) if ((o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 6.4 * 6.4) near++;
    return near === 0;
  };

  if (track.id === 'stadium') {
    const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(0.38, 1.0, 10).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xff6b1f, roughness: 0.6 }), inside.length);
    inside.forEach((p, i) => {
      cones.setMatrixAt(i, m.makeTranslation(p.x, 0, p.z));
      solids.push({ x: p.x, z: p.z, r: 0.45, h: 1.0 });
    });
    cones.castShadow = true;
    const tyres = new THREE.InstancedMesh(new THREE.TorusGeometry(0.62, 0.26, 8, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.9 }), outside.length * 3);
    let ti = 0;
    for (const p of outside) {
      for (let k = 0; k < 3; k++) tyres.setMatrixAt(ti++, m.makeTranslation(p.x, 0.26 + k * 0.5, p.z));
      solids.push({ x: p.x, z: p.z, r: 0.9, h: 1.5 });
    }
    tyres.castShadow = true;
    group.add(cones, tyres);
  } else if (track.id === 'space' || track.id === 'nature') {
    const posts = [];
    for (let i = 0; i < N; i += track.id === 'space' ? 12 : 9) {
      for (const side of [-1, 1]) {
        const p = trackPoint(i * step, side * (LANE_WIDTH / 2 + 1.0), track);
        if (clear(p)) posts.push(p);
      }
    }
    if (track.id === 'space') {
      const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.22, 1.4, 8).translate(0, 0.7, 0), new THREE.MeshStandardMaterial({ color: 0x2b3142, roughness: 0.4, metalness: 0.8 }), posts.length);
      const lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ color: 0x00e5ff }), posts.length);
      posts.forEach((p, i) => {
        pole.setMatrixAt(i, m.makeTranslation(p.x, 0, p.z));
        lamp.setMatrixAt(i, m.makeTranslation(p.x, 1.5, p.z));
        solids.push({ x: p.x, z: p.z, r: 0.35, h: 1.6 });
      });
      pole.castShadow = true;
      group.add(pole, lamp);
    } else {
      const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 1.1, 6).translate(0, 0.55, 0), new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9, flatShading: true }), posts.length);
      posts.forEach((p, i) => {
        post.setMatrixAt(i, m.makeTranslation(p.x, 0, p.z));
        solids.push({ x: p.x, z: p.z, r: 0.3, h: 1.1 });
      });
      post.castShadow = true;
      group.add(post);
    }
  } else if (track.id === 'ice') {
    // snow banks inside the ring, ice shards outside
    const banks = inside.filter(clear);
    const bankMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xf4faff, roughness: 0.95, flatShading: true }), banks.length);
    banks.forEach((p, i) => {
      const s = 1.1 + rand(i) * 1.1;
      m.compose(v.set(p.x, 0.1, p.z), q.setFromAxisAngle(yAxis, rand(i + 7) * 6), sc.set(s * 1.5, s * 0.6, s));
      bankMesh.setMatrixAt(i, m);
      solids.push({ x: p.x, z: p.z, r: s * 1.25, h: s * 0.6 + 0.1 });
    });
    bankMesh.castShadow = true;
    const shards = outside.filter(clear);
    const shardMesh = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.7, 3.2, 5).translate(0, 1.6, 0),
      new THREE.MeshStandardMaterial({ color: 0x9fdcff, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.82, emissive: 0x2b6f9c, emissiveIntensity: 0.35, flatShading: true }),
      shards.length * 2
    );
    shards.forEach((p, i) => {
      const s = 0.7 + rand(i + 3) * 1.0;
      m.compose(v.set(p.x, 0, p.z), q.setFromAxisAngle(yAxis, rand(i) * 6), sc.set(s, s, s));
      shardMesh.setMatrixAt(i * 2, m);
      solids.push({ x: p.x, z: p.z, r: 0.7 * s, h: 3.2 * s }, { x: p.x + 0.9, z: p.z + 0.5, r: 0.45 * s, h: 2 * s });
      m.compose(v.set(p.x + 0.9, 0, p.z + 0.5), q.setFromAxisAngle(new THREE.Vector3(0.3, 0, 0.2).normalize(), 0.35), sc.set(s * 0.6, s * 0.65, s * 0.6));
      shardMesh.setMatrixAt(i * 2 + 1, m);
    });
    shardMesh.castShadow = true;
    group.add(bankMesh, shardMesh);
  } else {
    // cacti outside the line, sandstone rocks inside
    const spots = outside.filter(clear);
    const cactusGeo = new THREE.CylinderGeometry(0.42, 0.5, 3.6, 8).translate(0, 1.8, 0);
    const armGeo = new THREE.CylinderGeometry(0.24, 0.26, 1.5, 6).translate(0, 0.75, 0);
    const cactusMat = new THREE.MeshStandardMaterial({ color: 0x3f8f4f, roughness: 0.85, flatShading: true });
    const trunks = new THREE.InstancedMesh(cactusGeo, cactusMat, spots.length);
    const arms = new THREE.InstancedMesh(armGeo, cactusMat, spots.length * 2);
    spots.forEach((p, i) => {
      const s = 0.75 + rand(i) * 0.7;
      const yaw = rand(i + 5) * 6;
      m.compose(v.set(p.x, 0, p.z), q.setFromAxisAngle(yAxis, yaw), sc.set(s, s, s));
      trunks.setMatrixAt(i, m);
      solids.push({ x: p.x, z: p.z, r: 0.5 * s, h: 3.6 * s });
      for (const side of [-1, 1]) {
        const ax = p.x + Math.cos(yaw) * 0.75 * s * side;
        const az = p.z - Math.sin(yaw) * 0.75 * s * side;
        m.compose(v.set(ax, (1.2 + rand(i + side) * 0.7) * s, az), q.identity(), sc.set(s, s, s));
        arms.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), m);
      }
    });
    trunks.castShadow = true;
    arms.castShadow = true;
    const rocks = inside.filter(clear);
    const rockMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xb5713f, roughness: 0.95, flatShading: true }), rocks.length);
    rocks.forEach((p, i) => {
      const s = 0.6 + rand(i + 11) * 1.1;
      m.compose(v.set(p.x, s * 0.3, p.z), q.setFromAxisAngle(yAxis, rand(i) * 6), sc.set(s * 1.3, s * 0.75, s));
      rockMesh.setMatrixAt(i, m);
      solids.push({ x: p.x, z: p.z, r: 1.15 * s, h: 1.1 * s });
    });
    rockMesh.castShadow = true;
    group.add(trunks, arms, rockMesh);
  }

  group.visible = false;
  return { group, lights, padS, solids };
}

/**
 * Race mode: selectable circuits, start gantry, boost pads and three NPC racers.
 */
export function createRace({ scene, park, createSkaterMesh, labelsLayer, arenas = {} }) {
  const root = new THREE.Group();
  scene.add(root);
  const shared = {
    steel: new THREE.MeshStandardMaterial({ color: 0x2b3442, roughness: 0.45, metalness: 0.7 }),
    checker: textTexture('', '#fff', '#fff', 512, 128),
    padMat: new THREE.MeshBasicMaterial({ map: padTexture(), polygonOffset: true, polygonOffsetFactor: -6 }),
  };
  const visuals = {};
  for (const id of Object.keys(TRACKS)) {
    park.setArena(arenas[id] || null); // drape each lane over its own arena's ground
    visuals[id] = buildTrackVisuals(TRACKS[id], park, shared);
    root.add(visuals[id].group);
  }
  let track = TRACKS.stadium;

  function showTrack(id) {
    track = TRACKS[id] || TRACKS.stadium;
    for (const k of Object.keys(visuals)) visuals[k].group.visible = k === track.id;
    park.setArena(arenas[track.id] || null);
    for (const k of Object.keys(arenas)) arenas[k].group.visible = k === track.id;
    return track;
  }
  showTrack('stadium');

  const npcDefs = [
    { name: '@orc_rider', character: 'big-Orc', accent: 0xff7a1f, lat: -3 },
    { name: '@demon_wing', character: 'flying-Demon', accent: 0xa855f7, lat: 0 },
    { name: '@armabee', character: 'flying-Armabee', accent: 0x38bdf8, lat: 3 },
  ];
  const npcs = npcDefs.map((d) => {
    const mesh = createSkaterMesh({ character: d.character, accentColor: d.accent, lazy: true });
    mesh.root.visible = false;
    scene.add(mesh.root);
    const tag = document.createElement('div');
    tag.className = 'skater-tag racer-tag';
    tag.textContent = d.name;
    tag.style.display = 'none';
    labelsLayer.appendChild(tag);
    return { ...d, mesh, tag, total: 0, speed: 0, base: 0, y: 0, vy: 0, finishTime: null, phase: Math.random() * 6 };
  });

  const st = {
    active: false,
    phase: 'idle',
    difficulty: 'medium',
    laps: 3,
    countdown: 0,
    time: 0,
    total: 0,
    idx: 0,
    lap: 1,
    lapStart: 0,
    bestLap: null,
    wrongWay: 0,
    padCooldown: 0,
    finishTime: null,
    place: 4,
    lastCount: 4,
    multi: false,
    remoteRows: [],
  };
  const projVec = new THREE.Vector3();

  function begin(difficulty, laps = 3, opts = {}) {
    const cfg = DIFFICULTY[difficulty] || DIFFICULTY.medium;
    st.multi = !!opts.multi;
    st.remoteRows = [];
    const N = track.pts.length;
    Object.assign(st, {
      active: true,
      phase: 'countdown',
      difficulty,
      laps,
      countdown: 3.2,
      time: 0,
      total: -7,
      idx: Math.round((track.length - 7) / track.step) % N,
      lap: 1,
      lapStart: 0,
      bestLap: null,
      wrongWay: 0,
      padCooldown: 0,
      finishTime: null,
      place: 4,
      lastCount: 4,
    });
    const cast = NPC_CAST[track.id];
    npcs.forEach((n, i) => {
      const want = cast ? cast[i][0] : n.character;
      if (n.wearing !== want) {
        n.wearing = want;
        n.mesh.setCharacter(want);
      }
      n.name = cast ? cast[i][1] : npcDefs[i].name;
      n.tag.textContent = n.name;
      n.total = -3 - (i % 2) * 4;
      n.base = (cfg.speed[0] + ((cfg.speed[1] - cfg.speed[0]) * (i + Math.random() * 0.6)) / (npcs.length - 0.4)) * track.npcPace;
      n.speed = 0;
      n.y = 0;
      n.vy = 0;
      n.finishTime = null;
      n.mesh.root.visible = !st.multi;
    });
    for (const b of visuals[track.id].lights) b.material.color.set(0x33161a);
    // multiplayer grid: four across, rows of four, by join order
    const slot = opts.slot || 0;
    const back = st.multi ? -5 - Math.floor(slot / 4) * 4 : -7;
    const lat = st.multi ? [-3.6, -1.2, 1.2, 3.6][slot % 4] : -3.6;
    st.total = back;
    st.idx = (((Math.round(back / track.step) % N) + N) % N);
    const grid = trackPoint(back, lat, track);
    return { x: grid.x, z: grid.z, heading: Math.atan2(grid.tx, grid.tz) };
  }

  function stop() {
    st.active = false;
    st.phase = 'idle';
    st.multi = false;
    for (const n of npcs) {
      n.mesh.root.visible = false;
      n.tag.style.display = 'none';
    }
  }

  function standings() {
    const L = track.length;
    const rows = st.multi ? st.remoteRows.map((r) => ({ ...r })) : npcs.map((n) => ({ name: n.name, total: n.total, done: n.finishTime, me: false }));
    rows.push({ name: 'YOU', total: st.total, done: st.finishTime, me: true });
    rows.sort((a, b) => {
      if (a.done != null || b.done != null) return (a.done ?? 1e9) - (b.done ?? 1e9);
      return b.total - a.total;
    });
    return rows.map((r) => ({ ...r, lap: Math.min(st.laps, Math.max(1, Math.floor(Math.max(0, r.total) / L) + 1)) }));
  }

  /** Advances the race and reports what happened this frame. */
  function update(dt, elapsed, px, pz, camera, showTags) {
    const out = { phase: st.phase, events: [], track };
    if (!st.active) return out;
    const { pts, length: L, step } = track;
    const N = pts.length;
    const goal = st.laps * L;
    const lights = visuals[track.id].lights;
    const padS = visuals[track.id].padS;

    if (st.phase === 'countdown') {
      st.countdown -= dt;
      const count = Math.ceil(st.countdown - 0.2);
      if (count !== st.lastCount && count >= 0 && count <= 3) {
        st.lastCount = count;
        out.events.push({ type: 'count', n: count });
        lights.forEach((b, i) => b.material.color.set(count === 0 ? 0x38ff6b : i < 4 - count ? 0xff2a2a : 0x33161a));
      }
      if (st.countdown <= 0.2) st.phase = 'racing';
    } else {
      st.time += dt;
    }

    out.onLane = true;
    if (st.phase === 'racing') {
      let best = 0;
      let bestD = 1e9;
      for (let o = -30; o <= 30; o++) {
        const i = (((st.idx + o) % N) + N) % N;
        const d = (pts[i].x - px) ** 2 + (pts[i].z - pz) ** 2;
        if (d < bestD) {
          bestD = d;
          best = o;
        }
      }
      out.onLane = bestD < (LANE_WIDTH / 2 + 0.8) ** 2;
      if (bestD < 20 * 20) {
        st.idx = (((st.idx + best) % N) + N) % N;
        st.total += best * step;
        st.wrongWay = best < 0 ? st.wrongWay + dt : Math.max(0, st.wrongWay - dt * 2);
      }
      if (st.wrongWay > 1.2) out.wrongWay = true;

      const lapNow = Math.floor(Math.max(0, st.total) / L) + 1;
      if (lapNow > st.lap && st.total < goal) {
        const lapTime = st.time - st.lapStart;
        st.lapStart = st.time;
        if (st.bestLap == null || lapTime < st.bestLap) st.bestLap = lapTime;
        st.lap = lapNow;
        out.events.push({ type: 'lap', lap: lapNow, lapTime, final: lapNow === st.laps });
      }

      st.padCooldown -= dt;
      if (st.padCooldown <= 0) {
        const s = ((st.total % L) + L) % L;
        for (const ps of padS) {
          const p = trackPoint(ps, 0, track);
          if (Math.abs(s - ps) < 3 && Math.hypot(p.x - px, p.z - pz) < 3.2) {
            st.padCooldown = 1.5;
            out.events.push({ type: 'pad' });
          }
        }
      }

      if (st.total >= goal && st.finishTime == null) {
        const lapTime = st.time - st.lapStart;
        if (st.bestLap == null || lapTime < st.bestLap) st.bestLap = lapTime;
        st.finishTime = st.time;
        st.phase = 'done';
      }
      const lastHome = Math.max(...npcs.map((n) => n.finishTime ?? Infinity));
      if (!st.multi && st.phase === 'racing' && lastHome !== Infinity && st.time > lastHome + 25) {
        st.finishTime = null;
        st.phase = 'done';
        out.dnf = true;
      }
    }

    for (const n of st.multi ? [] : npcs) {
      if (st.phase !== 'countdown' && n.finishTime == null) {
        const p0 = trackPoint(n.total, n.lat, track);
        let target = n.base * (p0.corner ? 0.93 : 1) * (1 + Math.sin(elapsed * 0.7 + n.phase) * 0.03);
        const gap = n.total - st.total;
        if (st.difficulty !== 'hard' && gap > 60) target *= 0.93;
        if (st.difficulty === 'hard' && gap < -60) target *= 1.05;
        n.speed += (target - n.speed) * Math.min(1, dt * 1.6);
        n.total += n.speed * dt;
        if (n.total >= goal) n.finishTime = st.time;
      } else if (n.finishTime != null) {
        n.speed *= Math.pow(0.3, dt);
        n.total += n.speed * dt;
      }
      const lat = n.lat + Math.sin(elapsed * 0.5 + n.phase) * 0.8;
      const p = trackPoint(n.total, lat, track);
      const groundY = park.getGroundHeight(p.x, p.z);
      if (n.y > groundY + 0.01) {
        n.vy -= 28 * dt;
        n.y = Math.max(groundY, n.y + n.vy * dt);
      } else {
        n.y = groundY;
        n.vy = 0;
      }
      n.mesh.root.position.set(p.x, n.y, p.z);
      n.mesh.root.rotation.y = Math.atan2(p.tx, p.tz);
      if (showTags) {
        projVec.set(p.x, n.y + 2.4, p.z).project(camera);
        if (projVec.z < 1) {
          n.tag.style.display = 'block';
          n.tag.style.left = `${(projVec.x * 0.5 + 0.5) * view.w}px`;
          n.tag.style.top = `${(-projVec.y * 0.5 + 0.5) * view.h}px`;
        } else {
          n.tag.style.display = 'none';
        }
      }
    }

    const rows = standings();
    st.place = rows.findIndex((r) => r.me) + 1;
    out.phase = st.phase;
    out.place = st.place;
    out.lap = Math.min(st.laps, st.lap);
    out.laps = st.laps;
    out.time = st.time;
    out.rows = rows;
    out.bestLap = st.bestLap;
    out.finishTime = st.finishTime;
    out.locked = st.phase === 'countdown';
    return out;
  }

  return {
    begin,
    stop,
    update,
    showTrack,
    group: root,
    get active() { return st.active; },
    get difficulty() { return st.difficulty; },
    get track() { return track; },
    /** Solid trackside props of the circuit on show (cones, tyres, banks, shards, cacti, rocks, gantry). */
    get solids() {
      return visuals[track.id].solids;
    },
    collideProps(x, y, z) {
      return pushOutCircles(visuals[track.id].solids, x, y, z);
    },
    get total() { return st.total; },
    /** Spot on the racing line level with your progress, for putting a lost skater back on track. */
    respawnPoint() {
      const p = trackPoint(Math.max(0, st.total), 0, track);
      return { x: p.x, z: p.z, heading: Math.atan2(p.tx, p.tz) };
    },
    get multi() { return st.multi; },
    setRemoteRows(rows) { st.remoteRows = rows; },
  };
}
