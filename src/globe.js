import * as THREE from 'three';

function makeGlobeTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Deep cobalt/obsidian globe background (matches Screenshots 1 & 2)
  ctx.fillStyle = '#090e1c';
  ctx.fillRect(0, 0, 1024, 512);

  // Stylized cobalt ocean/continent patches
  ctx.fillStyle = '#1d4ed8';
  const blobs = [
    [180, 180, 95, 70],
    [320, 310, 70, 90],
    [540, 175, 110, 80],
    [660, 290, 85, 65],
    [820, 220, 90, 95],
  ];
  for (const [x, y, rx, ry] of blobs) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wrapped orbital typography bands ("PIXEL PLAZA · SHRED BAY · TRICKS PER MINUTE")
  const drawBand = (y, h, bg, fg, text, font) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, y, 1024, h);
    ctx.fillStyle = fg;
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 24, y + h / 2);
  };

  drawBand(96, 36, '#0f172a', '#e2e8f0', 'TRICKS PER MINUTE 4,280  ·  TRICKS PER MINUTE 4,280  ·  ', '800 22px Inter, sans-serif');
  drawBand(152, 84, '#060911', '#f8fafc', 'PIXEL PLAZA  ·  PIXEL PLAZA', '900 62px Inter, sans-serif');
  drawBand(248, 36, '#1e293b', '#b4e855', 'PEAK COMBO STREAK 64X  ·  PEAK COMBO STREAK 64X  ·  ', '800 20px Inter, sans-serif');
  drawBand(296, 92, '#090d16', '#93c5fd', 'SHRED BAY  ·  SHRED BAY  ·  ', '900 68px Inter, sans-serif');

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Central Orbital Arena Globe with wrapped kinetic typography bands and light arcs.
 * Preserves collisionRadius: 8.8.
 */
export function createSalesGlobe() {
  const group = new THREE.Group();
  group.position.set(0, 0, 0);

  // Clean architectural concrete + brushed-steel pedestal
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(8.2, 9.0, 1.1, 32),
    new THREE.MeshStandardMaterial({ color: 0xc2b29d, roughness: 0.72, metalness: 0.12 })
  );
  base.position.y = 0.55;
  base.receiveShadow = true;
  base.castShadow = true;
  group.add(base);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(8.3, 0.16, 16, 64),
    new THREE.MeshStandardMaterial({ color: 0x95bf47, emissive: 0x95bf47, emissiveIntensity: 1.1 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.14;
  group.add(ring);

  const radius = 5.6;
  const globeGroup = new THREE.Group();
  globeGroup.position.y = 7.6;
  group.add(globeGroup);

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 36),
    new THREE.MeshStandardMaterial({
      map: makeGlobeTexture(),
      roughness: 0.35,
      metalness: 0.15,
      emissive: 0x0f172a,
      emissiveIntensity: 0.35,
    })
  );
  sphere.castShadow = true;
  globeGroup.add(sphere);

  // Golden crown finial ring on top of globe (visible in Screenshot 1)
  const crown = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.16, 10, 24),
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.3, metalness: 0.65 })
  );
  crown.position.y = radius + 0.5;
  globeGroup.add(crown);

  const cityHubs = [
    [40.7, -74.0],
    [51.5, -0.1],
    [35.7, 139.7],
    [-33.8, 151.2],
    [43.6, -79.4],
    [52.5, 13.4],
    [1.35, 103.8],
    [-23.5, -46.6],
  ];
  const latLonToVec = (lat, lon, r) => {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lon + 180) * (Math.PI / 180);
    return new THREE.Vector3(
      -r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta)
    );
  };

  const arcs = [];
  const arcColors = [0xb4e855, 0x38bdf8, 0xfacc15];
  for (let i = 0; i < 10; i++) {
    const a = cityHubs[i % cityHubs.length];
    const b = cityHubs[(i * 3 + 5) % cityHubs.length];
    const p1 = latLonToVec(a[0], a[1], radius * 1.02);
    const p2 = latLonToVec(b[0], b[1], radius * 1.02);
    const mid = p1.clone().add(p2).multiplyScalar(0.5).normalize().multiplyScalar(radius * 1.36);

    const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(curve.getPoints(32)),
      new THREE.LineBasicMaterial({ color: arcColors[i % arcColors.length], transparent: true, opacity: 0.72 })
    );
    globeGroup.add(line);

    const pulse = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 10),
      new THREE.MeshBasicMaterial({ color: arcColors[i % arcColors.length] })
    );
    globeGroup.add(pulse);
    arcs.push({ curve, pulse, phase: i * 0.25, speed: 0.34 + (i % 4) * 0.08 });
  }

  const globeLight = new THREE.PointLight(0x95bf47, 16, 40, 1.5);
  globeLight.position.set(0, 7.6, 0);
  group.add(globeLight);

  return {
    group,
    collisionRadius: 8.8,
    update(dt, elapsed) {
      globeGroup.rotation.y += dt * 0.2;
      for (const arc of arcs) {
        const t = (elapsed * arc.speed + arc.phase) % 1;
        arc.pulse.position.copy(arc.curve.getPointAt(t));
      }
    },
  };
}
