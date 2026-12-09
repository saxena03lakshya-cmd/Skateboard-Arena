import * as THREE from 'three';
import { createRiverGround, createWaterAndBridges, riverBlocked } from './river.js';
import { createCitySkyline } from './skyline.js';
import { createEnvironmentProps } from './props.js';

const { lerp, clamp, smoothstep } = THREE.MathUtils;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WEATHER = {
  Clear: { cover: 0.0, overcast: 0.0, fog: 0.002, rain: 0, snow: 0, wind: 1, lightning: false },
  Cloudy: { cover: 0.8, overcast: 0.55, fog: 0.003, rain: 0, snow: 0, wind: 2, lightning: false },
  Rain: { cover: 1.0, overcast: 0.8, fog: 0.0055, rain: 0.7, snow: 0, wind: 3.5, lightning: false },
  Storm: { cover: 1.0, overcast: 1.0, fog: 0.0075, rain: 1, snow: 0, wind: 8, lightning: true },
  Snow: { cover: 0.9, overcast: 0.65, fog: 0.0065, rain: 0, snow: 1, wind: 1.5, lightning: false },
  Fog: { cover: 0.5, overcast: 0.6, fog: 0.016, rain: 0, snow: 0, wind: 0.5, lightning: false },
};
const WEATHER_ORDER = ['Clear', 'Cloudy', 'Rain', 'Storm', 'Snow', 'Fog'];
const AUTO_POOL = ['Clear', 'Clear', 'Clear', 'Cloudy', 'Cloudy', 'Rain', 'Storm', 'Snow', 'Fog'];

const DAY_LENGTH = 420; // seconds for a full day/night loop

const PAL = {
  nightTop: new THREE.Color(0x04060e),
  nightHorizon: new THREE.Color(0x151d38),
  dayTop: new THREE.Color(0x1ea3ec),
  dayHorizon: new THREE.Color(0x94dcfa),
  duskTop: new THREE.Color(0x2e2a63),
  duskHorizon: new THREE.Color(0xff8a4c),
  greyNight: new THREE.Color(0x0b0d12),
  greyDay: new THREE.Color(0x8e98a3),
  sunWarm: new THREE.Color(0xffa25e),
  sunWhite: new THREE.Color(0xfff4e0),
  moon: new THREE.Color(0x9db4ff),
  groundNight: new THREE.Color(0x11151c),
  groundDay: new THREE.Color(0x6b675b),
  white: new THREE.Color(0xffffff),
  snow: new THREE.Color(0xdfe6ee),
  lampOff: new THREE.Color(0x4a4840),
  lampOn: new THREE.Color(0xffd9a0),
};

/* ---------- Sky ---------- */

function createSky() {
  const uniforms = {
    topColor: { value: new THREE.Color() },
    horizonColor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunColor: { value: new THREE.Color() },
    sunVis: { value: 1 },
    moonVis: { value: 0 },
    flash: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float sunVis;
      uniform float moonVis;
      uniform float flash;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(horizonColor, topColor, pow(h, 0.5));

        float sd = max(dot(d, sunDir), 0.0);
        col += sunColor * sunVis * (pow(sd, 10.0) * 0.22 + pow(sd, 220.0) * 0.9);
        col = mix(col, sunColor * 1.6, smoothstep(0.99925, 0.9996, sd) * sunVis);

        float md = max(dot(d, -sunDir), 0.0);
        col += vec3(0.55, 0.65, 1.0) * moonVis * pow(md, 90.0) * 0.18;
        col = mix(col, vec3(0.92, 0.95, 1.0), smoothstep(0.9990, 0.9994, md) * moonVis);

        col += vec3(0.55, 0.6, 0.75) * flash;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), material);
  dome.renderOrder = -10;
  dome.frustumCulled = false;

  // Stars
  const rand = mulberry32(11);
  const starCount = 900;
  const pos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const u = rand() * Math.PI * 2;
    const y = 0.04 + rand() * 0.96;
    const r = Math.sqrt(1 - y * y);
    pos[i * 3] = Math.cos(u) * r * 400;
    pos[i * 3 + 1] = y * 400;
    pos[i * 3 + 2] = Math.sin(u) * r * 400;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -9;
  stars.frustumCulled = false;

  const group = new THREE.Group();
  group.add(dome, stars);
  return { group, uniforms, starMat };
}

/* ---------- Clouds ---------- */

function createCloudLayer({ seed, clouds, rMin, rMax, yMin, yMax, size, transparent }) {
  const rand = mulberry32(seed);
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    flatShading: true,
    transparent,
    opacity: transparent ? 0 : 1,
    depthWrite: !transparent,
  });
  const puffsPer = 6;
  const mesh = new THREE.InstancedMesh(geo, mat, clouds * puffsPer);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  let idx = 0;
  for (let c = 0; c < clouds; c++) {
    const a = rand() * Math.PI * 2;
    const r = lerp(rMin, rMax, rand());
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const cy = lerp(yMin, yMax, rand());
    const base = size * (0.7 + rand() * 0.8);
    for (let i = 0; i < puffsPer; i++) {
      const spread = (i - (puffsPer - 1) / 2) * base * 0.75;
      // stretch along the tangent so clouds read as long banks from the park
      p.set(cx - Math.sin(a) * spread + (rand() - 0.5) * base, cy + (rand() - 0.5) * base * 0.3, cz + Math.cos(a) * spread + (rand() - 0.5) * base);
      const sc = base * (0.7 + rand() * 0.7) * (1 - Math.abs(i - 2.5) * 0.12);
      s.set(sc, sc * 0.5, sc);
      m.compose(p, q, s);
      mesh.setMatrixAt(idx++, m);
    }
  }
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/* ---------- Ground apron & ring road ---------- */

function createGrounds() {
  const group = new THREE.Group();

  // Grass plain with carved river channel and sandy beach
  const ground = createRiverGround();
  const grassMat = ground.mat;
  ground.mesh.rotation.y = Math.PI;
  group.add(ground.mesh);

  // Warm sandy architectural concourse apron surrounding the stadium
  const apronMat = new THREE.MeshStandardMaterial({ color: 0xb6a692, roughness: 0.88 });
  const apron = new THREE.Mesh(new THREE.CircleGeometry(95, 72), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.05;
  apron.receiveShadow = true;
  group.add(apron);

  const roadMat = new THREE.MeshStandardMaterial({ color: 0x333b48, roughness: 0.82 });
  const road = new THREE.Mesh(new THREE.RingGeometry(95, 107, 96), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.y = -0.03;
  group.add(road);

  const lineMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
  for (const r of [95.4, 106.6]) {
    const line = new THREE.Mesh(new THREE.RingGeometry(r - 0.18, r + 0.18, 96), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.y = -0.02;
    group.add(line);
  }

  const dashGeo = new THREE.PlaneGeometry(3.2, 0.3);
  dashGeo.rotateX(-Math.PI / 2);
  const dashCount = 72;
  const dashes = new THREE.InstancedMesh(dashGeo, new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }), dashCount);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < dashCount; i++) {
    const a = (i / dashCount) * Math.PI * 2;
    q.setFromAxisAngle(up, -a + Math.PI / 2);
    m.compose(new THREE.Vector3(Math.cos(a) * 101, -0.015, Math.sin(a) * 101), q, one);
    dashes.setMatrixAt(i, m);
  }
  group.add(dashes);

  return { group, grassMat, apronMat, roadMat };
}

/* ---------- Landmarks ---------- */

function createFerrisWheel(x, z) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = Math.atan2(x, z);
  const R = 22;
  const hubY = 27;
  const steel = new THREE.MeshStandardMaterial({ color: 0xcfd6df, roughness: 0.5, metalness: 0.6 });

  // A-frame supports
  for (const side of [-1, 1]) {
    for (const lean of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, hubY + 1.5, 8), steel);
      leg.position.set(lean * 6.2, hubY / 2, side * 2.6);
      leg.rotation.z = lean * 0.45;
      group.add(leg);
    }
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 6.4, 12), steel);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = hubY;
  group.add(axle);

  const wheel = new THREE.Group();
  wheel.position.y = hubY;
  group.add(wheel);
  for (const zOff of [-1.4, 1.4]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.32, 6, 56), steel);
    rim.position.z = zOff;
    wheel.add(rim);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.2, 6, 40), steel);
    inner.position.z = zOff;
    wheel.add(inner);
  }
  const cabins = 14;
  const cabinColors = [0xff5d5d, 0xffc857, 0x4cc9f0, 0xb388ff, 0x7bd88f, 0xff8fab, 0xf4f1de];
  const gondolas = [];
  const spokeGeo = new THREE.CylinderGeometry(0.14, 0.14, R, 5);
  const cabinGeo = new THREE.BoxGeometry(2.6, 2.4, 2.2);
  for (let i = 0; i < cabins; i++) {
    const a = (i / cabins) * Math.PI * 2;
    for (const zOff of [-1.4, 1.4]) {
      const spoke = new THREE.Mesh(spokeGeo, steel);
      spoke.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, zOff);
      spoke.rotation.z = a - Math.PI / 2;
      wheel.add(spoke);
    }
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    const cabin = new THREE.Mesh(
      cabinGeo,
      new THREE.MeshStandardMaterial({ color: cabinColors[i % cabinColors.length], roughness: 0.6, emissive: cabinColors[i % cabinColors.length], emissiveIntensity: 0 })
    );
    cabin.position.y = -1.9;
    pivot.add(cabin);
    wheel.add(pivot);
    gondolas.push(pivot);
  }

  // Rim light bulbs
  const bulbCount = 56;
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0x555049 });
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 6, 5), bulbMat, bulbCount * 2);
  const m = new THREE.Matrix4();
  for (let i = 0; i < bulbCount; i++) {
    const a = (i / bulbCount) * Math.PI * 2;
    m.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, 1.85);
    bulbs.setMatrixAt(i * 2, m);
    m.makeTranslation(Math.cos(a) * R, Math.sin(a) * R, -1.85);
    bulbs.setMatrixAt(i * 2 + 1, m);
  }
  wheel.add(bulbs);

  return { group, wheel, gondolas, bulbMat };
}

function createBalloons() {
  const group = new THREE.Group();
  const defs = [
    { c1: 0xff6b6b, c2: 0xfff1d6, r: 150, h: 62, sp: 0.022, ph: 0.4 },
    { c1: 0x4cc9f0, c2: 0xffd166, r: 205, h: 84, sp: -0.016, ph: 2.6 },
    { c1: 0xb388ff, c2: 0x7bd88f, r: 125, h: 48, sp: 0.03, ph: 4.4 },
  ];
  const items = defs.map((d) => {
    const b = new THREE.Group();
    const geo = new THREE.SphereGeometry(6, 12, 10);
    // vertical stripes via vertex colours
    const colors = [];
    const ca = new THREE.Color(d.c1);
    const cb = new THREE.Color(d.c2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const ang = Math.atan2(p.getZ(i), p.getX(i));
      const c = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 12 - 0.001) % 2 === 0 ? ca : cb;
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const envelope = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    envelope.scale.set(1, 1.18, 1);
    b.add(envelope);
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.4, 10, 1, true), new THREE.MeshLambertMaterial({ color: d.c1, side: THREE.DoubleSide }));
    skirt.rotation.x = Math.PI;
    skirt.position.y = -7.6;
    b.add(skirt);
    const basket = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.8), new THREE.MeshLambertMaterial({ color: 0x7a5230 }));
    basket.position.y = -11;
    b.add(basket);
    group.add(b);
    return { ...d, obj: b };
  });
  return { group, items };
}

function createSearchlights(parkHalf) {
  const geo = new THREE.ConeGeometry(9, 150, 18, 1, true);
  geo.translate(0, -75, 0);
  geo.rotateX(Math.PI);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xcfe4ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const d = parkHalf + 14;
  const beams = [
    [-d, -d],
    [d, d],
    [-d, d],
    [d, -d],
  ].map(([x, z], i) => {
    const beam = new THREE.Mesh(geo, mat);
    beam.position.set(x, 6, z);
    beam.userData.phase = i * 1.7;
    return beam;
  });
  const group = new THREE.Group();
  group.add(...beams);
  return { group, beams, mat };
}

/* ---------- Precipitation ---------- */

function createRain(count) {
  const pos = new Float32Array(count * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0xb4cdea, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  const drops = new Float32Array(count * 4); // x, y, z, speed
  for (let i = 0; i < count; i++) {
    drops[i * 4] = (Math.random() - 0.5) * 70;
    drops[i * 4 + 1] = Math.random() * 40;
    drops[i * 4 + 2] = (Math.random() - 0.5) * 70;
    drops[i * 4 + 3] = 34 + Math.random() * 16;
  }
  return { lines, mat, geo, pos, drops, count };
}

function createSnow(count) {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 70;
    pos[i * 3 + 1] = Math.random() * 40;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 70;
    seeds[i] = Math.random() * 6.28;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    map: new THREE.CanvasTexture(c),
    size: 0.34,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;
  return { points, mat, geo, pos, seeds, count };
}

function createBolt() {
  const n = 14;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xf2f6ff, fog: false }));
  line.frustumCulled = false;
  line.visible = false;
  function strike() {
    const a = Math.random() * Math.PI * 2;
    const r = 150 + Math.random() * 120;
    let x = Math.cos(a) * r;
    let z = Math.sin(a) * r;
    const p = geo.attributes.position;
    for (let i = 0; i < n; i++) {
      const y = 170 - (i / (n - 1)) * 150;
      p.setXYZ(i, x, y, z);
      x += (Math.random() - 0.5) * 16;
      z += (Math.random() - 0.5) * 16;
    }
    p.needsUpdate = true;
  }
  return { line, strike };
}

/* ---------- Environment ---------- */

/**
 * Sky, day/night cycle, weather and the world around the skatepark.
 */
export function createEnvironment({ scene, renderer, hemi, dirLight, parkHalf = 58, worldScale = 1, floorMaterial = null, onThunder = null }) {
  // The surrounding world is authored around a 58-unit park; a bigger park scales it all outwards
  const group = new THREE.Group();
  group.scale.setScalar(worldScale);
  scene.add(group);

  const fog = new THREE.FogExp2(0x0a0a0a, WEATHER.Clear.fog);
  scene.fog = fog;
  scene.background = new THREE.Color(0x0a0a0a);

  const ferrisPos = { x: -118, z: -72, r: 30 };
  const avoid = (x, z, rad = 0) => Math.hypot(ferrisPos.x - x, ferrisPos.z - z) < ferrisPos.r + rad || riverBlocked(-x, -z, rad);

  const sky = createSky();
  scene.add(sky.group);

  const cloudsBase = createCloudLayer({ seed: 5, clouds: 14, rMin: 120, rMax: 330, yMin: 85, yMax: 130, size: 15, transparent: false });
  const cloudsHeavy = createCloudLayer({ seed: 9, clouds: 30, rMin: 30, rMax: 340, yMin: 95, yMax: 125, size: 26, transparent: true });
  const cloudSpin = new THREE.Group();
  cloudSpin.add(cloudsBase.mesh, cloudsHeavy.mesh);
  group.add(cloudSpin);

  const grounds = createGrounds();
  const skyline = createCitySkyline(avoid);
  const props = createEnvironmentProps(parkHalf, avoid);
  const ferris = createFerrisWheel(ferrisPos.x, ferrisPos.z);
  const balloons = createBalloons();
  const searchlights = createSearchlights(parkHalf);
  const waterAndBridges = createWaterAndBridges(grounds.roadMat);
  const { water, bridges, boats } = waterAndBridges;
  group.add(grounds.group, skyline.group, props.group, ferris.group, balloons.group, searchlights.group, waterAndBridges.group);

  const rain = createRain(1800);
  const snow = createSnow(1500);
  const bolt = createBolt();
  scene.add(rain.lines, snow.points, bolt.line);

  const floorBase = floorMaterial
    ? { roughness: floorMaterial.roughness, metalness: floorMaterial.metalness, color: floorMaterial.color.clone() }
    : null;
  const apronBase = grounds.apronMat.color.clone();
  const roofBase = skyline.roofMat.color.clone();

  const st = {
    time: 0.62,
    timePaused: false,
    weather: 'Clear',
    cur: { ...WEATHER.Clear },
    autoTimer: 75,
    wetness: 0,
    snowCover: 0,
    flash: 0,
    flashTimer: 6,
    thunderDelay: -1,
    lift: 1,
    worldMode: 'city',
    plazaProps: true,
    lightsOn: 0,
    dayF: 1,
    rainLevel: 0,
  };

  const cTop = new THREE.Color();
  const cHor = new THREE.Color();
  const cGrey = new THREE.Color();
  const cTmp = new THREE.Color();
  const sunDir = new THREE.Vector3();
  const lightDir = new THREE.Vector3();

  function setWeather(name, hold = 150) {
    if (!WEATHER[name]) return st.weather;
    st.weather = name;
    st.autoTimer = hold;
    st.flashTimer = 2 + Math.random() * 3;
    return name;
  }

  function cycleWeather() {
    const i = WEATHER_ORDER.indexOf(st.weather);
    return setWeather(WEATHER_ORDER[(i + 1) % WEATHER_ORDER.length]);
  }

  function timeLabel() {
    const t = st.time;
    if (t < 0.2 || t >= 0.82) return 'Night';
    if (t < 0.32) return 'Dawn';
    if (t < 0.68) return 'Day';
    return 'Dusk';
  }

  function skipTime() {
    const stops = [0.27, 0.5, 0.75, 0.0];
    const order = { Night: 0, Dawn: 1, Day: 2, Dusk: 3 };
    st.time = stops[order[timeLabel()]];
    return timeLabel();
  }

  function setTime(t) {
    st.time = ((t % 1) + 1) % 1;
  }

  function update(dt, elapsed, camera) {
    // --- Time of day (nights pass a little quicker) ---
    const sunYRaw = Math.sin((st.time - 0.25) * Math.PI * 2);
    if (!st.timePaused) st.time = (st.time + (dt / DAY_LENGTH) * (sunYRaw < -0.15 ? 1.8 : 1)) % 1;
    const ang = (st.time - 0.25) * Math.PI * 2;
    sunDir.set(Math.cos(ang) * 0.82, Math.sin(ang), 0.42).normalize();
    const sunY = sunDir.y;
    const dayF = smoothstep(sunY, -0.12, 0.28);
    const nightF = 1 - dayF;
    const duskF = clamp(1 - Math.abs(sunY - 0.04) / 0.34, 0, 1);

    // --- Weather blending ---
    if (!st.timePaused) st.autoTimer -= dt;
    if (st.autoTimer <= 0) {
      let next = st.weather;
      while (next === st.weather) next = AUTO_POOL[Math.floor(Math.random() * AUTO_POOL.length)];
      setWeather(next, 60 + Math.random() * 40);
    }
    const target = WEATHER[st.weather];
    const k = Math.min(1, dt * 0.55);
    for (const key of ['cover', 'overcast', 'fog', 'rain', 'snow', 'wind']) st.cur[key] = lerp(st.cur[key], target[key], k);
    const w = st.cur;

    st.wetness = clamp(st.wetness + (w.rain > 0.2 ? dt * 0.18 : -dt * 0.04), 0, 1);
    st.snowCover = clamp(st.snowCover + (w.snow > 0.4 ? dt * 0.06 : -dt * 0.035), 0, 1);

    // --- Lightning ---
    if (target.lightning && w.rain > 0.6) {
      st.flashTimer -= dt;
      if (st.flashTimer <= 0) {
        st.flashTimer = 4 + Math.random() * 9;
        st.flash = 1;
        st.thunderDelay = 0.35 + Math.random() * 1.4;
        bolt.strike();
      }
    }
    if (st.thunderDelay >= 0) {
      st.thunderDelay -= dt;
      if (st.thunderDelay < 0 && onThunder) onThunder();
    }
    st.flash = Math.max(0, st.flash - dt * 3.2);
    const flicker = st.flash > 0 ? st.flash * (0.55 + 0.45 * Math.sin(elapsed * 70)) : 0;
    bolt.line.visible = st.flash > 0.45;

    // --- Sky colours ---
    cTop.copy(PAL.nightTop).lerp(PAL.dayTop, dayF).lerp(PAL.duskTop, duskF * 0.7);
    cHor.copy(PAL.nightHorizon).lerp(PAL.dayHorizon, dayF).lerp(PAL.duskHorizon, duskF * 0.85);
    cGrey.copy(PAL.greyNight).lerp(PAL.greyDay, dayF);
    cTop.lerp(cTmp.copy(cGrey).multiplyScalar(0.6), w.overcast * 0.92);
    cHor.lerp(cGrey, w.overcast * 0.88);

    const u = sky.uniforms;
    u.topColor.value.copy(cTop);
    u.horizonColor.value.copy(cHor);
    u.sunDir.value.copy(sunDir);
    u.sunColor.value.copy(PAL.sunWarm).lerp(PAL.sunWhite, smoothstep(sunY, 0.08, 0.5));
    u.sunVis.value = (1 - w.overcast * 0.95) * smoothstep(sunY, -0.08, 0.02);
    u.moonVis.value = (1 - w.overcast * 0.95) * smoothstep(-sunY, -0.02, 0.12);
    u.flash.value = flicker;
    sky.group.position.copy(camera.position);
    sky.starMat.opacity = nightF * (1 - w.overcast) * 0.9;
    sky.group.children[1].rotation.y = elapsed * 0.004;

    fog.color.copy(cHor);
    fog.density = w.fog * (1 + nightF * 0.25);
    scene.background.copy(cHor);

    // --- Lights ---
    const sunUp = sunY > 0;
    lightDir.copy(sunDir);
    if (!sunUp) lightDir.negate();
    lightDir.y = Math.max(lightDir.y, 0.38);
    lightDir.normalize();
    dirLight.position.copy(lightDir).multiplyScalar(75 * worldScale);
    const sunI = smoothstep(sunY, 0.0, 0.3) * 1.75 * (1 - w.overcast * 0.7);
    const moonI = smoothstep(-sunY, 0.0, 0.25) * 0.75 * (1 - w.overcast * 0.35);
    // floodlights: never let the park itself drop below a playable brightness
    const flood = 1 - smoothstep(Math.abs(sunY), 0.05, 0.4);
    dirLight.intensity = Math.max(sunUp ? sunI : moonI, 0.55 * flood) + flicker * 2.2;
    if (sunUp) dirLight.color.copy(PAL.sunWarm).lerp(PAL.sunWhite, smoothstep(sunY, 0.1, 0.55));
    else dirLight.color.copy(PAL.moon);

    hemi.color.copy(cHor).lerp(cTop, 0.45).lerp(PAL.white, 0.25);
    hemi.groundColor.copy(PAL.groundNight).lerp(PAL.groundDay, dayF);
    hemi.intensity = lerp(0.7, 0.95, dayF) * (1 - w.overcast * 0.18) + flood * 0.4 + flicker * 1.6;
    if (renderer) renderer.toneMappingExposure = lerp(1.0, 1.15, dayF);
    if (st.worldMode === 'space') {
      // a moon base is lit by its own floodlights under a black sky
      hemi.color.setHex(0xa7b0ff);
      hemi.groundColor.setHex(0x2a2540);
      hemi.intensity = Math.max(hemi.intensity, 1.15);
      dirLight.color.setHex(0xdfe4ff);
      dirLight.intensity = Math.max(dirLight.intensity, 1.25);
      sky.starMat.opacity = 1;
      fog.density = Math.min(fog.density, 0.0012);
    }

    // --- Clouds ---
    cloudSpin.rotation.y += dt * 0.0035 * (0.6 + w.wind);
    cTmp.copy(cHor).lerp(PAL.white, 0.25 + 0.6 * dayF).lerp(cGrey, w.overcast * 0.8);
    cloudsBase.mat.color.copy(cTmp);
    cloudsBase.mat.emissive.copy(cTmp).multiplyScalar(0.28);
    cTmp.lerp(cGrey, 0.5).multiplyScalar(lerp(1, 0.62, w.overcast));
    cloudsHeavy.mat.color.copy(cTmp);
    cloudsHeavy.mat.emissive.copy(cTmp).multiplyScalar(0.3 + flicker * 1.5);
    cloudsHeavy.mat.opacity = clamp(w.cover * 1.1, 0, 0.96);
    cloudsHeavy.mesh.visible = w.cover > 0.02;

    // --- City, lamps, landmarks ---
    const lightsOn = smoothstep(nightF + w.overcast * 0.35, 0.35, 0.8);
    skyline.update(dt, elapsed, dayF, lightsOn, st.snowCover);
    st.lightsOn = lightsOn;
    st.dayF = dayF;
    props.bulbMat.color.copy(PAL.lampOff).lerp(PAL.lampOn, lightsOn);
    bridges.bulbMat.color.copy(props.bulbMat.color);
    boats.lightMat.color.copy(props.bulbMat.color);
    waterAndBridges.update(elapsed);
    props.update(elapsed, w.wind, lightsOn);
    scene.environmentIntensity = lerp(0.08, 0.32, dayF) * (1 - w.overcast * 0.35);

    // --- River: reflects the same sky the dome draws ---
    const wu = water.uniforms;
    wu.time.value = elapsed;
    wu.topColor.value.copy(cTop);
    wu.horizonColor.value.copy(cHor);
    wu.sunDir.value.copy(sunDir);
    wu.sunColor.value.copy(u.sunColor.value);
    wu.sunVis.value = u.sunVis.value;
    wu.moonVis.value = u.moonVis.value;
    wu.fogColor.value.copy(fog.color);
    wu.fogDensity.value = fog.density;
    wu.rain.value = w.rain;
    wu.wind.value = w.wind;
    wu.ambient.value = lerp(0.25, 1, dayF) * (1 - w.overcast * 0.4);
    wu.cityGlow.value = lightsOn;
    wu.flash.value = flicker;
    ferris.bulbMat.color.copy(PAL.lampOff).lerp(cTmp.setHSL((elapsed * 0.05) % 1, 0.75, 0.62), lightsOn);
    ferris.wheel.rotation.z += dt * 0.07;
    for (const gdl of ferris.gondolas) {
      gdl.rotation.z = -ferris.wheel.rotation.z;
      gdl.children[0].material.emissiveIntensity = lightsOn * 0.35;
    }
    searchlights.mat.opacity = lightsOn * 0.085 * (1 - w.fog * 20);
    searchlights.group.visible = searchlights.mat.opacity > 0.004;
    for (const beam of searchlights.beams) {
      const ph = beam.userData.phase;
      beam.rotation.x = Math.sin(elapsed * 0.31 + ph) * 0.42;
      beam.rotation.z = Math.cos(elapsed * 0.23 + ph * 1.3) * 0.42;
    }

    const calm = w.rain < 0.15 && w.snow < 0.15 && w.fog < 0.009;
    st.lift = clamp(st.lift + (calm ? dt * 0.08 : -dt * 0.12), 0, 1);
    balloons.group.visible = st.lift > 0.01;
    const liftE = st.lift * st.lift * (3 - 2 * st.lift);
    for (const b of balloons.items) {
      const a = elapsed * b.sp + b.ph;
      b.obj.position.set(Math.cos(a) * b.r, lerp(-30, b.h + Math.sin(elapsed * 0.4 + b.ph) * 3, liftE), Math.sin(a) * b.r);
      b.obj.rotation.y = elapsed * 0.1 + b.ph;
    }

    // --- Ground response: wet shine and settling snow ---
    if (floorMaterial) {
      floorMaterial.roughness = lerp(floorBase.roughness, 0.3, st.wetness);
      floorMaterial.metalness = lerp(floorBase.metalness, 0.38, st.wetness);
      floorMaterial.color.copy(floorBase.color).multiplyScalar(lerp(1, 0.72, st.wetness)).lerp(PAL.snow, st.snowCover * 0.2);
    }
    grounds.grassMat.emissiveIntensity = st.snowCover * 0.55 * (0.2 + dayF * 0.8);
    grounds.apronMat.color.copy(apronBase).lerp(PAL.snow, st.snowCover * 0.6);
    grounds.apronMat.roughness = lerp(0.88, 0.4, st.wetness);
    grounds.roadMat.roughness = lerp(0.82, 0.3, st.wetness);
    props.leafMat.emissiveIntensity = st.snowCover * 0.4 * (0.25 + dayF * 0.75);
    skyline.roofMat.color.copy(roofBase).lerp(PAL.snow, st.snowCover * 0.8);

    // --- Rain ---
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    rain.lines.visible = w.rain > 0.03;
    if (rain.lines.visible) {
      const n = Math.floor(rain.count * clamp(w.rain, 0, 1));
      const windX = w.wind * 1.4;
      const d = rain.drops;
      const p = rain.pos;
      for (let i = 0; i < n; i++) {
        const o = i * 4;
        d[o] += windX * dt;
        d[o + 1] -= d[o + 3] * dt;
        if (d[o + 1] < 0) d[o + 1] += 40;
        if (d[o] - cx > 35) d[o] -= 70;
        else if (d[o] - cx < -35) d[o] += 70;
        if (d[o + 2] - cz > 35) d[o + 2] -= 70;
        else if (d[o + 2] - cz < -35) d[o + 2] += 70;
        const y = d[o + 1] + Math.max(0, cy - 12);
        const j = i * 6;
        p[j] = d[o];
        p[j + 1] = y;
        p[j + 2] = d[o + 2];
        p[j + 3] = d[o] + windX * 0.035;
        p[j + 4] = y + 1.15;
        p[j + 5] = d[o + 2];
      }
      rain.geo.setDrawRange(0, n * 2);
      rain.geo.attributes.position.needsUpdate = true;
      rain.mat.opacity = 0.2 + 0.3 * w.rain + dayF * 0.1;
    }

    // --- Snow ---
    snow.points.visible = w.snow > 0.03;
    if (snow.points.visible) {
      const n = Math.floor(snow.count * clamp(w.snow, 0, 1));
      const p = snow.pos;
      for (let i = 0; i < n; i++) {
        const o = i * 3;
        const sd = snow.seeds[i];
        p[o] += (Math.sin(elapsed * 0.9 + sd) * 0.9 + w.wind * 0.6) * dt;
        p[o + 2] += Math.cos(elapsed * 0.7 + sd * 1.7) * 0.9 * dt;
        p[o + 1] -= (2.6 + (sd % 1) * 1.8) * dt;
        if (p[o + 1] < 0) p[o + 1] += 40;
        if (p[o] - cx > 35) p[o] -= 70;
        else if (p[o] - cx < -35) p[o] += 70;
        if (p[o + 2] - cz > 35) p[o + 2] -= 70;
        else if (p[o + 2] - cz < -35) p[o + 2] += 70;
      }
      snow.points.position.y = Math.max(0, cy - 12);
      snow.geo.setDrawRange(0, n);
      snow.geo.attributes.position.needsUpdate = true;
      snow.mat.opacity = 0.9 * clamp(w.snow * 1.5, 0, 1);
    }

    st.rainLevel = w.rain;

    // world modes: the city (stadium, ice, desert), open countryside (woods) or deep space (moon base)
    if (st.worldMode !== 'city') {
      skyline.group.visible = false;
      props.group.visible = false;
      ferris.group.visible = false;
      searchlights.group.visible = false;
      waterAndBridges.group.visible = false;
      grounds.group.visible = false; // themed worlds lay their own ground
      if (st.worldMode === 'space') {
        cloudSpin.visible = false;
        balloons.group.visible = false;
      }
    }
  }

  return {
    update,
    setWeather,
    /** Themed arenas bring their own trees and dressing; hide the plaza's palms, flags and lamps. */
    /** 'city' (default), 'wild' (countryside, no city) or 'space' (no ground, clouds or city; starry sky). */
    setWorldMode(mode) {
      st.worldMode = mode;
      if (mode === 'city') {
        skyline.group.visible = true;
        props.group.visible = st.plazaProps;
        ferris.group.visible = true;
        waterAndBridges.group.visible = true;
        grounds.group.visible = true;
        cloudSpin.visible = true;
      } else if (mode === 'wild') {
        grounds.group.visible = true;
        cloudSpin.visible = true;
      }
    },
    setPlazaProps(on) {
      st.plazaProps = on;
      props.group.visible = on;
    },
    cycleWeather,
    skipTime,
    setTime,
    timeLabel,
    pauseCycle(paused = true) {
      st.timePaused = paused;
    },
    get weather() {
      return st.weather;
    },
    get rainLevel() {
      return st.rainLevel;
    },
    get wind() {
      return st.cur.wind;
    },
    get lightsOn() {
      return st.lightsOn;
    },
  };
}
