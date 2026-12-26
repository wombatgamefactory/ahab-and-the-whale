// bots.mjs - the Easy / Medium / Hard bots: legality, determinism, fidelity to the Python sim, strength.
//
//  1. registry: easy, medium, hard are registered with labels.
//  2. legality: 500 games for every pairing of {easy, medium}, 25 for pairings with hard: every
//     proposal is a legal action from the view, zero refusals, the view is not mutated.
//  3. determinism: same seed and levels -> identical game; same view and rng -> same action.
//  4. variants: medium and hard play legally under the variant rules this engine implements.
//  5. Medium v the Python GreedyBot: tests/fixtures/python-greedy-decisions.json holds Python
//     greedy-v-greedy games (rule book v3 + variants); the JS bot must choose the same card at every
//     decision (generator: tests/tmp/make-greedy-fixture.py, run against the sim, read-only).
//  6. Hard's rollout simulator agrees with the engine (legal cards, whale cell, voids, trick winners).
//  7. strength: Medium beats Easy and Hard beats Medium in the same role against the same opponent,
//     by a margin that is significant (z >= 3) at the game counts used.
//  8. controller: medium v hard single game and tournament through the controller, no refusals.
//  9. the Whale card (rule book v5, R12.7): every level applies the fixed Whale-card policy (a port of the Python
//     sim's token policy) after choosing its card: Medium picks the same card AND card flag as the Python GreedyBot at
//     every decision of tests/fixtures/python-greedy-decisions-whale-card.json (generated from
//     the Python simulator); the policy equals an independent transliteration of the Python
//     code over random positions; Ahab never breaches; Hard's rollout policy (rollout_card) equals the engine's.
// Semantics: PERMANENTLY GREEN. Exit 1 on any failure.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createGame, applyAction, viewFor, legalActionsFromView, getValidActions, getActionBlockReason, toActOf,
  makeRng, deriveSeed, determinise, shownVoids, playedCards, rngNext, rngPick, actionWithPolicy, leaderWantsBreach, followerWantsBreach,
  fullDeck, cardSuit, cardRank, walkWhale, isOpenSea, centreDistance,
} from '../src/engine/index.js';
import { getBot, botLevels } from '../src/bots/index.js';
import { GREEDY_PARAMS, cardObj, roleIndex, greedyModelFor } from '../src/bots/greedy.js';
import { LOOKAHEAD_PARAMS, lookaheadInternals, lookaheadChoose } from '../src/bots/lookahead.js';
import { createController } from '../src/kit/controller.js';
import { suite } from './lib.mjs';

const { check, done } = suite('bots');
const startedAt = Date.now(); // a test file may read the clock; src/ may not

/** Plays one game with bots; returns { state, refusals, illegal, mutated, actions }. */
function playGame({ levels, seed, roles = ['ahab', 'whale'], rules = {}, firstLeader = null }) {
  const state = createGame({ seed, roles, rules, firstLeader });
  const rngs = [makeRng(deriveSeed(seed, 'bot', 0)), makeRng(deriveSeed(seed, 'bot', 1))];
  let refusals = 0; let illegal = 0; let mutated = 0; let actions = 0;
  while (toActOf(state) !== null && actions < 100) {
    const seat = toActOf(state);
    const view = viewFor(state, seat);
    const before = JSON.stringify(view);
    const act = getBot(levels[seat]).chooseAction(view, rngs[seat]);
    if (JSON.stringify(view) !== before) mutated++;
    if (!legalActionsFromView(view).some((a) => a.type === act.type && a.card === act.card && (a.breach === true) === (act.breach === true))) illegal++;
    if (getActionBlockReason(state, act) !== null) { refusals++; break; }
    applyAction(state, act, { silent: true });
    actions++;
  }
  return { state, refusals, illegal, mutated, actions };
}

// ---------- 1. registry ----------
{
  const levels = botLevels();
  const ids = levels.map((l) => l.id);
  check('registry has easy, medium, hard', ['easy', 'medium', 'hard'].every((x) => ids.includes(x)), ids.join(','));
  check('labels are Easy / Medium / Hard', ['Easy', 'Medium', 'Hard'].every((x) => levels.some((l) => l.label === x)));
}

// ---------- 2. legality sweep ----------
{
  const cheap = ['easy', 'medium'];
  let games = 0; let refusals = 0; let illegal = 0; let mutated = 0; let unfinished = 0;
  const run = (a, b, n) => {
    for (let i = 0; i < n; i++) {
      const r = playGame({ levels: [a, b], seed: deriveSeed('legal', a, b, i) });
      games++; refusals += r.refusals; illegal += r.illegal; mutated += r.mutated;
      if (r.state.phase !== 'over' || r.actions !== 24) unfinished++;
    }
  };
  for (const a of cheap) for (const b of cheap) run(a, b, 500);
  for (const [a, b] of [['hard', 'easy'], ['easy', 'hard'], ['hard', 'medium'], ['medium', 'hard'], ['hard', 'hard']]) run(a, b, 25);
  check(`${games} games (4 x 500 easy/medium pairings, 5 x 25 with hard) all finish in 24 actions`, unfinished === 0, `${unfinished} unfinished`);
  check('every bot proposal is a legal action from the view', illegal === 0, `${illegal} illegal`);
  check('zero refused proposals', refusals === 0, `${refusals}`);
  check('no bot mutates its view', mutated === 0, `${mutated}`);
}

// ---------- 3. determinism ----------
{
  for (const [a, b] of [['medium', 'medium'], ['hard', 'medium'], ['medium', 'hard'], ['hard', 'hard']]) {
    const run = (seed) => JSON.stringify(playGame({ levels: [a, b], seed }).state);
    check(`same seed -> identical game (${a} v ${b})`, run('bdet-1') === run('bdet-1'));
  }
  const g = createGame({ seed: 'bdet-view' });
  for (const level of ['medium', 'hard']) {
    const view = viewFor(g, toActOf(g));
    const x = getBot(level).chooseAction(view, { s: 77 });
    const y = getBot(level).chooseAction(JSON.parse(JSON.stringify(view)), { s: 77 });
    check(`same view and rng -> same action (${level})`, JSON.stringify(x) === JSON.stringify(y));
  }
  // Medium never uses the rng (noise is 0); Hard does (determinisation), so it must advance it.
  const view = viewFor(g, toActOf(g));
  const r1 = { s: 5 };
  getBot('medium').chooseAction(view, r1);
  check('medium leaves the rng untouched', r1.s === 5);
  const r2 = { s: 5 };
  getBot('hard').chooseAction(view, r2);
  check('hard draws from the rng it is given', r2.s !== 5);
}

// ---------- 4. variants the engine implements ----------
{
  const VARIANTS = [
    { VOID_RULE: 'none' }, { VOID_RULE: 'calm' }, { LEAD_RESTRICTION: 'not_previous' },
    { LEAD_RESTRICTION: 'not_own_previous' }, { ESCAPE_CHECK: 'immediate' }, { HARPOON_RADIUS: 1 }, { GRID_SIZE: 9, HARPOON_RADIUS: 3 },
  ];
  let bad = 0; let games = 0;
  for (const rules of VARIANTS) {
    for (const [a, b, n] of [['medium', 'medium', 30], ['hard', 'medium', 4], ['medium', 'hard', 4]]) {
      for (let i = 0; i < n; i++) {
        const r = playGame({ levels: [a, b], seed: deriveSeed('var', JSON.stringify(rules), a, i), rules });
        games++;
        if (r.refusals || r.illegal || r.state.phase !== 'over') bad++;
      }
    }
  }
  check(`${games} variant games (${VARIANTS.length} rule sets) play legally to the end`, bad === 0, `${bad} bad`);
}

// ---------- 5. Medium v the Python GreedyBot ----------
{
  const fx = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/python-greedy-decisions.json', import.meta.url)), 'utf8'));
  let decisions = 0; let mismatches = 0; let games = 0; let winnerMismatch = 0; const first = [];
  for (const set of fx.sets) {
    for (const [gi, g] of set.games.entries()) {
      const state = createGame({
        seed: 1, rules: { ...set.rules, WHALE_CARD: false }, firstLeader: g.first === 'ahab' ? 0 : 1, // the card did not exist in rule book v3
        deal: { hands: [g.ahab.split(' '), g.whale.split(' ')] },
      });
      games++;
      for (const card of g.plays.split(' ')) {
        const act = getBot('medium').chooseAction(viewFor(state, toActOf(state)), { s: 1 });
        decisions++;
        if (act.card !== card) { mismatches++; if (first.length < 3) first.push(`${set.name}#${gi} trick ${state.trickNo + 1}: js ${act.card} py ${card}`); }
        applyAction(state, { type: 'play', card }, { silent: true }); // follow Python so decisions stay comparable
      }
      if (state.result.winnerRole !== g.winner) winnerMismatch++;
    }
  }
  check(`Medium picks the Python GreedyBot's card at all ${decisions} decisions (${games} games, ${fx.sets.length} rule sets)`, mismatches === 0, first.join('; '));
  check('the engine agrees with Python on the winner of every fixture game', winnerMismatch === 0, `${winnerMismatch}`);
}

// ---------- 6. Hard's rollout simulator v the engine ----------
// Run twice: with the Whale card out of the simulation (the default, Python parity: engine games are played with
// plain actions) and with it in (rollout_card: the engine plays the bot policy's card flags; the simulator must
// reach the same decisions, the same cells and the same "card still unplayed" state).
{
  const { simFromWorld, playOut, legalFor, resolveTrick, leaderBreachSim, followerBreachSim } = lookaheadInternals;
  const RULESETS = [{}, { VOID_RULE: 'none' }, { VOID_RULE: 'calm' }, { LEAD_RESTRICTION: 'not_previous' }, { LEAD_RESTRICTION: 'not_own_previous' }, { ESCAPE_CHECK: 'immediate' }, { WHALE_CARD_FROM_TRICK: 1, WHALE_CARD_LEAD_MIN_P: 0.0 },
    { HARPOON_RADIUS: 1, OPEN_SEA: 'outside_range', WHALE_CARD_FROM_TRICK: 1, WHALE_CARD_LEAD_MIN_P: 0.0 }, { MAX_RANK: 7, HAND_SIZE: 13 }];
  for (const useCard of [false, true]) {
    let steps = 0; let bad = 0; let breaches = 0; const notes = [];
    for (const [ri, rules] of RULESETS.entries()) {
      for (let i = 0; i < (useCard ? 80 : 25); i++) {
        const rng = makeRng(deriveSeed('sim', ri, i));
        const g = createGame({ seed: deriveSeed('simgame', ri, i), rules });
        // play a random number of random cards (0..20) on the real game, then branch
        const stop = Math.floor(rngNext(rng) * 21);
        for (let k = 0; k < stop && toActOf(g) !== null; k++) {
          const acts = getValidActions(g);
          applyAction(g, acts[Math.floor(rngNext(rng) * acts.length)], { silent: true });
        }
        if (toActOf(g) === null) continue;
        // Python parity: a rollout without the card ignores a card already played with the current lead (see LOOKAHEAD_PARAMS)
        if (!useCard && g.leadBreach) continue;
        const seat = toActOf(g);
        const view = viewFor(g, seat);
        const world = determinise(view, rng);
        const model = greedyModelFor(world.rules);
        const sim = simFromWorld(world, view, world.rules);
        const N = world.rules.GRID_SIZE;
        const complain = (msg) => { bad++; if (notes.length < 4) notes.push(`card ${useCard} rules ${JSON.stringify(rules)} game ${i}: ${msg}`); };
        let pendingLeaderBreach = world.phase === 'follow' && world.leadBreach === true;
        if (sim.cardLeft !== (world.whaleCard === 'waiting') || sim.leadBreach !== (world.leadBreach === true)) complain('card state at the start');
        while (toActOf(world) !== null) {
          const s = toActOf(world);
          const role = roleIndex(world.roles[s]);
          const leadObj = world.lead === null ? null : cardObj(world.lead);
          const simLegal = legalFor(sim, role, leadObj, world.rules).map((c) => c.id).sort().join(' ');
          const engCards = [...new Set(getValidActions(world).filter((a) => !a.breach).map((a) => a.card))];
          const engLegal = engCards.sort().join(' ');
          steps++;
          if (simLegal !== engLegal) { complain(`legal ${simLegal} v ${engLegal}`); break; }
          const card = engCards[Math.floor(rngNext(rng) * engCards.length)];
          const act = useCard ? actionWithPolicy(viewFor(world, s), card) : { type: 'play', card };
          const isBreach = act.breach === true;
          breaches += isBreach;
          applyAction(world, act, { silent: true });
          const obj = cardObj(card);
          playOut(sim, role, obj);
          if (leadObj === null) {
            if (useCard) {
              const lb = leaderBreachSim(sim, model, obj, role, world.rules);
              if (lb !== isBreach) { complain(`leader's card decision: sim ${lb}, engine ${isBreach}`); break; }
              pendingLeaderBreach = lb;
            }
          } else {
            if (useCard) {
              const fb = followerBreachSim(sim, model, leadObj, obj, role, world.rules);
              if (fb !== isBreach) { complain(`follower's card decision: sim ${fb}, engine ${isBreach}`); break; }
            }
            resolveTrick(sim, model, leadObj, obj, 1 - role, world.rules, pendingLeaderBreach, useCard);
            pendingLeaderBreach = false;
            const wv = shownVoids(viewFor(world, 0));
            const vm = [0, 0];
            for (let st = 0; st < 2; st++) for (const x of wv[st]) vm[roleIndex(world.roles[st])] |= 1 << 'NESW'.indexOf(x);
            if (sim.cell !== world.whale.y * N + world.whale.x) { complain('whale cell'); break; }
            if (sim.voids[0] !== vm[0] || sim.voids[1] !== vm[1]) { complain('voids'); break; }
            if (sim.trickNo !== world.trickNo) { complain('trick count'); break; }
            if (useCard && sim.cardLeft !== (world.whaleCard === 'waiting')) { complain('card still unplayed'); break; }
            if (world.phase === 'over') { if (world.result.reason === 'escape' && !sim.over) complain('escape not seen'); break; }
            if (sim.leader !== roleIndex(world.roles[world.leader])) { complain('next leader'); break; }
          }
        }
      }
    }
    check(`rollout simulator matches the engine over ${steps} steps (${RULESETS.length} rule sets, Whale card ${useCard ? 'in' : 'out of'} the rollouts${useCard ? `, ${breaches} breaches` : ''})`, bad === 0 && steps > 1000 && (!useCard || breaches > 40), `${bad} differences; ${notes.join('; ')}`);
  }
}

// ---------- 7. strength ----------
/** Ahab win count over `n` games (seat 0 Ahab, seat 1 Whale), deals shared across pairings by tag. */
function ahabWins(ahabLevel, whaleLevel, n, tag) {
  let w = 0;
  for (let i = 0; i < n; i++) {
    const r = playGame({ levels: [ahabLevel, whaleLevel], seed: deriveSeed(tag, i) });
    w += r.state.result.winnerRole === 'ahab';
  }
  return w;
}
/** One-sided two-proportion z for p1 > p2. */
function zScore(x1, n1, x2, n2) {
  const p1 = x1 / n1; const p2 = x2 / n2; const p = (x1 + x2) / (n1 + n2);
  return (p1 - p2) / Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
}
const pct = (x, n) => `${((100 * x) / n).toFixed(1)}%`;
{
  const N = 1000;
  // Medium as Ahab v an Easy Whale, against Easy as Ahab v the same Easy Whale
  const mA = ahabWins('medium', 'easy', N, 'str-me');
  const eA = ahabWins('easy', 'easy', N, 'str-ee2');
  const z1 = zScore(mA, N, eA, N);
  console.log(`  Ahab wins: Medium v Easy-Whale ${pct(mA, N)}, Easy v Easy-Whale ${pct(eA, N)} (z=${z1.toFixed(1)}, ${N} games each)`);
  check('Medium as Ahab beats Easy as Ahab (same Easy Whale), z >= 3', z1 >= 3, `z=${z1.toFixed(2)}`);
  // Medium as Whale v an Easy Ahab: the Whale wins when Ahab does not
  const mW = N - ahabWins('easy', 'medium', N, 'str-em');
  const eW = N - ahabWins('easy', 'easy', N, 'str-ee3');
  const z2 = zScore(mW, N, eW, N);
  console.log(`  Whale wins: Medium v Easy-Ahab ${pct(mW, N)}, Easy v Easy-Ahab ${pct(eW, N)} (z=${z2.toFixed(1)}, ${N} games each)`);
  check('Medium as Whale beats Easy as Whale (same Easy Ahab), z >= 3', z2 >= 3, `z=${z2.toFixed(2)}`);

  // Hard v Medium: Hard games are the slow ones, so fewer of them; Medium's baselines are cheap.
  const NH = 100; const NB = 1000;
  const hA = ahabWins('hard', 'medium', NH, 'str-hm');
  const mmA = ahabWins('medium', 'medium', NB, 'str-mm');
  const z3 = zScore(hA, NH, mmA, NB);
  console.log(`  Ahab wins: Hard v Medium-Whale ${pct(hA, NH)} (${NH} games), Medium v Medium-Whale ${pct(mmA, NB)} (${NB} games), z=${z3.toFixed(1)}`);
  check('Hard as Ahab beats Medium as Ahab (same Medium Whale), z >= 3', z3 >= 3, `z=${z3.toFixed(2)}`);
  const hW = NH - ahabWins('medium', 'hard', NH, 'str-mh');
  const mmW = NB - mmA;
  const z4 = zScore(hW, NH, mmW, NB);
  console.log(`  Whale wins: Hard v Medium-Ahab ${pct(hW, NH)} (${NH} games), Medium v Medium-Ahab ${pct(mmW, NB)} (${NB} games), z=${z4.toFixed(1)}`);
  check('Hard as Whale beats Medium as Whale (same Medium Ahab), z >= 3', z4 >= 3, `z=${z4.toFixed(2)}`);
}

// ---------- 9. the Whale card (rule book v5, R12.7) ----------
// 9a. Medium v the Python GreedyBot with the card: same card and same card flag at every decision.
{
  const fx = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/python-greedy-decisions-whale-card.json', import.meta.url)), 'utf8'));
  let decisions = 0; let cardMismatches = 0; let flagMismatches = 0; let breaches = 0; let games = 0; let winnerMismatch = 0; let onLead = 0; let onFollow = 0; const first = [];
  for (const set of fx.sets) {
    for (const [gi, g] of set.games.entries()) {
      const state = createGame({
        seed: 1, rules: set.rules, firstLeader: g.first === 'ahab' ? 0 : 1,
        deal: { hands: [g.ahab.split(' '), g.whale.split(' ')] },
      });
      games++;
      for (const token of g.plays.split(' ')) {
        const breach = token.endsWith('*');
        const card = breach ? token.slice(0, -1) : token;
        const asLeader = state.phase === 'lead';
        const act = getBot('medium').chooseAction(viewFor(state, toActOf(state)), { s: 1 });
        decisions++;
        if (act.card !== card) { cardMismatches++; if (first.length < 3) first.push(`${set.name}#${gi} trick ${state.trickNo + 1}: js ${act.card} py ${card}`); }
        if ((act.breach === true) !== breach) { flagMismatches++; if (first.length < 3) first.push(`${set.name}#${gi} trick ${state.trickNo + 1}: card flag js ${act.breach === true} py ${breach}`); }
        if (breach) { breaches++; if (asLeader) onLead++; else onFollow++; }
        applyAction(state, breach ? { type: 'play', card, breach: true } : { type: 'play', card }, { silent: true }); // follow Python so decisions stay comparable
      }
      if (state.result.winnerRole !== g.winner) winnerMismatch++;
    }
  }
  check(`Medium picks the Python GreedyBot's card at all ${decisions} decisions with the Whale card (${games} games, ${fx.sets.length} rule sets)`, cardMismatches === 0, first.join('; '));
  check(`Medium plays the Whale card exactly when Python does (${breaches} breach tricks: ${onLead} on leads, ${onFollow} on follows)`, flagMismatches === 0 && breaches >= 150 && onLead >= 40 && onFollow >= 40, `${flagMismatches} mismatches; ${first.join('; ')}`);
  check('the engine agrees with Python on the winner of every Whale-card fixture game', winnerMismatch === 0, `${winnerMismatch}`);
}

// 9b. The policy against an independent transliteration of the Python code (_leader_wants_token,
//     _follower_wants_token, _goal_gain, _end_cell), over random positions and several parameter sets.
{
  const big = (n) => BigInt(n);
  const combBig = (n, k) => { if (k < 0 || k > n) return 0n; let r = 1n; for (let i = 1n; i <= BigInt(k); i++) r = (r * (BigInt(n) - BigInt(k) + i)) / i; return r; };
  const VEC = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const pyEnd = (rules, start, dx, dy, steps) => { // move_whale, Chebyshev chart, blocking
    let x = start.x; let y = start.y; const last = rules.GRID_SIZE - 1;
    for (let i = 0; i < steps; i++) {
      const nx = x + dx; const ny = y + dy;
      if (nx < 0 || ny < 0 || nx > last || ny > last) break;
      x = nx; y = ny;
      if (x === 0 || y === 0 || x === last || y === last) break;
    }
    return { x, y };
  };
  const pyRim = (rules, c) => c.x === 0 || c.y === 0 || c.x === rules.GRID_SIZE - 1 || c.y === rules.GRID_SIZE - 1;
  const pyDist = (rules, c) => Math.max(Math.abs(c.x - 3), Math.abs(c.y - 3));
  const pyGain = (rules, before, after) => {
    if (pyRim(rules, after) !== pyRim(rules, before)) return pyRim(rules, after) ? 10 : -10;
    return pyDist(rules, after) - pyDist(rules, before);
  };
  const pyLeader = (view, lead) => {
    const r = view.rules;
    if (view.whaleCard !== 'waiting' || view.role !== 'whale' || view.trickNo + 1 < r.WHALE_CARD_FROM_TRICK) return false;
    if (shownVoids(view)[1 - view.seat].includes(cardSuit(lead))) return false;
    const played = new Set(); for (const t of view.tricks) { played.add(t.lead); played.add(t.follow); }
    const own = new Set(view.hand); own.add(lead);
    const higherOut = fullDeck(r.MAX_RANK).filter((c) => cardSuit(c) === cardSuit(lead) && cardRank(c) > cardRank(lead) && !own.has(c) && !played.has(c));
    if (higherOut.length) {
      if (r.WHALE_CARD_LEAD_MIN_P >= 1.0) return false;
      const unknown = 4 * r.MAX_RANK - own.size - played.size;
      const h = view.oppHandSize;
      const pNone = h <= unknown ? Number(combBig(unknown - higherOut.length, h)) / Number(combBig(unknown, h)) : 0.0;
      if (pNone < r.WHALE_CARD_LEAD_MIN_P) return false;
    }
    const [dx, dy] = VEC[cardSuit(lead)];
    return pyGain(r, pyEnd(r, view.whale, dx, dy, 1), pyEnd(r, view.whale, dx, dy, 2)) > 0;
  };
  const pyFollower = (view, card) => {
    const r = view.rules;
    if (view.whaleCard !== 'waiting' || view.role !== 'whale' || view.trickNo + 1 < r.WHALE_CARD_FROM_TRICK) return false;
    const lead = view.lead;
    let suit; let rev = false; let steps = 1;
    if (cardSuit(card) === cardSuit(lead)) { suit = cardSuit(lead); rev = cardRank(card) > cardRank(lead); }
    else if (r.VOID_RULE === 'drift') suit = cardSuit(card);
    else if (r.VOID_RULE === 'none') suit = cardSuit(lead);
    else steps = 0;
    if (!steps) return false;
    let [dx, dy] = VEC[suit]; if (rev) { dx = -dx; dy = -dy; }
    return pyGain(r, pyEnd(r, view.whale, dx, dy, 1), pyEnd(r, view.whale, dx, dy, 2)) > 0;
  };
  const PARAMS = [{}, { WHALE_CARD_FROM_TRICK: 1, WHALE_CARD_LEAD_MIN_P: 0.0 }, { WHALE_CARD_FROM_TRICK: 4, WHALE_CARD_LEAD_MIN_P: 1.0 }, { WHALE_CARD_FROM_TRICK: 1, WHALE_CARD_LEAD_MIN_P: 0.4, VOID_RULE: 'none' }, { WHALE_CARD_FROM_TRICK: 1, WHALE_CARD_LEAD_MIN_P: 0.8, VOID_RULE: 'calm' }];
  let checks = 0; let diffs = 0; let leaderYes = 0; let followerYes = 0; const notes = [];
  for (const [pi, params] of PARAMS.entries()) {
    for (let i = 0; i < 80; i++) {
      const g = createGame({ seed: deriveSeed('pol', pi, i), roles: i % 2 ? ['ahab', 'whale'] : ['whale', 'ahab'], rules: params });
      const rng = makeRng(deriveSeed('polplay', pi, i));
      while (toActOf(g) !== null) {
        const seat = toActOf(g);
        const view = viewFor(g, seat);
        const cards = [...new Set(getValidActions(g).map((a) => a.card))];
        for (const card of cards) {
          const mine = view.phase === 'lead' ? leaderWantsBreach(view, card) : followerWantsBreach(view, card);
          const theirs = view.phase === 'lead' ? pyLeader(view, card) : pyFollower(view, card);
          checks++;
          if (mine !== theirs) { diffs++; if (notes.length < 3) notes.push(`params ${pi} game ${i} trick ${view.trickNo + 1} ${view.phase} ${card}: js ${mine} py ${theirs}`); }
          if (mine) { if (view.phase === 'lead') leaderYes++; else followerYes++; }
          if (mine && !view.canBreach) { diffs++; notes.push('policy says yes with no card'); }
        }
        // play on: a random plain card, and the card itself half the time it is allowed, so used-card states occur
        const card = rngPick(rng, cards);
        applyAction(g, view.canBreach && rngNext(rng) < 0.25 ? { type: 'play', card, breach: true } : { type: 'play', card }, { silent: true });
      }
    }
  }
  console.log(`  Whale-card policy v transliteration: ${checks} positions, ${leaderYes} lead and ${followerYes} follow decisions say yes`);
  check(`the Whale-card policy equals a transliteration of the Python policy at ${checks} positions (${PARAMS.length} parameter sets; ${leaderYes} lead and ${followerYes} follow decisions say yes)`, diffs === 0 && leaderYes > 50 && followerYes > 50, `${diffs} differences; ${notes.join('; ')}`);
}

// 9c. Who breaches, and when, in bot games.
{
  const rec = { games: 0, breachGames: 0, early: 0, ahabBreach: 0, multi: 0, onLead: 0, onFollow: 0, byTrick: new Array(13).fill(0) };
  for (const [a, b, n] of [['easy', 'easy', 300], ['medium', 'medium', 300], ['hard', 'medium', 8], ['medium', 'hard', 8]]) {
    for (let i = 0; i < n; i++) {
      const { state } = playGame({ levels: [a, b], seed: deriveSeed('cardgames', a, b, i) });
      rec.games++;
      const used = state.tricks.filter((t) => t.breach);
      if (used.length) rec.breachGames++;
      if (used.length > 1) rec.multi++;
      for (const t of used) {
        rec.byTrick[t.n]++;
        if (t.n < 7) rec.early++;
        if (state.roles[t.breachSeat] === 'ahab') rec.ahabBreach++;
        if (t.breachSeat === t.leader) rec.onLead++; else rec.onFollow++;
      }
    }
  }
  check('bots never play the Whale card before trick 7, never as Ahab, never twice', rec.early === 0 && rec.ahabBreach === 0 && rec.multi === 0, JSON.stringify(rec));
  check('bot Whales do play it (on leads and on follows, in a good share of games)', rec.breachGames > rec.games * 0.25 && rec.onLead > 50 && rec.onFollow > 50, JSON.stringify(rec));
  console.log(`  bot games with the Whale card: ${rec.breachGames}/${rec.games} used it (${rec.onLead} on leads, ${rec.onFollow} on follows); by trick ${rec.byTrick.slice(7).join('/')} (tricks 7-12)`);
  // the same game with the card switched off: bots play on, never offer or play a breach
  let offBad = 0;
  for (let i = 0; i < 40; i++) {
    const { state, illegal, refusals } = playGame({ levels: [['easy', 'medium', 'hard'][i % 3], 'medium'], seed: deriveSeed('cardoff', i), rules: { WHALE_CARD: false } });
    if (illegal || refusals || state.tricks.some((t) => t.breach) || state.whaleCard !== null) offBad++;
  }
  check('WHALE_CARD false: bots never breach and every game is legal', offBad === 0, `${offBad}`);
}

// 9d. Hard with the Whale card inside its rollouts (rollout_card): legal, deterministic, and it plays whole games.
{
  const params = { ...LOOKAHEAD_PARAMS, rollout_card: true, samples: 8 };
  const run = (seed) => {
    const state = createGame({ seed });
    const rngs = [makeRng(deriveSeed(seed, 'bot', 0)), makeRng(deriveSeed(seed, 'bot', 1))];
    while (toActOf(state) !== null) {
      const seat = toActOf(state);
      const view = viewFor(state, seat);
      const act = actionWithPolicy(view, lookaheadChoose(view, rngs[seat], params).card);
      if (getActionBlockReason(state, act) !== null) return null;
      applyAction(state, act, { silent: true });
    }
    return state;
  };
  const a = run('hard-card-1');
  const b = run('hard-card-1');
  check('Hard with rollout_card plays a legal game to the end, the same game twice', a !== null && a.phase === 'over' && JSON.stringify(a) === JSON.stringify(b));
  check('Hard rollouts are token-free by default (Python parity) and the switch is off', LOOKAHEAD_PARAMS.rollout_card === false);
}

// ---------- 8. through the controller ----------
{
  const single = createController({ seats: [{ type: 'medium' }, { type: 'hard' }], extras: { roles: ['random', 'random'], mode: 'single' }, seed: 4242 });
  single.runBots();
  check('controller: medium v hard single game finishes, no refusals', single.isFinished() && single.botRefusals === 0, `refusals ${single.botRefusals}`);
  const t = createController({ seats: [{ type: 'hard' }, { type: 'medium' }], extras: { roles: ['ahab', 'whale'], mode: 'tournament' }, seed: 4343 });
  let guard = 0;
  while (!t.isFinished() && guard++ < 10) t.runBots(); // the bots deal the next hand themselves (Continue at each hand's end)
  check('controller: hard v medium tournament finishes, no refusals', t.isFinished() && t.botRefusals === 0, `refusals ${t.botRefusals}`);
}

check('constants are exported', GREEDY_PARAMS.lead_weight === 0.7 && LOOKAHEAD_PARAMS.samples >= 1);
console.log(`  bots suite took ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
done();
