import { CHARACTERS, isCharacter } from './characters.js';

const KEY = 'pixelplaza.save.v1';
const FREE_COUNT = 6;

export const RUN_SECONDS = 90;

export const MEDALS = [
  { id: 'gold', label: 'Gold', score: 25000, coins: 120 },
  { id: 'silver', label: 'Silver', score: 12000, coins: 60 },
  { id: 'bronze', label: 'Bronze', score: 5000, coins: 25 },
];

/** Price of each skater: the first few are free, the rest get steadily dearer. */
export function priceOf(name) {
  const i = CHARACTERS.indexOf(name);
  if (i < FREE_COUNT) return 0;
  return 30 + (i - FREE_COUNT) * 10;
}

function freshSave() {
  return { coins: 0, unlocked: CHARACTERS.slice(0, FREE_COUNT), best: 0, bestCombo: 0, runs: 0, character: CHARACTERS[0] };
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw && Array.isArray(raw.unlocked)) {
      const save = { ...freshSave(), ...raw };
      // saves from the sticker-character era: keep coins and records, swap in the new roster
      save.unlocked = save.unlocked.filter(isCharacter);
      for (const id of freshSave().unlocked) if (!save.unlocked.includes(id)) save.unlocked.push(id);
      if (!isCharacter(save.character)) save.character = CHARACTERS[0];
      return save;
    }
  } catch {
    /* storage blocked or corrupt: start fresh */
  }
  return freshSave();
}

/** Coins, unlocked skaters and personal bests, kept in the browser between visits. */
export function createProgression() {
  const save = load();
  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
      /* private mode: progress lasts for this visit only */
    }
  };

  return {
    save,
    isUnlocked: (name) => save.unlocked.includes(name),
    setCharacter(name) {
      save.character = name;
      persist();
    },
    /** Returns true when the skater was bought. */
    buy(name) {
      const price = priceOf(name);
      if (save.unlocked.includes(name) || save.coins < price) return false;
      save.coins -= price;
      save.unlocked.push(name);
      persist();
      return true;
    },
    /** Cheapest skater still locked, or null when everything is owned. */
    nextUnlock() {
      const locked = CHARACTERS.filter((c) => !save.unlocked.includes(c));
      if (!locked.length) return null;
      const name = locked.reduce((a, b) => (priceOf(a) <= priceOf(b) ? a : b));
      return { name, price: priceOf(name) };
    },
    /** Pays out a race finish and remembers the best time per difficulty. */
    finishRace(difficulty, coins, time, key = difficulty) {
      save.raceBest = save.raceBest || {};
      const prev = save.raceBest[key];
      const newBest = time != null && (prev == null || time < prev);
      if (newBest) save.raceBest[key] = time;
      save.coins += coins;
      save.races = (save.races || 0) + 1;
      persist();
      return { newBest, best: save.raceBest[key] ?? null };
    },
    /** Scores a finished run and pays out coins. */
    finishRun(score, bestCombo, extraCoins = 0) {
      const medal = MEDALS.find((m) => score >= m.score) || null;
      const next = [...MEDALS].reverse().find((m) => score < m.score) || null;
      const newBest = score > save.best && score > 0;
      const base = Math.floor(score / 100);
      const bonus = (medal ? medal.coins : 0) + (newBest ? 20 : 0) + extraCoins;
      save.coins += base + bonus;
      save.runs += 1;
      if (newBest) save.best = score;
      if (bestCombo > save.bestCombo) save.bestCombo = bestCombo;
      persist();
      return { medal, next, newBest, coins: base + bonus, base, bonus };
    },
  };
}
