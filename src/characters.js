/**
 * Playable skaters: the Ultimate Monsters pack by Quaternius (CC0), one GLB per monster in
 * public/monsters/<id>.glb with a picker thumbnail in public/monsters/thumbs/<id>.png.
 * Ids are "<group>-<Name>"; groups are blob (small hoppers), big (tall runners) and flying.
 *
 * Order matters: it is the unlock order. The first six are free, then prices climb.
 */
const ROSTER = [
  // free
  'space-Astronaut_FinnTheFrog', 'blob-Cat', 'blob-Dog', 'blob-Chicken', 'blob-PinkBlob', 'flying-Glub', 'big-Frog',
  // blobs
  'blob-GreenBlob', 'blob-Mushnub', 'blob-Birb', 'blob-Pigeon', 'blob-Fish', 'blob-Alien', 'blob-Cactoro',
  'blob-Orc', 'blob-Ninja', 'blob-Yeti', 'blob-Wizard', 'blob-GreenSpikyBlob', 'blob-Mushnub_Evolved',
  // space crew and aliens
  'space-Astronaut_BarbaraTheBee', 'space-Enemy_ExtraSmall', 'space-Astronaut_RaeTheRedPanda', 'space-Enemy_Small',
  'space-Astronaut_FernandoTheFlamingo', 'space-Enemy_Flying', 'space-Enemy_Large',
  // flyers
  'flying-Pigeon', 'flying-Armabee', 'flying-Alpaking', 'flying-Goleling', 'flying-Ghost', 'flying-Squidle',
  'flying-Hywirl', 'flying-Tribal',
  // big
  'big-Bunny', 'big-Birb', 'big-Fish', 'big-Cactoro', 'big-Alien', 'big-Dino', 'big-Monkroose', 'big-Ninja',
  'big-Orc', 'big-Yeti', 'big-Tribal', 'big-MushroomKing',
  // mechs
  'space-Mech_FinnTheFrog', 'space-Mech_BarbaraTheBee', 'space-Mech_RaeTheRedPanda', 'space-Mech_FernandoTheFlamingo',
  // evolved and boss tier
  'flying-Glub_Evolved', 'flying-Armabee_Evolved', 'flying-Alpaking_Evolved', 'flying-Goleling_Evolved',
  'flying-Ghost_Skull', 'flying-Demon', 'big-Orc_Skull', 'big-Demon', 'big-BlueDemon', 'flying-Dragon',
  'flying-Dragon_Evolved',
];

const PRETTY = {
  PinkBlob: 'Pink Blob',
  GreenBlob: 'Green Blob',
  GreenSpikyBlob: 'Spiky Blob',
  MushroomKing: 'Mushroom King',
  BlueDemon: 'Blue Demon',
};

function baseName(raw) {
  const [core, suffix] = raw.split('_');
  return (PRETTY[core] || core) + (suffix ? ` ${suffix}` : '');
}

// space kit characters (Quaternius Ultimate Space Kit, CC0): which animation set each uses, and its name
const SPACE = {
  Astronaut: 'astro',
  Mech: 'mech',
  Enemy_Large: 'big',
  Enemy: 'flying',
};
const SPACE_NAMES = { Enemy_ExtraSmall: 'Alien Zip', Enemy_Small: 'Alien Buzz', Enemy_Flying: 'Alien Flyer', Enemy_Large: 'Alien Brute' };

export const MONSTERS = {};
for (const id of ROSTER) {
  const dash = id.indexOf('-');
  let group = id.slice(0, dash);
  const raw = id.slice(dash + 1);
  let name = baseName(raw);
  if (group === 'space') {
    const key = Object.keys(SPACE).find((k) => raw.startsWith(k));
    group = SPACE[key];
    name = SPACE_NAMES[raw] || raw.replace(/^(Astronaut|Mech)_(\w+?)The\w+$/, (_, kind, who) => `${kind === 'Astronaut' ? 'Astro' : 'Mech'} ${who}`);
  }
  MONSTERS[id] = { id, group, raw, name };
}
// the same creature can exist in two groups: tell them apart
for (const m of Object.values(MONSTERS)) {
  const twins = Object.values(MONSTERS).filter((o) => o !== m && o.raw === m.raw);
  if (!twins.length) continue;
  if (m.group === 'big') m.name = `Big ${m.name}`;
  else if (m.group === 'flying' && twins.some((t) => t.group === 'blob')) m.name = `Sky ${m.name}`;
}

export const CHARACTERS = ROSTER;
export const DEFAULT_CHARACTER = ROSTER[0];

export const isCharacter = (id) => Object.prototype.hasOwnProperty.call(MONSTERS, id);
export const displayName = (id) => (MONSTERS[id] ? MONSTERS[id].name : id);
export const characterGroup = (id) => (MONSTERS[id] ? MONSTERS[id].group : 'blob');
export const characterModel = (id) => `${import.meta.env.BASE_URL}monsters/${id}.glb`;
export const characterThumb = (id) => `${import.meta.env.BASE_URL}monsters/thumbs/${id}.png`;

// All picker icons live in one image (tools/thumbs.html writes it): 8 per row, 96 px each, roster order.
const ATLAS_COLS = 8;
const ATLAS_ROWS = Math.ceil(ROSTER.length / ATLAS_COLS);
const ATLAS_URL = `${import.meta.env.BASE_URL}monsters/thumbs-atlas.webp`;
/** Point an element's background at this character's icon in the atlas. */
export function applyThumb(el, id) {
  const i = Math.max(0, ROSTER.indexOf(id));
  el.style.backgroundImage = `url(${ATLAS_URL})`;
  el.style.backgroundSize = `${ATLAS_COLS * 100}% ${ATLAS_ROWS * 100}%`;
  el.style.backgroundPosition = `${((i % ATLAS_COLS) / (ATLAS_COLS - 1)) * 100}% ${(Math.floor(i / ATLAS_COLS) / (ATLAS_ROWS - 1)) * 100}%`;
  el.style.backgroundRepeat = 'no-repeat';
}
