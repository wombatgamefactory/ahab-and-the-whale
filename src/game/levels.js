// levels.js - the three play modes: Beginner, Regular and Advanced. The one place that says what each one changes;
// the adapter (engine.js), the page and the stats read it, and no other file hard-codes a mode's numbers.
//
// The setup extra is `level` ('beginner' | 'regular' | 'advanced'). The state keeps it for the whole match as
// `state.level`. (The extra called `mode` is something else: full game or single hand.)
//
// A start with NO level plays the original rules, as the game did before the modes: state.level is null, and
// levelInfo(null) gives ORIGINAL_RULES. The page's own default for a first visit is FIRST_VISIT_LEVEL.
//
// Shape of each entry (frozen; LEVELS[id], and ORIGINAL_RULES with id null):
//   id            'beginner' | 'regular' | 'advanced' (null for the original rules)
//   name          'Beginner' | 'Regular' | 'Advanced' ('Original rules')
//   rules         the engine rule overrides of the mode ({} for the original rules)
//   zoneSide      side of the inner zone: 3 or 5 cells
//   cellsOutside  cells outside the inner zone, all of which count as escaped: 40 or 24
//   maxRank       highest card: 9 or 7
//   deckSize      cards used: 36 or 28
//   handSize      cards dealt to each player: 12, 12 or 13
//   setAside      cards set aside face down, unseen: 12, 4 or 2
//   tricks        tricks in a hand: 12, 12 or 13
// The numbers are worked out from the resolved rules, so they cannot disagree with what the engine plays.
//
// This file is the same in the sister game, so its words are neutral about theme. No DOM.

import { resolveVariants, SUITS } from '../engine/index.js';

function entry(id, name, overrides) {
  const r = resolveVariants(overrides);
  const zoneSide = 2 * r.HARPOON_RADIUS + 1;
  const deckSize = SUITS.length * r.MAX_RANK;
  return Object.freeze({
    id,
    name,
    rules: Object.freeze({ ...overrides }),
    zoneSide,
    cellsOutside: r.GRID_SIZE * r.GRID_SIZE - zoneSide * zoneSide,
    maxRank: r.MAX_RANK,
    deckSize,
    handSize: r.HAND_SIZE,
    setAside: deckSize - 2 * r.HAND_SIZE,
    tricks: r.HAND_SIZE,
  });
}

/** A mode's rule overrides. In all three, everything outside the inner zone counts as escaped (OPEN_SEA). */
const overrides = (radius, maxRank, handSize) => ({
  HARPOON_RADIUS: radius, // engine name: half the side of the inner zone
  OPEN_SEA: 'outside_range',
  MAX_RANK: maxRank,
  HAND_SIZE: handSize,
});

export const LEVELS = Object.freeze({
  beginner: entry('beginner', 'Beginner', overrides(1, 9, 12)),
  regular: entry('regular', 'Regular', overrides(2, 7, 12)),
  advanced: entry('advanced', 'Advanced', overrides(2, 7, 13)),
});

/** The ids, in the order they are always shown. */
export const LEVEL_IDS = Object.freeze(['beginner', 'regular', 'advanced']);

/** What the setup page selects for a first visit (and for a saved setup with no level). */
export const FIRST_VISIT_LEVEL = 'beginner';

/** The rules of a start with no level, and of every result recorded before the modes. */
export const ORIGINAL_RULES = entry(null, 'Original rules', {});

/** The entry for a level id; null, undefined or '' give ORIGINAL_RULES. Throws on anything else. */
export function levelInfo(level) {
  if (level === undefined || level === null || level === '') return ORIGINAL_RULES;
  if (!LEVEL_IDS.includes(level)) throw new Error(`Unknown mode "${level}". Known: ${LEVEL_IDS.join(', ')}.`);
  return LEVELS[level];
}
