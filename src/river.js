import * as THREE from 'three';

const { lerp, clamp, smoothstep } = THREE.MathUtils;

export const RIVER = { halfWidth: 52, bank: 9, depth: 3.2, waterY: -0.7, clear: 64 };

/** Centre line of the water channel (world z) for a given world x. */
export function riverCenter(x) {
  return 172 + 7 * Math.sin(x / 95);
}

export const BRIDGES = [
  { kind: 'cable', x: 85, span: 122, width: 10, rise: 3.6, y0: 1.6, ramp: 14, topY: 38, roadFrom: 60 },
  { kind: 'arch', x: -70, span: 116, width: 8.5, rise: 2.4, y0: 2.7, ramp: 20, roadFrom: 78 },
];

/** True where trees and buildings must stay away from the water and bridge approaches. */
export function riverBlocked(x, z, rad = 0) {
  if (Math.abs(z - riverCenter(x)) < RIVER.clear + rad) return true;
  for (const b of BRIDGES) if (z > b.roadFrom - 4 && Math.abs(x - b.x) < b.width / 2 + 4 + rad) return true;
  return false;
}

/* ---------- Ground with carved coastal channel, golden beach & quay ---------- */

export function createRiverGround() {
  const grass = new THREE.Color(0x438248);
  const sand = new THREE.Color(0xd2a66e);
  const bed = new THREE.Color(0x165b6e);
  const hw = RIVER.halfWidth;
  const section = [
    [-(hw + 16), 0, grass],
    [-(hw + 10), 0, grass],
    [-(hw + 8), 0.05, sand],
    [-(hw + 5), 0.28, sand],
    [-(hw + 2.5), 0.72, bed],
    [-hw, 1, bed],
    [0, 1, bed],
    [hw, 1, bed],
    [hw + 2.5, 0.72, bed],
    [hw + 5, 0.28, sand],
    [hw + 8, 0.05, sand],
    [hw + 10, 0, grass],
    [hw + 16, 0, grass],
  ];
  const cols = section.length + 2;
  const pos = [];
  const col = [];
  const idx = [];
  const E = 520;
  const step = 8;
  const stations = Math.floor((E * 2) / step) + 1;
  for (let s = 0; s < stations; s++) {
    const x = -E + s * step;
    const c = riverCenter(x);
    pos.push(x, -0.08, -E);
    col.push(grass.r, grass.g, grass.b);
    for (const [off, d, cl] of section) {
      pos.push(x, -0.08 - RIVER.depth * d, c + off);
      col.push(cl.r, cl.g, cl.b);
    }
    pos.push(x, -0.08, E);
    col.push(grass.r, grass.g, grass.b);
  }
  for (let s = 0; s < stations - 1; s++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = s * cols + j;
      const b = a + cols;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, emissive: 0xdfe6ee, emissiveIntensity: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/* ---------- Stylized Coastal Turquoise Water Shader ---------- */

export function createWater() {
  const half = RIVER.halfWidth + 7.5;
  const pos = [];
  const shore = [];
  const idx = [];
  const E = 520;
  const step = 8;
  const stations = Math.floor((E * 2) / step) + 1;
  const offs = [-1, -0.7, 0, 0.7, 1];
  for (let s = 0; s < stations; s++) {
    const x = -E + s * step;
    const c = riverCenter(x);
    for (const o of offs) {
      pos.push(x, RIVER.waterY, c + o * half);
      shore.push(Math.abs(o));
    }
  }
  for (let s = 0; s < stations - 1; s++) {
    for (let j = 0; j < offs.length - 1; j++) {
      const a = s * offs.length + j;
      const b = a + offs.length;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('shore', new THREE.Float32BufferAttribute(shore, 1));
  geo.setIndex(idx);

  const uniforms = {
    time: { value: 0 },
    topColor: { value: new THREE.Color() },
    horizonColor: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunColor: { value: new THREE.Color() },
    sunVis: { value: 1 },
    moonVis: { value: 0 },
    fogColor: { value: new THREE.Color() },
    fogDensity: { value: 0.002 },
    rain: { value: 0 },
    wind: { value: 1 },
    ambient: { value: 1 },
    cityGlow: { value: 0 },
    flash: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float shore;
      varying vec3 vWorld;
      varying float vShore;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vShore = shore;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float sunVis;
      uniform float moonVis;
      uniform vec3 fogColor;
      uniform float fogDensity;
      uniform float rain;
      uniform float wind;
      uniform float ambient;
      uniform float cityGlow;
      uniform float flash;
      varying vec3 vWorld;
      varying float vShore;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      vec2 wave(vec2 p, vec2 dir, float freq, float speed, float amp) {
        float ph = dot(p, dir) * freq + time * speed;
        return dir * (cos(ph) * amp * freq);
      }

      void main() {
        vec2 p = vWorld.xz;
        float chop = 0.6 + wind * 0.12;
        vec2 g = vec2(0.0);
        g += wave(p, normalize(vec2(1.0, 0.25)), 0.16, 0.9, 0.42 * chop);
        g += wave(p, normalize(vec2(0.8, -0.6)), 0.37, 1.3, 0.2 * chop);
        g += wave(p, normalize(vec2(0.3, 1.0)), 0.83, 1.9, 0.085 * chop);
        g += wave(p, normalize(vec2(-0.5, 0.86)), 1.9, 2.6, 0.035 * chop);
        g += wave(p, normalize(vec2(0.9, 0.44)), 3.7, 3.4, 0.016 * (chop + rain * 2.5));

        if (rain > 0.02) {
          vec2 cell = floor(p * 0.55);
          vec2 f = fract(p * 0.55) - 0.5;
          float h = hash(cell);
          float t = fract(time * (0.7 + h * 0.6) + h * 7.0);
          vec2 c = vec2(hash(cell + 3.1), hash(cell + 9.7)) * 0.5 - 0.25;
          float d = length(f - c);
          float ring = sin((d - t * 0.45) * 60.0) * smoothstep(0.06, 0.0, abs(d - t * 0.45)) * (1.0 - t);
          g += normalize(f - c + 0.0001) * ring * 0.5 * rain;
        }

        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 toCam = cameraPosition - vWorld;
        float dist = length(toCam);
        vec3 V = toCam / dist;
        vec3 R = reflect(-V, n);
        R.y = abs(R.y);

        vec3 sky = mix(horizonColor, topColor, pow(R.y, 0.5));
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
        // Coastal turquoise water in daylight, deep slate-teal at night
        vec3 turquoise = mix(vec3(0.018, 0.09, 0.13), vec3(0.04, 0.58, 0.76), clamp(ambient, 0.0, 1.0));
        vec3 shallows = mix(vec3(0.03, 0.14, 0.18), vec3(0.16, 0.84, 0.92), clamp(ambient, 0.0, 1.0));
        vec3 waterBase = mix(turquoise, shallows, smoothstep(0.55, 0.96, vShore));
        vec3 col = mix(waterBase, sky, clamp(fres * 0.55 + 0.06, 0.0, 1.0));

        float sd = max(dot(R, sunDir), 0.0);
        col += sunColor * sunVis * (pow(sd, 240.0) * 2.2 + pow(sd, 24.0) * 0.14);
        float md = max(dot(R, -sunDir), 0.0);
        col += vec3(0.6, 0.7, 1.0) * moonVis * (pow(md, 160.0) * 0.9 + pow(md, 18.0) * 0.05);

        float streak = smoothstep(0.55, 1.0, sin(p.x * 0.31 + n.x * 9.0) * 0.5 + 0.5) * smoothstep(0.2, 1.0, hash(floor(p.xx * 0.31 / 6.2831)));
        col += vec3(1.0, 0.72, 0.36) * cityGlow * streak * 0.16 * (0.4 + fres);
        col += vec3(0.5, 0.56, 0.7) * flash * 0.5;

        // Crisp multi-band coastal surf foam along the shoreline (matching reference beach)
        float lap = vShore + sin(p.x * 0.35 + time * 1.4) * 0.018 + (g.x + g.y) * 0.04;
        float foamOuter = smoothstep(0.91, 0.955, lap) * (1.0 - smoothstep(0.985, 1.0, lap));
        float foamInner = smoothstep(0.79, 0.815, lap) * (1.0 - smoothstep(0.835, 0.86, lap));
        float foam = clamp(foamOuter + foamInner * 0.65, 0.0, 1.0);
        col = mix(col, vec3(0.94, 0.98, 1.0) * (0.3 + ambient * 0.7), foam * 0.82);
        float alpha = mix(0.96, 0.45, smoothstep(0.84, 0.98, lap));

        float fogF = 1.0 - exp(-fogDensity * fogDensity * dist * dist);
        col = mix(col, fogColor, fogF);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}

/* ---------- Bridges, Quay Retaining Walls & Wooden Pier ---------- */

function placeAlong(mesh, startIndex, samples, lateralX, yOffset, cx, cz, thicknessY) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  let i = startIndex;
  for (let k = 0; k < samples.length - 1; k++) {
    const a = samples[k];
    const b = samples[k + 1];
    const du = b.u - a.u;
    const dy = b.y - a.y;
    e.set(-Math.atan2(dy, du), 0, 0);
    q.setFromEuler(e);
    p.set(cx + lateralX, (a.y + b.y) / 2 + yOffset - thicknessY / 2, cz + (a.u + b.u) / 2);
    s.set(1, 1, Math.hypot(du, dy) + 0.06);
    m.compose(p, q, s);
    mesh.setMatrixAt(i++, m);
  }
  return i;
}

function createBridge(def, mats) {
  const group = new THREE.Group();
  const { x, span, width, rise } = def;
  const zc = riverCenter(x);
  const half = span / 2;
  const ramp = def.ramp;
  const y0 = def.y0;
  const deckY = (u) => {
    const a = Math.abs(u);
    if (a <= half) return y0 + rise * (1 - (u / half) * (u / half));
    return lerp(y0, -0.1, clamp((a - half) / ramp, 0, 1));
  };
  const N = 48;
  const samples = [];
  for (let i = 0; i <= N; i++) {
    const u = lerp(-half - ramp, half + ramp, i / N);
    samples.push({ u, y: deckY(u) });
  }

  const slab = new THREE.InstancedMesh(new THREE.BoxGeometry(width, 0.7, 1), mats.concrete, N);
  placeAlong(slab, 0, samples, 0, 0, x, zc, 0.7);
  slab.castShadow = true;
  slab.receiveShadow = true;
  const asphalt = new THREE.InstancedMesh(new THREE.BoxGeometry(width - 1.6, 0.06, 1), mats.road, N);
  placeAlong(asphalt, 0, samples, 0, 0.06, x, zc, 0.06);
  group.add(slab, asphalt);

  const railGeo = new THREE.BoxGeometry(0.12, 0.12, 1);
  const rails = new THREE.InstancedMesh(railGeo, mats.steel, N * 4);
  let ri = 0;
  for (const side of [-1, 1]) {
    ri = placeAlong(rails, ri, samples, side * (width / 2 - 0.25), 1.15, x, zc, 0.12);
    ri = placeAlong(rails, ri, samples, side * (width / 2 - 0.25), 0.65, x, zc, 0.12);
  }
  group.add(rails);
  const postGeo = new THREE.BoxGeometry(0.14, 1.15, 0.14).translate(0, 0.575, 0);
  const postCount = Math.floor((span + ramp * 2) / 2.4) * 2;
  const posts = new THREE.InstancedMesh(postGeo, mats.steel, postCount);
  const m = new THREE.Matrix4();
  let pi = 0;
  for (let k = 0; k < postCount / 2; k++) {
    const u = -half - ramp + 1.2 + k * 2.4;
    for (const side of [-1, 1]) {
      m.makeTranslation(x + side * (width / 2 - 0.25), deckY(u), zc + u);
      posts.setMatrixAt(pi++, m);
    }
  }
  group.add(posts);

  const lampUs = [-0.86, -0.6, -0.34, -0.1, 0.1, 0.34, 0.6, 0.86].map((f) => f * half);
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.13, 5.2, 6).translate(0, 2.6, 0);
  const poles = new THREE.InstancedMesh(poleGeo, mats.steel, lampUs.length * 2);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 8, 6), mats.bulb, lampUs.length * 2);
  let li = 0;
  for (const u of lampUs) {
    for (const side of [-1, 1]) {
      const px = x + side * (width / 2 - 0.25);
      m.makeTranslation(px, deckY(u), zc + u);
      poles.setMatrixAt(li, m);
      m.makeTranslation(px, deckY(u) + 5.4, zc + u);
      bulbs.setMatrixAt(li, m);
      li++;
    }
  }
  group.add(poles, bulbs);

  if (def.kind === 'cable') {
    const topY = def.topY;
    const ut = half * 0.5;
    const paint = mats.paint;
    for (const sgn of [-1, 1]) {
      const tz = zc + sgn * ut;
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.3, topY + 5.5, 1.7), paint);
        leg.position.set(x + side * (width / 2 + 0.75), (topY + 1 - 4.5) / 2, tz);
        leg.castShadow = true;
        group.add(leg);
      }
      for (const by of [topY - 0.6, topY * 0.62, deckY(sgn * ut) - 0.9]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 2.8, 1.1, 1.3), paint);
        beam.position.set(x, by, tz);
        group.add(beam);
      }
      const footing = new THREE.Mesh(new THREE.BoxGeometry(width + 5, 3.4, 4.5), mats.concrete);
      footing.position.set(x, -1.6, tz);
      group.add(footing);
    }
    const mid = deckY(0) + 2.6;
    const cableY = (u) => {
      const a = Math.abs(u);
      if (a <= ut) return mid + (topY - mid) * (a / ut) * (a / ut);
      const f = clamp((a - ut) / (half - ut), 0, 1);
      return lerp(topY, deckY(half) + 0.6, f) - Math.sin(f * Math.PI) * 2.2;
    };
    const hangerGeo = new THREE.CylinderGeometry(0.045, 0.045, 1, 4).translate(0, 0.5, 0);
    const hangUs = [];
    for (let u = -half + 3; u <= half - 3; u += 3) if (Math.abs(Math.abs(u) - ut) > 1.2) hangUs.push(u);
    const hangers = new THREE.InstancedMesh(hangerGeo, mats.steel, hangUs.length * 2);
    const sc = new THREE.Vector3();
    const q = new THREE.Quaternion();
    let hi = 0;
    for (const side of [-1, 1]) {
      const cx = x + side * (width / 2 + 0.75);
      const pts = [];
      for (let i = 0; i <= 96; i++) {
        const u = lerp(-half, half, i / 96);
        pts.push(new THREE.Vector3(cx, cableY(u), zc + u));
      }
      const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, 0.2, 5), paint);
      group.add(cable);
      for (const u of hangUs) {
        const base = deckY(u) + 0.2;
        sc.set(1, Math.max(0.2, cableY(u) - base), 1);
        m.compose(new THREE.Vector3(cx, base, zc + u), q, sc);
        hangers.setMatrixAt(hi++, m);
      }
    }
    group.add(hangers);
  } else {
    const shape = new THREE.Shape();
    const floorY = -3.4;
    const springY = -2.3;
    const r = 4.6;
    shape.moveTo(-half, floorY);
    for (const uc of [-48, -36, -24, -12, 0, 12, 24, 36, 48]) {
      shape.lineTo(uc - r, floorY);
      shape.lineTo(uc - r, springY);
      shape.absarc(uc, springY, r, Math.PI, 0, true);
      shape.lineTo(uc + r, floorY);
    }
    shape.lineTo(half, floorY);
    for (let i = 0; i <= 40; i++) {
      const u = lerp(half, -half, i / 40);
      shape.lineTo(u, deckY(u) - 0.5);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: width - 0.4, bevelEnabled: false, curveSegments: 14 });
    geo.translate(0, 0, -(width - 0.4) / 2);
    geo.rotateY(Math.PI / 2);
    const body = new THREE.Mesh(geo, mats.concrete);
    body.position.set(x, 0, zc);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    const parapet = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.95, 1), mats.concrete, N * 2);
    const k = placeAlong(parapet, 0, samples, width / 2 - 0.22, 0.95, x, zc, 0.95);
    placeAlong(parapet, k, samples, -(width / 2 - 0.22), 0.95, x, zc, 0.95);
    group.add(parapet);
    rails.visible = false;
    posts.visible = false;
  }

  const zA = zc - half - ramp;
  const zB = zc + half + ramp;
  for (const [z1, z2] of [
    [def.roadFrom, zA + 0.5],
    [zB - 0.5, 300],
  ]) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(width - 1.6, z2 - z1), mats.road);
    road.rotation.x = -Math.PI / 2;
    road.position.set(x, -0.035, (z1 + z2) / 2);
    group.add(road);
  }
  return group;
}

/**
 * Sweeping elevated concrete monorail viaduct + moving train across the mid-ground skyline (Screenshots 1, 2, 3, 5).
 */
function createElevatedViaduct(mats) {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-230, 18, 128),
    new THREE.Vector3(-125, 22, 118),
    new THREE.Vector3(-25, 25, 134),
    new THREE.Vector3(95, 24, 152),
    new THREE.Vector3(230, 19, 135),
  ]);

  // Curved viaduct beam (unscaled Y so TubeGeometry matches curve.getPointAt(t) exactly)
  const beamGeo = new THREE.TubeGeometry(curve, 96, 1.35, 6, false);
  const beam = new THREE.Mesh(beamGeo, mats.concrete);
  beam.castShadow = true;
  group.add(beam);

  // Support pylons anchored cleanly from ground/river up to beam underside
  const pylonGeo = new THREE.CylinderGeometry(0.95, 1.3, 1, 10).translate(0, 0.5, 0);
  const pylons = new THREE.InstancedMesh(pylonGeo, mats.concrete, 9);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < 9; i++) {
    const pt = curve.getPointAt((i + 0.5) / 9);
    const h = pt.y + 1.0;
    p.set(pt.x, -1.8, pt.z);
    s.set(1, h, 1);
    m.compose(p, q, s);
    pylons.setMatrixAt(i, m);
  }
  group.add(pylons);

  // Sleek white-and-blue commuter train resting directly atop the viaduct beam
  const train = new THREE.Group();
  const carMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.2 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.2, metalness: 0.5 });
  const cars = [];
  for (let c = 0; c < 3; c++) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 8.6), carMat);
    body.position.y = 2.15;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.7, 7.6), winMat);
    stripe.position.y = 2.35;
    car.add(body, stripe);
    train.add(car);
    cars.push(car);
  }
  group.add(train);

  function update(elapsed) {
    const baseT = (elapsed * 0.032) % 1;
    cars.forEach((car, i) => {
      const t = (baseT - i * 0.022 + 1) % 1;
      const pos = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      car.position.copy(pos);
      car.lookAt(pos.clone().add(tan));
    });
  }

  return { group, update };
}

/**
 * Clean concrete quay wall & wooden beach pier along the waterfront (Screenshots 9 & 14).
 */
function createQuayAndPier(mats) {
  const group = new THREE.Group();
  // Concrete architectural retaining quay wall along the stadium waterfront
  const quay = new THREE.Mesh(new THREE.BoxGeometry(156, 1.4, 2.6), mats.concrete);
  quay.position.set(0, 0.1, 107);
  quay.receiveShadow = true;
  group.add(quay);

  // Wooden coastal pier extending out onto the sandy beach (Screenshots 9 & 14)
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x9c6638, roughness: 0.85 });
  const pier = new THREE.Mesh(new THREE.BoxGeometry(14, 0.4, 22), woodMat);
  pier.position.set(-18, 0.05, 118);
  pier.receiveShadow = true;
  group.add(pier);

  const postGeo = new THREE.CylinderGeometry(0.24, 0.24, 3.2, 8);
  const posts = new THREE.InstancedMesh(postGeo, woodMat, 8);
  const m = new THREE.Matrix4();
  let pi = 0;
  for (const px of [-24, -12]) {
    for (const pz of [110, 116, 122, 127]) {
      m.makeTranslation(px, -1.2, pz);
      posts.setMatrixAt(pi++, m);
    }
  }
  group.add(posts);
  return group;
}

export function createBridges(roadMat) {
  const mats = {
    road: roadMat,
    concrete: new THREE.MeshStandardMaterial({ color: 0xc8c0b4, roughness: 0.78 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.7 }),
    paint: new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45, metalness: 0.25 }),
    bulb: new THREE.MeshBasicMaterial({ color: 0x4a4840 }),
  };
  const group = new THREE.Group();
  for (const def of BRIDGES) group.add(createBridge(def, mats));
  const viaduct = createElevatedViaduct(mats);
  const quay = createQuayAndPier(mats);
  group.add(viaduct.group, quay);
  return { group, bulbMat: mats.bulb, update: viaduct.update };
}

/* ---------- Boats ---------- */

export function createBoats() {
  const group = new THREE.Group();
  const lightMat = new THREE.MeshBasicMaterial({ color: 0x4a4840 });
  const defs = [
    { hull: 0xef4444, len: 9, speed: 5.5, off: -10, phase: 0, sail: true },
    { hull: 0x2563eb, len: 6.8, speed: -4, off: 11, phase: 190, sail: false },
    { hull: 0xf8fafc, len: 5.5, speed: 3.4, off: 2, phase: 420, sail: true },
  ];
  const items = defs.map((d) => {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(d.len, 1.1, d.len * 0.32), new THREE.MeshStandardMaterial({ color: d.hull, roughness: 0.6 }));
    hull.position.y = 0.25;
    const bow = new THREE.Mesh(new THREE.ConeGeometry(d.len * 0.16, d.len * 0.3, 4), hull.material);
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.x = Math.PI / 4;
    bow.scale.set(1, 1, 0.55);
    bow.position.set(d.len * 0.62, 0.25, 0);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(d.len * 0.34, 1.2, d.len * 0.24), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 }));
    cabin.position.set(-d.len * 0.12, 1.35, 0);
    if (d.sail) {
      const sail = new THREE.Mesh(
        new THREE.ConeGeometry(d.len * 0.28, d.len * 0.9, 3),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })
      );
      sail.position.set(0, d.len * 0.52, 0);
      boat.add(sail);
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 5), lightMat);
    lamp.position.set(-d.len * 0.12, 2.25, 0);
    boat.add(hull, bow, cabin, lamp);
    group.add(boat);
    return { ...d, obj: boat };
  });
  function update(elapsed) {
    for (const b of items) {
      const range = 620;
      const x = ((b.phase + elapsed * b.speed) % range + range) % range - range / 2;
      const z = riverCenter(x) + b.off;
      const dz = riverCenter(x + 1) - riverCenter(x);
      b.obj.position.set(x, RIVER.waterY + Math.sin(elapsed * 1.3 + b.phase) * 0.08, z);
      b.obj.rotation.y = -Math.atan2(dz, 1) + (b.speed < 0 ? Math.PI : 0);
      b.obj.rotation.z = Math.sin(elapsed * 0.9 + b.phase) * 0.03;
    }
  }
  return { group, lightMat, update };
}

/**
 * WaterAndBridges composite module.
 */
export function createWaterAndBridges(roadMat) {
  const water = createWater();
  const bridges = createBridges(roadMat);
  const boats = createBoats();
  const group = new THREE.Group();
  group.rotation.y = Math.PI; // coastal channel & viaduct span the open (-z) waterfront
  group.add(water.mesh, bridges.group, boats.group);

  return {
    group,
    water,
    bridges,
    boats,
    update(elapsed) {
      bridges.update(elapsed);
      boats.update(elapsed);
    },
  };
}

export { smoothstep };
