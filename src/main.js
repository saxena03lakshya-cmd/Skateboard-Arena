import './style.css';
import * as THREE from 'three';
import { createSalesGlobe } from './globe.js';
import { createSkatepark } from './park.js';
import { createSkaterMesh, createGhostSkaters, updateSkaters } from './skater.js';
import { SkateAudio } from './audio.js';
import { CHARACTERS, DEFAULT_CHARACTER, characterThumb, displayName, isCharacter, applyThumb } from './characters.js';
import { createEnvironment } from './environment.js';
import { createStadiumArena } from './stadium.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createProgression, priceOf, RUN_SECONDS, MEDALS } from './progression.js';
import { createSparks } from './fx.js';
import { createPickups, createRivals } from './arcade.js';
import { createRace, DIFFICULTY, TRACKS, trackPoint, pushOutCircles } from './race.js';
import { createMultiplayer } from './multiplayer.js';
import { createArena } from './arenas.js';

const PARK_HALF = 80; // half-width of the skateable plaza
const WORLD_SCALE = PARK_HALF / 58;

import { view, measure } from './viewport.js';

measure(document.getElementById('app'));
const ASSETS = import.meta.env.BASE_URL;
const canvas = document.getElementById('scene');
let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, view.touch ? 1.5 : 2));
  renderer.setSize(view.w, view.h);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = view.touch ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
} catch {
  renderer = null;
}

const ctx2d = renderer ? null : canvas.getContext('2d');
function resize2d() {
  if (!ctx2d) return;
  canvas.width = view.w;
  canvas.height = view.h;
}
resize2d();

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(58, view.w / view.h, 0.3, 1000);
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
dirLight.shadow.mapSize.set(view.touch ? 2048 : 4096, view.touch ? 2048 : 4096);
dirLight.shadow.camera.far = 190 * WORLD_SCALE;
dirLight.shadow.camera.left = -80 * WORLD_SCALE;
dirLight.shadow.camera.right = 80 * WORLD_SCALE;
dirLight.shadow.camera.top = 80 * WORLD_SCALE;
dirLight.shadow.camera.bottom = -80 * WORLD_SCALE;
dirLight.shadow.bias = -0.0006;

/*
 * Adaptive quality. The game was tuned on a fast Mac; slower laptops and phones need less.
 * Start from a guess based on the device, then step down while frames are slow, and remember
 * the level that works for this device.
 */
const QUALITY = [
  { ratio: 2, shadow: 4096, shadows: true },
  { ratio: 1.5, shadow: 2048, shadows: true },
  { ratio: 1.15, shadow: 1024, shadows: true },
  { ratio: 0.9, shadow: 1024, shadows: false },
  { ratio: 0.7, shadow: 512, shadows: false },
];
const QUALITY_KEY = 'pixelplaza.quality.v1';
const quality = { level: 0, applied: -1, frames: 0, time: 0, settle: 4, good: 0 };
try {
  const saved = Number(localStorage.getItem(QUALITY_KEY));
  if (Number.isInteger(saved) && saved >= 0 && saved < QUALITY.length && localStorage.getItem(QUALITY_KEY) !== null) quality.level = saved;
  else quality.level = view.touch ? 2 : (navigator.hardwareConcurrency || 4) <= 4 ? 2 : 1;
} catch {
  quality.level = view.touch ? 2 : 1;
}
function applyQuality() {
  if (!renderer || quality.applied === quality.level) return;
  const q = QUALITY[quality.level];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
  renderer.setSize(view.w, view.h);
  renderer.shadowMap.enabled = q.shadows;
  if (dirLight.shadow.mapSize.x !== q.shadow) {
    dirLight.shadow.mapSize.set(q.shadow, q.shadow);
    if (dirLight.shadow.map) {
      dirLight.shadow.map.dispose();
      dirLight.shadow.map = null;
    }
  }
  quality.applied = quality.level;
  try {
    localStorage.setItem(QUALITY_KEY, String(quality.level));
  } catch {
    /* private mode */
  }
}
applyQuality();

/** Called every frame with the real (uncapped) frame time. */
function tuneQuality(rawDt) {
  if (!renderer || document.hidden || rawDt > 3) return; // ignore tab switches
  quality.frames++;
  quality.time += Math.min(rawDt, 1);
  if (quality.time < 2) return;
  const fps = quality.frames / quality.time;
  quality.frames = 0;
  quality.time = 0;
  if (quality.settle > 0 && fps >= 20) {
    quality.settle--; // first seconds include model and texture loading (unless it is hopeless anyway)
    return;
  }
  if (fps < 42 && quality.level < QUALITY.length - 1) {
    quality.level = Math.min(QUALITY.length - 1, quality.level + (fps < 22 ? 2 : 1));
    quality.dropped = true;
    quality.good = 0;
    applyQuality();
    quality.settle = 1;
  } else if (fps > 58) {
    // only climb back after a long smooth stretch, so it never flickers between levels
    if (++quality.good >= 8 && quality.level > 0 && !quality.dropped) {
      quality.level--;
      quality.good = 0;
      applyQuality();
      quality.settle = 1;
    }
  } else {
    quality.good = 0;
  }
}
dirLight.shadow.normalBias = 0.05;

// Soft image-based reflections so steel, wet concrete and seats pick up highlights
if (renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();
}
scene.add(dirLight);

const park = createSkatepark(PARK_HALF);
scene.add(park.group);

const stadium = createStadiumArena(PARK_HALF);
scene.add(stadium.group);

const globe = createSalesGlobe();
scene.add(globe.group);

// start downloading the skater this player actually uses, not the default
const startCharacter = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem('pixelplaza.save.v1'));
    return saved && isCharacter(saved.character) ? saved.character : DEFAULT_CHARACTER;
  } catch {
    return DEFAULT_CHARACTER;
  }
})();
const player = createSkaterMesh({ character: startCharacter });
scene.add(player.root);

// Downloads are ordered: your own skater first, then the map's scenery and the roaming skaters.
// (A phone opening ~70 files at once left the player's character stuck in the queue.)
const playerReady = Promise.race([player.ready || Promise.resolve(), new Promise((r) => setTimeout(r, 6000))]);
const ghosts = createGhostSkaters(scene, playerReady);
const audio = new SkateAudio();
const progress = createProgression();
const sparks = createSparks(scene);
const pickups = createPickups(scene, park);
const rivals = createRivals(ghosts.map((g) => g.name));
// Plaza props from the outer world that stand inside the stadium's skateable area
const STADIUM_SOLIDS = [
  ...[[-51, -51], [51, -51]].map(([x, z]) => ({ x: x * WORLD_SCALE, z: z * WORLD_SCALE, r: 2.5 * WORLD_SCALE, h: 9 })), // palm planters
  ...[[-55, -24], [55, -24], [-26, 56], [26, 56]].map(([x, z]) => ({ x: x * WORLD_SCALE, z: z * WORLD_SCALE, r: 0.3, h: 12 })), // banner poles
];

const game = { gravity: 1, hitCooldown: 0, checkImpact: false, predX: 0, predZ: 0, themedArena: false, shownTrack: 'stadium', mode: 'tricks', difficulty: 'medium', track: 'space', laps: 3, padBoost: 0, lastRaceRows: '', offLane: false, themed: false };
// Ice and desert are their own arenas: different obstacles, centrepiece and surroundings
const arenas = {
  space: createArena('space', PARK_HALF),
  nature: createArena('nature', PARK_HALF),
  ice: createArena('ice', PARK_HALF),
  desert: createArena('desert', PARK_HALF),
};
for (const a of Object.values(arenas)) scene.add(a.group);
const race = createRace({ scene, park, createSkaterMesh, labelsLayer: document.getElementById('labels-layer'), arenas });

/** Switch the whole arena: obstacles, lane, pickups, and whether the stadium and globe are there. */
function showTrack(id) {
  const trk = race.showTrack(id);
  const themed = trk.id !== 'stadium';
  if (themed !== game.themedArena || trk.id !== game.shownTrack) {
    game.themedArena = themed;
    game.shownTrack = trk.id;
    stadium.group.visible = !themed;
    globe.group.visible = !themed;
    env.setPlazaProps(!themed);
    env.setWorldMode(themed ? arenas[trk.id].world : 'city');
    game.gravity = themed ? arenas[trk.id].gravity : 1;
    pickups.setLayout(themed ? arenas[trk.id].layout : null);
    if (themed) playerReady.then(() => arenas[trk.id].activate());
  }
  return trk;
}

// Sky, day/night cycle, weather and the world outside the park
const env = createEnvironment({
  scene,
  renderer,
  hemi,
  dirLight,
  parkHalf: 58,
  worldScale: WORLD_SCALE,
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
  img.src = characterThumb(name);
  image2dCache.set(name, img);
  return img;
}

// Game state
const state = {
  started: false,
  character: DEFAULT_CHARACTER,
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
  moveHeading: Math.PI,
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
  charging: false,
  charge: 0,
};

// One timed run: score as much as possible before the clock runs out
const run = { active: false, length: RUN_SECONDS, timeLeft: RUN_SECONDS, bestCombo: 0, tricks: 0, bails: 0, lastTick: 0, uses: {}, hype: 0, fire: 0, picked: 0, words: 0, rank: 5, elapsed: 0 };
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
const fireBarEl = document.getElementById('fire-bar-fill');
const fireLabelEl = document.getElementById('fire-label');
const letterEls = [...document.querySelectorAll('#letters-row span')];
const rankListEl = document.getElementById('rank-list');
let rankSignature = '';

function renderStandings() {
  const rows = [...rivals.list.map((r) => ({ name: r.name, score: r.score })), { name: 'YOU', score: state.score, me: true }];
  rows.sort((a, b) => b.score - a.score || (a.me ? 1 : b.me ? -1 : 0));
  const rank = rows.findIndex((r) => r.me) + 1;
  const sig = rows.map((r) => `${r.name}:${r.score}`).join('|');
  if (sig !== rankSignature) {
    rankSignature = sig;
    rankListEl.innerHTML = rows
      .map((r, i) => `<li class="${r.me ? 'me' : ''}"><span>${i + 1}. ${r.name}</span><span>${r.score.toLocaleString()}</span></li>`)
      .join('');
  }
  if (run.active && rank < run.rank) {
    const passed = rows[rank];
    audio.overtake();
    showBanner(rank === 1 ? `1ST PLACE!` : `Passed ${passed.name} · ${rank}${['', 'st', 'nd', 'rd', 'th'][rank]}`, rank === 1 ? 'big' : '');
  }
  run.rank = rank;
}

function refreshCoins() {
  const coins = progress.save.coins;
  pickerCoinsEl.textContent = coins.toLocaleString();
  coinValueEl.textContent = coins.toLocaleString();
  charGridEl.querySelectorAll('.char-option').forEach((el) => {
    const name = el.dataset.char;
    const locked = !progress.isUnlocked(name);
    el.classList.toggle('locked', locked);
    el.classList.toggle('affordable', locked && coins >= priceOf(name));
    el.title = locked ? `${displayName(name)} — ${priceOf(name)} coins` : displayName(name);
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
  selectedCharNameEl.textContent = displayName(name);
  charLabelEl.textContent = displayName(name);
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
  btn.title = displayName(name);
  btn.setAttribute('aria-label', displayName(name));
  const img = document.createElement('span');
  img.className = 'char-thumb';
  applyThumb(img, name);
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
  run.fire = 0;
  race.stop();
  restoreWorld();
  game.offLane = false;
  raceHudEl.classList.add('hidden');
  appEl.classList.remove('racing');
  state.started = false;
  state.charging = false;
  appEl.classList.remove('on-fire');
  audio.stopMusic();
  resultsOverlay.classList.add('hidden');
  selectedCharNameEl.textContent = displayName(state.character);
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

const raceHudEl = document.getElementById('race-hud');
const racePosEl = document.getElementById('race-pos');
const raceLapEl = document.getElementById('race-lap');
const raceTimeEl = document.getElementById('race-time');
const raceCountEl = document.getElementById('race-count');
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th'];

function formatRaceTime(t) {
  if (t == null) return '—';
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
}

const modeIntroEl = document.getElementById('mode-intro');
const trickIntro = modeIntroEl.textContent;
const raceIntro =
  'Three laps of the plaza circuit against three NPC skaters. Hold Shift to push, hit the cyan boost pads, take the lane jumps and grab coins on the way. Finishing higher, on a harder difficulty, pays more.';

function setMode(mode) {
  game.mode = mode;
  const trk = TRACKS[game.track];
  const trickNote = trk.id === 'ice' ? ' Ice Ring: no grip, so set up your lines early.' : trk.id === 'desert' ? ' Desert Dunes: sand and midday heat.' : '';
  modeIntroEl.textContent = mode === 'race' ? `${raceIntro} ${trk.label}: ${trk.blurb}` : trickIntro + trickNote;
  document.getElementById('track-row').classList.remove('hidden');
  document.querySelectorAll('#track-row .track-btn').forEach((b) => b.classList.toggle('active', b.dataset.track === game.track));
  showTrack(game.track);
  document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  document.getElementById('diff-row').classList.toggle('hidden', mode !== 'race');
  document.getElementById('btn-drop-in').textContent =
    mode === 'race' ? `Start Race · ${trk.label} · ${DIFFICULTY[game.difficulty].label}` : trk.id === 'stadium' ? 'Drop In' : `Drop In · ${trk.label}`;
}

document.querySelectorAll('.mode-btn').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('#track-row .track-btn').forEach((b) =>
  b.addEventListener('click', () => {
    game.track = b.dataset.track;
    setMode(game.mode);
  })
);

// Themed circuits bring their own weather; hand the sky back when the race is over
function applyTrackWorld() {
  const w = race.track.weather;
  game.themed = !!w;
  if (w) {
    env.setWeather(w.name, 1e9);
    env.setTime(w.time);
    env.pauseCycle(true);
  }
}
function restoreWorld() {
  if (!game.themed) return;
  game.themed = false;
  env.pauseCycle(false);
  env.setWeather('Clear', 60);
}

document.querySelectorAll('#diff-row .diff-btn').forEach((b) =>
  b.addEventListener('click', () => {
    game.difficulty = b.dataset.diff;
    document.querySelectorAll('#diff-row .diff-btn').forEach((o) => o.classList.toggle('active', o === b));
    setMode('race');
  })
);

// Deep links for testing: ?mode=race&diff=hard&laps=1
if (urlParams.has('laps')) game.laps = Math.max(1, parseInt(urlParams.get('laps'), 10) || 3);
if (DIFFICULTY[urlParams.get('diff')]) {
  game.difficulty = urlParams.get('diff');
  document.querySelectorAll('#diff-row .diff-btn').forEach((o) => o.classList.toggle('active', o.dataset.diff === game.difficulty));
}
if (TRACKS[urlParams.get('track')]) game.track = urlParams.get('track');
setMode(urlParams.get('mode') === 'race' ? 'race' : 'tricks');
if (urlParams.has('debug')) window.__game = { state, race, park, trackPoint };

// Hide / show the score, standings and info panels (H, or the on-screen button)
const hudBtn = document.getElementById('btn-hud');
function setHudHidden(hidden) {
  appEl.classList.toggle('hud-hidden', hidden);
  hudBtn.textContent = hidden ? 'Show HUD' : 'Hide HUD';
  try {
    localStorage.setItem('pixelplaza.hudHidden', hidden ? '1' : '0');
  } catch {
    /* not saved in private mode */
  }
}
hudBtn.addEventListener('click', (e) => {
  e.currentTarget.blur();
  setHudHidden(!appEl.classList.contains('hud-hidden'));
});
try {
  setHudHidden(localStorage.getItem('pixelplaza.hudHidden') === '1');
} catch {
  setHudHidden(false);
}

// Show which build this is, and reload once if the server has a newer one than the copy the
// browser kept (phones hold on to old versions of the page).
document.getElementById('build-tag').textContent = `build ${__BUILD__}`;
if (import.meta.env.PROD) {
  fetch(`${ASSETS}version.json?${Date.now()}`, { cache: 'no-store' })
    .then((r) => r.json())
    .then((v) => {
      if (!v.build || v.build === __BUILD__) return;
      const u = new URL(location.href);
      if (u.searchParams.get('v') === v.build) return; // already tried once; don't loop
      u.searchParams.set('v', v.build);
      location.replace(u);
    })
    .catch(() => {});
}

/** Drop the skater back on the racing line where they had got to, pointing the right way. */
function backOnTrack() {
  const p = race.respawnPoint();
  state.x = p.x;
  state.z = p.z;
  state.y = park.getGroundHeight(p.x, p.z);
  state.vy = 0;
  state.onGround = true;
  state.grinding = false;
  state.heading = p.heading;
  state.moveHeading = p.heading;
  state.speed = Math.max(Math.abs(state.speed), 12);
  state.flipRoll = state.flipRollTarget;
  state.flipYaw = state.flipYawTarget;
  state.stun = 0;
  game.lostTime = 0;
  game.stuckTime = 0;
  camera.position.set(p.x - Math.sin(p.heading) * 9.5, state.y + 4.8, p.z - Math.cos(p.heading) * 9.5);
  sparks.burst(p.x, state.y, p.z, 16, 0x8fd3ff, 4);
  showBanner('BACK ON TRACK');
}

function flashCount(text) {
  raceCountEl.textContent = text;
  raceCountEl.classList.remove('show');
  void raceCountEl.offsetWidth;
  raceCountEl.classList.add('show');
}

/** Fills and opens the shared results card. */
function showResults(cfg) {
  document.getElementById('res-title').textContent = cfg.title;
  const medalEl = document.getElementById('res-medal');
  medalEl.dataset.medal = cfg.medal || 'none';
  medalEl.textContent = cfg.medalLabel;
  medalEl.style.animation = 'none';
  void medalEl.offsetWidth;
  medalEl.style.animation = '';
  document.getElementById('res-score').textContent = cfg.headline;
  document.getElementById('res-flag').textContent = cfg.flag || '';
  document.getElementById('res-grid').innerHTML = cfg.cells.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  document.getElementById('res-coins').textContent = cfg.coins;
  document.getElementById('res-coins-detail').textContent = cfg.coinsDetail || '';
  document.getElementById('res-next').textContent = cfg.next || '';
  const fillEl = document.getElementById('res-progress-fill');
  fillEl.style.width = '0%';
  requestAnimationFrame(() => (fillEl.style.width = `${Math.round((cfg.progress ?? 0) * 100)}%`));

  const unlockEl = document.getElementById('res-unlock');
  const nu = progress.nextUnlock();
  if (!nu) {
    unlockEl.textContent = 'Every skater unlocked.';
    unlockEl.classList.remove('ready');
  } else if (progress.save.coins >= nu.price) {
    unlockEl.textContent = `You can afford a new skater: ${displayName(nu.name)} (${nu.price})`;
    unlockEl.classList.add('ready');
  } else {
    unlockEl.textContent = `${nu.price - progress.save.coins} coins to the next skater`;
    unlockEl.classList.remove('ready');
  }
  document.getElementById('btn-retry').textContent = game.mode === 'race' ? 'Race Again (Enter)' : 'Run It Back (Enter)';
  refreshCoins();
  resultsOverlay.classList.remove('hidden');
}

function startGame() {
  if (mp.inRoom) mp.showLobby();
  else if (game.mode === 'race') startRace();
  else startRun();
}

// Multiplayer: the lobby decides track and laps, then every player starts the same race
const mp = createMultiplayer({
  scene,
  createSkaterMesh,
  labelsLayer: document.getElementById('labels-layer'),
  getCharacter: () => state.character,
  onStart: ({ track, laps, slot }) => {
    game.track = track;
    setMode('race');
    startRace({ multi: true, slot, laps });
  },
  onLeave: () => {
    if (race.active && race.multi) openSkaters();
  },
});
document.getElementById('btn-multiplayer').addEventListener('click', (e) => {
  e.currentTarget.blur();
  startOverlay.classList.add('hidden');
  mp.open();
});
document.getElementById('mp-close').addEventListener('click', () => {
  if (!state.started) startOverlay.classList.remove('hidden');
});
document.getElementById('mp-leave').addEventListener('click', () => startOverlay.classList.remove('hidden'));
if (mp.invited) {
  startOverlay.classList.add('hidden');
  mp.open();
}

function startRace(opts = {}) {
  audio.unlock();
  mp.hide();
  startOverlay.classList.add('hidden');
  resultsOverlay.classList.add('hidden');
  run.active = false;
  run.fire = 0;
  run.hype = 0;
  run.picked = 0;
  appEl.classList.remove('on-fire');
  appEl.classList.add('racing');
  resetSkater();
  showTrack(game.track);
  applyTrackWorld();
  const pose = race.begin(game.difficulty, opts.laps || game.laps, opts);
  state.x = pose.x;
  state.z = pose.z;
  state.heading = pose.heading;
  state.moveHeading = pose.heading;
  game.offLane = false;
  state.score = 0;
  state.displayScore = 0;
  state.comboScore = 0;
  state.comboMult = 0;
  state.comboTricks = [];
  state.charging = false;
  game.padBoost = 0;
  game.lastRaceRows = '';
  scoreEl.textContent = '0';
  updateComboHud();
  pickups.reset();
  raceHudEl.classList.remove('hidden');
  runTimerEl.classList.remove('low');
  state.camMode = 0;
  camLabelEl.textContent = camModes[0];
  state.started = true;
  audio.startMusic();
  audio.setMusicLevel(1);
}

function endRace(info) {
  const multi = race.multi;
  const field = info.rows.length;
  const place = info.dnf ? field : info.place;
  const cfg = DIFFICULTY[race.difficulty];
  const prize = multi ? [100, 60, 40, 25, 15, 15, 15][place - 1] : cfg.prize[place - 1];
  if (multi) mp.setLocal({ x: state.x, y: state.y, z: state.z, h: state.heading, total: race.total, fin: info.finishTime });
  const coins = prize + run.picked;
  const trk = race.track;
  const bestKey = trk.id === 'stadium' ? race.difficulty : `${trk.id}:${race.difficulty}`;
  const res = progress.finishRace(race.difficulty, coins, info.dnf ? null : info.finishTime, multi ? `mp:${trk.id}` : bestKey);
  race.stop();
  restoreWorld();
  game.offLane = false;
  state.started = false;
  state.charging = false;
  keys.clear();
  audio.stopMusic();
  audio.fanfare(4 - place);
  if (coins > 0) setTimeout(() => audio.coin(), 500);
  raceHudEl.classList.add('hidden');
  appEl.classList.remove('racing');
  showResults({
    title: multi ? `MULTIPLAYER · ${trk.label.toUpperCase()}` : `RACE OVER · ${trk.label.toUpperCase()} · ${cfg.label.toUpperCase()}`,
    medal: ['gold', 'silver', 'bronze'][place - 1] || 'none',
    medalLabel: info.dnf ? 'DNF' : ORD[place],
    headline: info.dnf ? 'Did not finish' : formatRaceTime(info.finishTime),
    flag: res.newBest ? `NEW BEST TIME ON ${cfg.label.toUpperCase()}` : place === 1 ? 'WINNER' : '',
    cells: [
      ['Finished', `${ORD[place]} of ${field}`],
      ['Best lap', formatRaceTime(info.bestLap)],
      ['Best time', formatRaceTime(res.best)],
      ['Coins grabbed', run.picked],
    ],
    coins,
    coinsDetail: `(${prize} prize${run.picked ? ` + ${run.picked} grabbed` : ''})`,
    next: multi
      ? place === 1
        ? 'You beat your friends. Head back to the lobby for another.'
        : `${info.rows[0].name} took the win. Rematch from the lobby.`
      : place === 1
        ? race.difficulty === 'hard'
          ? 'You beat the fastest crew. Now go for a better time.'
          : `Won on ${cfg.label}. Try ${race.difficulty === 'easy' ? 'Medium' : 'Hard'} for a bigger prize.`
        : `Win pays ${cfg.prize[0]} coins on ${cfg.label}.`,
    progress: field > 1 ? (field - place) / (field - 1) : 1,
  });
  if (multi) document.getElementById('btn-retry').textContent = 'Back to Lobby (Enter)';
}

function startRun() {
  audio.unlock();
  race.stop();
  // trick runs use the chosen track's surface and weather too
  showTrack(game.track);
  restoreWorld();
  applyTrackWorld();
  game.offLane = false;
  raceHudEl.classList.add('hidden');
  appEl.classList.remove('racing');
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
  run.hype = 0;
  run.fire = 0;
  run.picked = 0;
  run.words = 0;
  run.elapsed = 0;
  run.rank = 5;
  state.charging = false;
  state.charge = 0;
  pickups.reset();
  rivals.reset();
  rankSignature = '';
  letterEls.forEach((el) => el.classList.remove('got'));
  appEl.classList.remove('on-fire');
  audio.startMusic();
  audio.setMusicLevel(0);
  runTimerEl.classList.remove('low');
  runTimerEl.textContent = formatTime(run.timeLeft);
  state.started = true;
  showBanner('GO!');
}

function endRun() {
  bankCombo(true);
  rivals.update(1);
  renderStandings();
  run.active = false;
  run.fire = 0;
  state.started = false;
  state.charging = false;
  keys.clear();
  appEl.classList.remove('on-fire');
  audio.stopMusic();
  const rankBonus = run.rank === 1 ? 40 : run.rank === 2 ? 15 : 0;
  const res = progress.finishRun(state.score, run.bestCombo, run.picked + rankBonus);
  const tier = res.medal ? 3 - MEDALS.indexOf(res.medal) : 0;
  audio.fanfare(tier);
  if (res.coins > 0) setTimeout(() => audio.coin(), 500);

  const floor = res.medal ? res.medal.score : 0;
  showResults({
    title: race.track.id === 'stadium' ? "TIME'S UP" : `TIME'S UP · ${race.track.label.toUpperCase()}`,
    medal: res.medal ? res.medal.id : 'none',
    medalLabel: res.medal ? res.medal.label : 'No medal',
    headline: state.score.toLocaleString(),
    flag: res.newBest ? 'NEW PERSONAL BEST' : '',
    cells: [
      ['Best combo', run.bestCombo.toLocaleString()],
      ['Tricks landed', run.tricks],
      ['Bails', run.bails],
      ['Personal best', progress.save.best.toLocaleString()],
      ['Finished', `${run.rank} of ${rivals.list.length + 1}`],
      ['Coins grabbed', run.picked],
    ],
    coins: res.coins,
    coinsDetail: res.bonus ? `(${res.base} score + ${res.bonus} bonus)` : '',
    next: res.next ? `${(res.next.score - state.score).toLocaleString()} more for ${res.next.label}` : 'Gold. Now beat your own best.',
    progress: res.next ? (state.score - floor) / (res.next.score - floor) : 1,
  });
}

document.getElementById('btn-retry').addEventListener('click', (e) => {
  e.currentTarget.blur();
  startGame();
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
  if (name === 'Ollie' || name === 'Big Ollie') completeQuest('ollie');
  if (name === 'Kickflip' || name === 'Heelflip') completeQuest('flip');
  if (name === '50-50 Grind') completeQuest('grind');
}

// Landing with the board still mid-flip throws the whole combo away
function bail(label = 'BAILED') {
  const lost = state.comboScore * state.comboMult;
  state.comboScore = 0;
  state.comboMult = 0;
  state.comboTricks = [];
  state.comboTimer = 0;
  state.flipRoll = state.flipRollTarget;
  state.flipYaw = state.flipYawTarget;
  state.speed *= 0.6; // softened: keep most of your speed and get going again quickly
  state.stun = 0.25;
  state.shake = 0.3;
  run.bails += 1;
  if (run.fire <= 0) run.hype = Math.max(0, run.hype - 0.3);
  audio.bail();
  sparks.burst(state.x, state.y, state.z, 26, 0xff5a5a, 6);
  showBanner(lost > 0 ? `${label}  −${lost.toLocaleString()}` : label, 'bail');
  appEl.classList.remove('hit-flash');
  void appEl.offsetWidth;
  appEl.classList.add('hit-flash');
  updateComboHud();
}

function bankCombo(silent = false) {
  if (state.comboMult > 0) {
    const onFire = run.fire > 0;
    const total = state.comboScore * state.comboMult * (onFire ? 2 : 1);
    state.score += total;
    run.bestCombo = Math.max(run.bestCombo, total);
    // Banking fills the hype bar; a full bar sets you On Fire for double points
    if (run.active && !onFire && !silent) {
      run.hype += total / 7000 + 0.04;
      if (run.hype >= 1) {
        run.hype = 1;
        run.fire = 10;
        appEl.classList.add('on-fire');
        audio.fire();
        setTimeout(() => showBanner('ON FIRE!  ×2 POINTS', 'big'), 700);
      }
    }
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
      `${state.comboTricks.slice(-4).join(' + ')} ×${state.comboMult}${onFire ? ' ×2' : ''} (+${total.toLocaleString()})`,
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

// Hold to crouch, release to pop: a longer hold jumps higher, leaving room for more flips
function startOllieCharge() {
  audio.unlock();
  if (!state.started || state.stun > 0) return;
  if (state.onGround || state.grinding) {
    state.charging = true;
    state.charge = 0;
  }
}

function releaseOllie() {
  if (!state.charging) return;
  state.charging = false;
  if (!state.started || state.stun > 0 || !(state.onGround || state.grinding)) return;
  const power = state.charge;
  state.vy = (state.grinding ? 11.5 : 11.0) + power * 4.5;
  state.onGround = false;
  state.grinding = false;
  audio.pop();
  if (power > 0.85) {
    sparks.burst(state.x, state.y, state.z, 14, 0x8fd3ff, 4);
    addTrick('Big Ollie', 180);
  } else {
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
  state.moveHeading = Math.PI;
  state.onGround = true;
  state.grinding = false;
  state.flipRoll = 0;
  state.flipYaw = 0;
  state.flipRollTarget = 0;
  state.flipYawTarget = 0;
  // themed maps start you on their track (the plaza centre is a dome or a lake)
  if (game.themedArena) {
    const p = trackPoint(4, 0, race.track);
    state.x = p.x;
    state.z = p.z;
    state.heading = Math.atan2(p.tx, p.tz);
    state.moveHeading = state.heading;
  }
}

// Input listeners
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (!document.getElementById('mp-overlay').classList.contains('hidden')) return;
  if (!state.started && (e.code === 'Space' || e.code === 'Enter')) {
    e.preventDefault();
    startGame();
    return;
  }
  if (!state.started && e.code === 'KeyG') {
    setMode(game.mode === 'race' ? 'tricks' : 'race');
    return;
  }
  if (e.repeat) return;
  if (e.code === 'Space') {
    e.preventDefault();
    startOllieCharge();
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
    if (race.active) backOnTrack();
    else resetSkater();
  } else if (e.code === 'KeyH') {
    setHudHidden(!appEl.classList.contains('hud-hidden'));
  } else if (e.code === 'KeyM') {
    soundLabelEl.textContent = audio.toggle() ? 'On' : 'Off';
  } else if (e.code === 'KeyV') {
    weatherLabelEl.textContent = env.cycleWeather();
  } else if (e.code === 'KeyT') {
    timeLabelEl.textContent = env.skipTime();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') releaseOllie();
});

document.getElementById('btn-drop-in').addEventListener('click', (e) => {
  e.currentTarget.blur();
  startGame();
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
  if (race.active) backOnTrack();
  else resetSkater();
});

// Virtual joystick: push in any direction and the skater carves that way, relative to the camera.
// How far you push sets the speed; pulling straight back brakes.
const joy = { active: false, x: 0, y: 0, id: null };
{
  const base = document.getElementById('joystick');
  const knob = document.getElementById('joystick-knob');
  const RADIUS = 52;
  const move = (e) => {
    const r = base.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    // an upright phone shows the game turned a quarter turn; turn the touch back to match
    if (view.rotated) [dx, dy] = [dy, -dx];
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    joy.x = dx / RADIUS;
    joy.y = -dy / RADIUS;
  };
  const end = (e) => {
    if (e.pointerId !== joy.id) return;
    joy.active = false;
    joy.id = null;
    joy.x = 0;
    joy.y = 0;
    knob.style.transform = '';
    base.classList.remove('active', 'braking');
  };
  base.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    joy.active = true;
    joy.id = e.pointerId;
    base.setPointerCapture(e.pointerId);
    base.classList.add('active');
    move(e);
  });
  base.addEventListener('pointermove', (e) => {
    if (joy.active && e.pointerId === joy.id) move(e);
  });
  base.addEventListener('pointerup', end);
  base.addEventListener('pointercancel', end);
  joy.base = base;
}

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
    if (act === 'ollie') startOllieCharge();
    else triggerFlip(act);
  });
  if (btn.dataset.action === 'ollie') {
    btn.addEventListener('pointerup', releaseOllie);
    btn.addEventListener('pointercancel', releaseOllie);
  }
});

function onResize() {
  measure(appEl);
  camera.aspect = view.w / view.h;
  camera.updateProjectionMatrix();
  if (renderer) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[quality.level].ratio));
    renderer.setSize(view.w, view.h);
  } else resize2d();
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 250));

const projVec = new THREE.Vector3();
let lastTime = performance.now();
let metricAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = (now - lastTime) / 1000;
  // Real-time speed down to 12 fps. (The old 0.05 s cap made anything under 20 fps run in slow motion.)
  const dt = Math.min(1 / 12, rawDt);
  lastTime = now;
  tuneQuality(rawDt);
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
  let forward = keys.has('KeyW') || keys.has('ArrowUp');
  let backward = keys.has('KeyS') || keys.has('ArrowDown');
  let left = keys.has('KeyA') || keys.has('ArrowLeft');
  let right = keys.has('KeyD') || keys.has('ArrowRight');

  // Joystick: steer towards the pushed direction (camera-relative), throttle by how far it is pushed
  let throttle = 1;
  let joySteer = 0;
  const joyMag = Math.min(1, Math.hypot(joy.x, joy.y));
  let joyBrake = false;
  if (joy.active && joyMag > 0.16) {
    joyBrake = joy.y < -0.45 && Math.abs(joy.x) < 0.55;
    if (joyBrake) {
      backward = true;
    } else {
      const camYaw = Math.atan2(state.x - camera.position.x, state.z - camera.position.z);
      const target = camYaw + Math.atan2(-joy.x, joy.y);
      const diff = Math.atan2(Math.sin(target - state.heading), Math.cos(target - state.heading));
      joySteer = Math.max(-3.0, Math.min(3.0, diff * 4.5));
      throttle = 0.35 + 0.65 * Math.min(1, (joyMag - 0.16) / 0.7);
      forward = true;
      left = joySteer > 0.5;
      right = joySteer < -0.5;
    }
  }
  if (joy.base) joy.base.classList.toggle('braking', joyBrake);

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

  // Race: countdown, laps, positions, boost pads
  game.padBoost = Math.max(0, game.padBoost - dt);
  if (race.active) {
    if (race.multi) {
      race.setRemoteRows(mp.rows());
      mp.setLocal({ x: state.x, y: state.y, z: state.z, h: state.heading, total: race.total, fin: null });
    }
    const info = race.update(dt, elapsed, state.x, state.z, camera, !!renderer);
    if (info.locked) state.stun = Math.max(state.stun, 0.05);
    for (const ev of info.events) {
      if (ev.type === 'count') {
        flashCount(ev.n === 0 ? 'GO!' : String(ev.n));
        if (ev.n === 0) audio.fire();
        else audio.tick();
      } else if (ev.type === 'lap') {
        showBanner(ev.final ? `FINAL LAP · ${formatRaceTime(ev.lapTime)}` : `LAP ${ev.lap}/${info.laps} · ${formatRaceTime(ev.lapTime)}`, 'big');
        audio.letter(false);
        if (ev.final) audio.setMusicLevel(2);
      } else if (ev.type === 'pad') {
        game.padBoost = 2.2;
        state.speed = Math.max(state.speed, 34);
        state.shake = Math.max(state.shake, 0.2);
        audio.pickup(8);
        sparks.burst(state.x, state.y, state.z, 18, 0x5ff4ff, 6);
      }
    }
    if (info.wrongWay) showBanner('WRONG WAY', 'bail');
    // lost: well off the line, or stuck against something, for a couple of seconds -> back on track
    if (info.phase === 'racing') {
      game.lostTime = info.onLane ? 0 : (game.lostTime || 0) + dt;
      const pushing = keys.has('KeyW') || keys.has('ArrowUp') || joy.active;
      game.stuckTime = pushing && Math.abs(state.speed) < 3 ? (game.stuckTime || 0) + dt : 0;
      if (game.lostTime > 2.5 || game.stuckTime > 1.5) backOnTrack();
    }
    game.offLane = info.phase === 'racing' && !info.onLane;
    const posLabel = ORD[info.place];
    if (racePosEl.textContent !== posLabel) {
      if (racePosEl.textContent && info.phase === 'racing' && ORD.indexOf(posLabel) < ORD.indexOf(racePosEl.textContent)) audio.overtake();
      racePosEl.textContent = posLabel;
      racePosEl.classList.toggle('first', info.place === 1);
    }
    raceLapEl.textContent = `Lap ${info.lap}/${info.laps}`;
    raceTimeEl.textContent = formatRaceTime(info.time);
    runTimerEl.textContent = formatRaceTime(info.time);
    const sig = info.rows.map((r) => r.name + r.lap).join('|');
    if (sig !== game.lastRaceRows) {
      game.lastRaceRows = sig;
      rankListEl.innerHTML = info.rows
        .map((r, i) => `<li class="${r.me ? 'me' : ''}"><span>${i + 1}. ${r.name}</span><span>${r.done != null ? 'FIN' : `L${r.lap}`}</span></li>`)
        .join('');
    }
    if (info.phase === 'done') endRace(info);
  }

  mp.update(dt, camera, !!renderer);

  state.stun = Math.max(0, state.stun - dt);
  if (state.started && state.stun > 0) {
    state.speed *= Math.pow(0.45, dt);
  } else if (state.started) {
    const turnSpeed = state.onGround ? 2.6 : 3.4;
    if (joySteer !== 0) state.heading += joySteer * dt;
    else {
      if (left) state.heading += turnSpeed * dt;
      if (right) state.heading -= turnSpeed * dt;
    }

    // Surface rules for the themed circuits: sand off the line drags, ice barely grips
    const surf = race.active || run.active ? race.track : null;
    const sandDrag = surf && surf.offLaneDrag && game.offLane && state.onGround ? surf.offLaneDrag : 1;
    const accelMul = surf && surf.accel ? surf.accel : 1;
    const coast = surf && surf.coast ? surf.coast : 0.28;
    if (sandDrag < 1 && Math.abs(state.speed) > 6 && Math.random() < dt * 24) sparks.burst(state.x, state.y, state.z, 2, 0xd9b074, 3);
    const maxSpeed = 24 * boost * (run.fire > 0 ? 1.15 : 1) * (game.padBoost > 0 ? 1.28 : 1) * sandDrag;
    const cruise = maxSpeed * throttle;
    if (forward && state.speed > cruise) state.speed = Math.max(cruise, state.speed * Math.pow(0.28, dt));
    else if (forward) state.speed = Math.min(cruise, state.speed + 28 * accelMul * dt);
    else if (backward) state.speed = Math.max(-10, state.speed - 24 * dt);
    else state.speed *= Math.pow(coast, dt);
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
    // On ice the board points one way while you keep sliding another; it only slowly comes round
    const grip = (race.active || run.active) && race.track.grip ? race.track.grip : 0;
    if (!grip) state.moveHeading = state.heading;
    else if (state.onGround) {
      const slip = Math.atan2(Math.sin(state.heading - state.moveHeading), Math.cos(state.heading - state.moveHeading));
      state.moveHeading += slip * Math.min(1, dt * grip);
      if (Math.abs(slip) > 0.35 && Math.abs(state.speed) > 8 && Math.random() < dt * 30) sparks.burst(state.x, state.y, state.z, 2, 0xe8f6ff, 3.5);
    }
    state.vx = Math.sin(state.moveHeading) * state.speed;
    state.vz = Math.cos(state.moveHeading) * state.speed;
    state.x += state.vx * dt;
    state.z += state.vz * dt;

    // where the skater would be with nothing in the way; any push back from here is a hit
    game.predX = state.x;
    game.predZ = state.z;
    game.checkImpact = true;
    let resolved = park.resolveCollisions(state.x, state.y, state.z);
    resolved = race.collideProps(resolved.x, state.y, resolved.z);
    if (!game.themedArena) resolved = pushOutCircles(STADIUM_SOLIDS, resolved.x, state.y, resolved.z);
    state.x = resolved.x;
    state.z = resolved.z;

    // Gravity & ramp height
    const prevGround = park.getGroundHeight(state.x - state.vx * dt, state.z - state.vz * dt);
    const groundY = park.getGroundHeight(state.x, state.z);

    if (!state.onGround) {
      state.vy -= 28 * game.gravity * dt;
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
  if (!game.themedArena && distCenter < globe.collisionRadius) {
    const nx = state.x / (distCenter || 1);
    const nz = state.z / (distCenter || 1);
    state.x = nx * globe.collisionRadius;
    state.z = nz * globe.collisionRadius;
  }

  // Keep inside park walls
  state.x = Math.max(-park.parkHalf, Math.min(park.parkHalf, state.x));
  state.z = Math.max(-park.parkHalf, Math.min(park.parkHalf, state.z));

  // Hitting things: anything that pushed the skater back this frame costs speed, by how head-on it was
  game.hitCooldown = Math.max(0, game.hitCooldown - dt);
  if (game.checkImpact) {
    game.checkImpact = false;
    const px = state.x - game.predX;
    const pz = state.z - game.predZ;
    const push = Math.hypot(px, pz);
    if (push > 0.01 && Math.abs(state.speed) > 1) {
      const sgn = Math.sign(state.speed);
      const headOn = Math.max(0, -((Math.sin(state.moveHeading) * sgn * px) / push + (Math.cos(state.moveHeading) * sgn * pz) / push));
      if (headOn > 0.04) {
        // softened: you still can't pass through, but a hit only takes part of your speed and never wipes you out
        const impact = Math.abs(state.speed) * headOn;
        state.speed *= 1 - 0.3 * headOn;
        // glance off: turn the board along the surface so you keep rolling instead of sticking to it
        if (headOn < 0.92) {
          const nx = px / push;
          const nz = pz / push;
          const dx = Math.sin(state.moveHeading) * sgn;
          const dz = Math.cos(state.moveHeading) * sgn;
          const along = dx * nx + dz * nz;
          const tx = dx - nx * along;
          const tz = dz - nz * along;
          const slide = Math.atan2(tx * sgn, tz * sgn);
          const turn = Math.atan2(Math.sin(slide - state.heading), Math.cos(slide - state.heading)) * 0.85;
          state.heading += turn;
          state.moveHeading += turn;
        }
        if (impact > 7 && game.hitCooldown <= 0) {
          game.hitCooldown = 0.4;
          state.shake = Math.max(state.shake, Math.min(0.3, impact / 60));
          audio.thud(Math.min(0.6, impact / 40));
          sparks.burst(state.x, state.y + 0.6, state.z, Math.round(3 + impact / 4), 0xf4f1e8, 3);
          if (impact > 14) showBanner('BUMP', 'bail');
        }
      }
    }
  }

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

  // Ollie charge: crouch the sprite while Space is held
  if (state.charging) {
    if (!(state.onGround || state.grinding)) state.charging = false;
    else state.charge = Math.min(1, state.charge + dt / 0.55);
  }
  const crouch = state.charging ? state.charge : 0;
  player.setCrouch(crouch);

  // Coins and letters
  for (const ev of pickups.update(dt, elapsed, state.x, state.y, state.z, (run.active || race.active) && state.started)) {
    if (ev.type === 'coin') {
      run.picked += 1;
      state.score += 50;
      audio.pickup(ev.streak);
      sparks.burst(ev.x, ev.y, ev.z, 8, 0xffd166, 4);
      if (state.comboMult > 0) state.comboTimer = Math.max(state.comboTimer, 1.2);
    } else {
      const idx = pickups.word.indexOf(ev.ch);
      letterEls[idx].classList.add('got');
      state.score += 500;
      audio.letter(ev.complete);
      sparks.burst(ev.x, ev.y, ev.z, 30, 0xffb703, 7);
      state.shake = Math.max(state.shake, 0.25);
      if (ev.complete) {
        run.words += 1;
        state.score += 5000;
        run.timeLeft += 15;
        run.picked += 25;
        runTimerEl.classList.remove('low');
        showBanner('S-K-A-T-E!  +5,000  +15s  +25 coins', 'big');
        setTimeout(() => letterEls.forEach((el) => el.classList.remove('got')), 900);
      } else {
        showBanner(`Letter ${ev.ch}  +500`);
      }
    }
  }

  // Hype meter and On Fire
  if (run.active && state.started) {
    if (run.fire > 0) {
      run.fire -= dt;
      run.hype = Math.max(0, run.fire / 10);
      if (Math.random() < dt * 30) sparks.burst(state.x, state.y + 0.3, state.z, 1, 0xff7a1f, 2.5);
      if (run.fire <= 0) {
        run.hype = 0;
        appEl.classList.remove('on-fire');
      }
    } else {
      run.hype = Math.max(0, run.hype - dt * 0.012);
    }
    audio.setMusicLevel(run.fire > 0 ? 2 : state.comboMult >= 2 || run.hype > 0.5 ? 1 : 0);
    run.elapsed += dt;
    rivals.update(Math.min(1, run.elapsed / Math.max(1, run.elapsed + run.timeLeft)));
    renderStandings();
  }
  fireBarEl.style.width = `${run.hype * 100}%`;
  const fl = run.fire > 0 ? 'ON FIRE ×2' : 'HYPE';
  if (fireLabelEl.textContent !== fl) fireLabelEl.textContent = fl;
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
    // the cruising skaters step aside while a race is on
    g.mesh.root.visible = !race.active;
    if (race.active) {
      g.tag.style.display = 'none';
      continue;
    }
    let gx;
    let gz;
    let gy;
    if (game.themedArena) {
      // on the themed maps they cruise the track (always clear of the dome, lake and obstacles),
      // spread out round the lap, some each way, drifting across the lane
      const trk = race.track;
      const dir = g.speed > 0 ? 1 : -1;
      const s = g.phase * (trk.length / 6.3) + dir * elapsed * Math.abs(g.speed) * 32;
      const p = trackPoint(s, Math.sin(elapsed * 0.4 + g.phase) * 2.6, trk);
      gx = p.x;
      gz = p.z;
      const ground = park.getGroundHeight(gx, gz);
      gy = ground + (Math.abs(Math.sin(elapsed * 1.7 + g.phase)) > 0.94 ? 1.1 * (game.gravity < 1 ? 1.8 : 1) : 0);
      g.mesh.root.rotation.y = Math.atan2(p.tx * dir, p.tz * dir);
    } else {
      const angle = elapsed * g.speed + g.phase;
      gx = Math.cos(angle) * g.radius;
      gz = Math.sin(angle) * g.radius;
      gy = Math.abs(Math.sin(elapsed * 2.1 + g.phase)) > 0.92 ? 1.1 : 0;
      g.mesh.root.rotation.y = -angle + (g.speed > 0 ? 0 : Math.PI);
    }
    g.mesh.root.position.set(gx, gy, gz);

    if (renderer) {
      projVec.set(gx, gy + 2.4, gz).project(camera);
      if (projVec.z < 1) {
        g.tag.style.display = 'block';
        g.tag.style.left = `${(projVec.x * 0.5 + 0.5) * view.w}px`;
        g.tag.style.top = `${(-projVec.y * 0.5 + 0.5) * view.h}px`;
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
    const camLimit = park.parkHalf + 0.8;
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
    camera.position.lerp(new THREE.Vector3(state.x * 0.45, 30, state.z * 0.45 + 44), Math.min(1, dt * 4));
    camera.lookAt(0, 3, 0);
  } else if (state.camMode === 2) {
    // Globe Orbit
    const oa = elapsed * 0.25;
    camera.position.lerp(new THREE.Vector3(Math.cos(oa) * 28, 13, Math.sin(oa) * 28), Math.min(1, dt * 4));
    camera.lookAt(0, 5.5, 0);
  } else {
    // Scenic: slow drone sweep over the stadium, river and bridges
    const sa = 1.1 + Math.sin(elapsed * 0.07) * 1.25;
    camera.position.lerp(
      new THREE.Vector3(Math.cos(sa) * 150 * WORLD_SCALE, 64 * WORLD_SCALE, Math.sin(sa) * 150 * WORLD_SCALE),
      Math.min(1, dt * 2)
    );
    camera.lookAt(0, 4, -45 * WORLD_SCALE);
  }

  if (state.shake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * state.shake;
    camera.position.y += (Math.random() - 0.5) * state.shake;
    camera.position.z += (Math.random() - 0.5) * state.shake;
    state.shake *= Math.pow(0.004, dt);
  }

  updateSkaters(dt);
  if (game.themedArena) arenas[game.shownTrack].update(dt);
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
