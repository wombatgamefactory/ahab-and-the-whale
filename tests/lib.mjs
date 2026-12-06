// lib.mjs - this game's test helpers (scenario, play, conservation). The check harness itself (suite, roundTrip,
// same, throws) is the kit's, tests/kit/lib.mjs, and is re-exported below so a game suite keeps importing
// everything from './lib.mjs'.

import { createGame, applyAction, fullDeck } from '../src/engine/index.js';

export { suite, roundTrip, same, throws } from './kit/lib.mjs';

/** A hand-built game: fixed hands by seat, a forced first leader, optional whale cell. */
export function scenario({ hands, leader = 0, whale = null, rules = {}, roles = ['ahab', 'whale'] }) {
  const g = createGame({ seed: 1, roles, rules: { HAND_SIZE: hands[0].length, ...rules }, firstLeader: leader, deal: { hands } });
  if (whale) g.whale = { ...whale };
  return g;
}

/** Plays cards in order (each by whoever is to act) and returns all events. */
export function play(state, ...cards) {
  let events = [];
  for (const card of cards) events = events.concat(applyAction(state, { type: 'play', card }));
  return events;
}

/**
 * Every card of the deck is in exactly one place: a hand, the unused pile, or a played trick (of the hand in play).
 * Takes a game, a tournament state or the kit's shell. Returns { ok, problem }.
 */
export function conservation(state) {
  const g = state.match ? state.match.game : (state.kind === 'tournament' ? state.game : state);
  const all = [...g.hands[0], ...g.hands[1], ...g.unused, ...g.tricks.flatMap((t) => [t.lead, t.follow]), ...(g.lead ? [g.lead] : [])];
  const deck = fullDeck(g.rules.MAX_RANK);
  if (all.length !== deck.length) return { ok: false, problem: `${all.length} cards placed, the deck has ${deck.length}` };
  const seen = new Set(all);
  if (seen.size !== all.length) return { ok: false, problem: 'a card is in two places' };
  const missing = deck.filter((c) => !seen.has(c));
  return missing.length ? { ok: false, problem: `missing ${missing.join(' ')}` } : { ok: true, problem: null };
}
