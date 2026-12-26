// stats-game.mjs - what is Ahab and the Whale's own in its stats, analytics and bug report, in Node (fake localStorage, stubbed
// window.gtag): the fields of a stored record (a record is one whole game, with a log of its hands), the CSV cells, the
// numbers in the game's own section of the stats screen, the Move Twice card in the records, the one extra analytics
// parameter, the action log's entries, and what happens to results saved before the kit port.
// The shell half (the store, its cap, blocked storage, the export frames, the common tables, the analytics whitelist and
// the bug report's frame) is the kit's: tests/kit/stats-node.mjs.
// Semantics: PERMANENTLY GREEN. Exit 1 on any failure. Run: node tests/stats-game.mjs

import { suite } from './lib.mjs';
import { createController } from '../src/kit/controller.js';
import { createHooks } from '../src/kit/hooks.js';
import {
  createStatsStore, createRecorder, toCsv, csvColumnNames, exportFilename, summarise, MAX_GAMES,
} from '../src/kit/stats-store.js';
import { statsHtml } from '../src/kit/stats-view.js';
import * as analytics from '../src/kit/analytics.js';
import { buildReport, logActionEvent, _resetLogs } from '../src/kit/bug-report.js';
import { stats } from '../src/game/stats.js';
import { bugReport, analytics as portAnalytics } from '../src/game/port.js';
import * as X from '../src/game/engine.js';

const { check, done } = suite('stats-game');

// ---------- helpers ----------
function fakeStorage() {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
const throwing = () => { throw new Error('blocked'); };
const KEY = 'ahab-stats-v1';

/** Minimal RFC 4180 parser for the round trip. */
function parseCsv(text) {
  const rows = [];
  let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** One whole session, driven the way the page drives it: the hooks (stats, analytics, action log) fed from the controller's events. */
function runSession({ seats, mode, seed, roles = ['random', 'random'], level }, recorder, hooksOpts = {}) {
  const ctl = createController({ seats: seats.map((type) => ({ type })), extras: { roles, mode, ...(level ? { level } : {}) }, seed });
  const hooks = createHooks({ recorder, ...hooksOpts });
  hooks.start(ctl);
  ctl.subscribe(() => hooks.events(ctl.lastEvents));
  ctl.runBots();
  return ctl;
}
const col = (name) => csvColumnNames().indexOf(name);

// ---------- store: records of one whole game ----------
{
  const st = fakeStorage();
  const store = createStatsStore(() => st);
  const rec = createRecorder(store);
  runSession({ seats: ['easy', 'medium'], mode: 'single', seed: 5, roles: ['ahab', 'whale'] }, rec);
  runSession({ seats: ['hard', 'easy'], mode: 'single', seed: 6 }, rec);
  let data = store.load();
  check('store: two games appended', data.games.length === 2, String(data.games.length));
  const g = data.games[0];
  const h = g.hand_log[0];
  check('store: record shape (one whole game, its hands in hand_log)', g.v === 1 && g.mode === 'single' && g.players === 2 && g.hands === 1 && g.hand_log.length === 1 && g.seats.length === 2 && g.seats[0].level === 'easy' && h.roles[0] === 'ahab' && g.rules_code === 'std');
  check('store: 12 path cells and 24 cards with seats', h.path.length === 12 && h.cards.length === 24 && h.cards.every(([c, s]) => /^[NESW][1-9]$/.test(c) && (s === 0 || s === 1)));
  check('store: final whale equals last path cell', h.path[11][0] === h.whale[0] && h.path[11][1] === h.whale[1]);
  check('store: winner fields agree (the record, the hand and the totals)', h.roles[h.winner_seat] === h.winner_role && g.winners[0] === h.winner_seat && g.totals[h.winner_seat] === 1 && g.totals[1 - h.winner_seat] === 0 && JSON.stringify(g.hand_scores) === JSON.stringify([h.winner_seat === 0 ? [1, 0] : [0, 1]]));
  check('store: first leader role matches seat (the Whale), tricks 12', h.roles[h.first_leader] === 'whale' && g.tricks === 12);
  check('store: stored under the versioned key', st.m.has(KEY) && JSON.parse(st.m.get(KEY)).v === 1 && Array.isArray(JSON.parse(st.m.get(KEY)).games));

  runSession({ seats: ['medium', 'medium'], mode: 'tournament', seed: 7 }, rec);
  data = store.load();
  const full = data.games[2];
  check('store: a full game is one record with 3 to 5 hands', data.games.length === 3 && full.mode === 'tournament' && full.hands >= 3 && full.hands <= 5 && full.hand_log.length === full.hands && full.hand_scores.length === full.hands);
  check('store: the full game record counts the winner on 3 hands', Math.max(...full.totals) === 3 && full.winning_score === 3 && full.totals[full.winners[0]] === 3 && full.hand_scores.reduce((a, s) => a + s[full.winners[0]], 0) === 3);
  check('store: roles swap each hand', full.hand_log.every((x, i) => i === 0 || x.roles[0] !== full.hand_log[i - 1].roles[0]));

  // cap
  const big = fakeStorage();
  const capStore = createStatsStore(() => big);
  for (let i = 0; i < MAX_GAMES + 25; i++) capStore.addGame({ ...g, seconds: i });
  const loaded = capStore.load();
  check('store: capped at MAX_GAMES, oldest dropped', loaded.games.length === MAX_GAMES && loaded.games[0].seconds === 25 && loaded.games[MAX_GAMES - 1].seconds === MAX_GAMES + 24);

  // summary: the numbers of the game's own section, summed per bucket
  const sum = summarise(data.games);
  const x = sum.all.sums;
  const handsTotal = data.games.reduce((a, r) => a + r.hands, 0);
  check('summary: hands add up and Ahab and the Whale split them', x.hands === handsTotal && x.ahabWins <= x.hands);
  let mu = 0; let heat = 0;
  for (const k of Object.keys(x)) { if (/^mu_.*_n$/.test(k)) mu += x[k]; if (k.startsWith('heat_')) heat += x[k]; }
  check('summary: matchup counts add up', mu === handsTotal);
  check('summary: the heat map counts every hand', heat === handsTotal);
  check('summary: first-leader counts add up (the Whale always leads first)', x.lead_ahab + x.lead_whale === handsTotal && x.lead_ahab === 0);
  check('summary: full games counted, and the winner kind', x.tournaments === 1 && Object.entries(x).filter(([k]) => k.startsWith('tw_')).reduce((a, [, v]) => a + v, 0) === 1);

  const csv = toCsv(data.games);
  const rows = parseCsv(csv);
  check('csv: header then one row per game', rows.length === data.games.length + 1 && rows[0].join(',') === csvColumnNames().join(','));
  check('csv: every row has the header width', rows.every((r) => r.length === csvColumnNames().length));
  check('csv: the cards column is 24 space-separated ids a hand, hands joined by |', rows.slice(1).every((r, i) => r[col('cards')].split('|').length === data.games[i].hands && r[col('cards')].split('|').every((hand) => hand.split(' ').length === 24)));
  check('csv: values round-trip', rows[1][col('hand_winner_roles')] === data.games[0].hand_log[0].winner_role && rows[1][col('seat1_type')] === 'easy' && rows[1][col('final_whale')] === `${data.games[0].hand_log[0].whale[0]}:${data.games[0].hand_log[0].whale[1]}` && rows[3][col('mode')] === 'tournament' && Number(rows[3][col('hands')]) === full.hands);
  check('csv: LF only (no CR)', !csv.includes('\r'));
  const odd = toCsv([{ ...data.games[0], mode: 'a,"b"\nc' }]);
  check('csv: awkward value survives parse', parseCsv(odd)[1][col('mode')] === 'a,"b"\nc');
  check('filename: ahab-stats-YYYY-MM-DD', exportFilename('csv', new Date(2026, 10, 1)) === 'ahab-stats-2026-11-01.csv');

  // the stats screen: the game's own section
  const html = statsHtml(data);
  check('stats screen: the matchup table, the first-lead table, the Move Twice figures, the chart and the full games line', /Ahab win rate by matchup/.test(html) && /Does leading first help\?/.test(html) && /Move Twice card used in/.test(html) && /Where the whale finished/.test(html) && /Full games/.test(html) && /<ol class="heat"/.test(html));
  check('stats screen: the lead sentence counts hands', new RegExp(`<b>${handsTotal}</b> hands played\\. Ahab won`).test(html), (html.match(/<p class="st__lead">.*?<\/p>/) || [''])[0]);
  check('stats screen: no undefined or NaN anywhere', !/undefined|NaN|\[object/.test(html));
}

// ---------- the Whale card in the records ----------
{
  const st = fakeStorage();
  const store = createStatsStore(() => st);
  const rec = createRecorder(store);
  const seen = []; // [expected breach trick, expected led] taken from the finished game itself
  for (let seed = 1; seed <= 40; seed++) {
    const ctl = runSession({ seats: [seed % 2 ? 'medium' : 'easy', 'medium'], mode: 'single', seed }, rec);
    const t = ctl.state.match.game.tricks.find((x) => x.breach);
    seen.push([t ? t.n : null, t ? t.breachSeat === t.leader : null]);
  }
  const games = store.load().games;
  const hs = games.map((g) => g.hand_log[0]);
  check('card record: every game carries breach_trick and breach_lead, null when the card was not played', games.length === 40 && hs.every((h, i) => h.breach_trick === seen[i][0] && h.breach_lead === seen[i][1]));
  const used = hs.filter((h) => h.breach_trick !== null);
  check('card record: used in a fair share of bot games, on tricks 7 to 12 only, once at most', used.length >= 5 && used.length < 40 && used.every((h) => h.breach_trick >= 7 && h.breach_trick <= 12 && typeof h.breach_lead === 'boolean') && hs.filter((h) => h.breach_trick === null).every((h) => h.breach_lead === null));
  const x = summarise(games).all.sums;
  let byTrick = 0; for (let t = 1; t <= 12; t++) byTrick += x[`cardTrick_${t}`];
  check('card summary: hands, used and by-trick counts agree with the records', x.cardHands === 40 && x.cardUsed === used.length && byTrick === used.length && x.cardLed + x.cardFollowed === used.length);
  check('card summary: the Whale wins counted by whether the card was used', x.cardWhaleWonUsed === used.filter((h) => h.winner_role === 'whale').length && x.cardWhaleWonUnused === hs.filter((h) => h.breach_trick === null && h.winner_role === 'whale').length);
  const rows = parseCsv(toCsv(games));
  const first = hs.findIndex((h) => h.breach_trick !== null);
  check('csv: a game with the card gives the trick and led or followed', rows[1 + first][col('whale_card_tricks')] === String(hs[first].breach_trick) && rows[1 + first][col('whale_card_led')] === (hs[first].breach_lead ? 'led' : 'followed'));
  const none = hs.findIndex((h) => h.breach_trick === null);
  check('csv: a game without the card has empty card columns', rows[1 + none][col('whale_card_tricks')] === '' && rows[1 + none][col('whale_card_led')] === '');
  // a full game: one entry per hand
  const tst = fakeStorage();
  runSession({ seats: ['medium', 'medium'], mode: 'tournament', seed: 9 }, createRecorder(createStatsStore(() => tst)));
  const tg = createStatsStore(() => tst).load().games[0];
  check('card record: the hands of a full game carry the fields as well', tg.hand_log.length >= 3 && tg.hand_log.every((h) => h.breach_trick === null || (h.breach_trick >= 7 && h.breach_trick <= 12)) && tg.hand_log.every((h) => 'breach_trick' in h));
  const trow = parseCsv(toCsv([tg]))[1];
  check('csv: a full game has one whale-card cell per hand', trow[col('whale_card_tricks')].split(' ').length === tg.hands && trow[col('hand_roles')].split(' ').length === tg.hands);
}

// ---------- results saved before the kit port ----------
{
  // Before the port the store held { v: 1, games: [one record per hand], tournaments: [...] }. Those records have no totals, so the
  // kit leaves them out when it reads the store; the first new game replaces the store with the kit's own shape.
  const oldHand = { v: 1, date: '2026-11-01T10:00:00.000Z', mode: 'single', tid: null, gameNo: null, seats: [{ type: 'human', role: 'ahab' }, { type: 'easy', role: 'whale' }], winnerRole: 'ahab', winnerSeat: 0, winnerType: 'human', reason: 'end', whale: { x: 3, y: 3 }, path: [], cards: [], firstLeaderSeat: 0, firstLeaderRole: 'ahab', tricks: 12, seconds: 60, breachTrick: 8, breachLead: true };
  const st = fakeStorage();
  st.setItem(KEY, JSON.stringify({ v: 1, games: [oldHand, oldHand], tournaments: [{ v: 1, tid: 't1', seats: ['human', 'easy'], wins: [3, 1], gamesPlayed: 4, winnerSeat: 0, winnerType: 'human' }] }));
  const store = createStatsStore(() => st);
  check('old results: an old store loads without a throw and holds no usable records', store.load().games.length === 0);
  check('old results: the stats screen says there are none, rather than failing', /No games recorded yet/.test(statsHtml(store.load())));
  runSession({ seats: ['easy', 'easy'], mode: 'single', seed: 2 }, createRecorder(store));
  const after = JSON.parse(st.m.get(KEY));
  check('old results: the next game writes the kit\'s shape, the old records and the tournaments list are gone', after.v === 1 && after.games.length === 1 && after.games[0].hand_log && !('tournaments' in after));
}

// ---------- blocked storage ----------
{
  const bad = createStatsStore(throwing);
  const rec = createRecorder(bad);
  const ctl = runSession({ seats: ['easy', 'easy'], mode: 'single', seed: 3 }, rec);
  check('blocked storage: a whole game still finishes', ctl.isFinished());
}

// ---------- analytics: the one parameter of the game's own ----------
{
  const calls = [];
  globalThis.window = { gtag: (...a) => calls.push(a), addEventListener() {} };
  analytics._reset();
  runSession({ seats: ['hard', 'medium'], mode: 'single', seed: 11 }, createRecorder(createStatsStore(() => fakeStorage())));
  runSession({ seats: ['easy', 'easy'], mode: 'tournament', seed: 12 }, createRecorder(createStatsStore(() => fakeStorage())));
  const names = calls.map((c) => c[1]);
  check('analytics: a game is game_start, a hand_end for each hand and one game_end', names.filter((n) => n === 'game_start').length === 2 && names.filter((n) => n === 'game_end').length === 2 && names.filter((n) => n === 'hand_end').length >= 4);
  const ends = calls.filter((c) => c[1] === 'game_end').map((c) => c[2]);
  const modes = (name) => calls.filter((c) => c[1] === name).map((c) => c[2].mode);
  check('analytics: game_start says which mode was played (the old parameter name and values): single, then tournament', modes('game_start').join() === 'single,tournament');
  check('analytics: every hand_end and game_end carries the mode of its game', modes('hand_end').every((m) => m === 'single' || m === 'tournament') && modes('hand_end').filter((m) => m === 'single').length === 1 && modes('game_end').join() === 'single,tournament');
  check('analytics: game_end carries mode, a full game or a single hand (the old parameter name)', ends[0].mode === 'single' && ends[1].mode === 'tournament' && ends.every((e) => e.game_name === 'ahab-and-the-whale'), JSON.stringify(ends));
  check('analytics: game_end carries the number of hands and tricks', ends[0].hands === 1 && ends[0].tricks === 12 && ends[1].hands >= 3 && ends[1].tricks === 12 * ends[1].hands);
  check('analytics: the usage events (stats, rules) carry no mode: it is a parameter of a game', calls.filter((c) => ['stats_viewed', 'stats_exported', 'rules_opened'].includes(c[1])).every((c) => c[2].mode === undefined));
  delete globalThis.window;
}

// ---------- the action log's entries ----------
{
  const seatType = (s) => (s === 0 ? 'human' : 'easy');
  const ev = { type: 'card-played', seat: 1, role: 'whale', card: 'E9', asLeader: true, trickNo: 7, breach: true, handNo: 2, auto: false };
  const e = bugReport.actionEntry(ev, seatType);
  check('action log: a card played, with its role, trick, hand and whether the Move Twice card went with it', e.kind === 'play' && e.seat === 1 && e.seatType === 'easy' && e.role === 'whale' && e.card === 'E9' && e.asLeader === true && e.trickNo === 7 && e.game === 3 && e.breach === true && e.auto === false && JSON.stringify(JSON.parse(JSON.stringify(e))) === JSON.stringify(e));
  check('action log: other events are not logged', bugReport.actionEntry({ type: 'trick-won' }, seatType) === null && bugReport.actionEntry({ type: 'whale-moved' }, seatType) === null);
  _resetLogs();
  const ctl = createController({ seats: [{ type: 'easy' }, { type: 'easy' }], extras: { mode: 'single' }, seed: 21 });
  const evs = [...ctl.startEvents]; ctl.subscribe(() => evs.push(...ctl.lastEvents)); ctl.runBots();
  for (const x of evs) logActionEvent(x, (s) => ctl.seats[s].type);
  const plays = evs.filter((x) => x.type === 'card-played').length;
  const rep = buildReport({ ctl: null });
  check('action log: every card played is logged', rep.actionLog.length === Math.min(plays, 60) && plays === 24);
}

// ---------- the bug report's diagnostics for a Whale holding the Move Twice card ----------
{
  globalThis.localStorage = fakeStorage();
  globalThis.window = { innerWidth: 800, innerHeight: 600, devicePixelRatio: 2, addEventListener() {} };
  globalThis.location = { href: 'http://x/?seed=1', origin: 'http://x', pathname: '/' };
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'test-agent' }, configurable: true });
  const w = createController({ seats: [{ type: 'human' }, { type: 'easy' }], extras: { roles: ['whale', 'ahab'], mode: 'single' }, seed: 21, autoPlayForced: false });
  const d = buildReport({ ctl: w, screen: 'game' }, {}).diagnostics;
  const keys = d.legalActions.map((a) => JSON.stringify(a));
  check('bug: the Whale\'s legal actions list each card plain and with the card, no repeats', new Set(keys).size === keys.length && d.legalActions.some((a) => a.breach === true) && d.legalActions.every((a) => d.cards.some((c) => c.card === a.card)));
  check('bug: a block reason for each illegal card, null for each legal one', d.cards.every((c) => (d.legalActions.some((a) => a.card === c.card) ? c.blockReason === null : typeof c.blockReason === 'string')));
  const rep = buildReport({ ctl: w, screen: 'game' }, {});
  check('bug: the whole state includes the engine\'s own match, so a report reproduces a game', rep.game.kind === 'game' && rep.game.match.kind === 'tournament' && Array.isArray(rep.game.match.game.tricks));
  delete globalThis.localStorage; delete globalThis.window; delete globalThis.location;
}

// ---------- the three modes ----------
{
  const st = fakeStorage();
  const store = createStatsStore(() => st);
  const rec = createRecorder(store);
  const played = [];
  for (const level of ['beginner', 'regular', 'advanced']) {
    for (let seed = 1; seed <= 12; seed++) played.push(runSession({ seats: ['medium', 'medium'], mode: 'single', seed, level }, rec));
  }
  // a record saved before there were modes: no `level` field at all
  const data = store.load();
  const old = JSON.parse(JSON.stringify(data.games[0]));
  delete old.level;
  st.setItem(KEY, JSON.stringify({ ...JSON.parse(st.m.get(KEY)), games: [old, ...data.games] }));
  const games = store.load().games;
  check('modes: an old record (no level) still loads beside the new ones', games.length === 37 && !('level' in games[0]));
  check('modes: each record carries its level, with 12, 12 or 13 tricks', games.slice(1).every((g, i) => g.level === ['beginner', 'regular', 'advanced'][Math.floor(i / 12)] && g.tricks === (g.level === 'advanced' ? 13 : 12) && g.hand_log[0].path.length === g.tricks));
  const rows = parseCsv(toCsv(games));
  check('modes: the CSV has the level of each game, "original" for the old one', rows[1][col('level')] === 'original' && rows[2][col('level')] === 'beginner' && rows[37][col('level')] === 'advanced');
  const x = summarise(games).all.sums;
  check('modes: games and hands are counted by mode', x.lv_original_games === 1 && x.lv_beginner_games === 12 && x.lv_regular_hands === 12 && x.lv_advanced_hands === 12);
  const at13 = games.filter((g) => g.hand_log[0].breach_trick === 13).length;
  let byTrick = 0; for (let t = 1; t <= 13; t++) byTrick += x[`cardTrick_${t}`] || 0;
  check('modes: the Move Twice count covers trick 13', byTrick === x.cardUsed && x.cardTrick_13 === at13, `${byTrick} of ${x.cardUsed}, ${at13} on trick 13`);
  const thirteen = JSON.parse(JSON.stringify(games[37 - 1]));
  thirteen.hand_log[0].breach_trick = 13; thirteen.hand_log[0].breach_lead = true;
  check('modes: a card played on trick 13 is counted and shown', summarise([thirteen]).all.sums.cardTrick_13 === 1 && /trick 13: 1/.test(statsHtml({ v: 1, games: [thirteen] })));
  const html = statsHtml(store.load());
  check('modes: the stats screen tells the modes apart and labels the old result', /By mode/.test(html) && ['Original rules', 'Beginner', 'Regular', 'Advanced'].every((n) => html.includes(n)) && /saved before there were modes/.test(html) && !/undefined|NaN|\[object|trick 12\./.test(html));
  const charts = html.match(/<ol class="heat".*?<\/ol>/g) || [];
  check('modes: one chart per mode, each outlining its own open sea (24, 40, 24, 24 cells)', charts.length === 4 && charts.map((c) => (c.match(/heat__cell--sea/g) || []).length).join() === '24,40,24,24');

  // analytics: level beside mode on every event of a game
  const calls = [];
  globalThis.window = { gtag: (...a) => calls.push(a), addEventListener() {} };
  analytics._reset();
  runSession({ seats: ['easy', 'easy'], mode: 'single', seed: 11, level: 'advanced' }, createRecorder(createStatsStore(() => fakeStorage())));
  runSession({ seats: ['easy', 'easy'], mode: 'single', seed: 12 }, createRecorder(createStatsStore(() => fakeStorage())));
  const events = calls.filter((c) => c[2] && c[2].mode !== undefined);
  check('modes: every event with mode also has level ("original" with none)', events.length >= 6 && events.every((c) => c[2].level !== undefined) && calls.filter((c) => c[1] === 'game_start').map((c) => c[2].level).join() === 'advanced,original');
  check('modes: startParams reads the state, else the extras', portAnalytics.startParams({ state: { mode: 'single', level: 'regular' } }).level === 'regular' && portAnalytics.startParams({ extras: { level: 'beginner' } }).level === 'beginner');
  delete globalThis.window;

  // bug report: the whole state, and the seat view a shared screen sends, both say the level
  const state = X.startGame({ seed: 4, extras: { level: 'advanced' } }).state;
  check('modes: the seat view (all a shared-screen bug report holds) carries the level', state.level === 'advanced' && X.viewFor(state, 0).level === 'advanced');
}

void stats;
done();
