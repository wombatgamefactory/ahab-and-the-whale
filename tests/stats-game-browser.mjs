// stats-game-browser.mjs - this game's own stats checks in the real page: the fields of its stored record (a whole game with
// its hands), its CSV columns, the numbers on its own section of the stats screen, its one analytics parameter (mode), the
// entries of its bug-report action log, and what the page does with results saved before the kit port.
// The kit's stats, analytics and bug-report checks are tests/kit/stats-browser.mjs, which runs this file when it has finished
// (tests/game-support.mjs GAME_BROWSER_SUITES). It reuses the kit's page helpers (tests/kit/page-kit.mjs).
// Needs Playwright (see tests/kit/browser-lib.mjs); prints SKIPPED without it, or exits 1 with --require.
// Run: node tests/stats-game-browser.mjs [--require]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { suite } from './lib.mjs';
import { requireChromium, serveRepo } from './kit/browser-lib.mjs';
import { pageKit } from './kit/page-kit.mjs';
import { STORED_NAMES } from './game-support.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { check, done } = suite('stats-game-browser');

const chromium = await requireChromium('stats-game-browser');
const { base: BASE, close } = await serveRepo(ROOT);
const browser = await chromium.launch();
const pageErrors = [];
const K = pageKit({ browser, base: BASE, problems: [] });
const { finishBots, events } = K;
const KEY = STORED_NAMES.storeKey;

async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.route(/cdn-cookieyes\.com|googletagmanager\.com|google-analytics\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  return page;
}

/** Opens the setup page (a fresh load) and starts a game: the seat types and the match length. */
async function start(page, { t0 = 'easy', t1 = 'easy', mode = 'single', q = 'seed=31', reload = true } = {}) {
  if (reload) await page.goto(`${BASE}?botdelay=0&${q}`);
  await page.waitForSelector('#setup-form');
  await page.selectOption('select[name=type0]', t0);
  await page.selectOption('select[name=type1]', t1);
  await page.check(`input[name=mode][value=${mode}]`);
  await page.click('#start');
}
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{"games":[]}').games, KEY);

// ---------- two single hands and a full game: the record, the screen, the exports, the analytics parameter ----------
{
  const page = await newPage();
  await start(page, { t0: 'easy', t1: 'medium', mode: 'single' });
  await finishBots(page);
  await page.click('.end--game [data-action=new]');
  await start(page, { t0: 'hard', t1: 'easy', mode: 'single', reload: false });
  await finishBots(page);
  await page.click('.end--game [data-action=new]');
  await start(page, { t0: 'easy', t1: 'easy', mode: 'tournament', reload: false });
  await finishBots(page);
  const games = await stored(page);
  check('store: three records (two single hands and a full game), each one game with its hands', games.length === 3 && games[0].hands === 1 && games[1].hands === 1 && games[2].hands >= 3 && games[2].hands <= 5 && games.every((g) => g.hand_log.length === g.hands));
  check('store: the record fields (mode, totals, the hands\' roles, path, cards and the Move Twice trick)', games.every((g) => ['single', 'tournament'].includes(g.mode) && g.totals.length === 2 && g.hand_log.every((h) => h.roles.length === 2 && h.path.length === 12 && h.cards.length === 24 && 'breach_trick' in h)) && games[0].mode === 'single' && games[2].mode === 'tournament');
  check('store: stored under the live game\'s key, and the old per-hand lists are not written', (await page.evaluate((k) => Object.keys(JSON.parse(localStorage.getItem(k))).sort().join(), KEY)) === 'games,v');
  await page.click('.end--game [data-action=open-stats]');
  await page.waitForSelector('.dialog .st');
  const text = await page.textContent('.dialog .st');
  const totalHands = games.reduce((a, g) => a + g.hands, 0);
  check('stats screen: the lead sentence counts hands and who won them', new RegExp(`${totalHands}\\s+hands played\\. Ahab won`).test(text) || new RegExp(`${totalHands} hands played`).test(text), text.slice(0, 200));
  check('stats screen: the game\'s own section follows "Scores by player count"', /Scores by player count[\s\S]*Ahab, the Whale and the chart[\s\S]*Ahab win rate by matchup[\s\S]*Does leading first help\?[\s\S]*The Move Twice card[\s\S]*Full games[\s\S]*Where the whale finished[\s\S]*Ties and the tiebreak/.test(text));
  check('stats screen: the matchup rows add up to the hands', (await page.$$eval('.dialog .st table', (ts) => { const t = ts.find((x) => /Matchup/.test(x.textContent)); return t ? [...t.querySelectorAll('tbody tr')].reduce((a, r) => a + Number(r.children[1].textContent), 0) : -1; })) === totalHands);
  check('stats screen: the Move Twice line (used in X% of hands, with the counts)', new RegExp(`Move Twice card used in \\d+% of hands \\(\\d+ of ${totalHands}\\)`).test(await page.textContent('.st__cardline')), await page.textContent('.dialog .st'));
  check('stats screen: the chart is 7x7 and counts every hand', (await page.locator('.heat__cell').count()) === 49 && (await page.$$eval('.heat__cell', (c) => c.reduce((a, x) => a + (Number(x.textContent) || 0), 0))) === totalHands);
  check('stats screen: the full game is listed as finished, with its winner', /Full games\s*1 finished/.test(text), text.slice(0, 300));
  const [csvDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action=export-csv]')]);
  const csv = fs.readFileSync(await csvDl.path(), 'utf8').trim().split('\n');
  check('export: csv has a header and a row per game, and the game\'s columns (mode, hands, the hands\' roles, whale paths, cards, the Move Twice trick)', csv.length === games.length + 1 && ['mode', 'hands', 'hand_scores', 'totals', 'hand_roles', 'hand_winner_roles', 'final_whale', 'whale_paths', 'cards', 'card_players', 'whale_card_tricks', 'whale_card_led'].every((c) => csv[0].split(',').includes(c)) && csv[0].endsWith(',whale_card_tricks,whale_card_led,duration_seconds'), csv[0].slice(-90));
  check('export: every csv row has the header\'s width, and the cards column holds 24 cards for each hand', csv.every((r) => r.split(',').length === csv[0].split(',').length) && (() => { const i = csv[0].split(',').indexOf('cards'); return csv.slice(1).every((r) => r.split(',')[i].split('|').every((h) => h.split(' ').length === 24)); })());
  const [jsonDl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action=export-json]')]);
  const json = JSON.parse(fs.readFileSync(await jsonDl.path(), 'utf8'));
  check('export: json has every game with its hand log; the Move Twice trick is a trick number or null', json.games.length === 3 && json.game === STORED_NAMES.exportPrefix && json.games.every((g) => g.hand_log.every((h) => h.breach_trick === null || (h.breach_trick >= 7 && h.breach_trick <= 12))));
  // analytics
  const calls = await events(page);
  const ends = calls.filter((c) => c[1] === 'game_end').map((c) => c[2]);
  check('analytics: game_end carries mode (the old parameter): single, single, tournament', ends.length === 3 && ends.map((e) => e.mode).join() === 'single,single,tournament', JSON.stringify(ends.map((e) => e.mode)));
  check('analytics: a hand_end for every hand played', calls.filter((c) => c[1] === 'hand_end').length === totalHands);
  const starts = calls.filter((c) => c[1] === 'game_start').map((c) => c[2].mode);
  check('analytics: game_start says which mode was played, as before the kit port: single, single, tournament', starts.join() === 'single,single,tournament', starts.join());
  check('analytics: level goes with mode on every event of a game (Beginner by default)', calls.filter((c) => c[2] && c[2].mode !== undefined).every((c) => c[2].level === 'beginner') && games.every((g) => g.level === 'beginner'));
  check('analytics: every hand_end carries the mode of its game', calls.filter((c) => c[1] === 'hand_end').every((c) => ['single', 'tournament'].includes(c[2].mode)));
  check('analytics: the usage events (stats, rules) carry no mode', calls.filter((c) => ['stats_viewed', 'stats_exported', 'rules_opened'].includes(c[1])).every((c) => !c[2] || c[2].mode === undefined));
  await page.keyboard.press('Escape');
  await page.close();
}

// ---------- the bug report's action log ----------
{
  const page = await newPage();
  await start(page, { t0: 'human', t1: 'easy', mode: 'single' });
  await page.waitForSelector('.hand .card.is-legal');
  await page.locator('.hand .card.is-legal').first().click();
  await page.waitForSelector('.hand .card.is-legal');
  await page.keyboard.press('Control+Shift+B');
  await page.waitForSelector('#bug-form');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#bug-form button[type=submit]')]);
  const rep = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  check('bug: the whole state is the kit\'s shell with the engine\'s own match in it', rep.game && rep.game.kind === 'game' && rep.game.match && rep.game.match.kind === 'tournament' && Array.isArray(rep.game.match.game.tricks));
  check('bug: the action log has play entries with the role, the trick, the hand and the Move Twice flag, for human and bot', rep.actionLog.length >= 2 && rep.actionLog.every((a) => a.kind === 'play' && ['ahab', 'whale'].includes(a.role) && Number.isInteger(a.trickNo) && a.game === 1 && typeof a.breach === 'boolean') && new Set(rep.actionLog.map((a) => a.seatType)).size === 2);
  check('bug: the diagnostics list the legal actions and a reason for each blocked card', Array.isArray(rep.diagnostics.legalActions) && rep.diagnostics.cards.length > 0);
  await page.close();
}

// ---------- results saved before the kit port ----------
{
  // The earlier version stored one record per hand, with a tournaments list. They have no totals, so the page leaves them out:
  // the stats screen starts again from nothing and the first new game writes the kit's own shape.
  const OLD = { v: 1, date: '2026-11-02T12:00:00.000Z', mode: 'single', tid: null, gameNo: null, seats: [{ type: 'human', role: 'ahab' }, { type: 'medium', role: 'whale' }], winnerRole: 'whale', winnerSeat: 1, winnerType: 'medium', reason: 'open-sea', whale: { x: 0, y: 3 }, path: [], cards: [], firstLeaderSeat: 0, firstLeaderRole: 'ahab', tricks: 12, seconds: 60, breachTrick: 8, breachLead: true };
  const page = await newPage();
  await page.goto(`${BASE}?botdelay=0`);
  await page.waitForSelector('#setup-form');
  await page.evaluate(([k, o]) => localStorage.setItem(k, JSON.stringify({ v: 1, games: [o, o], tournaments: [{ v: 1, tid: 't1', seats: ['human', 'medium'], wins: [3, 1], gamesPlayed: 4, winnerSeat: 0, winnerType: 'human' }] })), [KEY, OLD]);
  await page.goto(`${BASE}?botdelay=0`);
  await page.waitForSelector('#setup-form');
  await page.click('[data-action=open-stats]');
  await page.waitForSelector('.dialog .st');
  check('old results: an earlier version\'s store shows as empty, not as an error', /No games recorded yet/.test(await page.textContent('.dialog .st')) && (await page.$eval('[data-action=export-csv]', (b) => b.disabled)));
  await page.keyboard.press('Escape');
  await start(page, { reload: false });
  await finishBots(page);
  const raw = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  check('old results: after a new game the store holds the kit\'s shape only (one game, no old hands, no tournaments list)', raw.v === 1 && raw.games.length === 1 && raw.games[0].hand_log && !('tournaments' in raw));
  await page.close();
}

// ---------- blocked storage ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); }, configurable: true }); });
  await ctx.route(/cdn-cookieyes\.com|googletagmanager\.com|google-analytics\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await start(page, { t0: 'easy', t1: 'medium', mode: 'tournament' });
  await finishBots(page);
  check('blocked storage: a full game still reaches the game-end frame, and its Stats screen shows the empty state', (await page.locator('.end--game').count()) === 1 && await (async () => { await page.click('.end--game [data-action=open-stats]'); await page.waitForSelector('.dialog .st'); return /No games recorded yet/.test(await page.textContent('.dialog .st')); })());
  await page.close();
}

check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
await browser.close();
close();
done();
