import * as THREE from 'three';
import { TRACK, trackPoint } from './race.js';

const WORD = ['S', 'K', 'A', 'T', 'E'];

function letterTexture(ch) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,214,102,0.95)');
  grad.addColorStop(0.7, 'rgba(255,150,40,0.55)');
  grad.addColorStop(1, 'rgba(255,150,40,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  g.font = '900 84px Inter, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = '#3a1d00';
  g.strokeText(ch, 64, 70);
  g.fillStyle = '#fff';
  g.fillText(ch, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Coins along the park's lines and five S-K-A-T-E letters in hard-to-reach spots.
 * update() returns the pickups collected this frame.
 */
export function createPickups(scene, park) {
  const ground = (x, z) => park.getGroundHeight(x, z);
  const CAPACITY = 260;
  let coinSpots = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    coinSpots.push([Math.cos(a) * 19, 1.0, Math.sin(a) * 19]);
  }
  for (const t of [-12, -6, 0, 6, 12]) {
    coinSpots.push([t, 2.0, -28], [t, 2.0, 28], [-28, 2.0, t], [28, 2.0, t]); // above the rails
  }
  const qp = park.quarterPipe;
  const face = qp.near + 4;
  for (const t of [-16, -8, 0, 8, 16]) {
    coinSpots.push([t, ground(t, -face) + 1.1, -face], [t, ground(t, face) + 1.1, face]); // quarter-pipe faces
    coinSpots.push([-face, ground(-face, t) + 1.1, t], [face, ground(face, t) + 1.1, t]);
  }
  // a trail along the race lane, so there is always a line to follow
  for (let s = 6; s < TRACK.length; s += 13) {
    const p = trackPoint(s, Math.sin(s * 0.11) * 2.5);
    coinSpots.push([p.x, ground(p.x, p.z) + 1.0, p.z]);
  }
  // over the ledges, pads and pyramids
  for (const [x, z] of [[-40, -42], [40, 42], [42, -40], [-42, 40]]) coinSpots.push([x, 2.2, z]);
  for (const sx of [-4, 0, 4]) coinSpots.push([sx, 2.6, -40], [sx, 2.6, 40]);
  for (const sx of [-40, 40]) coinSpots.push([sx, 3.2, 0], [sx, ground(sx, 5) + 1, 5], [sx, ground(sx, -5) + 1, -5]);
  for (const [kx, kz, dx, dz] of [
    [-20, -18, 0, 1],
    [20, 18, 0, -1],
    [20, -18, -1, 0],
    [-20, 18, 1, 0],
  ]) {
    for (const s of [-2.5, 0, 2.5, 6.5]) {
      const x = kx + dx * s;
      const z = kz + dz * s;
      coinSpots.push([x, ground(x, z) + (s > 5 ? 3.4 : 1.1), z]); // last one hangs in the air off the lip
    }
  }

  const coinGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.1, 14);
  coinGeo.rotateX(Math.PI / 2);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffc933, emissive: 0xf5a800, emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.3 });
  const stadiumCoins = coinSpots;
  const coins = new THREE.InstancedMesh(coinGeo, coinMat, CAPACITY);
  coins.count = coinSpots.length;
  coins.frustumCulled = false;
  scene.add(coins);
  const coinTimer = new Float32Array(CAPACITY); // > 0 means collected, counting down to respawn

  // Candidate letter spots: [x, y, z]
  let hard = [
    [0, 2.8, -28],
    [0, 2.8, 28],
    [-28, 2.8, 0],
    [28, 2.8, 0],
    [-20, 4.3, -10.5],
    [20, 4.3, 10.5],
    [12.5, 4.3, -18],
    [-12.5, 4.3, 18],
    [0, ground(0, -(qp.far - 1.5)) + 1.5, -(qp.far - 1.5)],
    [0, ground(0, qp.far - 1.5) + 1.5, qp.far - 1.5],
    [-(qp.far - 1.5), ground(-(qp.far - 1.5), 0) + 1.5, 0],
    [qp.far - 1.5, ground(qp.far - 1.5, 0) + 1.5, 0],
    [-40, 4.9, 0],
    [40, 4.9, 0],
    [-40, 3.3, -42],
    [40, 3.3, 42],
    [34.5, 4.0, 58],
    [-34.5, 4.0, -58],
    [0, 3.6, 40],
    [12, 3.5, 0],
    [-12, 3.5, 0],
  ];
  const letters = WORD.map((ch) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTexture(ch), transparent: true, depthWrite: false, fog: false }));
    sprite.scale.set(2.6, 2.6, 1);
    scene.add(sprite);
    return { ch, sprite, got: false, spot: hard[0] };
  });

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  let streak = 0;
  let streakTimer = 0;

  function placeLetters() {
    const pool = [...hard].sort(() => Math.random() - 0.5);
    letters.forEach((l, i) => {
      l.got = false;
      l.spot = pool[i];
      l.sprite.visible = true;
    });
  }

  const stadiumHard = hard;
  /** Use another arena's coin and letter spots, or the stadium's own with no argument. */
  function setLayout(layout) {
    coinSpots = layout ? layout.coins.slice(0, CAPACITY) : stadiumCoins;
    hard = layout ? layout.letters : stadiumHard;
    coins.count = coinSpots.length;
    reset();
  }

  function reset() {
    coinTimer.fill(0);
    streak = 0;
    placeLetters();
  }

  function update(dt, elapsed, px, py, pz, active) {
    const events = [];
    streakTimer -= dt;
    if (streakTimer <= 0) streak = 0;
    const body = py + 1.0;
    for (let i = 0; i < coinSpots.length; i++) {
      const [x, y, z] = coinSpots[i];
      if (coinTimer[i] > 0) {
        coinTimer[i] -= dt;
        s.setScalar(0.0001);
      } else {
        s.setScalar(1);
        if (active && Math.abs(px - x) < 1.6 && Math.abs(pz - z) < 1.6 && Math.abs(body - y) < 1.9) {
          coinTimer[i] = 14;
          streak += 1;
          streakTimer = 1.6;
          events.push({ type: 'coin', streak, x, y, z });
          s.setScalar(0.0001);
        }
      }
      q.setFromAxisAngle(yAxis, elapsed * 3 + i);
      m.compose(p.set(x, y + Math.sin(elapsed * 2.4 + i) * 0.12, z), q, s);
      coins.setMatrixAt(i, m);
    }
    coins.instanceMatrix.needsUpdate = true;

    for (const l of letters) {
      if (l.got) continue;
      const [x, y, z] = l.spot;
      l.sprite.position.set(x, y + Math.sin(elapsed * 2 + x) * 0.25, z);
      const pulse = 2.6 + Math.sin(elapsed * 5 + z) * 0.2;
      l.sprite.scale.set(pulse, pulse, 1);
      if (active && Math.abs(px - x) < 1.9 && Math.abs(pz - z) < 1.9 && Math.abs(body - y) < 2.1) {
        l.got = true;
        l.sprite.visible = false;
        const complete = letters.every((o) => o.got);
        events.push({ type: 'letter', ch: l.ch, complete, x, y, z });
        if (complete) placeLetters();
      }
    }
    return events;
  }

  reset();
  return { reset, update, setLayout, letters, word: WORD };
}

/** The AI skaters' scores for the current run, so the player has someone to overtake. */
export function createRivals(names) {
  const base = [4200, 9500, 16000, 27000];
  let rivals = [];
  function reset() {
    rivals = names.map((name, i) => ({
      name,
      target: Math.round((base[i % base.length] * (0.88 + Math.random() * 0.24)) / 50) * 50,
      steps: 12 + i * 4 + Math.floor(Math.random() * 5),
      score: 0,
    }));
  }
  /** t is run progress 0..1. Rivals score in bursts, like someone landing combos. */
  function update(t) {
    for (const r of rivals) {
      const stepped = Math.floor(Math.min(1, t) * r.steps) / r.steps;
      r.score = Math.round((r.target * Math.pow(stepped, 1.15)) / 10) * 10;
    }
    return rivals;
  }
  reset();
  return { reset, update, get list() { return rivals; } };
}
