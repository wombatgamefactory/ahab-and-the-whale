// qa-game.mjs - this game's own browser QA scenarios on the sub-path site: the desktop screen that fits one viewport (the sea
// chart, the side column and the hand), every bot level against each role, a full game with role swaps and its scoreboard,
// the hand at every width, and the whale's motion with reduced motion on.
// The shell QA (paths, landing, consent, widths, every level, pass-and-play, stats, the report button, dialogs, keyboard,
// the checklist, accessibility, console) is the kit's: tests/kit/qa/qa-run.mjs, which runs this file when it has finished
// (tests/game-support.mjs GAME_BROWSER_SUITES). It builds on the kit's tests/kit/qa/qa-lib.mjs.
// Run: node tests/qa/qa-game.mjs [--only=<scenario substring>]

import { createQa } from '../kit/qa/qa-lib.mjs';

const qa = await createQa('game');
const { check, scenario, newPage, shot, finish, BASE, WIDTHS } = qa;
const touchOpts = (w) => (w < 700 ? { hasTouch: true, isMobile: true } : {});

/** The setup page and Start: both seats' types and roles, the match length (the kit's helpers know nothing of these). */
async function setup(page, { t0 = 'human', t1 = 'easy', r0 = 'random', r1 = 'random', mode = 'single', q = 'seed=11', delay = 40 } = {}) {
  await page.goto(`${BASE}?botdelay=${delay}&${q}`);
  await page.waitForSelector('#setup-form');
  await page.selectOption('select[name=type0]', t0);
  await page.selectOption('select[name=type1]', t1);
  await page.selectOption('select[name=role0]', r0);
  await page.selectOption('select[name=role1]', r1);
  await page.check(`input[name=mode][value=${mode}]`);
  await page.click('#start');
}

/** Plays every human turn (cycling through the legal cards) until the hand's Continue or the game-end frame shows. */
async function playHand(page, { maxMs = 150000, pick = 0, stopAtContinue = true } = {}) {
  const touch = page.viewportSize().width < 700;
  const st = { plays: 0, covers: 0, illegalTried: 0, illegalMatch: true };
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    if (await page.locator('.end--game').count()) break;
    if (await page.locator('#continue').count()) { if (stopAtContinue) break; await page.click('#continue'); continue; }
    if (await page.locator('.cover').count()) { st.covers++; await page.click('.cover .btn--primary'); continue; }
    const legal = page.locator('.hand .card.is-legal');
    const n = await legal.count();
    if (n) {
      const blocked = page.locator('.hand .card.is-blocked');
      if (st.illegalTried < 2 && await blocked.count()) {
        st.illegalTried++;
        const title = await blocked.first().getAttribute('title');
        await blocked.first().click({ force: true }); // aria-disabled cards stay clickable so the click can explain itself
        if (!title || title !== (await page.textContent('#note'))) st.illegalMatch = false;
      }
      const target = legal.nth((pick + st.plays) % n);
      if (touch) { // a real tap: the first tap previews, the second plays
        await target.tap();
        if (await page.locator('.hand .card.is-selected').count()) await page.locator('.hand .card.is-selected').first().tap();
      } else await target.click();
      st.plays++;
      await page.waitForTimeout(30);
    } else await page.waitForTimeout(40);
  }
  return st;
}

const AUDIT = () => {
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const out = { hscroll: document.documentElement.scrollWidth - vw, vscroll: document.documentElement.scrollHeight - vh, clipped: [], off: [] };
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`;
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('.sr-only') || el.closest('.hand .card')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (['hidden', 'clip'].includes(cs.overflowX) && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) out.clipped.push(`${name(el)} (${el.scrollWidth}>${el.clientWidth})`);
    if (cs.position !== 'fixed' && !el.closest('.overlay, .cover') && (r.right > vw + 1 || r.left < -1)) out.off.push(`${name(el)} [${Math.round(r.left)},${Math.round(r.right)}]`);
  }
  return out;
};
async function audit(page, label, { allowVScroll = true } = {}) {
  const a = await page.evaluate(AUDIT);
  check(`${label}: no horizontal scroll`, a.hscroll <= 0, `scrollWidth - clientWidth = ${a.hscroll}`);
  check(`${label}: nothing outside the viewport horizontally`, a.off.length === 0, a.off.slice(0, 4).join('; '));
  check(`${label}: no clipped text (overflow hidden with hidden content)`, a.clipped.length === 0, a.clipped.slice(0, 4).join('; '));
  if (!allowVScroll) check(`${label}: fits the viewport height without page scroll`, a.vscroll <= 0, `scrollHeight - clientHeight = ${a.vscroll}`);
  return a;
}

/** Rectangles of the game's regions must not overlap one another (1 px tolerance). */
const regionOverlaps = (page) => page.evaluate(() => {
  const sels = ['.g-board .board', '.legend', '.g-status', '.g-opp', '.g-trick', '.g-me > .seat', '.g-log', '.handbox'];
  const rects = sels.map((s) => [s, document.querySelector(s)]).filter(([, e]) => e).map(([s, e]) => [s, e.getBoundingClientRect()]);
  const bad = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i][1]; const b = rects[j][1];
    if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(`${rects[i][0]} x ${rects[j][0]}`);
  }
  return bad;
});

await scenario('Game screen layout: 1440x900, 1280x800, 1920x1080 and 1366x768 fit without page scroll', async () => {
  for (const { w, h } of [{ w: 1440, h: 900 }, { w: 1280, h: 800 }, { w: 1920, h: 1080 }, { w: 1366, h: 768 }]) {
    const page = await newPage(w, h);
    await setup(page, { t1: 'medium', q: 'seed=11' });
    await page.waitForSelector('.hand .card');
    await page.waitForTimeout(300);
    await audit(page, `game ${w}x${h} (trick 1)`, { allowVScroll: h < 800 });
    const geo = await page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height }; };
      const cards = [...document.querySelectorAll('.hand .card')].map((c) => c.getBoundingClientRect());
      return { board: r('.g-board .board'), status: r('.status__trick'), hand: r('.handbox'), handCards: cards.map((c) => ({ l: c.left, r: c.right, t: c.top, b: c.bottom, w: c.width })), vh: innerHeight, side: r('.col--side') };
    });
    if (h >= 800) {
      check(`game ${w}x${h}: board top is on screen`, geo.board.top >= 0, `top ${geo.board.top}`);
      check(`game ${w}x${h}: trick counter is on screen`, geo.status.top >= 0 && geo.status.bottom <= geo.vh, `${geo.status.top}`);
      check(`game ${w}x${h}: hand box bottom is on screen`, geo.hand.bottom <= geo.vh + 0.5, `${geo.hand.bottom} vs ${geo.vh}`);
      check(`game ${w}x${h}: board is large (>= ${h >= 900 ? 520 : 420}px square)`, geo.board.width >= (h >= 900 ? 520 : 420), `${Math.round(geo.board.width)}px`);
    }
    check(`game ${w}x${h}: board stays above the hand (no overlap)`, geo.board.bottom <= geo.hand.top + 0.5, `${geo.board.bottom} vs ${geo.hand.top}`);
    const overlaps = await regionOverlaps(page);
    check(`game ${w}x${h}: no regions overlap`, overlaps.length === 0, overlaps.join(', '));
    const step = geo.handCards.slice(1).map((c, i) => c.l - geo.handCards[i].l);
    const minStep = Math.min(...step); const cw = geo.handCards[0].w;
    const overlapPct = Math.max(0, Math.round((1 - minStep / cw) * 100));
    if (w >= 1280) check(`game ${w}x${h}: 12 cards are fanned without overlap when the width allows (card ${Math.round(cw)}px, step >= card width)`, minStep >= cw - 0.5, `min step ${Math.round(minStep)} vs card ${Math.round(cw)}`);
    else check(`game ${w}x${h}: cards overlap by at most 45%`, overlapPct <= 45, `${overlapPct}%`);
    check(`game ${w}x${h}: all 12 hand cards inside the hand box`, geo.handCards.every((c) => c.l >= geo.hand.left - 0.5 && c.r <= geo.hand.right + 0.5), '');
    const wh = await page.evaluate(() => {
      const g = document.querySelector('.board:not(.board--mini) .board__grid').getBoundingClientRect();
      const t = document.querySelector('.board:not(.board--mini) .whale'); const b = t.getBoundingClientRect();
      const x = Number(t.dataset.x); const y = Number(t.dataset.y); const cell = g.width / 7;
      return { dx: b.left + b.width / 2 - (g.left + (x + 0.5) * cell), dy: b.top + b.height / 2 - (g.top + (y + 0.5) * cell), gridW: g.width, gridH: g.height };
    });
    check(`game ${w}x${h}: whale token centred on its cell (within 2 px)`, Math.abs(wh.dx) < 2 && Math.abs(wh.dy) < 2 && Math.abs(wh.gridW - wh.gridH) < 1, `dx ${wh.dx.toFixed(1)} dy ${wh.dy.toFixed(1)}`);
    await shot(page, `game-${w}x${h}-trick1`);
    const legal = page.locator('.hand .card.is-legal');
    await legal.nth(2).hover();
    await page.waitForTimeout(250);
    const ghostOk = await page.evaluate(() => {
      const g = document.querySelector('.board:not(.board--mini) .board__grid').getBoundingClientRect(); const cell = g.width / 7;
      return [...document.querySelectorAll('.ghost')].map((e) => { const b = e.getBoundingClientRect(); return { cx: (b.left + b.width / 2 - g.left) / cell, cy: (b.top + b.height / 2 - g.top) / cell }; });
    });
    check(`game ${w}x${h}: preview ghosts sit in the middle of grid cells`, ghostOk.length > 0 && ghostOk.every((p) => Math.abs((p.cx % 1) - 0.5) < 0.06 && Math.abs((p.cy % 1) - 0.5) < 0.06), JSON.stringify(ghostOk));
    const a2 = await page.evaluate(AUDIT);
    if (h >= 800) check(`game ${w}x${h}: still fits with the long preview line showing`, a2.vscroll <= 0, `vscroll ${a2.vscroll}`);
    await shot(page, `game-${w}x${h}-preview`);
    await legal.nth(2).click();
    await page.waitForFunction(() => document.querySelectorAll('.log__item').length >= 1, null, { timeout: 15000 });
    await page.mouse.move(5, 5);
    const blocked = page.locator('.hand .card.is-blocked');
    if (await blocked.count()) {
      await blocked.first().click({ force: true });
      await page.waitForTimeout(100);
      const a3 = await page.evaluate(AUDIT);
      if (h >= 800) check(`game ${w}x${h}: still fits with a refusal note showing`, a3.vscroll <= 0, `vscroll ${a3.vscroll}`);
      check(`game ${w}x${h}: refusal note is displayed`, (await page.textContent('#note')).length > 10);
      await shot(page, `game-${w}x${h}-refusal`);
    }
    await page.close();
  }
});

await scenario('Full game screen layout (the extra scoreboard) at desktop sizes', async () => {
  for (const { w, h } of [{ w: 1440, h: 900 }, { w: 1280, h: 800 }]) {
    const page = await newPage(w, h);
    await setup(page, { mode: 'tournament', t1: 'easy', q: 'seed=21' });
    await page.waitForSelector('.hand .card');
    await page.locator('.hand .card.is-legal').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.log__item').length >= 1, null, { timeout: 15000 });
    await page.mouse.move(5, 5);
    await page.waitForTimeout(300);
    await audit(page, `full game ${w}x${h}`, { allowVScroll: false });
    const geo = await page.evaluate(() => ({ log: document.querySelector('.g-log').getBoundingClientRect().height, side: document.querySelector('.g-me > .seat').getBoundingClientRect().bottom, handTop: document.querySelector('.handbox').getBoundingClientRect().top }));
    check(`full game ${w}x${h}: side column ends above the hand`, geo.side <= geo.handTop + 0.5, `${geo.side} vs ${geo.handTop}`);
    check(`full game ${w}x${h}: trick log keeps room for at least two lines (${Math.round(geo.log)} px)`, geo.log >= 70, `${geo.log}`);
    const overlaps = await regionOverlaps(page);
    check(`full game ${w}x${h}: no regions overlap`, overlaps.length === 0, overlaps.join(', '));
    await shot(page, `full-game-${w}x${h}`);
    await page.close();
  }
});

// ---------- every bot level against each role ----------
for (const level of ['easy', 'medium', 'hard']) {
  for (const role of ['ahab', 'whale']) {
    await scenario(`Human v ${level} bot, human plays ${role}, to the end`, async () => {
      const page = await newPage(1440, 900);
      await setup(page, { t0: 'human', t1: level, r0: role, r1: 'random', q: `seed=${level === 'easy' ? 3 : level === 'medium' ? 4 : 5}` });
      await page.waitForSelector('.hand .card');
      const roleLabel = await page.textContent('.g-me .seat__role b');
      check(`human got the ${role} role`, roleLabel.trim().toLowerCase() === (role === 'ahab' ? 'ahab' : 'whale'), roleLabel);
      await page.evaluate(() => { window.__gap = 0; let last = performance.now(); setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - last); last = n; }, 16); });
      const s = await playHand(page);
      check('12 human plays and the end frame appears', s.plays === 12 && (await page.locator('.end--game').count()) === 1, `${s.plays} plays`);
      check('illegal cards explain themselves (tooltip equals the click message)', s.illegalTried === 0 || s.illegalMatch, `${s.illegalTried} tried`);
      check('trick log has 12 lines (end frame up)', (await page.locator('.log__item').count()) === 12);
      const head = await page.textContent('.end h2');
      check(`end frame names a winner ("${head}") and shows a final board and seat badges`, /win/i.test(head) && (await page.locator('.end .board').count()) === 1 && (await page.locator('.end .badge').count()) >= 2);
      const endOk = await page.evaluate(() => {
        const wh = document.querySelector('.end .board .whale'); const g = document.querySelector('.end .board .board__grid').getBoundingClientRect(); const b = wh.getBoundingClientRect();
        const x = Number(wh.dataset.x); const y = Number(wh.dataset.y); const cell = g.width / 7;
        return { dx: b.left + b.width / 2 - (g.left + (x + 0.5) * cell), dy: b.top + b.height / 2 - (g.top + (y + 0.5) * cell), x, y };
      });
      check('end frame: mini-board whale centred on its cell', Math.abs(endOk.dx) < 2 && Math.abs(endOk.dy) < 2, JSON.stringify(endOk));
      const outer = endOk.x < 2 || endOk.y < 2 || endOk.x > 4 || endOk.y > 4; // the first-visit mode is Beginner
      const winnerText = await page.textContent('.end .end__line');
      check('end frame verdict agrees with the whale position (the two outer rings = Whale wins)', outer === /the Whale wins/.test(winnerText), `${winnerText} at ${endOk.x},${endOk.y}`);
      if (level === 'hard') {
        const gap = await page.evaluate(() => window.__gap);
        check(`Hard bot: main thread never stalled (longest gap ${Math.round(gap)} ms < 250)`, gap < 250);
        check('Hard bot: decisions came from a Web Worker', (await page.evaluate(() => document.body.dataset.botMode)) === 'worker');
      }
      await shot(page, 'end-frame');
      await audit(page, 'end frame 1440');
      await page.click('.end [data-action=review]');
      await page.waitForSelector('.endbar');
      await page.waitForTimeout(200);
      await audit(page, 'end bar after "Look at the table" 1440x900', { allowVScroll: false });
      const ov = await regionOverlaps(page);
      check('end bar state: no regions overlap', ov.length === 0, ov.join(', '));
      await shot(page, 'review-after-end');
      await page.click('.endbar [data-action=again]');
      await page.waitForSelector('.hand .card');
      check('Play again deals a fresh game', (await page.locator('.hand .card').count()) === 12 && (await page.locator('.log__item').count()) === 0);
      await page.close();
    });
  }
}

await scenario('Bot v bot (Hard v Medium, Easy v Easy), no human', async () => {
  for (const [a, b, seed] of [['hard', 'medium', 3], ['easy', 'easy', 6]]) {
    const page = await newPage(1280, 800);
    await setup(page, { t0: a, t1: b, q: `seed=${seed}`, delay: 20 });
    await page.waitForSelector('.board');
    await page.waitForTimeout(400);
    check(`${a} v ${b}: no hand is shown, both seats show card backs`, (await page.locator('.hand .card').count()) === 0 && (await page.locator('.seat__backs').count()) === 2);
    await shot(page, `${a}-v-${b}-midgame`);
    await finish(page);
    check(`${a} v ${b}: finishes by itself with a result frame and 12 tricks in the log`, (await page.locator('.end h2').count()) === 1 && (await page.locator('.log__item').count()) === 12, await page.textContent('.end h2'));
    await page.close();
  }
});

await scenario('Pass-and-play: only the shown hand is in the page', async () => {
  const page = await newPage(1440, 900);
  await setup(page, { t0: 'human', t1: 'human', r0: 'ahab', r1: 'whale', q: 'seed=2' });
  await page.click('.cover .btn--primary');
  await page.waitForSelector('.hand .card');
  check('after revealing: only one hand in the DOM (12 cards), the other seat shows backs', (await page.locator('.hand .card').count()) === 12 && (await page.locator('.g-opp .seat__back').count()) === 12);
  await shot(page, 'revealed-hand');
  const s = await playHand(page, { stopAtContinue: false });
  check('24 plays between two humans, with a cover before each of the 23 hand-overs', s.plays === 24 && s.covers >= 12, JSON.stringify(s));
  await page.close();
});

await scenario('A full game: first to 3 hands, role swaps and the game-over frame', async () => {
  const page = await newPage(1440, 900);
  await setup(page, { t0: 'human', t1: 'easy', r0: 'ahab', mode: 'tournament', q: 'seed=21' });
  await page.waitForSelector('.hand .card');
  const rolesSeen = []; let hands = 0; let boardAlways = true;
  for (;;) {
    rolesSeen.push((await page.locator('.g-score .score__seat small').allTextContents()).join('|'));
    const s = await playHand(page);
    boardAlways = boardAlways && (await page.locator('.g-score').count()) === 1 && s.plays === 12;
    hands++;
    if (await page.locator('.end--game').count()) break;
    if (hands === 1) { await shot(page, 'hand-1-over'); await audit(page, 'hand end 1440'); }
    await page.click('#continue');
    await page.waitForSelector('.hand .card');
  }
  const title = await page.textContent('.end h2');
  check(`ends with the game-over frame ("${title}")`, /wins?!/i.test(title));
  check(`3 to 5 hands played (${hands})`, hands >= 3 && hands <= 5);
  check('roles swap every hand', rolesSeen.every((r, i) => i === 0 || r !== rolesSeen[i - 1]) && rolesSeen[0] === 'Ahab this hand|Whale this hand', rolesSeen.join(' / '));
  check('the scoreboard stays visible and every hand had 12 human plays', boardAlways);
  check('someone has three win pips on the game-over frame', (await page.locator('.end .score .pip--won').count()) >= 3);
  check('the game-over frame lists every hand', (await page.locator('.end__history li').count()) === hands, `${await page.locator('.end__history li').count()} vs ${hands}`);
  check('the ranking is styled: no list bullets, and each row has its place, name and total on one line', await page.evaluate(() => {
    const ol = document.querySelector('.ranking'); if (!ol || getComputedStyle(ol).listStyleType !== 'none') return false;
    return [...ol.querySelectorAll('.rank')].every((r) => { const p = r.querySelector('.rank__pos').getBoundingClientRect(); const t = r.querySelector('.rank__total').getBoundingClientRect(); return Math.abs((p.top + p.bottom) / 2 - (t.top + t.bottom) / 2) < 12; });
  }));
  check('the ranking names seat types like the seats do (Human, Easy bot ...)', (await page.locator('.rank .badge').allTextContents()).every((t) => /^(Human|Easy bot|Medium bot|Hard bot)$/.test(t.trim())));
  await shot(page, 'game-over');
  await audit(page, 'game-over 1440');
  await page.close();
  const small = await newPage(390, 844, touchOpts(390));
  await setup(small, { t0: 'easy', t1: 'easy', mode: 'tournament', q: 'seed=7', delay: 0 });
  await finish(small);
  await audit(small, 'game-over 390');
  await shot(small, 'game-over-390', { fullPage: true });
  await small.close();
});

await scenario('Responsive: the game screen at every width (the board, the hand, the hand end)', async () => {
  for (const w of WIDTHS) {
    const h = w >= 1024 ? 800 : (w >= 700 ? 1024 : 800);
    const page = await newPage(w, h, touchOpts(w));
    await setup(page, { t0: 'human', t1: 'medium', q: 'seed=9', delay: 0 });
    await page.waitForSelector('.hand .card');
    await page.waitForTimeout(250);
    await audit(page, `game ${w}x${h}`);
    const geo = await page.evaluate(() => {
      const b = document.querySelector('.g-board .board').getBoundingClientRect(); const c = [...document.querySelectorAll('.hand .card')].map((e) => e.getBoundingClientRect());
      const hb = document.querySelector('.handbox').getBoundingClientRect();
      return { l: b.left, r: b.right, w: b.width, vw: document.documentElement.clientWidth, cw: c[0].width, cards: c.length, handOk: c.every((x) => x.left >= hb.left - 0.5 && x.right <= hb.right + 0.5) };
    });
    check(`game ${w}x${h}: board fits inside the viewport with gutters (${Math.round(geo.w)} px)`, geo.l >= 0 && geo.r <= geo.vw && geo.w >= 280, JSON.stringify(geo));
    check(`game ${w}x${h}: all 12 cards inside the hand box (card ${Math.round(geo.cw)} px wide)`, geo.cards === 12 && geo.handOk);
    check(`game ${w}x${h}: cards are at least 44 px wide to tap/click`, geo.cw >= 44, `${geo.cw}`);
    const ov = await regionOverlaps(page);
    check(`game ${w}x${h}: no regions overlap`, ov.length === 0, ov.join(', '));
    await shot(page, `game-${w}x${h}`, { fullPage: true });
    const s = await playHand(page);
    check(`game ${w}x${h}: played to the end (${s.plays} plays)`, s.plays === 12 && (await page.locator('.end--game').count()) === 1);
    await audit(page, `end frame ${w}x${h}`);
    const dlg = await page.evaluate(() => { const e = document.querySelector('.end').getBoundingClientRect(); return { t: e.top, b: e.bottom, l: e.left, r: e.right, vh: innerHeight, vw: innerWidth }; });
    check(`end frame ${w}x${h}: inside the viewport (it scrolls inside itself when tall)`, dlg.l >= 0 && dlg.r <= dlg.vw && dlg.t >= 0 && dlg.b <= dlg.vh + 1, JSON.stringify(dlg));
    await page.close();
  }
});

await scenario('Reduced motion: the whale lands at once and nothing runs', async () => {
  const page = await newPage(1280, 800);
  await setup(page, { q: 'seed=11' });
  await page.waitForSelector('.whale');
  check('default: the whale token transitions', parseFloat(await page.$eval('.whale', (e) => getComputedStyle(e).transitionDuration)) > 0);
  check('default: the "thinking"/pulse animations exist', await page.evaluate(() => [...document.querySelectorAll('.tpip--now, .thinking i')].some((e) => getComputedStyle(e).animationName !== 'none')));
  await page.close();
  const rm = await newPage(1280, 800, { reducedMotion: 'reduce' });
  await setup(rm, { q: 'seed=11' });
  await rm.waitForSelector('.whale');
  check('reduce: whale transition off', parseFloat(await rm.$eval('.whale', (e) => getComputedStyle(e).transitionDuration)) === 0);
  check('reduce: no running animations anywhere on the game screen', await rm.evaluate(() => [...document.querySelectorAll('*')].every((e) => getComputedStyle(e).animationName === 'none')));
  await rm.locator('.hand .card.is-legal').first().click();
  await rm.waitForFunction(() => document.querySelectorAll('.log__item').length >= 1, null, { timeout: 15000 });
  const g = await rm.evaluate(() => {
    const t = document.querySelector('.board:not(.board--mini) .whale'); const gr = document.querySelector('.board:not(.board--mini) .board__grid').getBoundingClientRect(); const b = t.getBoundingClientRect(); const cell = gr.width / 7;
    return { dx: b.left + b.width / 2 - (gr.left + (Number(t.dataset.x) + 0.5) * cell), dy: b.top + b.height / 2 - (gr.top + (Number(t.dataset.y) + 0.5) * cell) };
  });
  check('reduce: the whale lands on its new cell immediately', Math.abs(g.dx) < 2 && Math.abs(g.dy) < 2, JSON.stringify(g));
  await shot(rm, 'reduced-motion-game');
  await rm.close();
});

await scenario('The whale slides from its old cell to its new one', async () => {
  const page = await newPage(1280, 800);
  await setup(page, { t0: 'human', t1: 'easy', r0: 'whale', q: 'seed=11', delay: 40 });
  await page.waitForSelector('.hand .card.is-legal');
  const before = await page.$eval('.board:not(.board--mini) .whale', (e) => ({ x: Number(e.dataset.x), y: Number(e.dataset.y) }));
  // watch the token's transform change while it is moving: it must pass through the old cell's position first
  await page.evaluate(() => {
    window.__seen = [];
    const t = () => document.querySelector('.board:not(.board--mini) .whale');
    new MutationObserver(() => { const e = t(); if (e && e.style.transform) window.__seen.push(e.style.transform.replace(/\s/g, '')); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  });
  await page.locator('.hand .card.is-legal').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.log__item').length >= 1, null, { timeout: 15000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => window.__seen);
  const after = await page.$eval('.board:not(.board--mini) .whale', (e) => ({ x: Number(e.dataset.x), y: Number(e.dataset.y), t: e.style.transform.replace(/\s/g, '') }));
  const fromT = `translate(${before.x * 100}%,${before.y * 100}%)`;
  check('the token was drawn on its old cell, then moved to the new one', seen.includes(fromT) && after.t === `translate(${after.x * 100}%,${after.y * 100}%)` && (after.x !== before.x || after.y !== before.y), `${seen.join(' > ')}`);
  await page.close();
});

await qa.report('qa-game');
