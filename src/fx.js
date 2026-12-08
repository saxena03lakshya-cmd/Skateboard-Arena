import * as THREE from 'three';

/** Pooled spark bursts for landings, bails and unlocks. */
export function createSparks(scene, max = 320) {
  const pos = new Float32Array(max * 3);
  const col = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const dctx = dot.getContext('2d');
  dctx.fillStyle = '#fff';
  dctx.beginPath();
  dctx.arc(16, 16, 14, 0, Math.PI * 2);
  dctx.fill();
  const mat = new THREE.PointsMaterial({
    map: new THREE.CanvasTexture(dot),
    size: 0.3,
    vertexColors: true,
    transparent: true,
    alphaTest: 0.5,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  for (let i = 0; i < max; i++) pos[i * 3 + 1] = -999;
  let cursor = 0;
  const c = new THREE.Color();

  function burst(x, y, z, count, color, speed = 7) {
    c.set(color);
    for (let n = 0; n < count; n++) {
      const i = cursor;
      cursor = (cursor + 1) % max;
      const a = Math.random() * Math.PI * 2;
      const up = 0.35 + Math.random() * 0.9;
      const s = speed * (0.4 + Math.random() * 0.8);
      pos[i * 3] = x;
      pos[i * 3 + 1] = y + 0.2;
      pos[i * 3 + 2] = z;
      vel[i * 3] = Math.cos(a) * s;
      vel[i * 3 + 1] = up * s;
      vel[i * 3 + 2] = Math.sin(a) * s;
      const k = 0.7 + Math.random() * 0.5;
      col[i * 3] = c.r * k;
      col[i * 3 + 1] = c.g * k;
      col[i * 3 + 2] = c.b * k;
      life[i] = 0.5 + Math.random() * 0.5;
    }
  }

  function update(dt) {
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const o = i * 3;
      if (life[i] <= 0) {
        pos[o + 1] = -999;
        continue;
      }
      vel[o + 1] -= 22 * dt;
      pos[o] += vel[o] * dt;
      pos[o + 1] += vel[o + 1] * dt;
      pos[o + 2] += vel[o + 2] * dt;
      if (pos[o + 1] < 0.05) {
        pos[o + 1] = 0.05;
        vel[o + 1] *= -0.35;
      }
      const fade = Math.min(1, life[i] * 3);
      col[o] *= 0.985 + fade * 0.015;
      col[o + 1] *= 0.985 + fade * 0.015;
      col[o + 2] *= 0.985 + fade * 0.015;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  return { burst, update };
}
