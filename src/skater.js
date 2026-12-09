import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { characterGroup, characterModel, DEFAULT_CHARACTER } from './characters.js';

/* ---------- loading: each monster file is fetched once, then cloned per skater ---------- */

const loader = new GLTFLoader();
const cache = new Map();

function fetchMonster(id, attempt = 0) {
  return loader.loadAsync(characterModel(id)).catch((err) => {
    // a dropped connection on a phone shouldn't lose the character for good: retry with a pause
    if (attempt >= 3) throw err;
    return new Promise((r) => setTimeout(r, 800 * (attempt + 1))).then(() => fetchMonster(id, attempt + 1));
  });
}

function loadMonster(id) {
  if (!cache.has(id)) {
    const job = fetchMonster(id).then((gltf) => {
        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const size = box.getSize(new THREE.Vector3());
        return { scene: gltf.scene, clips: gltf.animations, minY: box.min.y, height: size.y, width: Math.max(size.x, size.z) };
      });
    job.catch(() => cache.delete(id)); // let a later pick try again
    cache.set(id, job);
  }
  return cache.get(id);
}

/** Start fetching a few monsters ahead of time (the player's pick, rivals, racers). */
export function preloadCharacters(ids) {
  for (const id of ids) loadMonster(id).catch(() => {});
}

// target size on the board, by group
const SIZE = { blob: 1.45, big: 2.05, flying: 1.45, astro: 1.95, mech: 2.2 };
const HOVER = 0.78; // flyers float this far above the deck

// animation names differ per group
const CLIPS = {
  blob: { idle: 'Idle', move: 'Idle', air: 'Jump', celebrate: 'Dance' },
  big: { idle: 'Idle', move: 'Idle', air: 'Jump_Idle', celebrate: 'Wave' },
  flying: { idle: 'Flying_Idle', move: 'Fast_Flying', air: 'Fast_Flying', celebrate: 'Yes' },
  astro: { idle: 'Idle', move: 'Idle', air: 'Jump_Idle', celebrate: 'Wave' },
  mech: { idle: 'Idle', move: 'Idle', air: 'Jump_NoHeight', celebrate: 'Dance' },
};

const skaters = new Set();

/** Advance every skater's animation; call once per frame. */
export function updateSkaters(dt) {
  for (const s of skaters) s.tick(dt);
}

/**
 * A 3D monster riding a chunky skateboard. Ground monsters stand on the deck; flyers hover above it.
 * Animation follows how the skater is moving, so callers only have to move `root`.
 */
export function createSkaterMesh({ character = DEFAULT_CHARACTER, deckColor = 0x1e293b, accentColor = 0xb4e855, after = null, lazy = false } = {}) {
  const root = new THREE.Group();
  const boardPivot = new THREE.Group();
  boardPivot.position.y = 0.22;
  root.add(boardPivot);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.09, 2.2), new THREE.MeshStandardMaterial({ color: deckColor, roughness: 0.55 }));
  deck.castShadow = true;
  boardPivot.add(deck);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.095, 2.0),
    new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.45 })
  );
  boardPivot.add(stripe);
  const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.14, 12).rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  for (const [wx, wz] of [[-0.32, 0.72], [0.32, 0.72], [-0.32, -0.72], [0.32, -0.72]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, -0.12, wz);
    boardPivot.add(w);
  }

  // bodyGroup leans and tilts with the board; holder carries the monster itself
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.27;
  root.add(bodyGroup);
  const holder = new THREE.Group();
  bodyGroup.add(holder);

  // stand-in shown until the real character has downloaded, so the board is never empty
  const placeholder = new THREE.Group();
  const ghostMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.5, transparent: true, opacity: 0.55 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.7, 4, 10), ghostMat);
  torso.position.y = 0.72;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), ghostMat);
  head.position.y = 1.45;
  placeholder.add(torso, head);
  holder.add(placeholder);

  // soft glow under flyers so they read as hovering, not floating off
  const glow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  glow.position.y = 0.06;
  bodyGroup.add(glow);

  const st = {
    id: null,
    group: 'blob',
    token: 0,
    model: null,
    mixer: null,
    actions: {},
    current: null,
    crouch: 0,
    last: new THREE.Vector3(),
    speed: 0,
    vy: 0,
    lastY: 0,
    still: 0,
    t: Math.random() * 10,
  };

  function play(name, fade = 0.2) {
    const next = st.actions[name] || st.actions[CLIPS[st.group].idle];
    if (!next || next === st.current) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (st.current) st.current.fadeOut(fade);
    st.current = next;
  }

  async function setCharacter(id) {
    const my = ++st.token;
    let data;
    try {
      data = await loadMonster(id);
    } catch {
      return false;
    }
    if (my !== st.token) return false; // a newer pick arrived while this one loaded
    placeholder.visible = false;
    if (st.model) {
      holder.remove(st.model);
      st.mixer.stopAllAction();
    }
    st.id = id;
    st.group = characterGroup(id);
    const model = cloneSkinned(data.scene);
    model.traverse((o) => {
      if (/pistol|gun/i.test(o.name)) o.visible = false; // the astronauts ride unarmed
      if (o.isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
      }
    });
    const scale = SIZE[st.group] / Math.max(data.height, data.width * 0.85);
    model.scale.setScalar(scale);
    model.position.y = -data.minY * scale;
    holder.add(model);
    st.model = model;
    st.mixer = new THREE.AnimationMixer(model);
    st.actions = {};
    for (const clip of data.clips) st.actions[clip.name] = st.mixer.clipAction(clip);
    st.current = null;
    play(CLIPS[st.group].idle, 0);
    glow.material.opacity = st.group === 'flying' ? 0.35 : 0;
    return true;
  }

  function tick(dt) {
    if (dt <= 0) return;
    st.t += dt;
    // how this skater is moving, measured from where its owner put it
    root.getWorldPosition(_p);
    const moved = Math.hypot(_p.x - st.last.x, _p.z - st.last.z) / dt;
    const vy = (_p.y - st.lastY) / dt;
    st.last.copy(_p);
    st.lastY = _p.y;
    if (moved < 120) st.speed += (moved - st.speed) * Math.min(1, dt * 6);
    st.vy += (vy - st.vy) * Math.min(1, dt * 10);
    if (!st.mixer) return;

    const clips = CLIPS[st.group];
    const airborne = Math.abs(st.vy) > 2.5;
    st.still = st.speed < 0.6 ? st.still + dt : 0;
    if (st.group === 'flying') {
      play(st.speed > 13 || airborne ? clips.move : clips.idle);
      holder.position.y = HOVER + Math.sin(st.t * 2.4) * 0.12 - st.crouch * 0.35;
      holder.rotation.x = Math.min(0.32, st.speed / 90); // lean into the flight
    } else {
      if (airborne) play(clips.air, 0.12);
      else if (st.still > 5) play(clips.celebrate, 0.3);
      else play(clips.idle);
      holder.position.y = 0;
      holder.rotation.x = Math.min(0.18, st.speed / 160);
    }
    holder.scale.set(1 + st.crouch * 0.08, 1 - st.crouch * 0.24, 1 + st.crouch * 0.08);
    st.mixer.update(dt);
  }

  const handle = {
    ready: null,
    root,
    boardPivot,
    bodyGroup,
    setCharacter,
    /** 0..1 squash while an ollie is being charged. */
    setCrouch(c) {
      st.crouch = c;
    },
    tick,
    dispose() {
      skaters.delete(handle);
    },
  };
  skaters.add(handle);
  // the player's own skater loads straight away; others can wait their turn (after) or until asked (lazy)
  if (!lazy) handle.ready = after ? after.then(() => setCharacter(character)) : setCharacter(character);
  return handle;
}
const _p = new THREE.Vector3();

/**
 * Autonomous AI monsters cruising around the plaza.
 */
export function createGhostSkaters(scene, after = null) {
  const configs = [
    { name: '@spooky', character: 'flying-Ghost', accent: 0x38bdf8, radius: 16, speed: 0.55, phase: 0.0 },
    { name: '@mushnub', character: 'blob-Mushnub', accent: 0xf43f5e, radius: 24, speed: -0.42, phase: 1.7 },
    { name: '@the_wizard', character: 'blob-Wizard', accent: 0xa855f7, radius: 33, speed: 0.36, phase: 3.1 },
    { name: '@bunny', character: 'big-Bunny', accent: 0xf59e0b, radius: 20, speed: -0.48, phase: 4.5 },
  ];

  const layer = document.getElementById('labels-layer');
  return configs.map((cfg) => {
    const mesh = createSkaterMesh({ character: cfg.character, accentColor: cfg.accent, after });
    scene.add(mesh.root);

    const tag = document.createElement('div');
    tag.className = 'skater-tag';
    tag.textContent = cfg.name;
    layer.appendChild(tag);

    return { ...cfg, mesh, tag };
  });
}
