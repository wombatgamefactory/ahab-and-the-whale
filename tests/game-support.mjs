// game-support.mjs - what the kit's tests (tests/kit/*.mjs) need to know about Ahab and the Whale and the browser must
// never load. Game-owned; imported only by kit tests, never by anything under src/.
// Contract: the kit's tests read these exports. A kit test imports it as `import * as support from
// '../game-support.mjs'` and treats an optional export that is null as "this game has none".

import { DEFAULT_RULES } from '../src/engine/index.js';
import { conservation as gameConservation } from './lib.mjs';

/** Node suites of this game's own, run after the kit's (names under tests/). A missing file is skipped with a note. */
export const NODE_SUITES = ['rules.mjs', 'conformance.mjs', 'modes.mjs', 'bots.mjs', 'sim-check.mjs', 'smoke-game.mjs', 'controller-game.mjs', 'stats-game.mjs', 'ui-game.mjs'];
/** The subset that needs only the engine and bots (run-all --engine). */
export const ENGINE_SUITES = ['rules.mjs', 'conformance.mjs', 'modes.mjs', 'bots.mjs', 'sim-check.mjs', 'smoke-game.mjs'];

/**
 * The game's own browser suites (names under tests/), run by the kit's browser suites when they have finished
 * (`--kit-only` skips them): `ui` after tests/kit/ui-browser.mjs, `stats` after tests/kit/stats-browser.mjs, `qa` after
 * tests/kit/qa/qa-run.mjs. Each runs in its own process.
 */
export const GAME_BROWSER_SUITES = { ui: ['ui-game-browser.mjs'], stats: ['stats-game-browser.mjs'], qa: ['qa/qa-game.mjs'] };

/** Every card must be in exactly one place: returns { ok, problem }. */
export const conservation = gameConservation;

/**
 * Game invariants checked after every action of the smoke games: a problem sentence, or null.
 * The state only ever rests in playing / between / over; a hand rests in 'between' only with a winner and a score
 * that adds up; the whale stays on the chart; the hand number never goes back; a game is never longer than five hands.
 */
export function invariants(state, events, previous) {
  if (!['playing', 'between', 'over'].includes(state.phase)) return `the state rests in phase ${state.phase}`;
  const t = state.match;
  const g = t.game;
  const size = g.rules.GRID_SIZE;
  if (g.whale.x < 0 || g.whale.y < 0 || g.whale.x >= size || g.whale.y >= size) return `the whale is off the chart at ${JSON.stringify(g.whale)}`;
  if (t.wins[0] + t.wins[1] !== t.history.length) return `wins ${JSON.stringify(t.wins)} do not add up to ${t.history.length} hands`;
  if (state.phase === 'between' && g.phase !== 'over') return 'the match rests between hands while the hand is not over';
  if (state.phase === 'playing' && state.toAct !== g.toAct) return `toAct ${state.toAct} is not the hand's ${g.toAct}`;
  if (state.phase === 'between' && ![0, 1].includes(state.toAct)) return `toAct ${state.toAct} while the match rests between hands (a seat is wanted)`;
  if (state.phase === 'over' && state.toAct !== null) return `toAct ${state.toAct} after the match is over`;
  if (state.handLog.length !== t.history.length) return `${state.handLog.length} hand log entries for ${t.history.length} hands`;
  if (state.handNo > 4) return `hand ${state.handNo + 1} is past the fifth hand`;
  const sittings = events.filter((e) => e.type === 'tournament-over').length;
  if (sittings > 1) return `${sittings} game ends in one action`;
  if (previous && state.handNo < previous.handNo) return `the hand number went back from ${previous.handNo} to ${state.handNo}`;
  if (previous && t.wins.some((w, s) => w < previous.match.wins[s])) return `a win went away: ${JSON.stringify(previous.match.wins)} -> ${JSON.stringify(t.wins)}`;
  return null;
}

/**
 * Cards that the viewer at `seat` must never see in any markup, report or log it may read: the other hand and the unused
 * cards. With nobody on show (seat -1, a cover up) every hand is hidden.
 */
export function hiddenCards(state, seat) {
  const g = state.match.game;
  const other = seat === 0 || seat === 1 ? g.hands[1 - seat] : [...g.hands[0], ...g.hands[1]];
  return [...other, ...g.unused];
}

/**
 * The table model's equality, ignoring the fields that exist only while a frame is on screen. The kit's ui-node board
 * walk uses it: after every action the last frame's board must equal ui.boardFromState(state).
 */
export { sameBoard } from '../src/ui/board.js';

/** True when the view-model carries only public information. Ahab's holds the live state, so false. */
export const VM_IS_PUBLIC = false;

/** Cards dealt to each seat (at the one player count, 2), and the deals in a whole game: first to 3 hands is 3 to 5 hands. */
export const handSize = () => DEFAULT_RULES.HAND_SIZE;
export const dealsRange = () => [DEFAULT_RULES.TOURNAMENT_WINS_NEEDED, DEFAULT_RULES.TOURNAMENT_MAX_GAMES];

/** The smoke harness: games per run, a livelock cap, and named combinations of switches (none: there are no switches). */
export const SMOKE = { games: 600, maxActions: 4000, combos: [] };

/** One Playtest switch the controller, stats and QA tests flip to prove the rules code, or null when the game has none. */
export const SWITCH = null;

/** What the log says when the lone human acts (the controller test names "You"). */
export const YOU_PATTERN = /^Trick \d+: You \(/;

/** A card id that is never a legal play (used to prove a refusal when nobody may act). */
export const NEVER_LEGAL = 'Z9';

/** A human decision other than "play a card" or Continue: none (the Move Twice switch rides on the card). */
export const humanStepNode = null;
/** The same for a browser page. */
export const humanStep = null;

/**
 * The stored names, as LITERALS (never read from the port: a test that reads the port cannot catch a moved key).
 * The kit's browser suites check the localStorage keys, the download file names, the JSON export's `game` field,
 * the bug-report file names and the analytics `game_name` against these. They must equal the port's `names`;
 * the live game has used them since it went up, and they never change.
 */
export const STORED_NAMES = {
  storeKey: 'ahab-stats-v1',
  archiveKey: 'ahab-bugreports-v1',
  exportPrefix: 'ahab',
  reportIdPrefix: 'ahab',
  analyticsName: 'ahab-and-the-whale',
};

/**
 * The game's side of the publication sweep (tests/kit/qa/sweep.mjs; every field optional, all documented in that
 * file's header). This file is exempt from the game-specific word rules, because it is where the words live.
 */
const w = (...parts) => parts.join('');
const append = (file, text) => ({ file, apply: (t) => `${t}\n${text}\n` });
export const SWEEP = {
  // the build notes of the browser game, kept out of anything shipped
  internalDocs: [w('ahab-web-', 'game')],
  // the Python simulator's conformance recording is a data file larger than the usual limit, allowed on purpose
  extraSizeAllow: ['tests/fixtures/python-conformance-whale-card.json'],
  // The engine, the bots and their tests were written against the Python simulator and cite its rule numbers (section signs) and
  // source files in their comments; those files are kept exactly as they were, so the two rules that flag such a comment skip them.
  skipPaths: [
    { rule: 'doc-section', path: '^(src/engine/|tests/rules\.mjs$)' },
    { rule: 'internal-doc', path: '^(src/bots/(greedy|lookahead)\.js|src/engine/whale-card\.js|tests/bots\.mjs|tests/fixtures/python-greedy-decisions\.json)$' },
  ],
  personalNames: [w('De', 'an')],
  allowCredit: [w('De', 'an Mor', 'ris')],
  /** Extra planted leaks for sweep-plant.mjs, same shape as the kit's; `control: true` must PASS. */
  plants: [
    { name: 'a personal name', rule: 'personal-name', ...append('README.md', `Thanks to ${w('De', 'an')}.`) },
    { name: 'control: the credit line may name its person', control: true, ...append('README.md', `Game design: ${w('De', 'an Mor', 'ris')}.`) },
    { name: 'a game internal document name', rule: 'internal-doc', ...append('src/ui/text.js', `// see ${w('ahab-web-', 'game')} notes`) },
  ],
};
