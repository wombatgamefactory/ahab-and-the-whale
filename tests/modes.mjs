// modes.mjs - the three play modes (src/game/levels.js): Beginner, Regular and Advanced.
//
//  1. the level table holds the rule book's numbers.
//  2. where the open sea begins: Beginner has two rings of it, in the engine and in the bots' position model; a start
//     with no level keeps the meaning it always had (the outer ring only).
//  3. a start: the deal, the deck and the level for each mode, kept for the whole match; no level = the original game.
//  4. replay: tests/fixtures/modes-replay.json holds hands of all three modes recorded by a separately written
//     simulator. The engine, set up from the level table, must reach the same leader, cell and winner on every trick.
//  5. bots of every strength play every mode legally.
// The setup extra is `level`; the engine's own words for the roles and the card are used here, as in the engine tests.
// Semantics: PERMANENTLY GREEN. Exit 1 on any failure.

import { readFileSync } from 'node:fs';
import {
  createGame, createTournament, applyAction, startNextGame, viewFor, legalActionsFromView, getActionBlockReason, toActOf,
  makeRng, deriveSeed, isOpenSea, inHarpoonRange, centreDistance, walkWhale, VECTORS,
} from '../src/engine/index.js';
import { getBot } from '../src/bots/index.js';
import { greedyModelFor } from '../src/bots/greedy.js';
import { LEVELS, LEVEL_IDS, FIRST_VISIT_LEVEL, ORIGINAL_RULES, levelInfo } from '../src/game/levels.js';
import * as X from '../src/game/engine.js';
import { suite, throws, same } from './lib.mjs';

const { check, done } = suite('modes');
const cells = [];
for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) cells.push({ x, y });
const rulesOf = (level) => createGame({ seed: 1, rules: levelInfo(level).rules }).rules;

// ---------- 1. the table ----------
{
  const row = (l) => [l.name, l.zoneSide, l.maxRank, l.deckSize, l.handSize, l.setAside, l.tricks, l.cellsOutside].join(' ');
  check('the levels are beginner, regular, advanced, in that order', same(LEVEL_IDS, ['beginner', 'regular', 'advanced']) && same(Object.keys(LEVELS), LEVEL_IDS));
  check('Beginner: 3x3, 1-9, 36 cards, 12 each, 12 aside, 12 tricks, 40 outside', row(LEVELS.beginner) === 'Beginner 3 9 36 12 12 12 40', row(LEVELS.beginner));
  check('Regular: 5x5, 1-7, 28 cards, 12 each, 4 aside, 12 tricks, 24 outside', row(LEVELS.regular) === 'Regular 5 7 28 12 4 12 24', row(LEVELS.regular));
  check('Advanced: 5x5, 1-7, 28 cards, 13 each, 2 aside, 13 tricks, 24 outside', row(LEVELS.advanced) === 'Advanced 5 7 28 13 2 13 24', row(LEVELS.advanced));
  check('the original rules: 5x5, 36 cards, 12 each, 12 aside, 24 outside', ORIGINAL_RULES.id === null && row(ORIGINAL_RULES) === 'Original rules 5 9 36 12 12 12 24', row(ORIGINAL_RULES));
  check('a first visit selects Beginner; no level means the original rules', FIRST_VISIT_LEVEL === 'beginner' && [undefined, null, ''].every((v) => levelInfo(v) === ORIGINAL_RULES));
  check('an unknown level is refused', throws(() => levelInfo('expert')) && throws(() => X.startGame({ seed: 1, extras: { level: 'expert' } })));
}

// ---------- 2. where the open sea begins ----------
{
  for (const level of LEVEL_IDS) {
    const rules = rulesOf(level);
    const sea = cells.filter((c) => isOpenSea(c, rules));
    check(`${level}: every cell outside the zone is open sea, and only those`, sea.length === LEVELS[level].cellsOutside && cells.every((c) => isOpenSea(c, rules) === !inHarpoonRange(c, rules)), `${sea.length} sea cells`);
  }
  const old = createGame({ seed: 1, rules: { HARPOON_RADIUS: 1 } }).rules;
  check('with no level the open sea is the outer ring, whatever the range', old.OPEN_SEA === 'outer_ring' && cells.filter((c) => isOpenSea(c, old)).length === 24);
  const beg = rulesOf('beginner');
  const walk = walkWhale({ x: 3, y: 2 }, 'N', false, 2, beg);
  check('Beginner: Move Twice stops on the first cell of the second ring', same(walk.to, { x: 3, y: 1 }) && walk.path.length === 1 && walk.stoppedOnRim);
  const back = walkWhale({ x: 3, y: 0 }, 'S', false, 2, beg);
  check('Beginner: Move Twice from the outer ring inward stops on the second ring too', same(back.to, { x: 3, y: 1 }) && back.path.length === 1);
  check('the default rules walk on through the second ring', same(walkWhale({ x: 3, y: 2 }, 'N', false, 2, old).to, { x: 3, y: 0 }));
  // The bots' position model must see the same sea as the engine (a model is cached per rule set).
  for (const [name, rules] of [['original', createGame({ seed: 1 }).rules], ['range 1, outer ring', old], ...LEVEL_IDS.map((l) => [l, rulesOf(l)])]) {
    const model = greedyModelFor(rules);
    const suits = Object.keys(VECTORS); // N, E, S, W: the model's suit indexes
    let bad = 0;
    for (const c of cells) {
      const at = c.y * 7 + c.x;
      if (model.isRim(at) !== isOpenSea(c, rules)) bad++;
      for (let s = 0; s < 4; s++) {
        for (const steps of [1, 2]) {
          const to = walkWhale(c, suits[s], false, steps, rules).to;
          if (model.walkCell(at, s, steps) !== to.y * 7 + to.x) bad++;
        }
      }
    }
    check(`bots' position model (${name}): same open sea and same walks as the engine`, bad === 0, `${bad} differences`);
  }
}

// ---------- 3. a start ----------
{
  const plain = (extras) => X.startGame({ seed: 'modes-start', players: 2, extras }).state;
  for (const level of LEVEL_IDS) {
    const L = LEVELS[level];
    const s = X.startGame({ seed: `modes-${level}`, players: 2, extras: { level, mode: 'tournament', roles: ['random', 'random'] } }).state;
    const bot = getBot('medium');
    const rngs = [makeRng(1), makeRng(2)];
    let ok = true; let hands = 0; let guard = 0;
    const checkDeal = () => {
      const g = s.match.game;
      const all = [...g.hands[0], ...g.hands[1], ...g.unused, ...g.tricks.flatMap((t) => [t.lead, t.follow]), ...(g.lead ? [g.lead] : [])];
      ok = ok && s.level === level && g.rules.HAND_SIZE === L.handSize && g.unused.length === L.setAside
        && new Set(all).size === L.deckSize && all.every((c) => Number(c.slice(1)) <= L.maxRank);
      hands++;
    };
    checkDeal();
    while (s.phase !== 'over' && guard++ < 400) {
      if (s.phase === 'between') { X.applyAction(s, { type: 'continue' }); checkDeal(); continue; }
      X.applyAction(s, bot.chooseAction(viewFor(s.match, s.toAct), rngs[s.toAct]));
    }
    const tricks = s.handLog.every((h) => h.tricks.length === L.tricks);
    check(`${level}: every hand of a whole match is dealt and played by the level's numbers`, ok && s.phase === 'over' && s.level === level && hands >= 3 && tricks, `${hands} hands, level ${s.level}`);
    const copy = JSON.parse(JSON.stringify(s));
    check(`${level}: the level survives JSON`, copy.level === level && copy.match.rules.MAX_RANK === L.maxRank);
  }
  const none = plain({});
  check('no level: the original game (36 cards, 12 each, 5x5, outer ring), level null', none.level === null && none.match.game.hands[0].length === 12 && none.match.game.unused.length === 12 && none.match.rules.MAX_RANK === 9 && none.match.rules.HARPOON_RADIUS === 2 && none.match.rules.OPEN_SEA === 'outer_ring');
  check('no level, null and no extras at all start the same game', same(none, plain({ level: null })) && same(none, X.startGame({ seed: 'modes-start', players: 2 }).state));
  check('no level deals what the engine deals by itself', same(none.match.game.hands, createTournament({ seed: 'modes-start', roles: none.match.game.roles }).game.hands));
  const single = plain({ level: 'advanced', mode: 'single' });
  check('single hand and level together', single.level === 'advanced' && single.match.rules.TOURNAMENT_WINS_NEEDED === 1 && single.match.game.hands[1].length === 13);
  const t = createTournament({ seed: 3, rules: LEVELS.advanced.rules });
  const rng = makeRng(3);
  while (t.phase === 'playing') applyAction(t, getBot('easy').chooseAction(viewFor(t, toActOf(t)), rng), { silent: true });
  startNextGame(t);
  check('the next hand keeps the level rules', t.game.rules.HAND_SIZE === 13 && t.game.hands[0].length === 13 && t.game.rules.OPEN_SEA === 'outside_range');
}

// ---------- 4. replay the recorded hands ----------
{
  const data = JSON.parse(readFileSync(new URL('./fixtures/modes-replay.json', import.meta.url), 'utf8'));
  check('the fixture covers all three modes, 50 hands or more each', same(data.sets.map((s) => s.level), LEVEL_IDS) && data.sets.every((s) => s.hands.length >= 50));
  for (const set of data.sets) {
    const rules = LEVELS[set.level].rules;
    let bad = 0; let tricks = 0; let twice = 0; let stops = 0; const notes = [];
    for (const [i, line] of set.hands.entries()) {
      const parts = line.split(' ');
      const escaped = parts.pop() === '1';
      const plays = parts.map((p) => p.split(','));
      const hands = [[], []];
      for (const [l, a, b] of plays) { hands[Number(l)].push(a); hands[1 - Number(l)].push(b); }
      let problem = null;
      try {
        const g = createGame({ seed: 1, rules, deal: { hands } }); // seat 0 Ahab, seat 1 the Whale
        for (const [l, a, b, used, x, y] of plays) {
          if (g.leader !== Number(l)) problem = problem || `trick ${g.trickNo + 1}: seat ${g.leader} leads, recorded ${l}`;
          const card = used === '1'; // only the Whale (seat 1) can have played it
          applyAction(g, { type: 'play', card: a, ...(card && l === '1' ? { breach: true } : {}) }, { silent: true });
          applyAction(g, { type: 'play', card: b, ...(card && l === '0' ? { breach: true } : {}) }, { silent: true });
          const last = g.tricks[g.tricks.length - 1];
          tricks++;
          if (last.breach) { twice++; if (last.steps === 1 && centreDistance(last.to, g.rules) === 2) stops++; }
          if (g.whale.x !== Number(x) || g.whale.y !== Number(y)) problem = problem || `trick ${last.n}: at ${g.whale.x},${g.whale.y}, recorded ${x},${y}`;
        }
        const reason = escaped ? 'open-sea' : 'harpoon-range';
        if (g.phase !== 'over' || g.result.winnerRole !== (escaped ? 'whale' : 'ahab') || g.result.reason !== reason) problem = problem || `result ${g.result && g.result.reason}, recorded ${reason}`;
      } catch (e) {
        problem = problem || `threw: ${e.message}`;
      }
      if (problem) { bad++; if (notes.length < 3) notes.push(`hand ${i}: ${problem}`); }
    }
    check(`replay ${set.level}: ${set.hands.length} recorded hands, same leader, cell and result on every trick`, bad === 0, `${bad} hands differ; ${notes.join('; ')}`);
    check(`replay ${set.level}: the recorded hands use Move Twice (${twice} of ${tricks} tricks)`, twice >= 20);
    if (set.level === 'beginner') check(`replay beginner: Move Twice stops on the second ring in them (${stops} times)`, stops >= 10);
  }
}

// ---------- 5. bots ----------
{
  for (const level of LEVEL_IDS) {
    for (const [strength, n] of [['easy', 100], ['medium', 100], ['hard', 6]]) {
      let illegal = 0; let short = 0;
      for (let i = 0; i < n; i++) {
        const g = createGame({ seed: deriveSeed('modes-bots', level, strength, i), rules: LEVELS[level].rules });
        const rngs = [makeRng(deriveSeed(i, 'bot', 0)), makeRng(deriveSeed(i, 'bot', 1))];
        let actions = 0;
        while (toActOf(g) !== null && actions < 30) {
          const seat = toActOf(g);
          const view = viewFor(g, seat);
          const act = getBot(strength).chooseAction(view, rngs[seat]);
          if (!legalActionsFromView(view).some((a) => a.card === act.card && (a.breach === true) === (act.breach === true)) || getActionBlockReason(g, act) !== null) { illegal++; break; }
          applyAction(g, act, { silent: true });
          actions++;
        }
        if (g.phase !== 'over' || actions !== 2 * LEVELS[level].tricks) short++;
      }
      check(`${level}: ${n} ${strength} v ${strength} hands, every play legal, ${LEVELS[level].tricks} tricks`, illegal === 0 && short === 0, `${illegal} illegal, ${short} unfinished`);
    }
  }
}

done();
