// ui-game-browser.mjs - this game's own browser checks: the sea chart and its ghosts, the role each seat plays and the match
// length on the setup page, a full game with role swaps and its scoreboard, the Move Twice card (the switch, the 2-step walk,
// the card turning, the trail, a bot Whale, pass-and-play, phone widths), the whale's movement and its motion rules.
// The shell checks (landing, levels, bots, Worker and no Worker, pass-and-play covers, phase mode, responsive widths,
// keyboard, dialogs, a clean console) are the kit's: tests/kit/ui-browser.mjs, which runs this file when it has finished
// (tests/game-support.mjs GAME_BROWSER_SUITES). It reuses the kit's page helpers (tests/kit/page-kit.mjs).
// Needs Playwright (see tests/kit/browser-lib.mjs); prints SKIPPED without it, or exits 1 with --require.
// Run: node tests/ui-game-browser.mjs [--require]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { suite } from './lib.mjs';
import { requireChromium, serveRepo } from './kit/browser-lib.mjs';
import { pageKit } from './kit/page-kit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = fs.mkdtempSync(path.join(os.tmpdir(), 'ahab-ui-game-shots-'));
const { check, done } = suite('ui-game-browser');

const chromium = await requireChromium('ui-game-browser');
const { base: BASE, close } = await serveRepo(ROOT);
const browser = await chromium.launch();
const problems = [];
const K = pageKit({ browser, base: BASE, problems, shots: SHOTS });
const { newPage, shot, tryClick, tryPress, overflow, humanStep, newStats } = K;

/** The setup page: both seats' types and roles and the match length (the kit's form has no names for these). */
async function setup(page, { t0 = 'human', t1 = 'easy', r0 = 'random', r1 = 'random', mode = 'single', level = 'beginner', q = 'seed=11', delay = 40, forced = false } = {}) {
  await page.goto(`${BASE}?botdelay=${delay}&${q}`);
  await page.waitForSelector('#setup-form');
  await page.selectOption('select[name=type0]', t0);
  await page.selectOption('select[name=type1]', t1);
  await page.selectOption('select[name=role0]', r0);
  await page.selectOption('select[name=role1]', r1);
  await page.check(`input[name=mode][value=${mode}]`);
  await page.check(`input[name=level][value=${level}]`);
  if (forced) await page.check('#autoPlayForced');
  await page.click('#start');
}

/** Plays human decisions until a hand's Continue or the game-end frame is up. Returns the kit's stats. */
async function playHand(page, stats = newStats()) {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (await page.locator('.end--game').count()) return stats;
    if (await page.locator('#continue').count()) return stats;
    await humanStep(page, stats);
  }
  return stats;
}

const whalePos = (page) => page.$eval('.board:not(.board--mini) .whale', (e) => [Number(e.dataset.x), Number(e.dataset.y)]);
const handsDone = (page) => page.locator('.log__item').count();

// ---------- landing: this game's own setup fields and wording ----------
{
  const page = await newPage();
  await page.goto(`${BASE}?seed=1`);
  await page.waitForSelector('#setup-form');
  check('landing: the hero art loaded, with the kicker and the title', await page.$eval('.hero__img', (i) => i.complete && i.naturalWidth > 100) && /After Herman Melville/.test(await page.textContent('.hero')) && /Ahab\s*and the\s*Whale/.test(await page.textContent('.hero__title')));
  check('landing: the sub-line names the Move Twice card', /Move Twice/.test(await page.textContent('.hero__sub')));
  check('landing: a "Plays as" select for each seat (Random, Ahab, The Whale), both on Random', (await page.locator('select[name^=role]').count()) === 2 && (await page.$$eval('select[name=role0] option', (o) => o.map((x) => x.textContent))).join() === 'Random,Ahab,The Whale' && (await page.$eval('select[name=role0]', (s) => s.value)) === 'random' && (await page.$eval('select[name=role1]', (s) => s.value)) === 'random');
  check('landing: the mode is Full game (checked) or Single hand, with the old wording', (await page.$eval('input[name=mode][value=tournament]', (r) => r.checked)) && !(await page.$eval('input[name=mode][value=single]', (r) => r.checked)) && /First to win 3 hands, about 30 minutes/.test(await page.textContent('.lengthform')) && /12 tricks, about ten minutes/.test(await page.textContent('.lengthform')));
  check('landing: the Mode choice is Beginner (checked on a first visit), Regular, Advanced', (await page.$$eval('input[name=level]', (r) => r.map((x) => `${x.value}:${x.checked}`))).join() === 'beginner:true,regular:false,advanced:false');
  check('landing: How to play starts on Beginner', /Shown here: Beginner mode, 12 tricks/.test(await page.textContent('#how')));
  await page.check('input[name=level][value=advanced]');
  check('landing: picking Advanced changes How to play and the single hand\'s length', /Shown here: Advanced mode, 13 tricks/.test(await page.textContent('#how')) && /13 tricks, about ten minutes/.test(await page.textContent('.lengthform')));
  await page.click('[data-action=open-rules]');
  check('landing: the How to play dialog shows the picked mode', /Shown here: Advanced mode/.test(await page.textContent('.dialog')));
  await page.keyboard.press('Escape');
  await page.check('input[name=level][value=beginner]');
  check('landing: one player count, 2, and two seats', (await page.locator('input[name=players]').count()) === 1 && (await page.locator('fieldset.seatform:visible').count()) === 2);
  const href = await page.getAttribute('a[data-action=rulebook]', 'href');
  const r = await page.request.get(BASE + href);
  check('landing: the rule book link serves a PDF', r.status() === 200 && (await r.body()).slice(0, 4).toString() === '%PDF');
  check('landing: the link opens rule book v11 (v4 to v7 are gone from rules/)', /ahab-and-the-whale-rule-book-v11\.pdf$/.test(href) && (await page.request.get(`${BASE}rules/ahab-and-the-whale-rule-book-v4.pdf`)).status() === 404 && (await page.request.get(`${BASE}rules/ahab-and-the-whale-rule-book-v5.pdf`)).status() === 404 && (await page.request.get(`${BASE}rules/ahab-and-the-whale-rule-book-v6.pdf`)).status() === 404 && (await page.request.get(`${BASE}rules/ahab-and-the-whale-rule-book-v7.pdf`)).status() === 404);
  check('landing: the how to play explains the Whale card, and the footer names rule book v11', /The Move Twice card[\s\S]*2 steps/.test(await page.textContent('#how')) && /Rule book v11/.test(await page.textContent('.footer')));
  await page.selectOption('select[name=role0]', 'ahab');
  check('landing: the other seat cannot pick the same fixed role', await page.$eval('select[name=role1] option[value=ahab]', (o) => o.disabled));
  await page.selectOption('select[name=role1]', 'whale');
  await page.selectOption('select[name=role0]', 'random');
  check('landing: going back to Random frees the role of the other seat again, and the one taken is still barred', !(await page.$eval('select[name=role1] option[value=ahab]', (o) => o.disabled)) && (await page.$eval('select[name=role0] option[value=whale]', (o) => o.disabled)));
  const og = await page.$eval('meta[property="og:image"]', (m) => m.content);
  check('landing: og:image is an absolute URL under the published address', og === 'https://www.wombatgamefactory.com/ahab-and-the-whale/assets/hero/hero-square.jpg', og);
  await shot(page, 'landing');
  await page.close();
}

// ---------- human v Easy, a single hand ----------
{
  const page = await newPage();
  await setup(page);
  await page.waitForSelector('.hand .card');
  let previews = 0;
  const s = await K.playHuman(page, 120000, {
    beforePlay: async (p, st, legal) => {
      if (st.plays < 6) {
        await legal.first().hover();
        if ((await p.textContent('#preview')).length > 10 && (await p.locator('.ghost').count()) > 0) previews++;
      }
      return null;
    },
  });
  check('human v Easy: 12 human plays, the game ends', s.plays === 12 && (await page.locator('.end--game').count()) === 1, `${s.plays}`);
  check('human v Easy: hover shows a preview and board ghosts', previews >= 5, `${previews}`);
  check('human v Easy: the end panel shows the winner, the final board, the chart legend of both seats and badges', (await page.locator('.end .board').count()) === 1 && (await page.locator('.end .badge').count()) >= 2 && /wins?!?/.test(await page.textContent('.end h2')) && /played (Ahab|Whale)\./.test(await page.textContent('.end')));
  check('human v Easy: the trick log has 12 lines', (await handsDone(page)) === 12);
  check('human v Easy: no horizontal scroll at the end', (await overflow(page)) <= 0);
  check('human v Easy: the end panel\'s whale sits on its cell and the verdict agrees with the Beginner open sea (the two outer rings)', await page.evaluate(() => {
    const wh = document.querySelector('.end .board .whale'); const g = document.querySelector('.end .board .board__grid').getBoundingClientRect(); const b = wh.getBoundingClientRect();
    const x = Number(wh.dataset.x); const y = Number(wh.dataset.y); const cell = g.width / 7;
    const outer = x < 2 || y < 2 || x > 4 || y > 4;
    return Math.abs(b.left + b.width / 2 - (g.left + (x + 0.5) * cell)) < 2 && Math.abs(b.top + b.height / 2 - (g.top + (y + 0.5) * cell)) < 2 && outer === /the Whale wins/.test(document.querySelector('.end .end__line').textContent);
  }));
  await page.click('.end [data-action=again]');
  await page.waitForSelector('.hand .card');
  check('play again starts a new game with the same setup', (await page.locator('.hand .card').count()) === 12 && (await handsDone(page)) === 0);
  await page.close();
}

// ---------- bot v bot ----------
{
  const page = await newPage();
  await setup(page, { t0: 'hard', t1: 'medium', q: 'seed=3', delay: 20 });
  await page.waitForSelector('.board');
  await page.waitForTimeout(300);
  check('bot v bot: no hand is shown, both seats show card backs', (await page.locator('.hand .card').count()) === 0 && (await page.locator('.seat__backs').count()) === 2);
  await page.waitForSelector('.end--game', { timeout: 90000 });
  check('bot v bot: finishes by itself, 12 tricks in the log', (await handsDone(page)) === 12);
  await page.close();
}

// ---------- pass and play ----------
{
  const page = await newPage();
  await setup(page, { t0: 'human', t1: 'human', r0: 'ahab', r1: 'whale', q: 'seed=2' });
  await page.waitForSelector('.cover');
  check('pass-and-play: the first screen is the cover with no cards in the DOM', (await page.locator('.card').count()) === 0);
  const s = await K.playHuman(page);
  check('pass-and-play: 24 plays, a cover between players, never a leak', s.plays === 24 && s.covers >= 6 && s.coverLeaks === 0, `${s.plays} plays, ${s.covers} covers, ${s.coverLeaks} leaks`);
  await page.close();
}

// ---------- a full game ----------
{
  const page = await newPage();
  await setup(page, { t0: 'human', t1: 'easy', r0: 'ahab', mode: 'tournament', q: 'seed=21' });
  await page.waitForSelector('.hand .card');
  const rolesSeen = []; let hands = 0; let scoreboardAlways = true; let cardWaitingEachHand = true; let kickers = [];
  for (;;) {
    cardWaitingEachHand = cardWaitingEachHand && (await page.locator('.wcard[data-to=waiting][data-side=waiting]').count()) === 1;
    rolesSeen.push((await page.locator('.g-score .score__seat small').allTextContents()).join('|'));
    const s = await playHand(page);
    scoreboardAlways = scoreboardAlways && (await page.locator('.g-score').count()) === 1 && s.plays === 12;
    hands++;
    if (await page.locator('.end--game').count()) break;
    kickers.push([await page.textContent('.end--hand .end__kicker'), await page.textContent('#continue'), (await page.locator('.end--hand .board--mini').count()), (await page.locator('.end--hand .score').count())].join('/'));
    await tryClick(page.locator('#continue'));
    await page.waitForSelector('.hand .card');
  }
  const title = await page.textContent('.end--game h2');
  check('full game: ends with the game-over frame naming the winner', /wins?!/.test(title), title);
  check('full game: 3 to 5 hands', hands >= 3 && hands <= 5, `${hands}`);
  check('full game: every hand end names the hand, offers Next hand and shows the chart and the score', kickers.length === hands - 1 && kickers.every((k, i) => k === `Hand ${i + 1} over/Next hand/1/1`), kickers.join(' | '));
  check('full game: roles swap every hand', rolesSeen.every((r, i) => i === 0 || r !== rolesSeen[i - 1]) && rolesSeen[0] === 'Ahab this hand|Whale this hand', rolesSeen.join(' / '));
  check('full game: the scoreboard is visible throughout', scoreboardAlways);
  check('full game: the Move Twice card starts every hand waiting side up', cardWaitingEachHand);
  check('full game: someone has three win pips, and every hand is listed', (await page.locator('.end .score .pip--won').count()) >= 3 && (await page.locator('.end__history li').count()) === hands);
  check('full game: the ranking says hands won (3 hands for the winner)', /3\s*hands/.test(await page.textContent('.ranking')));
  await shot(page, 'game-over');
  await page.close();
}

// ---------- the first lead, and Ahab's side of the Move Twice card ----------
{
  const page = await newPage();
  await page.goto(`${BASE}?botdelay=3000&seed=11`);
  await page.waitForSelector('#setup-form');
  await page.selectOption('select[name=type0]', 'human');
  await page.selectOption('select[name=type1]', 'easy');
  await page.selectOption('select[name=role0]', 'ahab');
  await page.click('#start');
  await page.waitForSelector('.status__line');
  check('first lead: with a bot Whale the game opens with the Whale choosing a card to lead', /\(Whale\) is choosing a card to lead/.test(await page.textContent('.status__line')) && /Whale leads the first trick/.test(await page.textContent('.g-trick')), await page.textContent('.status__line'));
  check('Ahab: no switch, and the Whale card is shown on the opponent\'s seat', (await page.locator('[data-option=breach]').count()) === 0 && (await page.locator('.g-opp .seat--whale .wcard').count()) === 1);
  await page.close();
}

// ---------- the Move Twice card: a human Whale ----------
{
  const page = await newPage();
  await setup(page, { t0: 'human', t1: 'easy', r0: 'whale', q: 'seed=11', delay: 700 }); // slow bots: the finished trick stays on show while it is read
  await page.waitForSelector('.hand .card.is-legal');
  check('whale card: beside the Whale seat, waiting side up, with its label and art', (await page.locator('.g-me .seat--whale .wcard[data-to=waiting][data-side=waiting]').count()) === 1 && /Move Twice waits/.test(await page.textContent('.seat__cardtext')) && await page.$eval('.wcard__face--waiting', (i) => i.complete && i.naturalWidth > 0));
  check('whale card: the Whale leads the first trick, so the switch is live on turn one', /Your turn: lead any card/.test(await page.textContent('.status__line')) && (await page.getAttribute('[data-option=breach]', 'aria-disabled')) === 'false');
  const tg = page.locator('[data-option=breach]');
  check('switch: wording, off by default', /Play Move Twice: this trick moves the whale 2 steps/.test(await tg.textContent()) && (await tg.getAttribute('aria-pressed')) === 'false' && (await page.locator('.hand--breach').count()) === 0);
  await tg.focus();
  await page.keyboard.press('Space');
  check('switch: works from the keyboard (Space on)', (await tg.getAttribute('aria-pressed')) === 'true' && (await page.locator('.hand--breach').count()) === 1 && /On/.test(await tg.textContent()));
  await page.keyboard.press('Enter');
  check('switch: Enter turns it off again, focus stays on it', (await tg.getAttribute('aria-pressed')) === 'false' && (await page.evaluate(() => document.activeElement.dataset.option)) === 'breach');
  const box = await tg.boundingBox();
  check('switch: a big enough touch target', box.height >= 30 && box.width >= 150, JSON.stringify(box));
  await tg.click();
  const first = page.locator('.hand .card.is-legal').first();
  await first.hover();
  const prev = await page.textContent('#preview');
  check('preview with the switch on: says Whale card and 2 steps, marks the cells passed', /with the Move Twice card/.test(prev) && /2 steps/.test(prev) && (await page.locator('.ghost--mid').count()) >= 1, prev);
  const from = await whalePos(page);
  await first.click();
  await page.waitForFunction(() => document.querySelectorAll('.log__item').length >= 1);
  await page.waitForTimeout(100);
  const inTrickArea = (await page.locator('.trick--breach .wmini').count()) === 1 && /Move Twice! The whale moves 2 steps/.test(await page.textContent('.g-trick')) && /Move Twice! The whale moves 2 steps/.test(await page.textContent('.log__item'));
  await page.waitForTimeout(800);
  const to = await whalePos(page);
  check('breach: the whale moved 2 steps', Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) === 2, `${from} -> ${to}`);
  check('breach: the token comes to rest on the final cell', (await page.$eval('.board:not(.board--mini) .whale', (e) => e.style.transform.replace(/\s/g, ''))) === `translate(${to[0] * 100}%,${to[1] * 100}%)`);
  check('breach: both steps are marked on the chart', (await page.locator('.trail__step').count()) === 2 && (await page.locator('.trail__from').count()) === 1);
  check('breach: the card has turned to Move Twice, with the trick and steps in its caption', (await page.locator('.wcard[data-to=breach][data-side=breach]').count()) === 1 && /Move Twice!/.test(await page.textContent('.seat__cardtext')) && /Played on trick 1: the whale moved 2 steps/.test(await page.textContent('.seat__cardtext')));
  check('breach: the card shows in the trick area and the message says 2 steps (read as the trick finished)', inTrickArea);
  check('breach: the log line is marked', (await page.locator('.log__item--breach').count()) === 1);
  check('breach: the switch is gone for the rest of the game, no horizontal scroll', (await page.locator('[data-option=breach]').count()) === 0 && (await overflow(page)) <= 0);
  check('breach: the live region announces it', /Move Twice! The whale moves 2 steps/.test(await page.textContent('#live')));
  const s2 = await K.playHuman(page);
  check('breach: a full game still plays out (11 more cards)', s2.plays === 11 && (await page.locator('.end--game').count()) === 1, `${s2.plays}`);
  check('breach: the end panel says when the card was played', /Move Twice card: played on trick 1, the whale moved 2 steps\./.test(await page.textContent('.end__card')));
  await page.close();
}
{
  // Switch off: a plain card is played, the card waits, the switch stays
  const page = await newPage();
  await setup(page, { t0: 'human', t1: 'easy', r0: 'whale', q: 'seed=11' });
  await page.waitForSelector('.hand .card.is-legal');
  const tg = page.locator('[data-option=breach]');
  await tg.click(); await tg.click(); // on, then off again
  const from = await whalePos(page);
  await page.locator('.hand .card.is-legal').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.log__item').length >= 1);
  await page.waitForTimeout(700);
  const to = await whalePos(page);
  check('plain play: switched off means one step and no Whale card', Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) === 1 && !/Move Twice/.test(await page.textContent('.log__item')) && (await page.locator('.wcard[data-to=waiting]').count()) === 1 && (await page.locator('.trail').count()) === 0);
  check('plain play: the switch is still there and off', (await tg.count()) === 1 && (await tg.getAttribute('aria-pressed')) === 'false');
  await page.waitForSelector('.hand .card.is-legal');
  check('switch: live again when the Whale is to act', (await tg.getAttribute('aria-disabled')) === 'false');
  // a switch left on is cleared by the next action (an option is for one decision)
  await tg.click();
  check('switch: on for this decision', (await tg.getAttribute('aria-pressed')) === 'true');
  await page.locator('.hand .card.is-legal').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.log__item').length >= 2);
  check('switch: playing a card with it on turns the Move Twice card', (await page.locator('.wcard[data-to=breach][data-side=breach]').count()) === 1 && (await page.locator('[data-option=breach]').count()) === 0);
  await page.close();
}
{
  // A bot Whale in a Hard v Hard game uses the card and it is shown (the policy plays it in about half the games)
  let found = null; let sawLive = false;
  for (let seed = 1; seed <= 8 && !found; seed++) {
    // a watcher in the page notes whether the Whale card ever showed in the trick area (it is only there for a moment at bot speed)
    const page = await newPage(1280, 900, {}, () => {
      document.addEventListener('DOMContentLoaded', () => {
        new MutationObserver(() => { if (document.querySelector('.trick--breach .wmini')) window.__sawWmini = true; }).observe(document.body, { childList: true, subtree: true });
      });
    });
    await setup(page, { t0: 'hard', t1: 'hard', q: `seed=${seed}`, delay: 40 });
    await page.waitForSelector('.end--game', { timeout: 90000 });
    if (await page.evaluate(() => window.__sawWmini === true)) sawLive = true;
    const line = await page.textContent('.end__card');
    if (/played on trick/.test(line)) {
      const n = Number(/trick (\d+)/.exec(line)[1]);
      found = {
        n, line,
        flipped: (await page.locator('.wcard[data-to=breach][data-side=breach]').count()) === 1,
        logMarked: (await page.locator('.log__item--breach').count()) === 1 && (await page.locator('.log__item--breach .log__n').textContent()) === String(n),
        logText: await page.locator('.log__item--breach .log__text').textContent(),
        caption: await page.textContent('.seat--whale .seat__cardtext'),
      };
    }
    await page.close();
  }
  check('bot Whale (Hard v Hard): breaches in some game within 8, from trick 7 on', !!found && found.n >= 7, found ? found.line : 'no breach in 8 games');
  check('bot Whale: the card shows in the trick area while it is played', sawLive);
  check('bot Whale: the card has flipped, the log marks the trick and says Move Twice!', !!found && found.flipped && found.logMarked && /Move Twice! The whale (moves|drifts) (2 steps|1 step)/.test(found.logText) && /Move Twice!/.test(found.caption) && /Move Twice card/.test(found.logText), found ? `${found.logText} | ${found.caption}` : '');
}
{
  // Pass-and-play: the cover shows nothing new, the Whale sees the switch, Ahab sees the card played
  const page = await newPage();
  await setup(page, { t0: 'human', t1: 'human', r0: 'ahab', r1: 'whale', q: 'seed=2' });
  await page.waitForSelector('.cover');
  check('pass-and-play + Whale card: the cover (Whale to lead) has no hand, board, card or switch in the page', (await page.locator('.hand, .board, .log__list, .wcard, [data-option=breach]').count()) === 0);
  await page.click('.cover .btn--primary');
  await page.waitForSelector('.hand .card.is-legal');
  check('pass-and-play: the Whale sees the switch', (await page.locator('[data-option=breach]').count()) === 1);
  await page.click('[data-option=breach]');
  await page.locator('.hand .card.is-legal').first().click();
  await page.waitForSelector('.cover');
  check('pass-and-play: the cover for Ahab still shows no cards, card or switch', (await page.locator('.hand, .board, .log__list, .wcard, [data-option=breach], .trick').count()) === 0);
  await page.click('.cover .btn--primary');
  await page.waitForSelector('.hand .card');
  check('pass-and-play: Ahab sees the card already turned and the lead flagged, and has no switch', (await page.locator('.g-opp .wcard[data-to=breach]').count()) === 1 && (await page.locator('.trick--breach').count()) === 1 && /Move Twice/.test(await page.textContent('.g-trick')) && (await page.locator('[data-option=breach]').count()) === 0);
  await page.locator('.hand .card.is-legal').first().hover();
  const prev2 = await page.textContent('#preview');
  check('pass-and-play: Ahab\'s preview already counts 2 steps', /with the Move Twice card|Move Twice card is in play/.test(prev2) && /2 steps/.test(prev2), prev2);
  await page.close();
}
for (const w of [360, 390, 768, 1280, 1440]) {
  const page = await newPage(w, w < 700 ? 800 : 900, w < 700 ? { hasTouch: true, isMobile: true } : {});
  await setup(page, { t0: 'human', t1: 'easy', r0: 'whale', q: 'seed=11', delay: 700 }); // slow bots: the finished trick stays on show while it is checked
  await page.waitForSelector('.hand .card.is-legal');
  const inView = async (sel) => (await page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20 && r.left >= -0.5 && r.right <= document.documentElement.clientWidth + 0.5; }));
  check(`responsive ${w}px: the Whale card and the switch fit on screen, no horizontal scroll`, (await inView('.wcard')) && (await inView('[data-option=breach]')) && (await overflow(page)) <= 0);
  await tryPress(page, page.locator('[data-option=breach]'));
  const c0 = page.locator('.hand .card.is-legal').first();
  if (w < 700) { // touch: the first tap previews, the second plays
    await c0.tap();
    check(`responsive ${w}px: on touch the first tap only previews the 2-step move`, /2 steps/.test(await page.textContent('#preview')) && (await page.locator('.log__item').count()) === 0);
    await c0.tap();
  } else await c0.click();
  await page.waitForFunction(() => document.querySelectorAll('.log__item').length >= 1);
  await page.waitForTimeout(100);
  check(`responsive ${w}px: after the breach the card, trail and trick card fit, no horizontal scroll`, (await inView('.wcard')) && (await inView('.wmini')) && (await page.locator('.trail__step').count()) === 2 && (await overflow(page)) <= 0);
  await page.close();
}

// ---------- the three modes ----------
for (const [level, name, tricks, zone] of [['beginner', 'Beginner', 12, 9], ['regular', 'Regular', 12, 25], ['advanced', 'Advanced', 13, 25]]) {
  for (const w of [1280, 390]) {
    const page = await newPage(w, w < 700 ? 844 : 900, w < 700 ? { hasTouch: true, isMobile: true } : {});
    await setup(page, { level, mode: 'tournament', q: 'seed=21', delay: 20 });
    await page.waitForSelector('.hand .card');
    const src = await page.getAttribute('.board:not(.board--mini) .board__img', 'src');
    check(`${level} ${w}px: the mode's name, chart side, ${zone} zone cells and ${tricks} cards`, (await page.textContent('.status__mode')) === `${name} mode` && src.endsWith(level === 'beginner' ? 'board-3x3.jpg' : 'board-7x7.jpg') && (await page.locator('.board:not(.board--mini) .cell--range').count()) === zone && (await page.locator('.hand .card').count()) === tricks && (await page.textContent('.status__trick')).includes(`of ${tricks}`));
    const fit = await page.evaluate(() => { const hb = document.querySelector('.handbox').getBoundingClientRect(); const c = [...document.querySelectorAll('.hand .card')].map((e) => e.getBoundingClientRect()); return { inside: c.every((r) => r.left >= hb.left - 0.5 && r.right <= hb.right + 0.5), rows: new Set(c.map((r) => Math.round(r.top / 30))).size, width: c[0].width, v: document.documentElement.scrollHeight - innerHeight }; });
    check(`${level} ${w}px: the hand fits (one row on desktop, two on a phone), no horizontal scroll${w > 1000 ? ', one screen' : ''}`, fit.inside && fit.width >= 44 && (w < 700 || fit.v <= 0) && (await overflow(page)) <= 0, JSON.stringify(fit));
    await shot(page, `${level}-${w}-table`);
    const s = await playHand(page);
    check(`${level} ${w}px: a hand plays to its end in ${tricks} tricks`, s.plays === tricks && (await handsDone(page)) === tricks && (await page.textContent('.end--hand .end__mode')) === `${name} mode`, `${s.plays}`);
    await shot(page, `${level}-${w}-hand-end`);
    await page.click('#continue');
    await page.waitForSelector('.hand .card');
    check(`${level} ${w}px: the next hand keeps the mode`, (await page.textContent('.status__mode')) === `${name} mode` && (await page.locator('.hand .card').count()) === tricks);
    await page.click('[data-action=open-rules]');
    check(`${level} ${w}px: How to play in the game is this mode's`, (await page.textContent('.dialog')).includes(`Shown here: ${name} mode, ${tricks} tricks`) && (await overflow(page)) <= 0);
    await shot(page, `${level}-${w}-how`);
    await page.close();
  }
  const page = await newPage();
  await setup(page, { level, t0: 'easy', delay: 0 });
  await page.waitForSelector('.end--game');
  await page.click('.end--game [data-action=new]');
  await page.waitForSelector('#setup-form');
  check(`${level}: the chosen mode is remembered on Change setup`, (await page.$eval(`input[name=level][value=${level}]`, (r) => r.checked)) && (await page.textContent('#how')).includes(`Shown here: ${name} mode`));
  await shot(page, `${level}-setup`);
  await page.close();
}

// ---------- motion ----------
{
  const page = await newPage(1280, 900);
  await setup(page, { q: 'seed=11' });
  await page.waitForSelector('.whale');
  check('motion: the whale token transitions by default', parseFloat(await page.$eval('.whale', (e) => getComputedStyle(e).transitionDuration)) > 0);
  await page.close();
  const rm = await newPage(1280, 900, { reducedMotion: 'reduce' });
  await setup(rm, { q: 'seed=11' });
  await rm.waitForSelector('.whale');
  check('motion: prefers-reduced-motion turns the transition off', parseFloat(await rm.$eval('.whale', (e) => getComputedStyle(e).transitionDuration)) === 0);
  await rm.close();
}

// ---------- the whale visibly moves one step per trick ----------
{
  const page = await newPage(1280, 900);
  await setup(page, { t0: 'human', t1: 'easy', q: 'seed=11' });
  await page.waitForSelector('.hand .card');
  const pos = () => page.$eval('.board:not(.board--mini) .whale', (e) => `${e.dataset.x},${e.dataset.y}`);
  let steps = 0; let last = await pos(); let jumpsOk = true;
  for (let i = 0; i < 12; i++) {
    const c = page.locator('.hand .card.is-legal');
    while (!(await c.count())) { if (await page.locator('.end--game').count()) break; await page.waitForTimeout(40); }
    if (await page.locator('.end--game').count()) break;
    await c.first().click();
    await page.waitForFunction((n) => document.querySelectorAll('.log__item').length > n, i, { timeout: 5000 });
    const now = await pos();
    const [a, b] = last.split(',').map(Number); const [x, y] = now.split(',').map(Number);
    const d = Math.abs(a - x) + Math.abs(b - y);
    const breached = /Move Twice!/.test(await page.locator('.log__item').first().textContent());
    if (d > (breached ? 2 : 1)) jumpsOk = false;
    if (d === 1) steps++;
    last = now;
    await page.waitForTimeout(60);
  }
  check('whale moves at most one cell per trick (two after a Whale card trick)', jumpsOk && steps > 0, `${steps} moves`);
  await page.close();
}

// ---------- responsive: the board fits with gutters ----------
for (const w of [360, 390, 768, 1280]) {
  const page = await newPage(w, 800, w < 700 ? { hasTouch: true, isMobile: true } : {});
  await setup(page, { t1: 'medium', q: 'seed=9' });
  await page.waitForSelector('.hand .card');
  const box = await page.$eval('.board:not(.board--mini)', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; });
  check(`responsive ${w}px: the board fits with gutters`, box[0] >= 0 && box[1] <= w && (await overflow(page)) <= 0, JSON.stringify(box));
  await page.close();
}

// ---------- keyboard ----------
{
  const page = await newPage();
  await setup(page, { q: 'seed=11' });
  await page.waitForSelector('.hand .card');
  await page.focus('.hand .card.is-legal');
  check('keyboard: focusing a legal card shows its preview and the ghosts on the chart', (await page.locator('.ghost').count()) > 0);
  await page.close();
}

check('console is clean (no errors, warnings, failed requests)', problems.filter((p) => !/fonts\.(googleapis|gstatic)\.com/.test(p)).length === 0, problems.slice(0, 5).join(' || '));
await browser.close();
close();
console.log(`screenshots: ${SHOTS}`);
done();
