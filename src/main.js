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
import { createProgression, priceOf, RUN_SECONDS, MEDALS } from './progression.js';
import { createSparks } from './fx.js';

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
const progress = createProgression();
const sparks = createSparks(scene);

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
  displayScore: 0,
  stun: 0,
  shake: 0,
};

// One timed run: score as much as possible before the clock runs out
const run = { active: false, length: RUN_SECONDS, timeLeft: RUN_SECONDS, bestCombo: 0, tricks: 0, bails: 0, lastTick: 0, uses: {} };
if (urlParams.has('run')) run.length = Math.max(5, parseFloat(urlParams.get('run')) || RUN_SECONDS);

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

const pickerCoinsEl = document.getElementById('picker-coins');
const coinValueEl = document.getElementById('coin-value');
const runTimerEl = document.getElementById('run-timer');
const comboBarEl = document.getElementById('combo-bar-fill');
const resultsOverlay = document.getElementById('results-overlay');
const appEl = document.getElementById('app');

function refreshCoins() {
  const coins = progress.save.coins;
  pickerCoinsEl.textContent = coins.toLocaleString();
  coinValueEl.textContent = coins.toLocaleString();
  charGridEl.querySelectorAll('.char-option').forEach((el) => {
    const name = el.dataset.char;
    const locked = !progress.isUnlocked(name);
    el.classList.toggle('locked', locked);
    el.classList.toggle('affordable', locked && coins >= priceOf(name));
    el.title = locked ? `${name} — ${priceOf(name)} coins` : name;
  });
}

// Clicking a locked skater buys it if the coins are there
function chooseCharacter(name, el) {
  if (!progress.isUnlocked(name)) {
    if (progress.buy(name)) {
      audio.unlock();
      audio.coin();
      el.classList.add('just-unlocked');
      setTimeout(() => el.classList.remove('just-unlocked'), 650);
      refreshCoins();
    } else {
      audio.unlock();
      audio.denied();
      el.classList.add('nope');
      setTimeout(() => el.classList.remove('nope'), 260);
      selectedCharNameEl.textContent = `${priceOf(name) - progress.save.coins} more coins`;
      return;
    }
  }
  selectCharacter(name);
  progress.setCharacter(name);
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
  btn.dataset.price = priceOf(name);
  btn.addEventListener('click', () => chooseCharacter(name, btn));
  charGridEl.appendChild(btn);
}

if (progress.isUnlocked(progress.save.character)) selectCharacter(progress.save.character);
refreshCoins();

function openSkaters() {
  // Opening the picker abandons any run in progress
  run.active = false;
  state.started = false;
  resultsOverlay.classList.add('hidden');
  selectedCharNameEl.textContent = state.character;
  refreshCoins();
  startOverlay.classList.remove('hidden');
}

document.getElementById('btn-character').addEventListener('click', (e) => {
  e.currentTarget.blur();
  openSkaters();
});

function formatTime(t) {
  const s = Math.max(0, Math.ceil(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function startRun() {
  audio.unlock();
  startOverlay.classList.add('hidden');
  resultsOverlay.classList.add('hidden');
  resetSkater();
  state.score = 0;
  state.displayScore = 0;
  state.comboScore = 0;
  state.comboMult = 0;
  state.comboTricks = [];
  state.comboTimer = 0;
  state.stun = 0;
  scoreEl.textContent = '0';
  updateComboHud();
  run.active = true;
  run.timeLeft = run.length;
  run.bestCombo = 0;
  run.tricks = 0;
  run.bails = 0;
  run.uses = {};
  run.lastTick = 0;
  runTimerEl.classList.remove('low');
  runTimerEl.textContent = formatTime(run.timeLeft);
  state.started = true;
  showBanner('GO!');
}

function endRun() {
  bankCombo(true);
  run.active = false;
  state.started = false;
  keys.clear();
  const res = progress.finishRun(state.score, run.bestCombo);
  const tier = res.medal ? 3 - MEDALS.indexOf(res.medal) : 0;
  audio.fanfare(tier);
  if (res.coins > 0) setTimeout(() => audio.coin(), 500);

  const medalEl = document.getElementById('res-medal');
  medalEl.dataset.medal = res.medal ? res.medal.id : 'none';
  medalEl.textContent = res.medal ? res.medal.label : 'No medal';
  medalEl.style.animation = 'none';
  void medalEl.offsetWidth;
  medalEl.style.animation = '';
  document.getElementById('res-score').textContent = state.score.toLocaleString();
  document.getElementById('res-flag').textContent = res.newBest ? 'NEW PERSONAL BEST' : '';
  document.getElementById('res-combo').textContent = run.bestCombo.toLocaleString();
  document.getElementById('res-tricks').textContent = run.tricks;
  document.getElementById('res-bails').textContent = run.bails;
  document.getElementById('res-best').textContent = progress.save.best.toLocaleString();
  document.getElementById('res-coins').textContent = res.coins;
  document.getElementById('res-coins-detail').textContent = res.bonus ? `(${res.base} score + ${res.bonus} bonus)` : '';

  const nextEl = document.getElementById('res-next');
  const fillEl = document.getElementById('res-progress-fill');
  fillEl.style.width = '0%';
  if (res.next) {
    const floor = res.medal ? res.medal.score : 0;
    nextEl.textContent = `${(res.next.score - state.score).toLocaleString()} more for ${res.next.label}`;
    requestAnimationFrame(() => {
      fillEl.style.width = `${Math.round(((state.score - floor) / (res.next.score - floor)) * 100)}%`;
    });
  } else {
    nextEl.textContent = 'Gold. Now beat your own best.';
    requestAnimationFrame(() => (fillEl.style.width = '100%'));
  }

  const unlockEl = document.getElementById('res-unlock');
  const nu = progress.nextUnlock();
  if (!nu) {
    unlockEl.textContent = 'Every skater unlocked.';
    unlockEl.classList.remove('ready');
  } else if (progress.save.coins >= nu.price) {
    unlockEl.textContent = `You can afford a new skater: ${nu.name} (${nu.price})`;
    unlockEl.classList.add('ready');
  } else {
    unlockEl.textContent = `${nu.price - progress.save.coins} coins to the next skater`;
    unlockEl.classList.remove('ready');
  }
  refreshCoins();
  resultsOverlay.classList.remove('hidden');
}

document.getElementById('btn-retry').addEventListener('click', (e) => {
  e.currentTarget.blur();
  startRun();
});
document.getElementById('btn-skaters').addEventListener('click', (e) => {
  e.currentTarget.blur();
  openSkaters();
});

let bannerTimeout = null;
function showBanner(text, kind = '') {
  trickBannerEl.textContent = text;
  trickBannerEl.classList.toggle('bail', kind === 'bail');
  trickBannerEl.classList.toggle('big', kind === 'big');
  trickBannerEl.classList.add('visible');
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => trickBannerEl.classList.remove('visible'), 1100);
}

function addTrick(name, basePts) {
  // Repeating the same trick in a run pays less each time, so variety wins
  const uses = run.uses[name] || 0;
  run.uses[name] = uses + 1;
  const pts = Math.max(10, Math.round((basePts * Math.max(0.25, Math.pow(0.88, uses))) / 10) * 10);
  state.comboTricks.push(name);
  state.comboScore += pts;
  state.comboMult += 1;
  state.comboTimer = 2.0;
  run.tricks += 1;
  audio.trick(state.comboMult - 1);
  showBanner(`${name} +${pts}`);
  updateComboHud();
  if (name === 'Ollie') completeQuest('ollie');
  if (name === 'Kickflip' || name === 'Heelflip') completeQuest('flip');
  if (name === '50-50 Grind') completeQuest('grind');
}

// Landing with the board still mid-flip throws the whole combo away
function bail() {
  const lost = state.comboScore * state.comboMult;
  state.comboScore = 0;
  state.comboMult = 0;
  state.comboTricks = [];
  state.comboTimer = 0;
  state.flipRoll = state.flipRollTarget;
  state.flipYaw = state.flipYawTarget;
  state.speed *= 0.2;
  state.stun = 0.7;
  state.shake = 0.7;
  run.bails += 1;
  audio.bail();
  sparks.burst(state.x, state.y, state.z, 26, 0xff5a5a, 6);
  showBanner(lost > 0 ? `BAILED  −${lost.toLocaleString()}` : 'BAILED', 'bail');
  appEl.classList.remove('hit-flash');
  void appEl.offsetWidth;
  appEl.classList.add('hit-flash');
  updateComboHud();
}

function bankCombo(silent = false) {
  if (state.comboMult > 0) {
    const total = state.comboScore * state.comboMult;
    state.score += total;
    run.bestCombo = Math.max(run.bestCombo, total);
    if (state.score >= 1000) completeQuest('score');
    const size = Math.min(1, total / 6000);
    if (!silent) {
      if (state.comboMult > 1) audio.bank(size);
      state.shake = Math.max(state.shake, 0.12 + size * 0.5);
      sparks.burst(state.x, state.y, state.z, Math.round(10 + size * 60), size > 0.5 ? 0xffd166 : 0xb4e855, 5 + size * 6);
      scoreEl.classList.remove('pop');
      void scoreEl.offsetWidth;
      scoreEl.classList.add('pop');
    }
    showBanner(
      `${state.comboTricks.slice(-4).join(' + ')} ×${state.comboMult} (+${total.toLocaleString()})`,
      total >= 3000 ? 'big' : ''
    );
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
  if (!state.started || state.stun > 0) return;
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
  if (!state.started || state.stun > 0) return;
  if (state.onGround && !state.grinding) {
    state.vy = 10.5;
    state.onGround = false;
    audio.pop();
  }
  // A flip queued while another is still spinning stacks on top of it (never cancels it out)
  const pendingRoll = state.flipRollTarget - state.flipRoll;
  const stackDir = Math.abs(pendingRoll) > 0.1 ? Math.sign(pendingRoll) : 0;
  if (kind === 'kickflip') {
    state.flipRollTarget += Math.PI * 2 * (stackDir || 1);
    addTrick('Kickflip', 250);
  } else if (kind === 'heelflip') {
    state.flipRollTarget += Math.PI * 2 * (stackDir || -1);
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
    e.preventDefault();
    startRun();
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
  startRun();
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

  // Run clock
  if (run.active && state.started) {
    run.timeLeft -= dt;
    const label = formatTime(run.timeLeft);
    if (runTimerEl.textContent !== label) runTimerEl.textContent = label;
    const secs = Math.ceil(run.timeLeft);
    if (secs <= 10 && secs > 0 && secs !== run.lastTick) {
      run.lastTick = secs;
      runTimerEl.classList.add('low');
      audio.tick();
    }
    if (run.timeLeft <= 0) endRun();
  }

  state.stun = Math.max(0, state.stun - dt);
  if (state.started && state.stun > 0) {
    state.speed *= Math.pow(0.05, dt);
  } else if (state.started) {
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
        const unfinished =
          Math.abs(state.flipRollTarget - state.flipRoll) > 0.7 || Math.abs(state.flipYawTarget - state.flipYaw) > 0.7;
        audio.land();
        if (unfinished) bail();
        else bankCombo();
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
  // Flips spin at a fixed rate, so stacking too many before landing means a bail
  const flipStep = 15 * dt;
  state.flipRoll += Math.max(-flipStep, Math.min(flipStep, state.flipRollTarget - state.flipRoll));
  state.flipYaw += Math.max(-flipStep, Math.min(flipStep, state.flipYawTarget - state.flipYaw));

  // Score rolls up to its real value; combo bar drains towards the bank
  if (state.displayScore !== state.score) {
    const gap = state.score - state.displayScore;
    state.displayScore = Math.abs(gap) < 1 ? state.score : state.displayScore + gap * Math.min(1, dt * 9);
    scoreEl.textContent = Math.round(state.displayScore).toLocaleString();
  }
  comboBarEl.style.width = `${state.comboMult > 0 ? Math.max(0, Math.min(1, state.comboTimer / 2)) * 100 : 0}%`;
  sparks.update(dt);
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

  if (state.shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * state.shake;
    camera.position.y += (Math.random() - 0.5) * state.shake;
    camera.position.z += (Math.random() - 0.5) * state.shake;
    state.shake *= Math.pow(0.004, dt);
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
