// rules.mjs - one check (or a few) per numbered rule (R1.1 ... R12) the engine implements.
// R2.4 / R7.3 (the Whale leads) and R12 (the Whale card) are rule book v5; see web-game-docs/rules-spec-v2.md.
// Semantics: PERMANENTLY GREEN. A red line is a regression. Exit 1 on any failure.

import {
  walkWhale, getActionBlockReason, describeEvent, describeAction, legalCardsFromView, getBreachBlockReason,
  fullDeck, cardName, isOpenSea, inHarpoonRange, startCell, createGame, createTournament,
  resolveRoles, getValidActions, getPlayBlockReason, applyAction, startNextGame, viewFor,
  legalActionsFromView, shownVoids, unknownCards, determinise, resolveVariants, DEFAULT_RULES,
  makeRng, rngPick, sortCards, toActOf,
} from '../src/engine/index.js';
import { suite, scenario, play, roundTrip } from './lib.mjs';

const { check, done } = suite('rules');
const R = DEFAULT_RULES;
const cell = (x, y) => ({ x, y });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } };

/** The legal CARDS of the seat to act (plain actions only: the breach variants repeat them). */
const plain = (state) => getValidActions(state).filter((a) => !a.breach).map((a) => a.card);
const breachOf = (state) => getValidActions(state).filter((a) => a.breach).map((a) => a.card);

function playRandomGame(state, seed) {
  const rng = makeRng(seed);
  while (toActOf(state) !== null) applyAction(state, rngPick(rng, getValidActions(state)));
  return state;
}

// ---------- One check of the printed rule-book values (§9, §10) ----------
check('§10 defaults are rule book v5', same(
  [R.GRID_SIZE, R.HARPOON_RADIUS, R.MAX_RANK, R.HAND_SIZE, R.HANDS_PER_GAME, R.VOID_RULE, R.ESCAPE_CHECK, R.LEAD_RESTRICTION, R.FOLLOW_RULE, R.FIRST_LEADER, R.TOURNAMENT_WINS_NEEDED, R.TOURNAMENT_MAX_GAMES, R.ROLES_SWAP_EACH_GAME,
    R.FIRST_LEADER_GAME_1, R.FIRST_LEADER_AFTER, R.WHALE_CARD, R.WHALE_CARD_FROM_TRICK, R.WHALE_CARD_LEAD_MIN_P],
  [7, 2, 9, 12, 1, 'drift', 'hand_end', 'none', 'must', 'whale', 3, 5, true, 'whale', 'whale', true, 7, 0.6]));

// ---------- R1 components and chart ----------
{
  const deck = fullDeck(R.MAX_RANK);
  check('R1.1 36 distinct cards, 4 winds x 1..9', deck.length === 36 && new Set(deck).size === 36 && ['N', 'E', 'S', 'W'].every((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].every((r) => deck.includes(`${s}${r}`))));
  check('R1.1 / §11.3 ace is shown as 1', cardName('N1') === 'North 1');
  const rules = resolveVariants();
  let open = 0; let range = 0; let both = 0; let neither = 0;
  for (let x = 0; x < 7; x++) for (let y = 0; y < 7; y++) {
    const o = isOpenSea(cell(x, y), rules); const h = inHarpoonRange(cell(x, y), rules);
    open += o; range += h; both += o && h; neither += !o && !h;
  }
  check('R1.3 / R1.6 open sea is the 24-cell outer ring', open === 24);
  check('R1.6 harpoon range is the inner 25 cells', range === 25);
  check('R1.6 every cell is exactly one of the two', both === 0 && neither === 0);
  check('R1.7 the whale starts on the centre (3,3)', same(startCell(rules), cell(3, 3)) && same(createGame({ seed: 5 }).whale, cell(3, 3)));
}

// R1.4 / R1.5 directions: leader wins a followed trick -> whale moves the led way.
for (const [suit, dx, dy] of [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]]) {
  const g = scenario({ hands: [[`${suit}9`], [`${suit}1`]], leader: 0 });
  play(g, `${suit}9`, `${suit}1`);
  check(`R1.4/R1.5 ${suit} moves the whale (${dx},${dy})`, same(g.whale, cell(3 + dx, 3 + dy)), JSON.stringify(g.whale));
}

// ---------- R2 setup ----------
{
  const g = createGame({ seed: 'deal' });
  const all = [...g.hands[0], ...g.hands[1], ...g.unused];
  check('R2.2 12 cards each and 12 unused, the whole deck once', g.hands[0].length === 12 && g.hands[1].length === 12 && g.unused.length === 12 && new Set(all).size === 36);
  check('R2.3 one hand of 12 tricks: the game ends after trick 12', (() => { const s = playRandomGame(createGame({ seed: 9 }), 9); return s.phase === 'over' && s.trickNo === 12 && s.tricks.length === 12; })());
  let whaleLeads = 0;
  for (let i = 0; i < 100; i++) {
    const gw = createGame({ seed: `fl${i}`, roles: i % 2 ? ['ahab', 'whale'] : ['whale', 'ahab'] });
    whaleLeads += gw.roles[gw.firstLeader] === 'whale' && gw.toAct === gw.firstLeader && gw.leader === gw.firstLeader;
  }
  check('R2.4 (v5) the Whale leads the first trick, whichever seat it sits in', whaleLeads === 100, `${whaleLeads}/100`);
  let seat0 = 0;
  for (let i = 0; i < 400; i++) seat0 += createGame({ seed: `fl${i}`, rules: { FIRST_LEADER: 'random' } }).firstLeader === 0;
  check('R2.4 (v4 variant FIRST_LEADER random) the first leader is random, roughly 50/50', seat0 > 150 && seat0 < 250, `seat 0 led ${seat0}/400`);
  check('R2.5 hands are sorted by wind then rank', same(g.hands[0], sortCards(g.hands[0])));
  check('R2.2 a different seed deals differently; the same seed deals the same', !same(createGame({ seed: 1 }).hands, createGame({ seed: 2 }).hands) && same(createGame({ seed: 1 }).hands, createGame({ seed: 1 }).hands));
}

// ---------- R3 leading, following, winning ----------
{
  const g = scenario({ hands: [['N2', 'E5', 'S1'], ['N3', 'N7', 'W4']], leader: 0 });
  check('R3.1 the leader may lead any card', getValidActions(g).length === 3);
  play(g, 'E5');
  const v = plain(g);
  check('R3.2 a void follower may play any card', same(v, ['N3', 'N7', 'W4']));
}
{
  const g = scenario({ hands: [['N2', 'E5', 'S1'], ['N3', 'N7', 'W4']], leader: 0 });
  play(g, 'N2');
  check('R3.2 a follower holding the led wind must follow', same(plain(g), ['N3', 'N7']));
  check('R3.2 the block reason names the wind and the cards', getPlayBlockReason(g, 1, 'W4') === 'You must follow North: you hold North 3 and North 7.', getPlayBlockReason(g, 1, 'W4'));
  check('R3.2 applyAction refuses a renounce', throws(() => applyAction(g, { type: 'play', card: 'W4' }), /must follow North/));
  check('R3.2 a refused action changes nothing', g.hands[1].length === 3 && g.phase === 'follow');
  check('legality: playing out of turn is refused with a reason', /not your turn/.test(getPlayBlockReason(g, 0, 'E5')));
  check('legality: a card not held is refused', /do not hold/.test(getPlayBlockReason(g, 1, 'S9')));
}
{
  const g = scenario({ hands: [['N2', 'E1'], ['N7', 'E2']], leader: 0 });
  const ev = play(g, 'N2', 'N7');
  check('R3.3 a followed trick: the higher rank wins (follower)', g.tricks[0].winner === 1 && ev.some((e) => e.type === 'trick-won' && e.winner === 1));
  check('R3.4 the trick winner leads next', g.leader === 1 && g.toAct === 1 && g.phase === 'lead');
}
{
  const g = scenario({ hands: [['N2', 'E1'], ['S9', 'E2']], leader: 0 });
  play(g, 'N2', 'S9');
  check('R3.3 a drift trick: the leader wins whatever was played', g.tricks[0].winner === 0 && !g.tricks[0].followed);
  check('R3.4 after a drift trick the leader leads again', g.toAct === 0);
}
{
  const s = playRandomGame(createGame({ seed: 'r35' }), 'r35b');
  check('R3.5 every dealt card is played; no cards drawn', s.hands[0].length === 0 && s.hands[1].length === 0 && s.tricks.length === 12 && s.unused.length === 12);
  const played = s.tricks.flatMap((t) => [t.lead, t.follow]);
  check('R3.5 24 distinct cards were played', new Set(played).size === 24);
}

// ---------- R4 whale movement ----------
{
  let g = scenario({ hands: [['E8'], ['E3']], leader: 0 });
  play(g, 'E8', 'E3');
  check('R4.1 followed, leader higher: led direction', same(g.whale, cell(4, 3)) && !g.tricks[0].reversed);
  g = scenario({ hands: [['E3'], ['E8']], leader: 0 });
  play(g, 'E3', 'E8');
  check('R4.1 followed, follower higher: opposite of the led direction', same(g.whale, cell(2, 3)) && g.tricks[0].reversed && g.tricks[0].winner === 1);
  g = scenario({ hands: [['E3'], ['S1']], leader: 0 });
  play(g, 'E3', 'S1');
  check('R4.1 drift: the discarded wind\'s direction (South), led wind ignored', same(g.whale, cell(3, 4)));
  g = scenario({ hands: [['E3'], ['W9']], leader: 0 });
  play(g, 'E3', 'W9');
  check('R4.2 drift by the opposite wind moves opposite to the led direction', same(g.whale, cell(2, 3)) && g.tricks[0].winner === 0);
  const g1 = scenario({ hands: [['E3'], ['N1']], leader: 0 });
  const g9 = scenario({ hands: [['E3'], ['N9']], leader: 0 });
  play(g1, 'E3', 'N1'); play(g9, 'E3', 'N9');
  check('R4.2 the discarded card\'s rank is irrelevant', same(g1.whale, g9.whale) && same(g1.whale, cell(3, 2)));
  check('R4.6 a drift step is never reversed', g9.tricks[0].reversed === false && g9.tricks[0].dirSuit === 'N');
}
{
  const g = scenario({ hands: [['N9', 'E1'], ['N1', 'E2']], leader: 0, whale: cell(3, 0) });
  const ev = play(g, 'N9', 'N1');
  check('R4.3 a step off the chart is blocked: the whale stays', same(g.whale, cell(3, 0)) && g.tricks[0].blocked && ev.some((e) => e.type === 'whale-moved' && e.blocked));
  check('R4.5 a blocked trick is still a played trick; the winner leads', g.trickNo === 1 && g.toAct === 0 && g.hands[0].length === 1);
  const g2 = scenario({ hands: [['W5'], ['N2']], leader: 0, whale: cell(0, 0) });
  play(g2, 'W5', 'N2');
  check('R4.3 drift off the chart is blocked too', same(g2.whale, cell(0, 0)) && g2.tricks[0].blocked);
}
{
  // R4.4 / R5.3: reach open sea mid-game, keep playing, come back; only the end counts.
  const g = scenario({ hands: [['N9', 'S9', 'E1'], ['N1', 'S1', 'E2']], leader: 0, whale: cell(3, 1) });
  play(g, 'N9', 'N1');
  check('R4.4 the whale may sit on the open sea mid-game', same(g.whale, cell(3, 0)) && isOpenSea(g.whale, g.rules));
  check('R5.3 the game does not end early on open sea', g.phase === 'lead' && g.result === null);
  play(g, 'S9', 'S1');
  play(g, 'E1', 'E2');
  check('R4.4 / R5.1 pulled back into range, Ahab wins on the final cell', g.phase === 'over' && g.result.winnerRole === 'ahab' && same(g.whale, cell(2, 1)));
}

// ---------- R5 end and winner ----------
{
  const g = scenario({ hands: [['E9'], ['E1']], leader: 0, whale: cell(5, 3) });
  const ev = play(g, 'E9', 'E1');
  check('R5.1 final cell on open sea: the Whale wins', g.result.winnerRole === 'whale' && g.result.reason === 'open-sea' && g.result.winnerSeat === 1);
  check('R5.1 a game-over event carries the result', ev.some((e) => e.type === 'game-over' && e.winnerRole === 'whale'));
  check('R5.1 when over, nobody acts and no actions are offered', g.toAct === null && getValidActions(g).length === 0);
  const h = scenario({ hands: [['E9'], ['E1']], leader: 0, whale: cell(4, 3), roles: ['whale', 'ahab'] });
  play(h, 'E9', 'E1');
  check('R5.1 final cell in harpoon range: Ahab wins (seat 1 is Ahab here)', h.result.winnerRole === 'ahab' && h.result.winnerSeat === 1 && h.result.reason === 'harpoon-range');
  let ok = true;
  for (let i = 0; i < 200; i++) { const s = playRandomGame(createGame({ seed: `r52-${i}` }), i); ok = ok && (s.result.winnerRole === 'ahab' || s.result.winnerRole === 'whale') && s.result.winnerSeat === s.roles.indexOf(s.result.winnerRole); }
  check('R5.2 no draws; the winner seat matches the winner role (200 games)', ok);
}

// ---------- R6 roles and seats ----------
{
  const rng = makeRng(3);
  check('R6.2 fixed + random: the random seat takes the other role', same(resolveRoles('ahab', 'random', rng), ['ahab', 'whale']) && same(resolveRoles('random', 'ahab', rng), ['whale', 'ahab']));
  check('R6.2 fixed + fixed', same(resolveRoles('whale', 'ahab', rng), ['whale', 'ahab']));
  check('R6.2 both the same fixed role is refused', throws(() => resolveRoles('whale', 'whale', rng)));
  const seen = new Set();
  for (let i = 0; i < 50; i++) seen.add(resolveRoles('random', 'random', rng).join());
  check('R6.2 random + random gives both assignments', seen.size === 2);
  const g = createGame({ seed: 1, roles: ['whale', 'ahab'] });
  check('R6.3 roles are by seat and separate from seat identity', g.roles[0] === 'whale' && viewFor(g, 0).role === 'whale' && viewFor(g, 1).role === 'ahab');
}

// ---------- R7 tournament ----------
{
  let allOk = true; let maxGames = 0; let sawFive = false; let sawThree = false;
  for (let i = 0; i < 100; i++) {
    const t = createTournament({ seed: `t${i}`, roles: ['ahab', 'whale'] });
    const roleLog = []; const leadLog = []; const deals = [];
    while (t.phase !== 'over') {
      if (t.phase === 'between') startNextGame(t);
      roleLog.push([...t.game.roles]); leadLog.push(t.game.firstLeader); deals.push(JSON.stringify(t.game.hands));
      allOk = allOk && same(t.game.whale, cell(3, 3)) && t.game.trickNo === 0;
      playRandomGame(t, `t${i}-${t.gameNo}`); // toActOf/getValidActions/applyAction accept the tournament
    }
    const n = t.history.length;
    maxGames = Math.max(maxGames, n); sawFive ||= n === 5; sawThree ||= n === 3;
    for (let k = 1; k < n; k++) {
      allOk = allOk && roleLog[k][0] === roleLog[k - 1][1] && roleLog[k][1] === roleLog[k - 1][0]; // R7.2
      allOk = allOk && leadLog[k] !== leadLog[k - 1]; // R7.2 swaps the roles, so the Whale's seat changes: the leader alternates
    }
    allOk = allOk && same(roleLog[0], ['ahab', 'whale']); // R7.2 game 1 from setup
    allOk = allOk && roleLog.every((roles, k) => roles[leadLog[k]] === 'whale'); // R7.3 (v5): the Whale leads every game
    allOk = allOk && new Set(deals).size === deals.length; // R7.4
    const wins = [0, 0]; for (const h of t.history) wins[h.winnerSeat]++;
    allOk = allOk && same(wins, t.wins) && Math.max(...wins) === 3 && Math.min(...wins) < 3 && t.winnerSeat === wins.indexOf(3); // R7.5
    allOk = allOk && throws(() => startNextGame(t)) && getValidActions(t).length === 0;
  }
  check('R7.1-R7.5 100 tournaments: swaps, the Whale leads every game, fresh deals, per-seat wins, end at 3', allOk);
  check('R7.1 never more than 5 games, and 3- and 5-game tournaments both occur', maxGames <= 5 && sawFive && sawThree);
  let whaleFirst = 0;
  for (let i = 0; i < 100; i++) {
    const tt = createTournament({ seed: `fl${i}`, roles: i % 2 ? ['ahab', 'whale'] : ['whale', 'ahab'] });
    whaleFirst += tt.game.roles[tt.game.firstLeader] === 'whale';
  }
  check('R7.3 (v5) game 1: the Whale leads', whaleFirst === 100, `${whaleFirst}/100`);
  // The v4 rule is still there for the simulator: game 1 random, then the other seat.
  const v4 = { FIRST_LEADER_GAME_1: 'random', FIRST_LEADER_AFTER: 'other_seat' };
  let leaders = 0; let alternates = true;
  for (let i = 0; i < 200; i++) {
    const tt = createTournament({ seed: `fl${i}`, rules: v4 });
    leaders += tt.game.firstLeader;
    if (i < 20) { playRandomGame(tt, i); const first = tt.game.firstLeader; if (tt.phase === 'between') { startNextGame(tt); alternates = alternates && tt.game.firstLeader === 1 - first; } }
  }
  check('R7.3 (v4 variant) game 1 first leader is random, then the other seat leads', leaders > 70 && leaders < 130 && alternates, `${leaders}/200`);
}
{
  // R7.5: tracked per seat, not per role: seat 0 wins as Ahab then as the Whale.
  const t = createTournament({ seed: 'seat', roles: ['ahab', 'whale'] });
  playRandomGame(t, 'x');
  const w1 = t.history[0].winnerSeat;
  check('R7.5 a game win is credited to the seat', t.wins[w1] === 1 && t.wins[1 - w1] === 0);
  check('R7.x next game is not an action: none offered between games', t.phase === 'between' && getValidActions(t).length === 0 && /start the next game/.test(getPlayBlockReason(t, 0, 'N1')));
  // R7.6: restartable at a game boundary: a saved tournament resumes identically.
  const saved = roundTrip(t);
  startNextGame(t); startNextGame(saved);
  check('R7.6 a tournament saved between games resumes identically', same(t, saved));
}

// ---------- R8 information ----------
{
  const g = createGame({ seed: 'info' });
  playRandomGame(g, 'info'); // play to the end, then replay part-way for a mid-game view
  const h = createGame({ seed: 'info' });
  const rng = makeRng('info');
  for (let i = 0; i < 9; i++) applyAction(h, rngPick(rng, getValidActions(h)));
  for (const seat of [0, 1]) {
    const v = viewFor(h, seat);
    const text = JSON.stringify(v);
    const hidden = [...h.hands[1 - seat], ...h.unused];
    check(`R8.2 seat ${seat}'s view holds no opponent-hand or unused card`, hidden.every((c) => !text.includes(`"${c}"`)), hidden.filter((c) => text.includes(`"${c}"`)).join());
    check(`R8.1 seat ${seat}'s view has its hand, the chart, the leader, the trick count and every played trick`, same(v.hand, h.hands[seat]) && same(v.whale, h.whale) && v.leader === h.leader && v.trickNo === h.trickNo && same(v.tricks, h.tricks) && v.lead === h.lead);
    check(`R8.6 legal actions from the view equal the engine's (seat ${seat})`, same(legalActionsFromView(v), seat === h.toAct ? getValidActions(h) : []));
    check(`R8.2 unknownCards = opponent hand + unused (seat ${seat})`, same(unknownCards(v), sortCards(hidden)));
  }
  check('R8.1 view JSON round-trips', same(roundTrip(viewFor(h, 0)), viewFor(h, 0)));
}
{
  const g = scenario({ hands: [['E3', 'N1'], ['S1', 'W2']], leader: 0 });
  const ev = play(g, 'E3', 'S1');
  check('R8.3 no void is announced (no event names a void)', ev.every((e) => !/void/i.test(e.type)));
  check('R8.3 shown voids are derived from played cards', same(shownVoids(viewFor(g, 0)), [[], ['E']]));
  const d = determinise(viewFor(g, 0), makeRng(1));
  check('R8.3 determinise never deals a shown-void wind to the opponent', d.hands[1].every((c) => c[0] !== 'E') && d.hands[1].length === 1 && same(d.hands[0], g.hands[0]));
}

// ---------- §10 variants ----------
{
  check('§10 unknown rule names are rejected', throws(() => resolveVariants({ GRID: 9 }), /Unknown rule/));
  check('§10 declared but unimplemented values throw', throws(() => createGame({ seed: 1, rules: { VOID_RULE: 'calm_pass' } }), /not implemented/) && throws(() => resolveVariants({ ESCAPE_CHECK: 'next_trick' }), /not implemented/));
  check('§10 values are type-checked', throws(() => resolveVariants({ GRID_SIZE: '7' })) && throws(() => resolveVariants({ GRID_SIZE: 8 })) && throws(() => resolveVariants({ HARPOON_RADIUS: 3 })));
  let g = scenario({ hands: [['E3'], ['S1']], leader: 0, rules: { VOID_RULE: 'none' } });
  play(g, 'E3', 'S1');
  check('§10 VOID_RULE none: a void moves the whale the led way', same(g.whale, cell(4, 3)));
  g = scenario({ hands: [['E3'], ['S1']], leader: 0, rules: { VOID_RULE: 'calm' } });
  play(g, 'E3', 'S1');
  check('§10 VOID_RULE calm: a void does not move the whale', same(g.whale, cell(3, 3)) && g.tricks[0].dirSuit === null);
  g = scenario({ hands: [['N9', 'N2', 'E1'], ['N1', 'E5', 'S3']], leader: 0, rules: { LEAD_RESTRICTION: 'not_previous' } });
  play(g, 'N9', 'N1');
  check('§10 LEAD_RESTRICTION not_previous bars the previous wind', same(plain(g), ['E1']) && /may not lead North/.test(getPlayBlockReason(g, 0, 'N2')));
  g = scenario({ hands: [['N9', 'N2'], ['N1', 'E5']], leader: 0, rules: { LEAD_RESTRICTION: 'not_previous' } });
  play(g, 'N9', 'N1');
  check('§10 wind ban exception: a hand of only the barred wind may lead it', same(plain(g), ['N2']));
  g = scenario({ hands: [['E9', 'E1'], ['E2', 'E3']], leader: 0, whale: cell(5, 3), rules: { ESCAPE_CHECK: 'immediate' } });
  play(g, 'E9', 'E2');
  check('§10 ESCAPE_CHECK immediate: reaching open sea ends the game at once', g.phase === 'over' && g.result.reason === 'escape' && g.trickNo === 1);
  g = createGame({ seed: 4, rules: { FIRST_LEADER: 'ahab' }, roles: ['ahab', 'whale'] });
  check('§10 FIRST_LEADER ahab (v4 variant)', g.firstLeader === 0);
  g = createGame({ seed: 4, rules: { GRID_SIZE: 9, HARPOON_RADIUS: 3 } });
  check('§10 GRID_SIZE 9 starts the whale on (4,4)', same(g.whale, cell(4, 4)));
}

// ---------- R12 the Whale card (rule book v5) ----------
// Seats in these scenarios: seat 0 is Ahab, seat 1 is the Whale (unless a test says otherwise).
const bre = (card) => ({ type: 'play', card, breach: true });
{
  const g = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 });
  check('R12.1 the Whale starts the game with the card, waiting side up; nobody else has one', g.whaleCard === 'waiting' && g.leadBreach === false && viewFor(g, 1).canBreach === true && viewFor(g, 0).canBreach === false);
  check('R12.1 the card is in the view of both seats (public)', viewFor(g, 0).whaleCard === 'waiting' && viewFor(g, 1).whaleCard === 'waiting');
  check('R12.1 WHALE_CARD false: no card, nothing offered, a breach is refused', (() => {
    const h = scenario({ hands: [['E1'], ['E9']], leader: 1, rules: { WHALE_CARD: false } });
    return h.whaleCard === null && getValidActions(h).every((a) => !a.breach) && /no Whale card/.test(getActionBlockReason(h, bre('E9')));
  })());
  check('R12.2 the Whale is offered each legal card plain and with the card; plain first', same(getValidActions(g), [{ type: 'play', card: 'N9' }, { type: 'play', card: 'E9' }, bre('N9'), bre('E9')]) && same(legalActionsFromView(viewFor(g, 1)), getValidActions(g)));
  check('R12.2 Ahab is offered plain cards only', (() => { const h = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 0 }); return same(getValidActions(h), [{ type: 'play', card: 'N1' }, { type: 'play', card: 'E1' }]) && !viewFor(h, 0).canBreach; })());
  check('R12.2 legalCardsFromView lists each card once', same(legalCardsFromView(viewFor(g, 1)), ['N9', 'E9']));
}
{
  // Breach on a lead: the Whale leads E9 with the card, Ahab follows low: the leader wins, East twice.
  const g = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 });
  const ev = [...applyAction(g, bre('E9'))];
  check('R12.2 the card is turned as the card is led (public at once, before Ahab replies)', g.whaleCard === 'breach' && g.leadBreach === true && viewFor(g, 0).leadBreach === true && viewFor(g, 0).whaleCard === 'breach' && ev[0].breach === true);
  check('R12.2 after the lead no further breach is offered', breachOf(g).length === 0 && g.toAct === 0);
  ev.push(...applyAction(g, { type: 'play', card: 'E1' }));
  const t = g.tricks[0];
  check('R12.3 breach on a lead: the whale moves 2 steps the led way (3,3) to (5,3)', same(g.whale, cell(5, 3)) && t.breach === true && t.breachSeat === 1 && t.steps === 2 && same(t.path, [cell(4, 3), cell(5, 3)]) && t.winner === 1 && !t.blocked && !t.stoppedOnRim);
  const mv = ev.find((e) => e.type === 'whale-moved');
  check('R12.3 the whale-moved event carries breach, steps and path', mv.breach === true && mv.steps === 2 && same(mv.path, [cell(4, 3), cell(5, 3)]) && same(mv.to, cell(5, 3)) && mv.moved);
  check('R12.3 the leadBreach flag is cleared after the trick; the card stays on its Breach! side', g.leadBreach === false && g.whaleCard === 'breach');
  check('R12.2 once played the card is not offered again (card unusable twice)', breachOf(g).length === 0 && getValidActions(g).every((a) => !a.breach) && viewFor(g, 1).canBreach === false);
  check('R12.2 a second breach is refused with a reason', /already been played/.test(getActionBlockReason(g, bre('N9'))) && throws(() => applyAction(g, bre('N9')), /already been played/) && g.hands[1].length === 1);
}
{
  // Breach on a follow: Ahab leads E5, the Whale follows E9 with the card and wins: opposite way, West twice.
  const g = scenario({ hands: [['E5', 'N1'], ['E9', 'N9']], leader: 0 });
  play(g, 'E5');
  check('R12.2 a follower may play the card too, with a legal card only (must-follow)', same(plain(g), ['E9']) && same(breachOf(g), ['E9']));
  const ev = applyAction(g, bre('E9'));
  const t = g.tricks[0];
  check('R12.3 breach on a follow where the Whale wins: 2 steps the opposite way (3,3) to (1,3)', same(g.whale, cell(1, 3)) && t.breach && t.breachSeat === 1 && t.reversed && t.winner === 1 && t.steps === 2);
  check('R12.3 the card-played event of a follow carries breach', ev[0].type === 'card-played' && ev[0].breach === true && ev[0].asLeader === false);
}
{
  // Ahab wins the breach trick: 2 steps his way. The Whale leads N2 with the card; Ahab follows N9 and wins.
  const g = scenario({ hands: [['N9', 'E1'], ['N2', 'E9']], leader: 1 });
  play(g, 'N2', 'N9');
  check('R12 control: a trick without the card still moves one step', g.tricks[0].steps === 1 && g.tricks[0].breach === false && g.tricks[0].breachSeat === null && same(g.whale, cell(3, 4)) && g.whaleCard === 'waiting');
  const h = scenario({ hands: [['N9', 'E1'], ['N2', 'E9']], leader: 1 });
  applyAction(h, bre('N2'));
  applyAction(h, { type: 'play', card: 'N9' });
  const t = h.tricks[0];
  check('R12.3 Ahab wins a breach trick: the whale is pushed 2 steps his way (opposite of North: South)', t.winner === 0 && h.roles[t.winner] === 'ahab' && t.breach && t.breachSeat === 1 && t.reversed && t.steps === 2 && same(h.whale, cell(3, 5)));
  // The leader always wins a drift trick, so Ahab leading wins a drift trick the Whale plays the card on.
  const d = scenario({ hands: [['N5', 'E1'], ['S9', 'E9']], leader: 0 });
  play(d, 'N5');
  applyAction(d, bre('S9'));
  check('R12.3 a breach on a drift trick walks 2 steps along the DISCARDED wind; Ahab (the leader) wins it', d.tricks[0].winner === 0 && !d.tricks[0].followed && d.tricks[0].dirSuit === 'S' && same(d.whale, cell(3, 5)) && d.tricks[0].steps === 2);
}
{
  // Edge and rim: the walk is step by step (R12.4).
  const walkCase = (label, whale, lead, follow, expect) => {
    const g = scenario({ hands: [[follow], [lead]], leader: 1, whale });
    applyAction(g, bre(lead)); applyAction(g, { type: 'play', card: follow });
    const t = g.tricks[0];
    check(`R12.4 ${label}`, same(g.whale, expect.to) && t.steps === expect.steps && same(t.path, expect.path) && t.blocked === !!expect.blocked && t.stoppedOnRim === !!expect.rim && t.breach === true && g.whaleCard === 'breach',
      JSON.stringify({ whale: g.whale, steps: t.steps, path: t.path, blocked: t.blocked, rim: t.stoppedOnRim }));
    return g;
  };
  walkCase('breach into the edge: on the rim, pushed off the chart, the whale stays and the card is still used', cell(3, 0), 'N9', 'N1', { to: cell(3, 0), steps: 0, path: [], blocked: true });
  walkCase('first step lands on open sea: the walk stops there (one step)', cell(3, 1), 'N9', 'N1', { to: cell(3, 0), steps: 1, path: [cell(3, 0)], rim: true });
  walkCase('second step lands on open sea: two steps, the walk ends on the rim', cell(3, 2), 'N9', 'N1', { to: cell(3, 0), steps: 2, path: [cell(3, 1), cell(3, 0)], rim: true });
  walkCase('along the rim: one step and stop (the second step would stay on the rim)', cell(0, 3), 'S9', 'S1', { to: cell(0, 4), steps: 1, path: [cell(0, 4)], rim: true });
  walkCase('off the rim and inwards: two steps', cell(0, 3), 'E9', 'E1', { to: cell(2, 3), steps: 2, path: [cell(1, 3), cell(2, 3)] });
  walkCase('a corner pushed outwards: no move', cell(0, 0), 'W9', 'W1', { to: cell(0, 0), steps: 0, path: [], blocked: true });
  const g = scenario({ hands: [['N1'], ['N9']], leader: 1, whale: cell(3, 0) });
  const ev = [...applyAction(g, bre('N9')), ...applyAction(g, { type: 'play', card: 'N1' })];
  check('R12.4 a blocked breach is announced as such', /Breach!.*edge/.test(describeEvent(ev.find((e) => e.type === 'whale-moved'), g.roles)), describeEvent(ev.find((e) => e.type === 'whale-moved'), g.roles));
  check('R12.4 walkWhale one step equals the old stepWhale; a walk never goes past open sea', same(walkWhale(cell(3, 3), 'E', false, 1, resolveVariants()).to, cell(4, 3)) && same(walkWhale(cell(4, 3), 'E', false, 5, resolveVariants()).path, [cell(5, 3), cell(6, 3)]));
  // The game's winner still comes from the final cell only (R5.1), with a breach on the last trick.
  const e = scenario({ hands: [['E1'], ['E9']], leader: 1, whale: cell(4, 3) });
  applyAction(e, bre('E9')); applyAction(e, { type: 'play', card: 'E1' });
  check('R12.5 a breach on the last trick: the final cell decides (open sea: the Whale wins)', e.phase === 'over' && e.result.winnerRole === 'whale' && same(e.whale, cell(6, 3)) && e.tricks[0].steps === 2);
  const f = scenario({ hands: [['E1', 'W9'], ['E9', 'W1']], leader: 1, whale: cell(4, 3), rules: { ESCAPE_CHECK: 'immediate' } });
  applyAction(f, bre('E9')); applyAction(f, { type: 'play', card: 'E1' });
  check('R12.5 under the immediate-escape variant a breach that reaches open sea ends the game on the rim', f.phase === 'over' && f.result.reason === 'escape' && f.tricks[0].steps === 2 && same(f.whale, cell(6, 3)));
}
{
  // Only the Whale has the card.
  const g = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 0 });
  check('R12.1 Ahab cannot play the card: refused with a reason, state unchanged', /Only the Whale/.test(getActionBlockReason(g, bre('E1'))) && throws(() => applyAction(g, bre('E1')), /Only the Whale/) && g.hands[0].length === 2 && g.whaleCard === 'waiting');
  check('R12.1 the Whale card block reason from getBreachBlockReason', getBreachBlockReason(g, 0) === 'Only the Whale has the Whale card.' && getBreachBlockReason(g, 1) === null);
  check('R12.2 an illegal card with the card is refused for the card, not the breach (must follow)', (() => { const h = scenario({ hands: [['N5', 'E1'], ['N9', 'S9']], leader: 0 }); play(h, 'N5'); return /must follow/.test(getActionBlockReason(h, bre('S9'))); })());
  check('R12.2 a non-boolean breach flag is refused', /breach must be true or false/.test(getActionBlockReason(g, { type: 'play', card: 'E1', breach: 'yes' })));
  check('R12.2 an action without the field is a plain play', getActionBlockReason(g, { type: 'play', card: 'E1' }) === null && getActionBlockReason(g, { type: 'play', card: 'E1', breach: false }) === null);
  // Seats are separate from roles: the card follows the ROLE.
  const w = scenario({ hands: [['E9'], ['E1']], leader: 0, roles: ['whale', 'ahab'] });
  check('R12.1 the card follows the ROLE, not the seat', breachOf(w).length === 1 && viewFor(w, 0).canBreach && !viewFor(w, 1).canBreach);
}
{
  // The card resets every game (R12.1), standalone and tournament; the Whale leads each (R2.4, R7.3).
  const t = createTournament({ seed: 'card-reset', roles: ['ahab', 'whale'] });
  let allOk = true; let used = 0;
  for (let n = 1; n <= 3 && t.phase !== 'over'; n++) {
    const g0 = t.game;
    allOk = allOk && g0.whaleCard === 'waiting' && g0.leadBreach === false && g0.roles[g0.firstLeader] === 'whale';
    // Play the whole game; the Whale uses the card on its first card (it leads trick 1).
    let first = true;
    while (toActOf(t) !== null) {
      const seat = toActOf(t);
      const acts = getValidActions(t);
      const act = (first && t.game.roles[seat] === 'whale') ? acts.find((a) => a.breach) : acts.find((a) => !a.breach);
      if (act.breach) { first = false; used++; }
      applyAction(t, act);
    }
    allOk = allOk && t.history[n - 1].breachTrick === 1;
    if (t.phase === 'between') startNextGame(t);
  }
  check('R12.1 the card is waiting again in every tournament game (and recorded as used in the history)', allOk && used >= 2, `used ${used}`);
  const g = createGame({ seed: 'card-single' });
  check('R12.1 a fresh standalone game has a fresh card', g.whaleCard === 'waiting');
}
{
  // viewFor and determinise carry the card (a lookahead bot plays on from the determinised state).
  const g = scenario({ hands: [['E1', 'N1'], ['E9', 'N9']], leader: 1 });
  applyAction(g, bre('E9'));
  const v0 = viewFor(g, 0);
  check('R12.2 the follower sees the card played with the lead', v0.lead === 'E9' && v0.leadBreach === true && v0.whaleCard === 'breach' && v0.canBreach === false);
  const d = determinise(v0, makeRng(3));
  check('R12 determinise keeps the card state', d.whaleCard === 'breach' && d.leadBreach === true);
  applyAction(d, { type: 'play', card: 'E1' });
  check('R12.3 the determinised game resolves the breach trick as the real one does', d.tricks[0].breach === true && d.tricks[0].steps === 2);
  check('R12 describeAction / describeEvent mention the card', /Whale card/.test(describeAction(bre('E9'))) && /Whale card \(Breach!\)/.test(describeEvent({ type: 'card-played', seat: 1, role: 'whale', card: 'E9', asLeader: true, trickNo: 1, breach: true }, g.roles)));
}
{
  // Random play with the card in the legal list is sound: 300 games, every trick consistent.
  let bad = 0; let breaches = 0;
  for (let i = 0; i < 300; i++) {
    const s = playRandomGame(createGame({ seed: `r12-${i}` }), i);
    const used = s.tricks.filter((t) => t.breach);
    breaches += used.length;
    if (used.length > 1 || s.whaleCard !== (used.length ? 'breach' : 'waiting')) bad++;
    for (const t of s.tricks) {
      if (t.steps !== t.path.length || t.steps > (t.breach ? 2 : 1) || (t.steps && !same(t.path[t.steps - 1], t.to)) || (t.breach && s.roles[t.breachSeat] !== 'whale') || (!t.breach && t.breachSeat !== null)) bad++;
    }
  }
  check('R12 300 random games with the card in play: at most one breach each, only the Whale, steps and paths consistent', bad === 0 && breaches > 50, `${bad} bad, ${breaches} breaches`);
}

done();
