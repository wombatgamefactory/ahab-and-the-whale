// conformance.mjs - replays games recorded by the Python simulator and requires the same
// legal-option counts, whale cells, trick winners and final winner.
//
// Two fixtures:
//  1. tests/fixtures/python-conformance.json: the Python simulator under rule book v3 plus variant sets,
//     made by web-game-docs/conformance/make-fixtures.py. The Whale card did not exist then, so it is
//     switched OFF (WHALE_CARD false): the card-off engine must still match Python move for move.
//  2. tests/fixtures/python-conformance-whale-card.json: the simulator under rule book v5 (the Whale leads
//     trick 1; the Whale card, double_tokens for the Whale), made by web-game-docs/conformance/make-fixtures-v2.py.
//     A '*' after a card marks the card played with the Whale card. For every trick the JS engine must also
//     agree on the number of steps moved, whether a step was lost at the edge and whether the walk ended on
//     open sea. Includes "forced" sets that play the card where Python's real policy never would (early rim
//     stops, the edge), with Python's move_whale as the oracle, and requires that the replay really covers
//     breaches on leads and follows, Ahab winning a breach trick, the edge and the rim.
// Semantics: PERMANENTLY GREEN. Exit 1 on any mismatch.

import { readFileSync } from 'node:fs';
import { createGame, applyAction, getValidActions, getActionBlockReason } from '../src/engine/index.js';
import { suite } from './lib.mjs';

const { check, done } = suite('conformance');
const load = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';

// ---------- 1. the card-off fixture (rule book v3) ----------
{
  const data = load('python-conformance.json');
  let games = 0;
  let mismatches = 0;
  for (const set of data.sets) {
    let setBad = 0;
    set.games.forEach((fx, i) => {
      const label = `${set.name} #${i}`;
      const problems = [];
      try {
        const g = createGame({
          seed: 0,
          roles: ['ahab', 'whale'],
          rules: { ...set.rules, WHALE_CARD: false }, // the card did not exist in rule book v3
          firstLeader: fx.first === 'ahab' ? 0 : 1,
          deal: { hands: [fx.ahab.split(' '), fx.whale.split(' ')] },
        });
        const plays = fx.plays.split(' ');
        plays.forEach((card, k) => {
          const n = getValidActions(g).length;
          if (B36[n] !== fx.legal[k] && problems.length < 3) problems.push(`decision ${k + 1}: ${n} legal, python ${B36.indexOf(fx.legal[k])}`);
          applyAction(g, { type: 'play', card });
        });
        const cells = g.tricks.map((t) => `${t.to.x}${t.to.y}`).join(' ');
        const winners = g.tricks.map((t) => (g.roles[t.winner] === 'ahab' ? 'A' : 'W')).join('');
        if (cells !== fx.cells) problems.push(`whale cells ${cells} vs python ${fx.cells}`);
        if (winners !== fx.winners) problems.push(`trick winners ${winners} vs python ${fx.winners}`);
        if (g.phase !== 'over') problems.push('game not over after the recorded plays');
        else if (g.result.winnerRole !== fx.winner) problems.push(`winner ${g.result.winnerRole} vs python ${fx.winner}`);
      } catch (e) {
        problems.push(`threw: ${e.message}`);
      }
      games++;
      if (problems.length) { mismatches++; setBad++; }
      check(label, problems.length === 0, problems.join('; '));
    });
    console.log(`  v3 ${set.name}: ${set.games.length} games, ${setBad} mismatches`);
  }
  check('card-off fixture present (>= 200 games)', games >= 200, `${games}`);
  console.log(`conformance (card off): ${games} games replayed, ${mismatches} mismatches`);
}

// ---------- 2. the Whale-card fixture (rule book v5) ----------
{
  const data = load('python-conformance-whale-card.json');
  let games = 0;
  let mismatches = 0;
  const cov = { breach: 0, onLead: 0, onFollow: 0, ahabWins: 0, whaleWins: 0, twoSteps: 0, oneStep: 0, noMove: 0, blocked: 0, onRim: 0, drift: 0, lastTrick: 0, gamesWithBreach: 0 };
  for (const set of data.sets) {
    let setBad = 0;
    set.games.forEach((fx, i) => {
      const label = `card ${set.name} #${i}`;
      const problems = [];
      let usedHere = 0;
      try {
        const g = createGame({
          seed: 0,
          roles: ['ahab', 'whale'],
          rules: set.rules, // WHALE_CARD is on by default (rule book v5)
          firstLeader: fx.first === 'ahab' ? 0 : 1,
          deal: { hands: [fx.ahab.split(' '), fx.whale.split(' ')] },
        });
        if (fx.first !== 'whale' || g.roles[g.firstLeader] !== 'whale') problems.push('the Whale must lead trick 1');
        const plays = fx.plays.split(' ');
        plays.forEach((token, k) => {
          const breach = token.endsWith('*');
          const card = breach ? token.slice(0, -1) : token;
          const actions = getValidActions(g);
          const n = new Set(actions.filter((a) => !a.breach).map((a) => a.card)).size;
          if (B36[n] !== fx.legal[k] && problems.length < 3) problems.push(`decision ${k + 1}: ${n} legal cards, python ${B36.indexOf(fx.legal[k])}`);
          const action = breach ? { type: 'play', card, breach: true } : { type: 'play', card };
          if (breach && !actions.some((a) => a.card === card && a.breach === true)) problems.push(`decision ${k + 1}: breach with ${card} not offered`);
          const refusal = getActionBlockReason(g, action);
          if (refusal !== null && problems.length < 3) problems.push(`decision ${k + 1}: refused (${refusal})`);
          applyAction(g, action);
          if (breach) usedHere++;
        });
        const cells = g.tricks.map((t) => `${t.to.x}${t.to.y}`).join(' ');
        const winners = g.tricks.map((t) => (g.roles[t.winner] === 'ahab' ? 'A' : 'W')).join('');
        const steps = g.tricks.map((t) => String(t.steps)).join('');
        const blocked = g.tricks.map((t) => (t.blocked ? '1' : '0')).join('');
        const rim = g.tricks.map((t) => (t.steps >= 1 && t.stoppedOnRim ? '1' : '0')).join('');
        if (cells !== fx.cells) problems.push(`whale cells ${cells} vs python ${fx.cells}`);
        if (steps !== fx.steps) problems.push(`steps ${steps} vs python ${fx.steps}`);
        if (blocked !== fx.blocked) problems.push(`blocked ${blocked} vs python ${fx.blocked}`);
        if (rim !== fx.rim) problems.push(`rim ${rim} vs python ${fx.rim}`);
        if (winners !== fx.winners) problems.push(`trick winners ${winners} vs python ${fx.winners}`);
        if (g.phase !== 'over') problems.push('game not over after the recorded plays');
        else if (g.result.winnerRole !== fx.winner) problems.push(`winner ${g.result.winnerRole} vs python ${fx.winner}`);
        if (usedHere > 1) problems.push('the card was played more than once');
        // coverage, counted from the JS replay itself
        const tr = g.tricks.find((t) => t.breach);
        if (tr) {
          cov.gamesWithBreach++;
          cov.breach++;
          if (tr.breachSeat === tr.leader) cov.onLead++; else cov.onFollow++;
          if (g.roles[tr.winner] === 'ahab') cov.ahabWins++; else cov.whaleWins++;
          if (tr.steps === 2) cov.twoSteps++;
          if (tr.steps === 1) cov.oneStep++;
          if (tr.steps === 0) cov.noMove++;
          if (tr.blocked) cov.blocked++;
          if (tr.steps >= 1 && tr.stoppedOnRim) cov.onRim++;
          if (!tr.followed) cov.drift++;
          if (tr.n === 12) cov.lastTrick++;
        }
      } catch (e) {
        problems.push(`threw: ${e.message}`);
      }
      games++;
      if (problems.length) { mismatches++; setBad++; }
      check(label, problems.length === 0, problems.join('; '));
    });
    console.log(`  v5 ${set.name}: ${set.games.length} games, ${setBad} mismatches`);
  }
  check('Whale-card fixture present (>= 1000 games)', games >= 1000, `${games}`);
  console.log(`  coverage of the replay: ${JSON.stringify(cov)}`);
  check('coverage: >= 500 breach tricks, on leads and on follows', cov.breach >= 500 && cov.onLead >= 100 && cov.onFollow >= 100, JSON.stringify(cov));
  check('coverage: Ahab wins a breach trick (>= 100) and the Whale does too (>= 100)', cov.ahabWins >= 100 && cov.whaleWins >= 100, JSON.stringify(cov));
  check('coverage: 2-step walks, 1-step walks that stop on the rim, blocked walks that do not move', cov.twoSteps >= 200 && cov.oneStep >= 50 && cov.onRim >= 100 && cov.noMove >= 10 && cov.blocked >= 10, JSON.stringify(cov));
  check('coverage: breaches on drift tricks and on the last trick', cov.drift >= 50 && cov.lastTrick >= 10, JSON.stringify(cov));
  console.log(`conformance (Whale card): ${games} games replayed, ${mismatches} mismatches, ${cov.breach} breach tricks`);
}

done();
