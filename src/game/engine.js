// engine.js - the browser game kit's view of Ahab and the Whale's engine (src/engine/), without changing a line of it.
//
// The kit plays a *game* made of *deals*. Here a kit game is the whole first-to-3-hands match (the engine's
// tournament: rule book v12 calls it "a game") and a kit deal is a hand (the engine's "game": twelve tricks).
// "Single hand" is the same match with TOURNAMENT_WINS_NEEDED = 1, so it ends after one hand.
//
// The kit state is a thin shell round the engine's own tournament state, which sits in state.match and is the only
// thing the engine ever touches. The shell holds the fields the kit reads:
//   kind 'game', n, phase, toAct (the next hand's leader while a hand rests in 'between'), hands (the hands in play),
//   trickNo, handNo, handLog, rules, rulesCode, measures, result, mode ('tournament' | 'single'), level, manualSeats
// and every one is recomputed from state.match after each change (sync). The shell is plain JSON, like the engine's.
//
// The play mode (levels.js) is the setup extra `level`: it becomes rule overrides at the start and is kept as
// state.level (null = no level given, the original rules) for the whole match.
//
// It adds three small behaviours the kit expects of an engine:
//   * a hand ends in the resting phase 'between' and { type: 'continue' } deals the next hand (startNextGame);
//   * a seat's only legal action is played for it (auto: true) unless the seat is in state.manualSeats (the kit's
//     "Play forced cards for me" option);
//   * every event carries handNo (the 0-based index of its hand) and roles, so the log lines and the stats can be
//     read from the events alone.
// Every rule is still decided by src/engine/. Nothing here may change what the engine would do.

import * as E from '../engine/index.js';
import { levelInfo } from './levels.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

export const PLAYERS = 2;
export const CONTINUE = Object.freeze({ type: 'continue' });
export const END_PHASE = 'between';

/** Rule overrides of the "single hand" match. */
const SINGLE_HAND = { TOURNAMENT_WINS_NEEDED: 1, TOURNAMENT_MAX_GAMES: 1 };

/** The engine's own legal actions for the seat to act. A hand's end rests in 'between', where the one action is Continue. */
export function getValidActions(state) {
  if (state.phase === END_PHASE) return [{ ...CONTINUE }];
  return E.getValidActions(state.match);
}

export function legalActionsFromView(view) {
  if (view.phase === END_PHASE || (view.series && view.series.phase === END_PHASE)) return [{ ...CONTINUE }];
  return E.legalActionsFromView(view);
}

/** The engine's view of a seat. While a hand rests in 'between' the view's phase says so (the engine's own would say 'over'). */
export function viewFor(state, seat) {
  const view = E.viewFor(state.match, seat);
  view.level = state.level; // public, and a bug report made on a shared screen holds only this view
  if (state.phase === END_PHASE) view.phase = END_PHASE;
  return view;
}

export function getPlayBlockReason(state, seat, card) {
  return E.getPlayBlockReason(state.match, seat, card);
}

export function getActionBlockReason(state, action) {
  if (action && action.type === CONTINUE.type) {
    if (state.phase === END_PHASE) return null;
    return state.phase === 'over' ? 'The game is over.' : 'The hand is not over yet.';
  }
  return E.getActionBlockReason(state.match, action);
}

export function describeEvent(ev, names) {
  return E.describeEvent(ev, ev.roles || [], names);
}

/**
 * What a click on a legal card sends: the card, and the Whale card with it when the page's "Move Twice" option
 * is on and this seat may play it (the engine refuses it for anyone else, so it is never sent for them).
 */
export function cardAction(state, seat, card, options = {}) {
  if (options && options.breach === true && state.phase === 'playing' && state.toAct === seat) {
    const g = state.match.game;
    if (E.breachAvailable(g.roles[seat], g.whaleCard, g.rules)) return { type: 'play', card, breach: true };
  }
  return { type: 'play', card };
}

// ---------- the kit's fields ----------

/**
 * The seat that leads the next hand: the seat that "acts" while a hand rests in 'between' (the kit wants a seat there,
 * as a game that rests in its own phase has one). Same rule as the engine's startNextGame; only used as the resting seat.
 */
function nextLeader(t) {
  const prev = t.game;
  const roles = t.rules.ROLES_SWAP_EACH_GAME ? [prev.roles[1], prev.roles[0]] : prev.roles;
  return t.rules.FIRST_LEADER_AFTER === 'whale' ? roles.indexOf('whale') : 1 - prev.firstLeader;
}

/** Recomputes every kit-shaped field from the engine's own state. Called after each change. */
function sync(s) {
  const t = s.match;
  const g = t.game;
  s.n = PLAYERS;
  s.phase = t.phase;
  s.hands = g.hands; // the hands in play, where the kit looks for them
  s.toAct = t.phase === 'playing' ? g.toAct : (t.phase === END_PHASE ? nextLeader(t) : null);
  s.trickNo = g.trickNo;
  s.handNo = t.gameNo - 1; // the 0-based index of the hand in play (or just played)
  s.rules = t.rules;
  s.rulesCode = 'std';
  const done = s.handLog.reduce((n, h) => n + h.tricks.length, 0);
  s.measures = { tricks: done + (g.phase === 'over' ? 0 : g.trickNo) };
  if (t.phase === 'over' && !s.result) s.result = resultOf(t);
}

/** The game's result, in the shape the kit reads (state.result, and the game-end event): hands won by seat, the winner first. */
function resultOf(t) {
  const w = t.winnerSeat;
  const l = 1 - w;
  return {
    winners: [w],
    shared: false,
    ranking: [{ seat: w, total: t.wins[w], tb: 0, rank: 1 }, { seat: l, total: t.wins[l], tb: 0, rank: 2 }],
    tiebreakUsed: false,
    tiedOnTotal: [],
    winningScore: t.wins[w],
    margin: t.wins[w] - t.wins[l],
    totals: [...t.wins],
  };
}

/** The hand log entry for the hand that has just ended: the engine's record plus its tricks and the Whale card. */
function handRecord(t) {
  const g = t.game;
  const h = t.history[t.history.length - 1];
  const card = g.tricks.find((tr) => tr.breach) || null;
  return {
    ...clone(h),
    handNo: t.gameNo - 1,
    tricks: clone(g.tricks),
    breachLead: card ? card.breachSeat === card.leader : null,
  };
}

/** Puts handNo and roles on the events the engine just made, and writes the hand log when a hand ended. */
function decorate(s, events, auto) {
  const t = s.match;
  const roles = [...t.game.roles];
  for (const ev of events) {
    ev.handNo = ev.type === 'game-started' ? ev.gameNo - 1 : t.gameNo - 1;
    ev.roles = ev.type === 'game-started' ? [...ev.roles] : roles;
    if (auto && ev.type === 'card-played') ev.auto = true;
    if (ev.type === 'game-over') s.handLog.push(handRecord(t));
    if (ev.type === 'tournament-over') Object.assign(ev, resultOf(t)); // the kit reads the game's result off its game-end event
  }
  return events;
}

/** Plays every action the seat to act has no choice about (one legal action), except for the manual seats. */
function runForced(s, events) {
  const t = s.match;
  const manual = s.manualSeats || [];
  while (t.phase === 'playing' && t.game.toAct !== null && !manual.includes(t.game.toAct)) {
    const acts = E.getValidActions(t);
    if (acts.length !== 1) return;
    const evs = decorate(s, E.applyAction(t, acts[0]), true);
    sync(s);
    events.push(...evs);
  }
}

/**
 * The kit's startGame. `extras` is what the setup page read (roles per seat, mode, level); the kit's own tests call it
 * with none, so every extra has a default. `rules` is passed to the engine over the level's own overrides (the page
 * passes none: R6.5). No level = the original rules, so a start that says nothing plays as it always has.
 */
export function startGame({ seed, players = PLAYERS, rules = {}, extras = {}, manualSeats = [] } = {}) {
  if (players !== PLAYERS) throw new Error('Ahab and the Whale is a two-player game.');
  if (seed === undefined || seed === null) throw new Error('startGame needs a seed');
  const choices = Array.isArray(extras.roles) && extras.roles.length === 2 ? extras.roles : ['random', 'random'];
  const roles = E.resolveRoles(choices[0], choices[1], E.makeRng(E.deriveSeed(seed, 'roles')));
  const single = extras.mode === 'single';
  const level = levelInfo(extras.level); // throws on an unknown level
  const match = E.createTournament({ seed, roles, rules: { ...level.rules, ...rules, ...(single ? SINGLE_HAND : {}) } });
  const s = {
    kind: 'game',
    n: PLAYERS,
    mode: single ? 'single' : 'tournament',
    level: level.id, // 'beginner' | 'regular' | 'advanced' | null (original rules): see levels.js
    manualSeats: [...new Set(manualSeats)].sort((a, b) => a - b),
    handLog: [],
    result: null,
    match,
  };
  sync(s);
  const events = decorate(s, [{ type: 'game-started', gameNo: 1, roles: [...roles], firstLeader: match.game.firstLeader }], false);
  runForced(s, events);
  return { state: s, events };
}

/** The kit's applyAction: a card (with or without the Whale card) or Continue at a hand's end. Throws, changing nothing, on a refused action. */
export function applyAction(state, action) {
  const reason = getActionBlockReason(state, action);
  if (reason !== null) throw new Error(reason);
  const events = action.type === CONTINUE.type ? E.startNextGame(state.match) : E.applyAction(state.match, action);
  decorate(state, events, false);
  sync(state);
  runForced(state, events);
  return events;
}

export { E };
