import * as THREE from 'three';
import { view } from './viewport.js';

/* ---------- Circuit: a rounded square lapping the outer band of the park ---------- */

const HALF = 58;
const RADIUS = 20;
export const LANE_WIDTH = 10;

function buildTrack() {
  const pts = [];
  const inner = HALF - RADIUS;
  const line = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.round(len);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      pts.push({ x: x1 + (x2 - x1) * t, z: z1 + (z2 - z1) * t, tx: (x2 - x1) / len, tz: (z2 - z1) / len, corner: false });
    }
  };
  const arc = (cx, cz, a0) => {
    const n = Math.round((Math.PI / 2) * RADIUS);
    for (let i = 0; i < n; i++) {
      const a = a0 - (i / n) * (Math.PI / 2);
      pts.push({ x: cx + Math.cos(a) * RADIUS, z: cz + Math.sin(a) * RADIUS, tx: Math.sin(a), tz: -Math.cos(a), corner: true });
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
  let length = 0;
  for (let i = 0; i < pts.length; i++) {
    const b = pts[(i + 1) % pts.length];
    length += Math.hypot(b.x - pts[i].x, b.z - pts[i].z);
  }
  return { pts, length, step: length / pts.length };
}

export const TRACK = buildTrack();

/** Point on the racing line at distance s (wraps), shifted sideways by `lat` (positive = outside). */
export function trackPoint(s, lat = 0) {
  const n = TRACK.pts.length;
  const f = (((s / TRACK.step) % n) + n) % n;
  const i = Math.floor(f);
  const a = TRACK.pts[i];
  const b = TRACK.pts[(i + 1) % n];
  const t = f - i;
  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  // outward normal for this clockwise-from-above loop
  return { x: a.x + (b.x - a.x) * t + tz * lat * -1, z: a.z + (b.z - a.z) * t + tx * lat, tx, tz, corner: a.corner };
}

export const DIFFICULTY = {
  easy: { label: 'Easy', speed: [21.5, 24.5], prize: [40, 20, 10, 5] },
  medium: { label: 'Medium', speed: [27.5, 30.5], prize: [80, 40, 20, 8] },
  hard: { label: 'Hard', speed: [32, 34.6], prize: [150, 75, 35, 12] },
};

function laneTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#28324d';
  g.fillRect(0, 0, 256, 256);
  // edge stripes
  for (let y = 0; y < 256; y += 32) {
    g.fillStyle = (y / 32) % 2 ? '#f4efe2' : '#e04f3e';
    g.fillRect(0, y, 14, 32);
    g.fillRect(242, y, 14, 32);
  }
  // direction chevron
  g.strokeStyle = 'rgba(244,239,226,0.5)';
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

/**
 * Race mode: painted circuit, start gantry, boost pads and three NPC racers.
 */
export function createRace({ scene, park, createSkaterMesh, labelsLayer }) {
  const group = new THREE.Group();
  scene.add(group);
  const { pts, length: L, step } = TRACK;
  const N = pts.length;

  // --- painted lane ---
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= N; i++) {
    const p = trackPoint(i * step);
    const nx = -p.tz;
    const nz = p.tx;
    const hw = LANE_WIDTH / 2;
    pos.push(p.x - nx * hw, 0.035, p.z - nz * hw, p.x + nx * hw, 0.035, p.z + nz * hw);
    uv.push(0, (i * step) / 10, 1, (i * step) / 10);
    if (i < N) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const laneGeo = new THREE.BufferGeometry();
  laneGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  laneGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  laneGeo.setIndex(idx);
  laneGeo.computeVertexNormals();
  const lane = new THREE.Mesh(
    laneGeo,
    new THREE.MeshStandardMaterial({ map: laneTexture(), roughness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  lane.receiveShadow = true;
  group.add(lane);

  // --- start / finish line and gantry ---
  const start = trackPoint(0);
  const startYaw = Math.atan2(start.tx, start.tz);
  const lineMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(LANE_WIDTH, 2.2),
    new THREE.MeshBasicMaterial({ map: textTexture('', '#fff', '#fff', 512, 128), polygonOffset: true, polygonOffsetFactor: -4 })
  );
  lineMesh.rotation.x = -Math.PI / 2;
  lineMesh.rotation.z = startYaw;
  lineMesh.position.set(start.x, 0.045, start.z);
  group.add(lineMesh);

  const gantry = new THREE.Group();
  gantry.position.set(start.x, 0, start.z);
  gantry.rotation.y = startYaw;
  const steel = new THREE.MeshStandardMaterial({ color: 0x2b3442, roughness: 0.45, metalness: 0.7 });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8, 0.6), steel);
    post.position.set(side * (LANE_WIDTH / 2 + 0.8), 4, 0);
    post.castShadow = true;
    gantry.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(LANE_WIDTH + 2.8, 1.9, 0.5), steel);
  beam.position.y = 7.4;
  beam.castShadow = true;
  gantry.add(beam);
  const bannerMat = new THREE.MeshBasicMaterial({ map: textTexture('START  ·  FINISH', '#141a24', '#ffd166') });
  for (const zz of [0.27, -0.27]) {
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(LANE_WIDTH + 2.4, 1.6), bannerMat);
    banner.position.set(0, 7.4, zz);
    if (zz < 0) banner.rotation.y = Math.PI;
    gantry.add(banner);
  }
  // start lights
  const lightMat = new THREE.MeshBasicMaterial({ color: 0x33161a });
  const lights = [];
  for (let i = 0; i < 3; i++) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), new THREE.MeshBasicMaterial({ color: 0x33161a }));
    bulb.position.set(-1.4 + i * 1.4, 6.0, -0.3);
    gantry.add(bulb);
    lights.push(bulb);
  }
  lightMat.dispose();
  group.add(gantry);

  // --- cones marking the inside of each corner ---
  const coneGeo = new THREE.ConeGeometry(0.38, 1.0, 10).translate(0, 0.5, 0);
  const coneSpots = [];
  for (let i = 0; i < N; i += 3) if (pts[i].corner) coneSpots.push(trackPoint(i * step, -(LANE_WIDTH / 2 + 0.9)));
  const cones = new THREE.InstancedMesh(coneGeo, new THREE.MeshStandardMaterial({ color: 0xff6b1f, roughness: 0.6 }), coneSpots.length);
  const m = new THREE.Matrix4();
  coneSpots.forEach((p, i) => {
    m.makeTranslation(p.x, 0, p.z);
    cones.setMatrixAt(i, m);
  });
  cones.castShadow = true;
  group.add(cones);

  // --- tyre stacks on the outside of the corners ---
  const tyreGeo = new THREE.TorusGeometry(0.62, 0.26, 8, 14).rotateX(Math.PI / 2);
  const tyreSpots = [];
  for (let i = 0; i < N; i += 5) if (pts[i].corner) tyreSpots.push(trackPoint(i * step, LANE_WIDTH / 2 + 1.4));
  const tyres = new THREE.InstancedMesh(tyreGeo, new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.9 }), tyreSpots.length * 3);
  let ti = 0;
  for (const p of tyreSpots) {
    for (let k = 0; k < 3; k++) {
      m.makeTranslation(p.x, 0.26 + k * 0.5, p.z);
      tyres.setMatrixAt(ti++, m);
    }
  }
  tyres.castShadow = true;
  group.add(tyres);

  // --- boost pads ---
  const padS = [0.12, 0.37, 0.62, 0.87].map((f) => f * L);
  const padCanvas = document.createElement('canvas');
  padCanvas.width = padCanvas.height = 128;
  const pg = padCanvas.getContext('2d');
  pg.fillStyle = '#0b2f3a';
  pg.fillRect(0, 0, 128, 128);
  pg.strokeStyle = '#5ff4ff';
  pg.lineWidth = 12;
  for (const y of [100, 64, 28]) {
    pg.beginPath();
    pg.moveTo(24, y + 14);
    pg.lineTo(64, y - 18);
    pg.lineTo(104, y + 14);
    pg.stroke();
  }
  const padTex = new THREE.CanvasTexture(padCanvas);
  padTex.colorSpace = THREE.SRGBColorSpace;
  const padMat = new THREE.MeshBasicMaterial({ map: padTex, polygonOffset: true, polygonOffsetFactor: -6 });
  for (const s of padS) {
    const p = trackPoint(s);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), padMat);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = Math.atan2(p.tx, p.tz) + Math.PI;
    pad.position.set(p.x, 0.055, p.z);
    group.add(pad);
  }

  // --- NPC racers ---
  const npcDefs = [
    { name: '@forge', character: 'Forgebot', accent: 0xff7a1f, lat: -3 },
    { name: '@eclipso', character: 'Eclipso', accent: 0xa855f7, lat: 0 },
    { name: '@launchy', character: 'Launchy', accent: 0x38bdf8, lat: 3 },
  ];
  const npcs = npcDefs.map((d) => {
    const mesh = createSkaterMesh({ character: d.character, accentColor: d.accent });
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
  };
  const projVec = new THREE.Vector3();

  function begin(difficulty, laps = 3) {
    const cfg = DIFFICULTY[difficulty] || DIFFICULTY.medium;
    Object.assign(st, {
      active: true,
      phase: 'countdown',
      difficulty,
      laps,
      countdown: 3.2,
      time: 0,
      total: -7,
      idx: Math.round((L - 7) / step) % N,
      lap: 1,
      lapStart: 0,
      bestLap: null,
      wrongWay: 0,
      padCooldown: 0,
      finishTime: null,
      place: 4,
      lastCount: 4,
    });
    npcs.forEach((n, i) => {
      n.total = -3 - (i % 2) * 4;
      n.base = cfg.speed[0] + ((cfg.speed[1] - cfg.speed[0]) * (i + Math.random() * 0.6)) / (npcs.length - 0.4);
      n.speed = 0;
      n.y = 0;
      n.vy = 0;
      n.finishTime = null;
      n.mesh.root.visible = true;
    });
    for (const b of lights) b.material.color.set(0x33161a);
    const p = trackPoint(-7, 4.2 - LANE_WIDTH / 2 + 0.8);
    const grid = trackPoint(-7, -3.6);
    return { x: grid.x, z: grid.z, heading: Math.atan2(p.tx, p.tz) };
  }

  function stop() {
    st.active = false;
    st.phase = 'idle';
    for (const n of npcs) {
      n.mesh.root.visible = false;
      n.tag.style.display = 'none';
    }
  }

  function standings() {
    const rows = npcs.map((n) => ({ name: n.name, total: n.total, done: n.finishTime, me: false }));
    rows.push({ name: 'YOU', total: st.total, done: st.finishTime, me: true });
    rows.sort((a, b) => {
      if (a.done != null || b.done != null) return (a.done ?? 1e9) - (b.done ?? 1e9);
      return b.total - a.total;
    });
    return rows.map((r) => ({ ...r, lap: Math.min(st.laps, Math.max(1, Math.floor(Math.max(0, r.total) / L) + 1)) }));
  }

  /**
   * Advances the race. Returns what happened this frame so the caller can drive HUD, sound and physics.
   */
  function update(dt, elapsed, px, pz, camera, showTags) {
    const out = { phase: st.phase, events: [] };
    if (!st.active) return out;
    const goal = st.laps * L;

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

    // --- player progress along the racing line ---
    if (st.phase === 'racing') {
      let best = -1;
      let bestD = 1e9;
      for (let o = -30; o <= 30; o++) {
        const i = (((st.idx + o) % N) + N) % N;
        const d = (pts[i].x - px) ** 2 + (pts[i].z - pz) ** 2;
        if (d < bestD) {
          bestD = d;
          best = o;
        }
      }
      if (bestD < 20 * 20) {
        st.idx = (((st.idx + best) % N) + N) % N;
        st.total += best * step;
        st.wrongWay = best < 0 ? st.wrongWay + dt : Math.max(0, st.wrongWay - dt * 2);
        out.offTrack = false;
      } else {
        out.offTrack = true;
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

      // boost pads
      st.padCooldown -= dt;
      if (st.padCooldown <= 0) {
        const s = ((st.total % L) + L) % L;
        for (const ps of padS) {
          const p = trackPoint(ps);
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
      // if every NPC is home and the player is still out there, call it after 25 seconds
      const lastHome = Math.max(...npcs.map((n) => n.finishTime ?? Infinity));
      if (st.phase === 'racing' && lastHome !== Infinity && st.time > lastHome + 25) {
        st.finishTime = null;
        st.phase = 'done';
        out.dnf = true;
      }
    }

    // --- NPCs ---
    for (const n of npcs) {
      if (st.phase !== 'countdown' && n.finishTime == null) {
        const p0 = trackPoint(n.total, n.lat);
        let target = n.base * (p0.corner ? 0.93 : 1) * (1 + Math.sin(elapsed * 0.7 + n.phase) * 0.03);
        const gap = n.total - st.total;
        if (st.difficulty !== 'hard' && gap > 60) target *= 0.93; // ease off when far ahead
        if (st.difficulty === 'hard' && gap < -60) target *= 1.05; // press when far behind
        n.speed += (target - n.speed) * Math.min(1, dt * 1.6);
        n.total += n.speed * dt;
        if (n.total >= goal) n.finishTime = st.time;
      } else if (n.finishTime != null) {
        n.speed *= Math.pow(0.3, dt);
        n.total += n.speed * dt;
      }
      const lat = n.lat + Math.sin(elapsed * 0.5 + n.phase) * 0.8;
      const p = trackPoint(n.total, lat);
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

  return { begin, stop, update, group, get active() { return st.active; }, get difficulty() { return st.difficulty; } };
}
