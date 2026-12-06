// controller-game.mjs - what is Ahab and the Whale's own in the game flow, driven through the kit's controller in Node
// with scripted "human" choices: a single hand and a full game against Easy, the pass-the-device rule with two humans, the
// bot failure cap, setup errors, the worker-facing task API per bot level, and the Move Twice card through the controller.
// The generic flow (turns, refusals, the learner option, the resting hand end and its Continue, pass-and-play covers, the
// worker path) is the kit's: tests/kit/controller.mjs.
// Semantics: PERMANENTLY GREEN. Exit 1 on any failure. Run: node tests/controller-game.mjs

import { createController, MAX_BOT_FAILURES } from '../src/kit/controller.js';
import { registerBot } from '../src/bots/index.js';
import { getBot } from '../src/game/bots.js'; // the bots as the kit sees them (they answer Continue at a hand's end)
import { makeRng, rngPick, legalCardsFromView } from '../src/engine/index.js';
import { cardAction } from '../src/game/engine.js';
import { suite } from './lib.mjs';

const { check, done } = suite('controller-game');

const hands = (ctl) => ctl.state.match.game.hands;
const game = (ctl) => ctl.state.match.game;
const seatsOf = (...types) => types.map((type) => ({ type }));

/** Scripted human: picks a random legal card, but first tries an illegal one when there is one. */
function humanTurn(ctl, rng, stats) {
  const legal = ctl.legalActions().map((a) => a.card);
  const hand = hands(ctl)[ctl.state.toAct];
  const illegal = hand.find((c) => !legal.includes(c));
  if (illegal) {
    const res = ctl.play({ type: 'play', card: illegal });
    if (!res.ok && res.error) stats.refusalMessages++;
    else stats.badAccept++;
  }
  const res = ctl.play({ type: 'play', card: rngPick(rng, legal) });
  if (!res.ok) stats.badRefuse++;
}

// ---------- human v Easy, single hand ----------
{
  const ctl = createController({ seats: seatsOf('human', 'easy'), extras: { roles: ['random', 'random'], mode: 'single' }, seed: 11, autoPlayForced: false });
  const rng = makeRng('h1');
  const stats = { refusalMessages: 0, badAccept: 0, badRefuse: 0 };
  let changes = 0;
  ctl.subscribe(() => changes++);
  let guard = 0; let botSteps = 0;
  while (!ctl.isFinished() && guard++ < 200) {
    botSteps += ctl.runBots();
    if (ctl.isHumanTurn()) {
      check('single: the human seat is shown its own hand', ctl.shownSeat() === 0 && !ctl.needsHandoff());
      humanTurn(ctl, rng, stats);
    }
  }
  const g = game(ctl);
  check('single: human v Easy game finishes', ctl.isFinished() && g.phase === 'over' && g.trickNo === 12);
  check('single: illegal clicks are refused with a message, legal ones accepted', stats.badAccept === 0 && stats.badRefuse === 0 && stats.refusalMessages > 0);
  check('single: subscribers are notified once per action: 12 human plays and every bot decision (a forced bot card is played with the action before it)', changes === 12 + botSteps && botSteps >= 6, `${changes} changes, ${botSteps} bot steps`);
  check('single: the log has a game-over line', ctl.log.some((l) => l.event.type === 'game-over'));
  check('single: zero bot refusals', ctl.botRefusals === 0);
  check('single: one hand, then the game is over (no hand to continue to)', ctl.state.phase === 'over' && !ctl.isDealEnd() && ctl.state.handLog.length === 1 && ctl.state.mode === 'single');
}

// ---------- human v Easy, a full game ----------
{
  const ctl = createController({ seats: [{ type: 'easy', name: 'Easy bot' }, { type: 'human', name: 'You' }], extras: { roles: ['ahab', 'random'], mode: 'tournament' }, seed: 'tour', autoPlayForced: false });
  const rng = makeRng('h2');
  const stats = { refusalMessages: 0, badAccept: 0, badRefuse: 0 };
  let guard = 0;
  let handsStarted = 1;
  while (!ctl.isFinished() && guard++ < 2000) {
    ctl.runBots();
    if (ctl.isDealEnd()) { ctl.play({ type: 'continue' }); handsStarted++; } else if (ctl.isHumanTurn()) humanTurn(ctl, rng, stats);
  }
  const t = ctl.state.match;
  check('full game: finishes with a seat on 3 wins', ctl.isFinished() && Math.max(...t.wins) === 3 && t.winnerSeat !== null && ctl.state.result.winners[0] === t.winnerSeat);
  check('full game: 3 to 5 hands played', t.history.length >= 3 && t.history.length <= 5 && handsStarted === t.history.length && ctl.state.handLog.length === t.history.length);
  check('full game: hand 1 roles come from setup (seat 0 chose Ahab)', t.history[0].roles[0] === 'ahab');
  check('full game: refusals and acceptances correct', stats.badAccept === 0 && stats.badRefuse === 0);
  check('full game: the log announces the winner', ctl.log.some((l) => l.event.type === 'tournament-over' && /(You win|Easy bot wins) the game \d-\d\./.test(l.text)));
  check('full game: the state is plain JSON', JSON.stringify(JSON.parse(JSON.stringify(ctl.state))) === JSON.stringify(ctl.state));
  check('full game: roles swap every hand and the Whale leads each hand', t.history.every((h, i) => (i === 0 || h.roles[0] !== t.history[i - 1].roles[0]) && h.roles[h.firstLeader] === 'whale'));
  check('full game: the game-end event carries the result the kit reads', (() => {
    const e = ctl.log.find((l) => l.event.type === 'tournament-over').event;
    return e.winners[0] === t.winnerSeat && e.ranking.length === 2 && e.winningScore === 3 && e.margin >= 1;
  })());
}

// ---------- hotseat ----------
{
  const ctl = createController({ seats: seatsOf('human', 'human'), extras: { roles: ['whale', 'ahab'], mode: 'single' }, seed: 5, autoPlayForced: false });
  const rng = makeRng('h3');
  let handOvers = 0; let leaked = false;
  while (!ctl.isFinished()) {
    if (ctl.needsHandoff()) {
      handOvers++;
      if (ctl.shownSeat() === ctl.state.toAct) leaked = true;
      ctl.reveal(ctl.state.toAct);
    }
    if (ctl.shownSeat() !== ctl.state.toAct) { leaked = true; break; }
    ctl.play(rngPick(rng, ctl.legalActions()));
  }
  check('hotseat: game finishes', ctl.isFinished());
  check('hotseat: a hand-over cover is required whenever the acting seat changes', handOvers >= 2 && !leaked);
  check('hotseat: the first turn needs a hand-over cover', (() => { const c = createController({ seats: seatsOf('human', 'human'), seed: 1 }); return c.needsHandoff() && c.shownSeat() === null; })());
}

// ---------- bot failure cap ----------
{
  registerBot({ id: 'broken-test-bot', label: 'Broken', chooseAction: () => ({ type: 'play', card: 'XX' }) });
  const ctl = createController({ seats: seatsOf('broken-test-bot', 'easy'), extras: { mode: 'single' }, seed: 3 });
  ctl.runBots();
  check('failure cap: a bot that never proposes a legal card cannot hang the game', ctl.isFinished());
  check('failure cap: refusals are counted', ctl.botRefusals >= MAX_BOT_FAILURES);
}

// ---------- setup errors ----------
{
  let threw = false;
  try { createController({ seats: seatsOf('human', 'easy'), extras: { roles: ['ahab', 'ahab'] }, seed: 1 }); } catch (e) { threw = /one seat must be Ahab and the other the Whale/.test(e.message); }
  check('setup: both seats on the same fixed role is refused, in words', threw);
  threw = false;
  try { createController({ seats: seatsOf('human', 'nope'), seed: 1 }); } catch { threw = true; }
  check('setup: an unknown bot level is refused', threw);
  check('setup: no extras plays the full game with random roles', (() => { const c = createController({ seats: seatsOf('easy', 'easy'), seed: 8 }); return c.extras === undefined && c.state.mode === 'tournament' && c.state.match.rules.TOURNAMENT_WINS_NEEDED === 3; })());
  check('setup: Single hand is a match of one hand', (() => { const c = createController({ seats: seatsOf('easy', 'easy'), extras: { mode: 'single' }, seed: 8 }); c.runBots(); return c.isFinished() && c.state.handLog.length === 1; })());
}

// ---------- the worker-facing task API ----------
{
  // A whole game decided "elsewhere" through botTask/applyBotResult equals runBots(), for every level.
  for (const level of ['easy', 'medium', 'hard']) {
    const a = createController({ seats: seatsOf(level, 'easy'), extras: { mode: 'single' }, seed: 77 });
    a.runBots();
    const b = createController({ seats: seatsOf(level, 'easy'), extras: { mode: 'single' }, seed: 77 });
    let guard = 0;
    while (b.isBotTurn() && guard++ < 100) {
      const task = b.botTask();
      const rng = { s: task.rng.s };
      const action = getBot(task.level).chooseAction(JSON.parse(JSON.stringify(task.view)), rng);
      const out = b.applyBotResult(task, { action, rng });
      if (!Array.isArray(out)) break;
    }
    check(`task api (${level}): same game as runBots`, JSON.stringify(a.state) === JSON.stringify(b.state) && b.isFinished());
  }
  const c = createController({ seats: seatsOf('easy', 'easy'), seed: 5, autoPlayForced: false });
  const t1 = c.botTask();
  c.stepBot();
  check('task api: a late answer for an old position is stale', c.applyBotResult(t1, { action: { type: 'play', card: 'N1' }, rng: t1.rng }) === 'stale');
  const d = createController({ seats: seatsOf('easy', 'easy'), seed: 6, autoPlayForced: false });
  let applied = false; let tries = 0;
  while (!applied && tries++ < 5) {
    const task = d.botTask();
    const out = d.applyBotResult(task, null);
    applied = Array.isArray(out);
  }
  check('task api: three failed answers in a row play the first legal card', applied && tries === 3 && d.botRefusals === 3, `tries ${tries}`);
  const h = createController({ seats: seatsOf('human', 'easy'), extras: { roles: ['ahab', 'whale'] }, seed: 3 });
  check('task api: a human turn has no bot task', h.isHumanTurn() ? h.botTask() === null : true);
  check('task api: the Worker gets the hand end as a bot decision (Continue) and nothing else', (() => {
    const bots = createController({ seats: seatsOf('easy', 'easy'), seed: 4 });
    let sawContinue = false;
    for (let i = 0; i < 400 && !bots.isFinished(); i++) {
      const task = bots.botTask();
      const rng = { s: task.rng.s };
      const action = getBot(task.level).chooseAction(task.view, rng);
      if (action.type === 'continue') sawContinue = task.view.phase === 'between';
      bots.applyBotResult(task, { action, rng });
    }
    return bots.isFinished() && sawContinue;
  })());
}

// ---------- the Move Twice card (code: Whale card) through the controller ----------
{
  // A human Whale can play the card; Ahab cannot; bots play it and it reaches the log.
  const h = createController({ seats: seatsOf('human', 'easy'), extras: { roles: ['whale', 'ahab'], mode: 'single' }, seed: 3, autoPlayForced: false });
  check('controller: the Whale leads the first trick (human Whale is to act)', h.isHumanTurn() && h.view(0).role === 'whale' && h.view(0).canBreach === true);
  const card = legalCardsFromView(h.view(0))[0];
  check('controller: legalCardsFromView lists each card once', legalCardsFromView(h.view(0)).length === hands(h)[0].length);
  check('controller: engine.cardAction sends the Whale card with the card only when the switch is on and the seat may', (() => {
    const J = JSON.stringify;
    return J(cardAction(h.state, 0, card, { breach: true })) === J({ type: 'play', card, breach: true })
      && J(cardAction(h.state, 0, card, {})) === J({ type: 'play', card })
      && J(cardAction(h.state, 0, card, { unknown: true })) === J({ type: 'play', card })
      && J(cardAction(h.state, 1, card, { breach: true })) === J({ type: 'play', card }); // the other seat never sends it
  })());
  const r = h.play({ type: 'play', card, breach: true });
  check('controller: a human Whale can play the card', r.ok && r.events.some((e) => e.type === 'card-played' && e.breach === true));
  h.runBots();
  const t = game(h).tricks[0];
  check('controller: the log says Move Twice! and the whale moved 2 steps', t.breach === true && t.steps === 2 && h.log.some((l) => /Move Twice!/.test(l.text)) && h.view(0).canBreach === false && game(h).whaleCard === 'breach');
  const a = createController({ seats: seatsOf('easy', 'human'), extras: { roles: ['whale', 'ahab'], mode: 'single' }, seed: 3, autoPlayForced: false });
  a.runBots();
  const ahabCard = legalCardsFromView(a.view(1))[0];
  const bad = a.play({ type: 'play', card: ahabCard, breach: true });
  check('controller: Ahab asking for the card is refused with a reason', !bad.ok && /Only the Whale has the Move Twice card/.test(bad.error), bad.error);
  // bots, all levels, over many hands: they breach only from trick 7, never twice, and every breach is logged
  let breaches = 0; let early = 0; let twice = 0; let hands2 = 0;
  for (const level of ['easy', 'medium', 'hard']) {
    for (let seed = 1; seed <= (level === 'hard' ? 6 : 40); seed++) {
      const c = createController({ seats: seatsOf(level, level), extras: { mode: 'single' }, seed: seed * 7 });
      c.runBots();
      hands2++;
      const bs = game(c).tricks.filter((x) => x.breach);
      if (bs.length > 1) twice++;
      for (const x of bs) { breaches++; if (x.n < 7) early++; }
      if (bs.length !== c.log.filter((l) => /^Trick \d+: .* the Move Twice card\.$/.test(l.text)).length) twice += 100;
    }
  }
  check('bots: Whale card used in some hands, only from trick 7, at most once, always logged', breaches > 5 && early === 0 && twice === 0, `${breaches} breaches in ${hands2} hands, ${early} early, ${twice} twice/unlogged`);
}

// ---------- the engine shell: auto-played forced cards ----------
{
  // With "Play forced cards for me" on (the kit's default for the engine), a seat's only legal action is played by the engine and
  // marked auto; with the seat manual it is left to the player. A Whale holding the Move Twice card always has a real choice.
  let autoSeen = 0; let manualAuto = 0; let whaleForcedWithCard = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const on = createController({ seats: seatsOf('easy', 'easy'), extras: { mode: 'single' }, seed, autoPlayForced: true });
    on.runBots();
    for (const l of on.log) if (l.event.auto) autoSeen++;
    const off = createController({ seats: seatsOf('human', 'easy'), extras: { mode: 'single' }, seed, autoPlayForced: false });
    let guard = 0;
    while (!off.isFinished() && guard++ < 100) { off.runBots(); if (off.isHumanTurn()) off.play(off.legalActions()[0]); }
    for (const l of off.log) if (l.event.auto && l.event.seat === 0) manualAuto++;
    for (const l of on.log) {
      if (l.event.type === 'card-played' && l.event.auto && l.event.role === 'whale' && l.event.breach === false && game(on).tricks.every((t) => !t.breach)) whaleForcedWithCard++;
    }
  }
  check('auto: forced cards are played by the engine and marked auto', autoSeen > 0);
  check('auto: a manual seat is never played for', manualAuto === 0);
  check('auto: a Whale whose card is still waiting is never forced (plain or with the card is a choice)', whaleForcedWithCard === 0, `${whaleForcedWithCard}`);
}

done();
