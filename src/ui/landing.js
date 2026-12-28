// landing.js - what is Ahab and the Whale's own on the setup page: the hero, the sub-line, the at-a-glance strip,
// How to play (on the page and in the dialog), and the fields the kit's setup form has no place for: which role each
// seat plays and whether to play a full game or a single hand. The page and the form are src/kit/landing.js.
// Pure string builders plus two small form helpers.

import { assetUrl, img } from './assets.js';
import { esc, arrowImg, windGlyph } from './components.js';
import { RULEBOOK_URL } from '../game-config.js';
import { LEVELS, LEVEL_IDS, FIRST_VISIT_LEVEL } from '../game/levels.js';
import { ZONE_WORD, OUTSIDE_WORD, zoneSize, outsideRings, modeLine, levelOfRules } from './text.js';

export { RULEBOOK_URL };
export const RULEBOOK_VERSION = (/-(v\d+)\.pdf$/.exec(RULEBOOK_URL) || [])[1] || '';

const ICON_PLAYERS = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="13" cy="12" r="6" fill="#EDBE74"/><path d="M3 34c0-7 4.5-12 10-12s10 5 10 12z" fill="#EDBE74"/><circle cx="28" cy="12" r="6" fill="#D9622B"/><path d="M18 34c0-7 4.5-12 10-12s10 5 10 12z" fill="#D9622B"/></svg>';
const ICON_TIME = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="15" fill="none" stroke="#EDBE74" stroke-width="3"/><path d="M20 10v10l7 4" stroke="#D9622B" stroke-width="3.2" stroke-linecap="round" fill="none"/></svg>';
const ICON_AGE = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="7" y="5" width="20" height="28" rx="3" fill="#EDBE74" transform="rotate(-10 17 19)"/><rect x="14" y="8" width="20" height="28" rx="3" fill="#D9622B" stroke="#5A2E1E" stroke-width="1.5" transform="rotate(8 24 22)"/></svg>';

// ---------- How to play ----------

/** The mode picked on the setup form, as last read: How to play shows it when no game is being played. */
let chosenLevel = FIRST_VISIT_LEVEL;

/** "Three ways to play": the numbers of the three modes, the one being explained marked. */
function modesTableHtml(current) {
  const cell = (tag, id, text) => `<${tag}${tag === 'th' ? ' scope="col"' : ''}${id === current ? ' class="is-current"' : ''}>${text}</${tag}>`;
  const row = (label, f) => `<tr><th scope="row">${label}</th>${LEVEL_IDS.map((id) => cell('td', id, f(LEVELS[id]))).join('')}</tr>`;
  return `<table class="how__table how__modes"><thead><tr><th scope="col"><span class="sr-only">Mode</span></th>${LEVEL_IDS.map((id) => cell('th', id, LEVELS[id].name)).join('')}</tr></thead><tbody>
        ${row('Harpoon range', (m) => zoneSize(m))}
        ${row('Open sea cells', (m) => m.cellsOutside)}
        ${row('Cards used', (m) => (m.maxRank === 9 ? `all ${m.deckSize}` : m.deckSize))}
        ${row('Dealt to each', (m) => m.handSize)}
        ${row('Set aside, unseen', (m) => m.setAside)}
        ${row('Tricks in a hand', (m) => m.tricks)}
      </tbody></table>`;
}

/** How to play, for the mode of the game being played (its resolved rules), else the mode picked on the setup form. */
export function howToPlayHtml(rules) {
  const id = levelOfRules(rules) || chosenLevel;
  const m = LEVELS[id];
  const wind = (s, name) => `<li>${windGlyph(s, 'how__glyph')}${arrowImg(s, 'how__arrow')}<span><b>${name}</b></span></li>`;
  return `<div class="how">
    <p class="how__lead">One whale. Every trick drags it one step across the sea chart.</p>
    <p class="how__mode">Shown here: <b>${m.name}</b> mode, ${m.tricks} tricks a hand. All three modes are listed at the end.</p>
    <ol class="how__steps">
      <li><h3>Deal</h3><p>The whale starts on the centre cell. ${m.maxRank === 9 ? `Use all ${m.deckSize} cards` : `Take out the 8s and 9s, leaving ${m.deckSize} cards`}: four winds, numbered 1 to ${m.maxRank}. Deal ${m.handSize} to each player and set the other ${m.setAside} aside face down, unseen.</p></li>
      <li><h3>Lead</h3><p>The leader plays any card. Its suit is the <b>wind</b> that blows: it picks the line the whale moves along. The Whale leads the first trick of every hand.</p>
        <ul class="how__winds" aria-label="The four winds">${wind('N', 'North, up')}${wind('E', 'East, right')}${wind('S', 'South, down')}${wind('W', 'West, left')}</ul></li>
      <li><h3>Follow</h3><p>The other player must play the led wind if they can. The higher card wins. If they have none, they play any card and the <b>leader wins</b>. There are no trumps.</p></li>
      <li><h3>Move the whale</h3>
        <table class="how__table"><thead><tr><th scope="col">What happened</th><th scope="col">The whale moves</th></tr></thead><tbody>
          <tr><td>The leader won (the follower followed)</td><td><b>With</b> the led wind</td></tr>
          <tr><td>The follower won</td><td>The <b>opposite</b> way to the led wind</td></tr>
          <tr><td>Drift: the follower could not follow</td><td>The way of the wind the follower <b>discarded</b></td></tr>
        </tbody></table>
        <p class="how__note">One step only (two with the Move Twice card, below). If a step would leave the chart, the whale stays put. The winner leads next.</p></li>
      <li><h3>Drift</h3><p>When you cannot follow you lose the trick, but you steer: the whale goes the way of the wind on the card you throw. Sometimes the best card to lose is the one that points the right way.</p></li>
      <li><h3>The Move Twice card</h3><p>The Whale takes the Move Twice card face down at the start of each hand. Once a hand, they may play it with a card, leading or following, and turn it face up. That trick moves the whale <b>2 steps</b> instead of 1, the way the trick sends it. (Here, switch <b>Move Twice</b> on, then play your card.) If Ahab wins the trick, the whale moves 2 steps his way. If the Whale leads with it, Ahab sees it before he plays.</p>
        <p class="how__note">Each step obeys the edge rule, and a Move Twice trick stops as soon as a step lands on the open sea. The card stays face up, showing <b>Move Twice</b>, and cannot be played again this hand. Ahab has no such card.</p></li>
      <li><h3>Caught or free</h3><p>Only the whale's cell after the last trick counts. Inside the inner ${zoneSize(m)} <b>${ZONE_WORD}</b>, Ahab wins the hand. On the <b>${OUTSIDE_WORD}</b> (${outsideRings(m)}, ${m.cellsOutside} cells), the Whale wins the hand. The whale can touch the ${OUTSIDE_WORD} earlier and be dragged back.</p></li>
    </ol>
    <p class="how__tournament"><b>Winning the game:</b> take a doubloon for each hand you win. The first to <b>3 doubloons</b> wins the game, in three to five hands. Roles swap after every hand, and the Move Twice card passes to the new Whale face down.</p>
    <h3 class="how__modestitle">Three ways to play</h3>
    ${modesTableHtml(id)}
    <p class="how__note">For Regular and Advanced the sea chart is turned over, and the 8s and 9s come out. Start with Beginner. The other modes set aside fewer cards, so you can work out more of your opponent's hand.</p>
    <p class="how__link"><a href="${RULEBOOK_URL}" target="_blank" rel="noopener" data-action="rulebook">Read the full rule book (PDF)</a></p>
  </div>`;
}


export const SUB_LINE = 'A two-player trick-taking duel on a sea chart. Lead and win, the whale goes forward. Lead and lose, it goes backwards. And once a hand, the Whale can play Move Twice.';

export const STRIP = [
  { icon: ICON_PLAYERS, value: '2', label: 'Players' },
  { icon: ICON_TIME, value: '30', label: 'Minutes' },
  { icon: ICON_AGE, value: '10+', label: 'Ages' },
];

// ---------- the hero ----------

/** The hero art, then the kicker and the title (the kit adds the hook and the sub-line below). */
export function heroHtml() {
  const wide = assetUrl('hero-wide');
  const source = wide ? `<source media="(min-width: 760px)" srcset="${wide}">` : '';
  const fallback = img('hero-square', { alt: 'Captain Ahab in his whaleboat hauls on the line to the white whale, in a folk-print border.', cls: 'hero__img', label: 'Ahab and the Whale' });
  return `<div class="hero__art"><picture>${source}${fallback}</picture></div>
      <div class="hero__text hero__text--title">
        <p class="hero__kicker">After Herman Melville's <i>Moby-Dick</i></p>
        <p class="hero__title">Ahab <span>and the</span> Whale</p>
      </div>`;
}

// ---------- the setup fields the kit's form has no place for (kit 2.1 setup extras) ----------

const ROLE_CHOICES = [['random', 'Random'], ['ahab', 'Ahab'], ['whale', 'The Whale']];
const MODES = ['tournament', 'single'];

/**
 * The roles, the mode (`level`) and the length (`mode`, its stored name) a setup holds: undefined extras (the first page
 * load) give the defaults, and a setup saved with no level gets the first-visit mode.
 */
export function extrasOf(setup) {
  const e = (setup && setup.extras) || {};
  return {
    roles: Array.isArray(e.roles) && e.roles.length === 2 ? e.roles : ['random', 'random'],
    mode: MODES.includes(e.mode) ? e.mode : 'tournament', // the full game (rule book v12): first to 3 hands
    level: LEVEL_IDS.includes(e.level) ? e.level : FIRST_VISIT_LEVEL,
  };
}

/** "Plays as" for one seat, inside the seat's fieldset. */
export function seatFieldsHtml(i, setup) {
  const role = extrasOf(setup).roles[i];
  const opts = ROLE_CHOICES.map(([v, l]) => `<option value="${v}"${v === role ? ' selected' : ''}>${l}</option>`).join('');
  return `<label class="field"><span>Plays as</span><select name="role${i}">${opts}</select></label>`;
}

/** The single hand's length in words, for the mode. */
const singleHandWords = (level) => `${LEVELS[level].tricks} tricks, about ten minutes.`;

/** The mode and the match length, after the seats. */
export function extraFieldsHtml(setup) {
  const { mode, level } = extrasOf(setup);
  const modes = LEVEL_IDS.map((id) => `<label class="radio"><input type="radio" name="level" value="${id}"${id === level ? ' checked' : ''}> <span><b>${LEVELS[id].name}</b> ${modeLine(id)}</span></label>`).join('\n          ');
  return `<fieldset class="modeform levelform">
          <legend>Mode</legend>
          ${modes}
        </fieldset>
        <fieldset class="modeform lengthform">
          <legend>Length</legend>
          <label class="radio"><input type="radio" name="mode" value="tournament"${mode === 'tournament' ? ' checked' : ''}> <span><b>Full game</b> First to win 3 hands, about 30 minutes. Roles swap after every hand.</span></label>
          <label class="radio"><input type="radio" name="mode" value="single"${mode === 'single' ? ' checked' : ''}> <span><b>Single hand</b> <span data-single-hand>${singleHandWords(level)}</span></span></label>
        </fieldset>`;
}

const checkedValue = (form, name) => {
  const el = form.querySelector ? form.querySelector(`input[name="${name}"]:checked`) : null;
  return el ? el.value : '';
};

/** Reads the fields into the setup's extras (plain JSON). A form without them gives the defaults. */
export function readExtras(form) {
  const v = (n) => (form.elements && form.elements[n] ? form.elements[n].value : '');
  const mode = checkedValue(form, 'mode');
  const level = checkedValue(form, 'level');
  chosenLevel = LEVEL_IDS.includes(level) ? level : FIRST_VISIT_LEVEL;
  return {
    roles: [v('role0') || 'random', v('role1') || 'random'],
    mode: MODES.includes(mode) ? mode : 'tournament',
    level: chosenLevel,
  };
}

/** Brings the words on the setup page that depend on the mode (the single hand's length, How to play) up to date. */
function syncLevel(form) {
  const level = checkedValue(form, 'level');
  if (!LEVEL_IDS.includes(level)) return;
  chosenLevel = level;
  const single = form.querySelector('[data-single-hand]');
  if (single) single.textContent = singleHandWords(level);
  const root = typeof form.closest === 'function' ? form.closest('.landing') : null;
  const how = root ? root.querySelector('#how-body') : null;
  if (how && how.dataset.level !== level) {
    how.innerHTML = howToPlayHtml();
    how.dataset.level = level;
  }
}

/**
 * Keeps the role selects honest (no two fixed seats on the same role): a role chosen on one
 * seat is disabled on the other, and a clash is reset to Random.
 */
export function syncExtras(form) {
  syncLevel(form);
  const roles = [form.elements && form.elements.role0, form.elements && form.elements.role1];
  if (!roles[0] || !roles[1]) return;
  roles.forEach((sel, i) => {
    const other = roles[1 - i];
    for (const opt of sel.options) opt.disabled = opt.value !== 'random' && opt.value === other.value;
    if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) sel.value = 'random';
  });
}
