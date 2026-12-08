import * as THREE from 'three';

const textureLoader = new THREE.TextureLoader();
const textureCache = new Map();

export function getCharacterTexture(name) {
  if (textureCache.has(name)) return textureCache.get(name);
  const tex = textureLoader.load(`${import.meta.env.BASE_URL}characters/${encodeURIComponent(name)}.png`);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(name, tex);
  return tex;
}

/**
 * Pixelated character sprite riding a chunky 3D skateboard.
 */
export function createSkaterMesh({
  character = 'Baggy',
  deckColor = 0x1e293b,
  accentColor = 0xb4e855,
} = {}) {
  const root = new THREE.Group();
  const boardPivot = new THREE.Group();
  boardPivot.position.y = 0.22;
  root.add(boardPivot);

  // Chunky pixel-styled skateboard deck
  const deckGeo = new THREE.BoxGeometry(0.68, 0.09, 2.0);
  const deckMat = new THREE.MeshStandardMaterial({ color: deckColor, roughness: 0.55 });
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.castShadow = true;
  boardPivot.add(deck);

  // Neon pixel grip stripe
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.095, 1.8),
    new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.45 })
  );
  boardPivot.add(stripe);

  // Blocky pixel wheels
  const wheelGeo = new THREE.BoxGeometry(0.14, 0.2, 0.2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  for (const [wx, wz] of [
    [-0.28, 0.65],
    [0.28, 0.65],
    [-0.28, -0.65],
    [0.28, -0.65],
  ]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, -0.11, wz);
    boardPivot.add(w);
  }

  // Pixel character sprite standing on the board
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.28;
  root.add(bodyGroup);

  const spriteMat = new THREE.SpriteMaterial({
    map: getCharacterTexture(character),
    transparent: true,
    alphaTest: 0.1,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(2.05, 2.05, 1);
  sprite.position.y = 1.02;
  bodyGroup.add(sprite);

  function setCharacter(nextName) {
    spriteMat.map = getCharacterTexture(nextName);
    spriteMat.needsUpdate = true;
  }

  return { root, boardPivot, bodyGroup, sprite, setCharacter };
}

/**
 * Autonomous AI pixel skaters cruising around the globe plaza.
 */
export function createGhostSkaters(scene) {
  const configs = [
    { name: '@copycat_ghost', character: 'Copycat-Ghost', accent: 0x38bdf8, radius: 16, speed: 0.55, phase: 0.0 },
    { name: '@dj_gloop', character: 'DJ-Gloop', accent: 0xf43f5e, radius: 24, speed: -0.42, phase: 1.7 },
    { name: '@master_wizard', character: 'Master-Wizard', accent: 0xa855f7, radius: 33, speed: 0.36, phase: 3.1 },
    { name: '@sunny', character: 'Sunny', accent: 0xf59e0b, radius: 20, speed: -0.48, phase: 4.5 },
  ];

  const layer = document.getElementById('labels-layer');
  return configs.map((cfg) => {
    const mesh = createSkaterMesh({ character: cfg.character, accentColor: cfg.accent });
    scene.add(mesh.root);

    const tag = document.createElement('div');
    tag.className = 'skater-tag';
    tag.textContent = cfg.name;
    layer.appendChild(tag);

    return { ...cfg, mesh, tag };
  });
}
