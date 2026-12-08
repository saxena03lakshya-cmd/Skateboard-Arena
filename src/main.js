import './style.css';
import * as THREE from 'three';
import { createSalesGlobe } from './globe.js';
import { createSkatepark } from './park.js';
import { createSkaterMesh, createGhostSkaters } from './skater.js';
import { SkateAudio } from './audio.js';
import { CHARACTERS } from './characters.js';
import { createEnvironment } from './environment.js';
import { createStadiumArena } from './stadium.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const canvas = document.getElementById('scene');
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
} catch {
  renderer = null;
}

const ctx2d = renderer ? null : canvas.getContext('2d');
function resize2d() {
  if (!ctx2d) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
resize2d();

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.3, 1000);
camera.position.set(0, 4.8, 27.5);
camera.lookAt(0, 1.8, 18);

// Lighting
const hemi = new THREE.HemisphereLight(0xbbe1fa, 0x11151c, 0.85);
scene.add(hemi);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
dirLight.position.set(28, 46, 22);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.camera.near = 5;
dirLight.shadow.camera.far = 190;
dirLight.shadow.camera.left = -80;
dirLight.shadow.camera.right = 80;
dirLight.shadow.camera.top = 80;
dirLight.shadow.camera.bottom = -80;
dirLight.shadow.bias = -0.0006;
dirLight.shadow.normalBias = 0.05;

// Soft image-based reflections so steel, wet concrete and seats pick up highlights
if (renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();
}
scene.add(dirLight);

const park = createSkatepark();
scene.add(park.group);

const stadium = createStadiumArena(58);
scene.add(stadium.group);

const globe = createSalesGlobe();
scene.add(globe.group);

const player = createSkaterMesh({ character: 'Baggy' });
scene.add(player.root);

const ghosts = createGhostSkaters(scene);
const audio = new SkateAudio();

// Sky, day/night cycle, weather and the world outside the park
const env = createEnvironment({
  scene,
  renderer,
  hemi,
  dirLight,
  parkHalf: 58,
  floorMaterial: park.floorMaterial,
  onThunder: () => audio.thunder(),
});
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.has('weather')) {
  const wanted = urlParams.get('weather').toLowerCase();
  const match = ['Clear', 'Cloudy', 'Rain', 'Storm', 'Snow', 'Fog'].find((n) => n.toLowerCase() === wanted);
  if (match) env.setWeather(match, 1e9);
}
if (urlParams.has('time')) {
  env.setTime(parseFloat(urlParams.get('time')) || 0);
  env.pauseCycle(true);
}

const image2dCache = new Map();
function get2dSprite(name) {
  if (image2dCache.has(name)) return image2dCache.get(name);
  const img = new Image();
  img.src = `/characters/${encodeURIComponent(name)}.png`;
  image2dCache.set(name, img);
  return img;
}

// Game state
const state = {
  started: false,
  character: 'Baggy',
  x: 0,
  y: 0,
  z: 18,
  vx: 0,
  vy: 0,
  vz: 0,
  heading: Math.PI,
  speed: 0,
  onGround: true,
  grinding: false,
  grindDirX: 0,
  grindDirZ: 0,
  flipRoll: 0,
  flipYaw: 0,
  flipRollTarget: 0,
  flipYawTarget: 0,
  boardPitch: 0,
  score: 0,
  comboScore: 0,
  comboMult: 0,
  comboTricks: [],
  comboTimer: 0,
  camMode: 0,
  tricksPerMin: 4280,
  combosPerMin: 1420,
};

const camModes = ['Follow', 'Wide', 'Orbit', 'Scenic'];
const keys = new Set();

// UI elements
const scoreEl = document.getElementById('score-value');
const comboTricksEl = document.getElementById('combo-tricks');
const comboMultEl = document.getElementById('combo-mult');
const trickBannerEl = document.getElementById('trick-banner');
const camLabelEl = document.getElementById('cam-label');
const soundLabelEl = document.getElementById('sound-label');
const weatherLabelEl = document.getElementById('weather-label');
const timeLabelEl = document.getElementById('time-label');
const salesEl = document.getElementById('metric-sales');
const ordersEl = document.getElementById('metric-orders');
const startOverlay = document.getElementById('start-overlay');
const charGridEl = document.getElementById('char-grid');
const selectedCharNameEl = document.getElementById('selected-char-name');
const charLabelEl = document.getElementById('char-label');
const receiptProgressEl = document.getElementById('receipt-progress');
const completedQuests = new Set();

function completeQuest(id) {
  if (completedQuests.has(id)) return;
  completedQuests.add(id);
  const li = document.querySelector(`#receipt-list li[data-quest="${id}"]`);
  if (li) {
    li.classList.add('done');
    const box = li.querySelector('.q-box');
    if (box) box.textContent = '[✓]';
  }
  receiptProgressEl.textContent = `${completedQuests.size}/4`;
}

function selectCharacter(name) {
  state.character = name;
  player.setCharacter(name);
  selectedCharNameEl.textContent = name;
  charLabelEl.textContent = name;
  get2dSprite(name);
  charGridEl.querySelectorAll('.char-option').forEach((el) => {
    el.classList.toggle('active', el.dataset.char === name);
  });
}

for (const name of CHARACTERS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `char-option${name === state.character ? ' active' : ''}`;
  btn.dataset.char = name;
  btn.title = name;
  btn.setAttribute('aria-label', name);
  const img = document.createElement('img');
  img.src = `/characters/${encodeURIComponent(name)}.png`;
  img.alt = name;
  img.loading = 'lazy';
  btn.appendChild(img);
  btn.addEventListener('click', () => selectCharacter(name));
  charGridEl.appendChild(btn);
}

document.getElementById('btn-character').addEventListener('click', () => {
  startOverlay.classList.remove('hidden');
});

let bannerTimeout = null;
function showBanner(text) {
  trickBannerEl.textContent = text;
  trickBannerEl.classList.add('visible');
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => trickBannerEl.classList.remove('visible'), 1100);
}

function addTrick(name, pts) {
  state.comboTricks.push(name);
  state.comboScore += pts;
  state.comboMult += 1;
  state.comboTimer = 2.0;
  audio.trick();
  showBanner(`${name} +${pts}`);
  updateComboHud();
  if (name === 'Ollie') completeQuest('ollie');
  if (name === 'Kickflip' || name === 'Heelflip') completeQuest('flip');
  if (name === '50-50 Grind') completeQuest('grind');
}

function bankCombo() {
  if (state.comboMult > 0) {
    const total = state.comboScore * state.comboMult;
    state.score += total;
    scoreEl.textContent = state.score.toLocaleString();
    if (state.score >= 1000) completeQuest('score');
    showBanner(`${state.comboTricks.join(' + ')} ×${state.comboMult} (+${total.toLocaleString()})`);
    state.comboScore = 0;
    state.comboMult = 0;
    state.comboTricks = [];
    state.comboTimer = 0;
    updateComboHud();
  }
}

function updateComboHud() {
  if (state.comboMult > 0) {
    comboTricksEl.textContent = state.comboTricks.slice(-3).join(' + ');
    comboMultEl.textContent = `×${state.comboMult}`;
  } else {
    comboTricksEl.textContent = '';
    comboMultEl.textContent = '';
  }
}

function triggerOllie() {
  audio.unlock();
  if (state.onGround || state.grinding) {
    state.vy = state.grinding ? 11.5 : 11.0;
    state.onGround = false;
    state.grinding = false;
    audio.pop();
    addTrick('Ollie', 100);
  }
}

function triggerFlip(kind) {
  audio.unlock();
  if (state.onGround && !state.grinding) {
    state.vy = 10.5;
    state.onGround = false;
    audio.pop();
  }
  if (kind === 'kickflip') {
    state.flipRollTarget += Math.PI * 2;
    addTrick('Kickflip', 250);
  } else if (kind === 'heelflip') {
    state.flipRollTarget -= Math.PI * 2;
    addTrick('Heelflip', 250);
  } else if (kind === 'shuvit') {
    state.flipYawTarget += Math.PI * 2;
    addTrick('Pop Shuvit', 200);
  }
}

function resetSkater() {
  state.x = 0;
  state.y = 0;
  state.z = 18;
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
  state.speed = 0;
  state.heading = Math.PI;
  state.onGround = true;
  state.grinding = false;
  state.flipRoll = 0;
  state.flipYaw = 0;
  state.flipRollTarget = 0;
  state.flipYawTarget = 0;
}

// Input listeners
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (!state.started && (e.code === 'Space' || e.code === 'Enter')) {
    startOverlay.classList.add('hidden');
    state.started = true;
    audio.unlock();
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    triggerOllie();
  } else if (e.code === 'KeyJ' || e.code === 'Digit1') {
    triggerFlip('kickflip');
  } else if (e.code === 'KeyK' || e.code === 'Digit2') {
    triggerFlip('heelflip');
  } else if (e.code === 'KeyL' || e.code === 'Digit3') {
    triggerFlip('shuvit');
  } else if (e.code === 'KeyC') {
    state.camMode = (state.camMode + 1) % camModes.length;
    camLabelEl.textContent = camModes[state.camMode];
  } else if (e.code === 'KeyR') {
    resetSkater();
  } else if (e.code === 'KeyM') {
    soundLabelEl.textContent = audio.toggle() ? 'On' : 'Off';
  } else if (e.code === 'KeyV') {
    weatherLabelEl.textContent = env.cycleWeather();
  } else if (e.code === 'KeyT') {
    timeLabelEl.textContent = env.skipTime();
  }
});

window.addEventListener('keyup', (e) => keys.delete(e.code));

document.getElementById('btn-drop-in').addEventListener('click', (e) => {
  e.currentTarget.blur();
  startOverlay.classList.add('hidden');
  state.started = true;
  audio.unlock();
});

document.getElementById('btn-camera').addEventListener('click', (e) => {
  e.currentTarget.blur();
  state.camMode = (state.camMode + 1) % camModes.length;
  camLabelEl.textContent = camModes[state.camMode];
});

document.getElementById('btn-sound').addEventListener('click', (e) => {
  e.currentTarget.blur();
  audio.unlock();
  soundLabelEl.textContent = audio.toggle() ? 'On' : 'Off';
});

document.getElementById('btn-weather').addEventListener('click', (e) => {
  e.currentTarget.blur();
  audio.unlock();
  weatherLabelEl.textContent = env.cycleWeather();
});

document.getElementById('btn-time').addEventListener('click', (e) => {
  e.currentTarget.blur();
  timeLabelEl.textContent = env.skipTime();
});

document.getElementById('btn-reset').addEventListener('click', (e) => {
  e.currentTarget.blur();
  resetSkater();
});

// Touch controls
document.querySelectorAll('.touch-btn').forEach((btn) => {
  const code = btn.dataset.key;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    keys.add(code);
  });
  btn.addEventListener('pointerup', () => keys.delete(code));
  btn.addEventListener('pointercancel', () => keys.delete(code));
  btn.addEventListener('pointerleave', () => keys.delete(code));
});

document.querySelectorAll('.touch-trick').forEach((btn) => {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const act = btn.dataset.action;
    if (act === 'ollie') triggerOllie();
    else triggerFlip(act);
  });
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (renderer) renderer.setSize(window.innerWidth, window.innerHeight);
  else resize2d();
});

const projVec = new THREE.Vector3();
let lastTime = performance.now();
let metricAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const elapsed = now / 1000;

  // Live arena metrics ticker
  metricAccum += dt;
  if (metricAccum > 0.6) {
    metricAccum = 0;
    state.tricksPerMin = Math.max(3200, state.tricksPerMin + Math.round((Math.random() - 0.48) * 65));
    state.combosPerMin = Math.max(900, state.combosPerMin + Math.round((Math.random() - 0.48) * 28));
    salesEl.textContent = state.tricksPerMin.toLocaleString();
    ordersEl.textContent = state.combosPerMin.toLocaleString();
  }

  globe.update(dt, elapsed);

  // Player controls
  const boost = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1.4 : 1.0;
  const forward = keys.has('KeyW') || keys.has('ArrowUp');
  const backward = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');

  if (state.started) {
    const turnSpeed = state.onGround ? 2.6 : 3.4;
    if (left) state.heading += turnSpeed * dt;
    if (right) state.heading -= turnSpeed * dt;

    const maxSpeed = 24 * boost;
    if (forward) state.speed = Math.min(maxSpeed, state.speed + 28 * dt);
    else if (backward) state.speed = Math.max(-10, state.speed - 24 * dt);
    else state.speed *= Math.pow(0.28, dt);
  }

  if (state.grinding) {
    state.x += state.grindDirX * Math.max(14, Math.abs(state.speed)) * dt;
    state.z += state.grindDirZ * Math.max(14, Math.abs(state.speed)) * dt;
    audio.grindTick(elapsed);
    state.comboTimer = 1.8;
    const check = park.findNearbyRail(state.x, state.y, state.z);
    if (!check) {
      state.grinding = false;
      state.onGround = false;
      state.vy = 2.0;
    }
  } else {
    state.vx = Math.sin(state.heading) * state.speed;
    state.vz = Math.cos(state.heading) * state.speed;
    state.x += state.vx * dt;
    state.z += state.vz * dt;

    const resolved = park.resolveCollisions(state.x, state.y, state.z);
    state.x = resolved.x;
    state.z = resolved.z;

    // Gravity & ramp height
    const prevGround = park.getGroundHeight(state.x - state.vx * dt, state.z - state.vz * dt);
    const groundY = park.getGroundHeight(state.x, state.z);

    if (!state.onGround) {
      state.vy -= 28 * dt;
      state.y += state.vy * dt;

      // Check rail grind on descent
      if (state.vy < 1.5) {
        const hit = park.findNearbyRail(state.x, state.y, state.z);
        if (hit) {
          state.grinding = true;
          state.y = hit.rail.y;
          state.vy = 0;
          const dot = state.vx * hit.dirX + state.vz * hit.dirZ;
          const sign = dot >= 0 ? 1 : -1;
          state.grindDirX = hit.dirX * sign;
          state.grindDirZ = hit.dirZ * sign;
          addTrick('50-50 Grind', 350);
        }
      }

      if (state.y <= groundY) {
        state.y = groundY;
        state.vy = 0;
        state.onGround = true;
        audio.land();
        bankCombo();
      }
    } else {
      // Riding smoothly on ramps; launch if cresting a ramp fast
      if (groundY < prevGround - 0.35 && Math.abs(state.speed) > 12) {
        state.onGround = false;
        state.vy = 8.5;
        addTrick('Ramp Air', 180);
      } else {
        state.y = groundY;
      }
    }
  }

  // Keep outside central globe pedestal
  const distCenter = Math.hypot(state.x, state.z);
  if (distCenter < globe.collisionRadius) {
    const nx = state.x / (distCenter || 1);
    const nz = state.z / (distCenter || 1);
    state.x = nx * globe.collisionRadius;
    state.z = nz * globe.collisionRadius;
  }

  // Keep inside park walls
  state.x = Math.max(-park.parkHalf, Math.min(park.parkHalf, state.x));
  state.z = Math.max(-park.parkHalf, Math.min(park.parkHalf, state.z));

  // Combo decay
  if (state.comboMult > 0 && state.onGround && !state.grinding) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) bankCombo();
  }

  // Smooth deck flip & ramp slope alignment
  state.flipRoll += (state.flipRollTarget - state.flipRoll) * Math.min(1, dt * 12);
  state.flipYaw += (state.flipYawTarget - state.flipYaw) * Math.min(1, dt * 12);
  let targetPitch = 0;
  let rampClearance = 0;
  if (state.onGround && !state.grinding) {
    const fwdX = Math.sin(state.heading);
    const fwdZ = Math.cos(state.heading);
    const hAhead = park.getGroundHeight(state.x + fwdX * 0.65, state.z + fwdZ * 0.65);
    const hBehind = park.getGroundHeight(state.x - fwdX * 0.65, state.z - fwdZ * 0.65);
    targetPitch = Math.atan2(hAhead - hBehind, 1.3);
    rampClearance = Math.max(0, (hAhead + hBehind) * 0.5 - state.y) + Math.abs(targetPitch) * 0.14;
  }
  state.boardPitch += (targetPitch - state.boardPitch) * Math.min(1, dt * 16);

  player.root.position.set(state.x, state.y + rampClearance, state.z);
  player.root.rotation.y = state.heading;
  player.boardPivot.rotation.x = -state.boardPitch;
  player.boardPivot.rotation.z = state.flipRoll;
  player.boardPivot.rotation.y = state.flipYaw;
  player.bodyGroup.rotation.x = -state.boardPitch * 0.35;
  player.bodyGroup.rotation.z = (left ? 0.14 : right ? -0.14 : 0);

  // Update AI ghost skaters & their floating tags
  for (const g of ghosts) {
    const angle = elapsed * g.speed + g.phase;
    const gx = Math.cos(angle) * g.radius;
    const gz = Math.sin(angle) * g.radius;
    const gy = Math.abs(Math.sin(elapsed * 2.1 + g.phase)) > 0.92 ? 1.1 : 0;
    g.mesh.root.position.set(gx, gy, gz);
    g.mesh.root.rotation.y = -angle + (g.speed > 0 ? 0 : Math.PI);

    if (renderer) {
      projVec.set(gx, gy + 2.4, gz).project(camera);
      if (projVec.z < 1) {
        g.tag.style.display = 'block';
        g.tag.style.left = `${(projVec.x * 0.5 + 0.5) * window.innerWidth}px`;
        g.tag.style.top = `${(-projVec.y * 0.5 + 0.5) * window.innerHeight}px`;
      } else {
        g.tag.style.display = 'none';
      }
    } else if (ctx2d) {
      const scale2d = Math.min(canvas.width, canvas.height) / 130;
      const sx = canvas.width / 2 + gx * scale2d;
      const sy = canvas.height / 2 + gz * scale2d - Math.max(26, 4.4 * scale2d) * 0.65;
      g.tag.style.display = 'block';
      g.tag.style.left = `${sx}px`;
      g.tag.style.top = `${sy}px`;
    }
  }

  // Camera modes
  if (state.camMode === 0) {
    // Follow
    const camDist = 9.5;
    const desiredX = state.x - Math.sin(state.heading) * camDist;
    const desiredZ = state.z - Math.cos(state.heading) * camDist;
    // keep the chase camera on the park side of the hoardings and grandstands
    const camLimit = 56.6;
    camera.position.lerp(
      new THREE.Vector3(
        Math.max(-camLimit, Math.min(camLimit, desiredX)),
        state.y + 4.8,
        Math.max(-camLimit, Math.min(camLimit, desiredZ))
      ),
      Math.min(1, dt * 6)
    );
    camera.lookAt(state.x, state.y + 1.8, state.z);
  } else if (state.camMode === 1) {
    // Wide Park
    camera.position.lerp(new THREE.Vector3(state.x * 0.45, 22, state.z * 0.45 + 32), Math.min(1, dt * 4));
    camera.lookAt(0, 3, 0);
  } else if (state.camMode === 2) {
    // Globe Orbit
    const oa = elapsed * 0.25;
    camera.position.lerp(new THREE.Vector3(Math.cos(oa) * 28, 13, Math.sin(oa) * 28), Math.min(1, dt * 4));
    camera.lookAt(0, 5.5, 0);
  } else {
    // Scenic: slow drone sweep over the stadium, river and bridges
    const sa = 1.1 + Math.sin(elapsed * 0.07) * 1.25;
    camera.position.lerp(new THREE.Vector3(Math.cos(sa) * 150, 64, Math.sin(sa) * 150), Math.min(1, dt * 2));
    camera.lookAt(0, 4, -45);
  }

  env.update(dt, elapsed, camera);
  stadium.update(elapsed, env.wind, env.lightsOn);
  audio.setRain(env.rainLevel);
  if (weatherLabelEl.textContent !== env.weather) weatherLabelEl.textContent = env.weather;
  const tl = env.timeLabel();
  if (timeLabelEl.textContent !== tl) timeLabelEl.textContent = tl;

  if (renderer) {
    renderer.render(scene, camera);
  } else if (ctx2d) {
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.fillStyle = '#0a0a0a';
    ctx2d.fillRect(0, 0, w, h);

    // Subtle plaza grid + central globe + skater top-down fallback
    const cx = w / 2;
    const cy = h / 2;
    const scale = Math.min(w, h) / 130;

    ctx2d.strokeStyle = 'rgba(149,191,71,0.12)';
    ctx2d.lineWidth = 1;
    for (let g = -50; g <= 50; g += 10) {
      ctx2d.beginPath();
      ctx2d.moveTo(cx + g * scale, cy - 55 * scale);
      ctx2d.lineTo(cx + g * scale, cy + 55 * scale);
      ctx2d.stroke();
      ctx2d.beginPath();
      ctx2d.moveTo(cx - 55 * scale, cy + g * scale);
      ctx2d.lineTo(cx + 55 * scale, cy + g * scale);
      ctx2d.stroke();
    }

    // Stadium perimeter & quarter-pipes (2D fallback)
    ctx2d.strokeStyle = 'rgba(149,191,71,0.35)';
    ctx2d.lineWidth = 4;
    ctx2d.strokeRect(cx - 56 * scale, cy - 56 * scale, 112 * scale, 112 * scale);

    ctx2d.fillStyle = 'rgba(35,42,52,0.85)';
    ctx2d.fillRect(cx - 17 * scale, cy - 53 * scale, 34 * scale, 10 * scale);
    ctx2d.fillRect(cx - 17 * scale, cy + 43 * scale, 34 * scale, 10 * scale);
    ctx2d.fillRect(cx - 53 * scale, cy - 17 * scale, 10 * scale, 34 * scale);
    ctx2d.fillRect(cx + 43 * scale, cy - 17 * scale, 10 * scale, 34 * scale);

    // Checkered speed-track ring (2D fallback)
    ctx2d.strokeStyle = 'rgba(226,232,240,0.22)';
    ctx2d.lineWidth = 7 * scale;
    ctx2d.setLineDash([4 * scale, 4 * scale]);
    ctx2d.beginPath();
    ctx2d.arc(cx, cy, 19 * scale, 0, Math.PI * 2);
    ctx2d.stroke();
    ctx2d.setLineDash([]);

    // Rails
    ctx2d.strokeStyle = '#38bdf8';
    ctx2d.lineWidth = 3;
    for (const [x1, z1, x2, z2] of [[-14, -28, 14, -28], [-14, 28, 14, 28], [-28, -14, -28, 14], [28, -14, 28, 14]]) {
      ctx2d.beginPath();
      ctx2d.moveTo(cx + x1 * scale, cy + z1 * scale);
      ctx2d.lineTo(cx + x2 * scale, cy + z2 * scale);
      ctx2d.stroke();
    }

    // Central orbital globe
    const gr = 7.5 * scale;
    const grad = ctx2d.createRadialGradient(cx, cy, gr * 0.2, cx, cy, gr * 1.4);
    grad.addColorStop(0, 'rgba(180,232,85,0.45)');
    grad.addColorStop(1, 'rgba(10,10,10,0)');
    ctx2d.fillStyle = grad;
    ctx2d.beginPath();
    ctx2d.arc(cx, cy, gr * 1.4, 0, Math.PI * 2);
    ctx2d.fill();

    ctx2d.strokeStyle = '#95bf47';
    ctx2d.lineWidth = 2;
    ctx2d.beginPath();
    ctx2d.arc(cx, cy, gr, 0, Math.PI * 2);
    ctx2d.stroke();

    // Ghost pixel skaters (2D fallback)
    ctx2d.imageSmoothingEnabled = false;
    for (const g of ghosts) {
      const angle = elapsed * g.speed + g.phase;
      const gx = cx + Math.cos(angle) * g.radius * scale;
      const gz = cy + Math.sin(angle) * g.radius * scale;
      const img = get2dSprite(g.character);
      const sz = Math.max(26, 4.4 * scale);
      if (img.complete && img.naturalWidth > 0) {
        ctx2d.drawImage(img, gx - sz / 2, gz - sz / 2, sz, sz);
      }
    }

    // Player pixel skater (2D fallback)
    const px = cx + state.x * scale;
    const py = cy + state.z * scale - state.y * scale * 0.8;
    const pImg = get2dSprite(state.character);
    const psz = Math.max(32, 5.2 * scale);
    if (pImg.complete && pImg.naturalWidth > 0) {
      ctx2d.drawImage(pImg, px - psz / 2, py - psz / 2, psz, psz);
    } else {
      ctx2d.fillStyle = '#b4e855';
      ctx2d.beginPath();
      ctx2d.arc(px, py, Math.max(5, 1.3 * scale), 0, Math.PI * 2);
      ctx2d.fill();
    }
  }
}

requestAnimationFrame(animate);
