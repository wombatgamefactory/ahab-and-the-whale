// port.js - everything the browser game kit (src/kit/) needs from Ahab and the Whale. It is the ONLY game file the kit
// imports (through src/kit/adapter.js), and it holds eleven plain objects. Field by field contract:
// tests/kit/port-contract.mjs checks it and says what is wrong in words.
//
// Rules for this file:
//   * It loads with NO DOM: in Node, and in the bot Worker.
//   * Anything taken from a src/ui/ module must be a function or sit inside one (art.builtIn is
//     `() => table`, never the table). The kit imports this file while src/ui/ modules import the kit,
//     so a value read at module load can hit the temporal dead zone.
//   * Constants may come straight from src/engine/, src/bots/ and src/game-config.js: they never import the kit.

import * as cfg from '../game-config.js';
import * as X from './engine.js';
import { getBot, botLevels } from './bots.js';
import { builtInTable } from '../ui/assets.js';
import { stats } from './stats.js';
// the page shell's groups (ui and setup)
import { boardFromState, buildFrames } from '../ui/board.js';
import { tableHtml, handBoxHtml, sideHtml, dealEndPanel, rankTotalHtml, scorePadHtml, tiebreakText, typeLabel } from '../ui/components.js';
import { previewCard } from '../ui/preview.js';
import { onFrame, onPreview } from '../ui/effects.js';
import {
  heroHtml, howToPlayHtml, SUB_LINE, STRIP, seatFieldsHtml, extraFieldsHtml, readExtras, syncExtras,
} from '../ui/landing.js';

export const identity = {
  name: cfg.GAME_NAME,
  slug: cfg.GAME_SLUG,
  tagline: cfg.GAME_TAGLINE,
  publishUrl: cfg.PUBLISH_URL,
  rulebookUrl: cfg.RULEBOOK_URL,
  footer: cfg.FOOTER_VERSION,
  playerCounts: cfg.PLAYER_COUNTS,
  maxSeats: cfg.MAX_SEATS,
};

// Literal strings, never derived from the slug: a stored key must never move when the slug or the display name is
// edited. They are what the live game has stored and sent since it went up. The storage key holds the kit's records
// from the kit port on; records saved before it have another shape and are left out when the store is read.
export const names = {
  storeKey: 'ahab-stats-v1',
  archiveKey: 'ahab-bugreports-v1',
  exportPrefix: 'ahab',
  reportIdPrefix: 'ahab',
  analyticsName: 'ahab-and-the-whale',
};

// The engine as the kit sees it (src/game/engine.js wraps src/engine/ without changing it). There are no Playtest
// switches: the web game passes no rule overrides (R6.5). The role per seat and the match length are setup extras.
export const engine = {
  startGame: X.startGame,
  applyAction: X.applyAction,
  getValidActions: X.getValidActions,
  getPlayBlockReason: X.getPlayBlockReason,
  getActionBlockReason: X.getActionBlockReason,
  viewFor: X.viewFor,
  legalActionsFromView: X.legalActionsFromView,
  describeEvent: X.describeEvent,
  cardAction: X.cardAction, // a click on a card sends the Whale card with it when the Move Twice switch is on
  CARD_PHASES: ['playing'], // the tournament state's phase while a hand is being played
};

// A hand ends in a resting engine phase ('between') and waits for { type: 'continue' }: phase mode. The engine's own
// words: its hand is a "game" (game-started, game-over) and the match is a "tournament" (tournament-over).
export const deal = {
  word: 'hand',
  counter: 'handNo',
  log: 'handLog',
  logKind: 'hand',
  events: { start: 'game-started', trick: 'trick-won', end: 'game-over', gameEnd: 'tournament-over' },
  endPhase: X.END_PHASE,
  continueAction: { ...X.CONTINUE },
};

export const bots = {
  getBot,
  botLevels,
};

// The built-in art table (id -> file under assets/), used until assets/manifest.json loads.
export const art = {
  builtIn: () => builtInTable(),
};

export { stats };

export const analytics = {
  // mode: a full game ('tournament') or a single hand ('single'), the parameter and values the game sent before the kit port.
  // level: the play mode, 'beginner' | 'regular' | 'advanced' ('original' when a game was started with none).
  params: ['mode', 'level'],
  startParams: ({ state, extras }) => ({ // on every event of the game
    mode: (state && state.mode) || (extras && extras.mode === 'single' ? 'single' : 'tournament'),
    level: (state && state.level) || (extras && extras.level) || 'original',
  }),
};

export const bugReport = {
  /** One engine event -> one action-log entry, or null. `seatType(seat)` gives 'human' or the bot level. */
  actionEntry(ev, seatType) {
    if (ev.type !== 'card-played') return null;
    return {
      kind: 'play', seat: ev.seat, seatType: seatType(ev.seat), role: ev.role, card: ev.card, asLeader: ev.asLeader, trickNo: ev.trickNo,
      game: ev.handNo + 1, breach: !!ev.breach, auto: !!ev.auto,
    };
  },
};

// ---- the page shell (kit 2.0 and 2.1) ----
// The kit owns the page; the game fills the parts that are its own through these fields. Each reaches into
// src/ui/, so each is a function here, never a value read at load.
export const ui = {
  boardFromState: (state) => boardFromState(state), // the live table
  buildFrames: (board, events, ctl) => buildFrames(board, events, ctl), // one frame that holds for no time: the table is redrawn at once and the whale slides
  tableHtml: (vm) => tableHtml(vm), // the sea chart and my seat; holds the .area-centre a click skips a pause on
  handBoxHtml: (vm) => handBoxHtml(vm), // the hand, with #preview and #note (the markup contract) and the Move Twice switch
  sideHtml: (vm) => sideHtml(vm), // status, score, the other seat, the trick and the log
  previewCard: (simState, card, action) => previewCard(simState, card, action), // called on a copy; `action` follows the Move Twice switch
  previewText: (hint) => (hint ? hint.text : ''), // the #preview line for a legal card
  dealEndPanel: (vm) => dealEndPanel(vm), // the hand's end: { kicker, title, html, last, button }; null: no frame
  rankTotalHtml: (vm, entry) => rankTotalHtml(vm, entry), // inside .rank__total on the game-end frame
  scorePadHtml: (vm) => scorePadHtml(vm), // the chart, the last hand and the score on the game-end frame
  tiebreakText: () => tiebreakText(), // never: a game cannot be level
  typeLabel: (type) => typeLabel(type), // the same words on the seat badges, the ranking and the stats screen
  onPreview: (hint, root) => onPreview(hint, root), // the ghost markers: where the whale would go
  onFrame: (root, vm) => onFrame(root, vm), // the whale token slides and the Move Twice card turns
};

// The setup page's slots and How to play (on the page and in the dialog).
export const setup = {
  heroHtml: () => heroHtml(),
  subLine: () => SUB_LINE, // a function: the value lives in src/ui/
  strip: () => STRIP,
  howToPlayHtml: (rules) => howToPlayHtml(rules),
  // kit 2.1 setup extras: the role each seat plays and the match length (they reach the engine as `extras`, never as rules)
  seatFieldsHtml: (i, setup2) => seatFieldsHtml(i, setup2),
  extraFieldsHtml: (setup2) => extraFieldsHtml(setup2),
  readExtras: (form) => readExtras(form),
  syncExtras: (form) => syncExtras(form),
};
