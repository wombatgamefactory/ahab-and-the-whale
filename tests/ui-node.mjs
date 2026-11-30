// ui-node.mjs - Node-level checks of the UI's pure parts: trick sentences, move previews,
// and the controller's worker-facing API (botTask / applyBotResult).
// Semantics: PERMANENTLY GREEN. Exit 1 on any failure. Run: node tests/ui-node.mjs

import { suite, scenario, play } from './lib.mjs';
import { createController } from '../src/ui/controller.js';
import { trickSentence, trickHeadline, moveDir, whaleCardCaption } from '../src/ui/text.js';
import { previewCard } from '../src/ui/preview.js';
import { whaleCardHtml, breachToggleHtml, trickHtml, boardHtml, handHtml } from '../src/ui/components.js';
import { statsHtml } from '../src/ui/stats-view.js';
import { RULEBOOK_URL, RULEBOOK_VERSION, howToPlayHtml } from '../src/ui/landing.js';
import { getBot, botLevels } from '../src/bots/index.js';
import { applyAction, getValidActions, makeRng, rngPick, currentGame, legalCardsFromView } from '../src/engine/index.js';

const { check, done } = suite('ui-node');

// ---------- sentences ----------
{
  // Whale (seat 0) leads E9, Ahab (seat 1) follows E4: leader wins, whale moves East.
  const g = scenario({ hands: [['E9', 'N1'], ['E4', 'S2']], leader: 0, roles: ['whale', 'ahab'] });
  play(g, 'E9', 'E4');
  const s = trickSentence(g.tricks[0], g.roles);
  check('sentence: leader wins', s === 'Whale led East 9, Ahab followed East 4: the leader wins, the whale moves East.', s);
}
{
  const g = scenario({ hands: [['N2', 'E1'], ['N5', 'S2']], leader: 0, roles: ['whale', 'ahab'] });
  play(g, 'N2', 'N5');
  const s = trickSentence(g.tricks[0], g.roles);
  check('sentence: follower wins reverses', /the follower wins, the whale moves South, the opposite of the led wind\.$/.test(s), s);
}
{
  const g = scenario({ hands: [['W6', 'E1'], ['S3', 'S2']], leader: 0, roles: ['ahab', 'whale'] });
  play(g, 'W6', 'S3');
  const s = trickSentence(g.tricks[0], g.roles);
  check('sentence: drift names the follower discard wind', s === 'Ahab led West 6, Whale had no West and played South 3: Ahab wins, the whale drifts South.', s);
  check('moveDir: drift uses the discarded wind', moveDir(g.tricks[0]) === 'S');
}
{
  const g = scenario({ hands: [['E6', 'E1'], ['E2', 'E3']], leader: 0, whale: { x: 6, y: 3 }, roles: ['ahab', 'whale'] });
  play(g, 'E6', 'E2');
  const s = trickSentence(g.tricks[0], g.roles);
  check('sentence: blocked step says it stays put', /pushed East but is at the edge, so it stays put\.$/.test(s), s);
}

// ---------- previews ----------
{
  // Follower preview equals what the engine then does, and never mutates the game.
  let followChecks = 0; let leadChecks = 0; let mutated = false; let mismatch = 0; let leadMismatch = 0; let breachPreviews = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const ctl = createController({ seats: [{ type: 'easy' }, { type: 'easy' }], seed });
    const game = currentGame(ctl.state);
    const rng = makeRng(`p${seed}`);
    while (game.phase !== 'over') {
      const before = JSON.stringify(game);
      // every legal action: each card plain, and each card played with the Whale card (breach: true) while it is offered
      for (const { card, breach } of getValidActions(ctl.state)) {
        const p = previewCard(game, card, { breach: breach === true });
        if (JSON.stringify(game) !== before) mutated = true;
        // what actually happens if that card is played (on a copy)
        const copy = JSON.parse(before);
        applyAction(copy, breach ? { type: 'play', card, breach: true } : { type: 'play', card });
        if (breach) breachPreviews++;
        if (game.phase === 'follow') {
          followChecks++;
          const t = copy.tricks[copy.tricks.length - 1];
          const ghost = p.ghosts[0];
          const dir = moveDir(t);
          const ok = dir ? (ghost && ghost.cell.x === t.to.x && ghost.cell.y === t.to.y && ghost.dir === dir) : p.ghosts.length === 0;
          if (!ok) mismatch++;
        } else {
          leadChecks++;
          // lead preview: for every legal reply the real outcome (if the reply follows suit) is one of the two ghosts
          for (const reply of copy.hands[1 - game.toAct].filter((c) => c[0] === card[0])) {
            const c2 = JSON.parse(JSON.stringify(copy));
            applyAction(c2, { type: 'play', card: reply }); // the leader's Whale card (if any) is already in play
            const t = c2.tricks[c2.tricks.length - 1];
            if (!p.ghosts.some((gh) => gh.cell.x === t.to.x && gh.cell.y === t.to.y)) leadMismatch++;
          }
        }
      }
      applyAction(ctl.state, rngPick(rng, getValidActions(ctl.state)));
    }
  }
  check('preview: follower preview matches the engine result for every legal card', followChecks > 500 && mismatch === 0, `${followChecks} checks, ${mismatch} mismatches`);
  check('preview: leader preview ghosts cover every followed-suit outcome', leadChecks > 500 && leadMismatch === 0, `${leadChecks} checks, ${leadMismatch} mismatches`);
  check('preview: never mutates the game', !mutated);
  check('preview: the Whale card previews were checked as well (about half the actions)', breachPreviews > 200, `${breachPreviews}`);
}
{
  const g2 = scenario({ hands: [['N2', 'E1'], ['N5', 'S2']], leader: 0 });
  play(g2, 'N2');
  check('preview: following with an illegal card gives null', previewCard(g2, 'S2') === null);
}

// ---------- controller bot task API ----------
{
  // A whole game decided "elsewhere" through botTask/applyBotResult equals runBots().
  for (const level of botLevels().map((l) => l.id)) {
    const a = createController({ seats: [{ type: level }, { type: 'easy' }], seed: 77 });
    a.runBots();
    const b = createController({ seats: [{ type: level }, { type: 'easy' }], seed: 77 });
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
  const c = createController({ seats: [{ type: 'easy' }, { type: 'easy' }], seed: 5 });
  const t1 = c.botTask();
  c.stepBot();
  check('task api: a late answer for an old position is stale', c.applyBotResult(t1, { action: { type: 'play', card: 'N1' }, rng: t1.rng }) === 'stale');
  const d = createController({ seats: [{ type: 'easy' }, { type: 'easy' }], seed: 6 });
  let applied = false; let tries = 0;
  while (!applied && tries++ < 5) {
    const task = d.botTask();
    const out = d.applyBotResult(task, null);
    applied = Array.isArray(out);
  }
  check('task api: three failed answers in a row play the first legal card', applied && tries === 3 && d.botRefusals === 3, `tries ${tries}`);
  const h = createController({ seats: [{ type: 'human' }, { type: 'easy' }], roleChoices: ['ahab', 'whale'], seed: 3 });
  check('task api: a human turn has no bot task', h.isHumanTurn() ? h.botTask() === null : true);
}


// ---------- the Move Twice card (code: Whale card; rule book v6): wording, previews, markup ----------
// Seat 0 is Ahab and seat 1 the Whale in these scenarios.
const bre = (card) => ({ type: 'play', card, breach: true });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
{
  // Whale leads E9 with the card, Ahab follows low: leader wins, East 2 steps.
  const g = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 });
  applyAction(g, bre('E9')); applyAction(g, { type: 'play', card: 'E1' });
  const s = trickSentence(g.tricks[0], g.roles);
  check('sentence: a Whale card lead says so and gives the 2 steps', s === 'Whale led East 9 with the Move Twice card, Ahab followed East 1: the leader wins. Move Twice! The whale moves 2 steps East.', s);
  check('headline: Breach! with the steps', trickHeadline(g.tricks[0]) === 'Leader wins. Move Twice! The whale moves 2 steps East', trickHeadline(g.tricks[0]));
}
{
  // Ahab leads E5, the Whale follows E9 with the card and wins: the opposite way, 2 steps.
  const g = scenario({ hands: [['E5', 'N1'], ['E9', 'N9']], leader: 0 });
  play(g, 'E5'); applyAction(g, bre('E9'));
  const s = trickSentence(g.tricks[0], g.roles);
  check('sentence: a Whale card follow that wins goes the opposite way, 2 steps', s === 'Ahab led East 5, Whale followed East 9 with the Move Twice card: the follower wins. Move Twice! The whale moves 2 steps West, the opposite of the led wind.', s);
}
{
  // Ahab leads W5; the Whale has no West, discards E9 with the card: drift, East 2 steps.
  const g = scenario({ hands: [['W5', 'N1'], ['E9', 'N9']], leader: 0 });
  play(g, 'W5'); applyAction(g, bre('E9'));
  const s = trickSentence(g.tricks[0], g.roles);
  check('sentence: a drift with the Whale card drifts 2 steps', s === 'Ahab led West 5, Whale had no West and played East 9 with the Move Twice card: Ahab wins. Move Twice! The whale drifts 2 steps East.', s);
}
{
  // On the rim: one step lands on open sea and the walk stops there.
  const g = scenario({ hands: [['N1', 'E1'], ['N9', 'E9']], leader: 1, whale: { x: 3, y: 1 } });
  applyAction(g, bre('N9')); applyAction(g, { type: 'play', card: 'N1' });
  const s = trickSentence(g.tricks[0], g.roles);
  check('sentence: a breach that reaches the open sea stops there', s === 'Whale led North 9 with the Move Twice card, Ahab followed North 1: the leader wins. Move Twice! The whale moves 1 step North and stops on the open sea.', s);
  check('headline: a stop on the open sea', /Move Twice! The whale moves 1 step North and stops on the open sea$/.test(trickHeadline(g.tricks[0])));
  const h = scenario({ hands: [['N1', 'E1'], ['N9', 'E9']], leader: 1, whale: { x: 3, y: 0 } });
  applyAction(h, bre('N9')); applyAction(h, { type: 'play', card: 'N1' });
  check('sentence: a breach at the edge stays put (the card is still used)', /the leader wins\. Move Twice! The whale is pushed North but is at the edge, so it stays put\.$/.test(trickSentence(h.tricks[0], h.roles)) && h.whaleCard === 'breach');
  check('plain tricks keep the old wording', (() => { const p = scenario({ hands: [['E9', 'N1'], ['E4', 'S2']], leader: 0, roles: ['whale', 'ahab'] }); play(p, 'E9', 'E4'); return !/Move Twice|Breach|Whale card/.test(trickSentence(p.tricks[0], p.roles)); })());
}
{
  // Previews with the card: engine geometry, both as follower and as leader.
  const g = scenario({ hands: [['E5', 'N1'], ['E9', 'N9']], leader: 0 });
  play(g, 'E5');
  const plainP = previewCard(g, 'E9');
  const p = previewCard(g, 'E9', { breach: true });
  check('preview (follow, Whale card): says so, names 2 steps, destination ghost first then the cell passed', /East 9 with the Move Twice card: you win, so the whale moves 2 steps West/.test(p.text) && same(p.ghosts[0].cell, { x: 1, y: 3 }) && p.ghosts[0].mid !== true && p.ghosts[1].mid === true && same(p.ghosts[1].cell, { x: 2, y: 3 }), p.text);
  check('preview (follow): without the card nothing changes', !/Move Twice/.test(plainP.text) && plainP.ghosts.length === 1 && same(plainP.ghosts[0].cell, { x: 2, y: 3 }));
  const l = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 });
  const lp = previewCard(l, 'N9', { breach: true });
  const cells = lp.ghosts.map((x) => `${x.cell.x},${x.cell.y}:${x.tone}${x.mid ? ':mid' : ''}`).sort().join(' ');
  check('preview (lead, Whale card): both outcomes as 2-step walks, middle cells marked', cells === '3,1:win 3,2:win:mid 3,4:lose:mid 3,5:lose' && /2 steps North/.test(lp.text) && /2 steps South/.test(lp.text) && /with the Move Twice card/.test(lp.text), cells);
  const edge = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1, whale: { x: 3, y: 1 } });
  const ep = previewCard(edge, 'N9', { breach: true });
  check('preview (lead, Whale card): a walk that stops on the open sea says so', /1 step North, stopping on the open sea/.test(ep.text), ep.text);
  const stay = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1, whale: { x: 3, y: 0 } });
  check('preview (lead, Whale card): a blocked walk stays at the edge', previewCard(stay, 'N9', { breach: true }).ghosts.some((x) => x.stays && x.tone === 'win'));
}
{
  // Markup of the card, the switch and the trick area, from real states.
  const g = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 });
  const vm = (shown, extra = {}) => ({ g, shown, ui: {}, breachOn: false, canBreach: false, cardFrom: null, ...extra });
  const wait = whaleCardHtml(vm(1));
  check('card markup: both sides, the waiting side up, labelled', /data-side="waiting" data-to="waiting"/.test(wait) && /whale-card-wait/.test(wait) && /whale-card-breach/.test(wait) && /Move Twice waits/.test(wait) && /aria-label="Move Twice card, waiting side up"/.test(wait));
  check('toggle: shown to the Whale while the card waits, off by default, with the wording', (() => { const h = breachToggleHtml(vm(1, { canBreach: true })); return /aria-pressed="false"/.test(h) && /Play Move Twice: this trick moves the whale 2 steps/.test(h) && /aria-disabled="false"/.test(h) && />Off</.test(h); })());
  check('toggle: on state', /aria-pressed="true"/.test(breachToggleHtml(vm(1, { canBreach: true, breachOn: true }))) && />On</.test(breachToggleHtml(vm(1, { canBreach: true, breachOn: true }))));
  check('toggle: off the Whale\'s turn it is shown but idle', /aria-disabled="true"/.test(breachToggleHtml(vm(1, { canBreach: false }))));
  check('toggle: never for Ahab', breachToggleHtml(vm(0)) === '' && breachToggleHtml(vm(null)) === '');
  // after the card is played: Breach! side, no toggle
  const used = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 });
  applyAction(used, bre('E9')); applyAction(used, { type: 'play', card: 'E1' });
  check('toggle: gone once the card has been played', breachToggleHtml({ g: used, shown: 1, ui: {}, breachOn: false, canBreach: false }) === '');
  const flip = whaleCardHtml({ g: used, ui: {}, cardFrom: 'waiting' });
  check('card markup: after the breach it turns from waiting to Move Twice, with the trick and steps', /data-side="waiting" data-to="breach"/.test(flip) && /Move Twice!/.test(flip) && /Played on trick 1: the whale moved 2 steps\./.test(flip), flip);
  check('card markup: no card when the game has none', whaleCardHtml({ g: scenario({ hands: [['E1'], ['E9']], leader: 1, rules: { WHALE_CARD: false } }), ui: {} }) === '');
  const mid = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 });
  applyAction(mid, bre('E9'));
  const trick = trickHtml({ g: mid, ctl: { toAct: () => 0 } });
  check('trick area: a Whale card lead shows the card and says so before Ahab answers', /Move Twice/.test(trick) && /whale-card-breach/.test(trick) && /played <b>Move Twice<\/b>/.test(trick) && /moves the whale 2 steps/.test(trick));
  applyAction(mid, { type: 'play', card: 'E1' });
  const done = trickHtml({ g: mid, ctl: { toAct: () => 1 } });
  check('trick area: the finished Whale card trick shows the card, two arrows and the steps', /trick--breach/.test(done) && /East, 2 steps/.test(done) && (done.match(/class="trick__arrow"/g) || []).length === 2 && /Move Twice! The whale moves 2 steps East/.test(done));
  const board = boardHtml(mid, { trail: mid.tricks[mid.tricks.length - 1] });
  check('board: the two steps are numbered on the chart', (board.match(/trail__step/g) || []).length === 2 && />1</.test(board) && />2</.test(board) && /trail__from/.test(board));
  check('board: no trail on the small end-of-game board or after a plain trick', !/trail/.test(boardHtml(mid, { trail: mid.tricks[0], mini: true })) && !/trail/.test(boardHtml(mid)));
  const hand = handHtml({ g: scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 }), shown: 1, reasons: new Map(), ui: {}, myTurn: true, breachOn: true });
  check('hand: highlighted while the Whale card is switched on', /class="hand hand--breach"/.test(hand));
  check('captions', whaleCardCaption('waiting', null).title === 'Move Twice waits' && whaleCardCaption('breach', { n: 9, steps: 1 }).sub === 'Played on trick 9: the whale moved 1 step.' && whaleCardCaption('breach', { n: 3, steps: 0 }).sub.includes('stayed put'));
}
{
  // The controller: a human Whale can play the card; Ahab cannot; bots play it and it reaches the log.
  const h = createController({ seats: [{ type: 'human' }, { type: 'easy' }], roleChoices: ['whale', 'ahab'], seed: 3 });
  check('controller: the Whale leads the first trick (human Whale is to act)', h.isHumanTurn() && h.view(0).role === 'whale' && h.view(0).canBreach === true);
  const card = legalCardsFromView(h.view(0))[0];
  check('controller: legalCardsFromView lists each card once', legalCardsFromView(h.view(0)).length === currentGame(h.state).hands[0].length);
  const r = h.play({ type: 'play', card, breach: true });
  check('controller: a human Whale can play the card', r.ok && r.events.some((e) => e.type === 'card-played' && e.breach === true));
  h.runBots();
  const t = h.game().tricks[0];
  check('controller: the log says Move Twice! and the whale moved 2 steps', t.breach === true && t.steps === 2 && h.log.some((l) => /Move Twice!/.test(l.text)) && h.view(0).canBreach === false && h.game().whaleCard === 'breach');
  const a = createController({ seats: [{ type: 'easy' }, { type: 'human' }], roleChoices: ['whale', 'ahab'], seed: 3 });
  a.runBots();
  const ahabCard = legalCardsFromView(a.view(1))[0];
  const bad = a.play({ type: 'play', card: ahabCard, breach: true });
  check('controller: Ahab asking for the card is refused with a reason', !bad.ok && /Only the Whale has the Move Twice card/.test(bad.error), bad.error);
  // bots, all levels, over many games: they breach only from trick 7, never twice, and every breach is logged
  let breaches = 0; let early = 0; let twice = 0; let games = 0;
  for (const level of ['easy', 'medium', 'hard']) {
    for (let seed = 1; seed <= (level === 'hard' ? 6 : 40); seed++) {
      const c = createController({ seats: [{ type: level }, { type: level }], seed: seed * 7 });
      c.runBots();
      games++;
      const bs = c.game().tricks.filter((x) => x.breach);
      if (bs.length > 1) twice++;
      for (const x of bs) { breaches++; if (x.n < 7) early++; }
      if (bs.length !== c.log.filter((l) => /^Trick \d+: .* the Move Twice card\.$/.test(l.text)).length) twice += 100;
    }
  }
  check('bots: Whale card used in some games, only from trick 7, at most once, always logged', breaches > 5 && early === 0 && twice === 0, `${breaches} breaches in ${games} games, ${early} early, ${twice} twice/unlogged`);
}
{
  check('rule book link points at v10', RULEBOOK_URL === 'rules/ahab-and-the-whale-rule-book-v10.pdf' && RULEBOOK_VERSION === 'v10');
  const how = howToPlayHtml();
  check('how to play explains the Whale card and the first lead', /The Move Twice card/.test(how) && /2 steps/.test(how) && /The Whale leads the first trick of every hand/.test(how) && /rule-book-v10\.pdf/.test(how) && /face down/.test(how) && /face up/.test(how) && !/—/.test(how));
  const text = whaleCardCaption('waiting', null).sub + whaleCardCaption('breach', { n: 2, steps: 2 }).sub;
  check('no em-dashes in the Whale card wording', !/—/.test(text));
}
{
  // Stats screen: old records (no Whale card fields) still show; the new line appears once a game has the card.
  const old = { v: 1, date: '2026-11-01T10:00:00.000Z', mode: 'single', tid: null, gameNo: null, seats: [{ type: 'human', role: 'ahab' }, { type: 'easy', role: 'whale' }], winnerRole: 'ahab', winnerSeat: 0, winnerType: 'human', reason: 'end', whale: { x: 3, y: 3 }, path: [], cards: [], firstLeaderSeat: 0, firstLeaderRole: 'ahab', tricks: 12, seconds: 60 };
  const htmlOld = statsHtml({ games: [old], tournaments: [] });
  check('stats screen: an old record still shows and has no Whale card line', /1<\/b> hand played/.test(htmlOld) && !/Move Twice card used/.test(htmlOld));
  const withCard = { ...old, breachTrick: 8, breachLead: true, winnerRole: 'whale', winnerSeat: 1, winnerType: 'easy' };
  const without = { ...old, breachTrick: null, breachLead: null };
  const htmlNew = statsHtml({ games: [old, withCard, without, { ...without }], tournaments: [] });
  check('stats screen: Whale card used in X% of games, counted over games that had the card only', /Move Twice card used in <b>33%<\/b> of hands \(1 of 3\)/.test(htmlNew), (htmlNew.match(/Move Twice card used[^<]*<b>[^<]*<\/b>[^<]*/) || [''])[0]);
  check('stats screen: how it was played and who won', /Played 1 time leading and 0 following\. By trick: trick 8: 1/.test(htmlNew) && /The Whale won 1 of 1 hands where it was played and 0 of 2 where it was not/.test(htmlNew), htmlNew.match(/The Whale won[^<]*/));
}

done();
