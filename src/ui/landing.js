// landing.js - what is Ahab and the Whale's own on the setup page: the hero, the sub-line, the at-a-glance strip,
// How to play (on the page and in the dialog), and the fields the kit's setup form has no place for: which role each
// seat plays and whether to play a full game or a single hand. The page and the form are src/kit/landing.js.
// Pure string builders plus two small form helpers.

import { assetUrl, img } from './assets.js';
import { esc, arrowImg, windGlyph } from './components.js';
import { RULEBOOK_URL } from '../game-config.js';

export { RULEBOOK_URL };
export const RULEBOOK_VERSION = (/-(v\d+)\.pdf$/.exec(RULEBOOK_URL) || [])[1] || '';

const ICON_PLAYERS = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="13" cy="12" r="6" fill="#EDBE74"/><path d="M3 34c0-7 4.5-12 10-12s10 5 10 12z" fill="#EDBE74"/><circle cx="28" cy="12" r="6" fill="#D9622B"/><path d="M18 34c0-7 4.5-12 10-12s10 5 10 12z" fill="#D9622B"/></svg>';
const ICON_TIME = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="15" fill="none" stroke="#EDBE74" stroke-width="3"/><path d="M20 10v10l7 4" stroke="#D9622B" stroke-width="3.2" stroke-linecap="round" fill="none"/></svg>';
const ICON_AGE = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="7" y="5" width="20" height="28" rx="3" fill="#EDBE74" transform="rotate(-10 17 19)"/><rect x="14" y="8" width="20" height="28" rx="3" fill="#D9622B" stroke="#5A2E1E" stroke-width="1.5" transform="rotate(8 24 22)"/></svg>';

// ---------- How to play ----------

export function howToPlayHtml() {
  const wind = (s, name) => `<li>${windGlyph(s, 'how__glyph')}${arrowImg(s, 'how__arrow')}<span><b>${name}</b></span></li>`;
  return `<div class="how">
    <p class="how__lead">Twelve tricks. One whale. Every trick drags the whale one step across the sea chart.</p>
    <ol class="how__steps">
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
      <li><h3>Caught or free</h3><p>Only the whale's cell after trick 12 counts. Inside the inner 5&times;5 <b>harpoon range</b>, Ahab wins the hand. On the outer ring of <b>open sea</b>, the Whale wins the hand. The whale can touch the open sea earlier and be dragged back.</p></li>
    </ol>
    <p class="how__tournament"><b>Winning the game:</b> take a doubloon for each hand you win. The first to <b>3 doubloons</b> wins the game, in three to five hands. Roles swap after every hand, and the Move Twice card passes to the new Whale face down.</p>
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

/** The roles and the mode a setup holds: undefined extras (the first page load) give the defaults. */
export function extrasOf(setup) {
  const e = (setup && setup.extras) || {};
  return {
    roles: Array.isArray(e.roles) && e.roles.length === 2 ? e.roles : ['random', 'random'],
    mode: MODES.includes(e.mode) ? e.mode : 'tournament', // the full game (rule book v10): first to 3 hands
  };
}

/** "Plays as" for one seat, inside the seat's fieldset. */
export function seatFieldsHtml(i, setup) {
  const role = extrasOf(setup).roles[i];
  const opts = ROLE_CHOICES.map(([v, l]) => `<option value="${v}"${v === role ? ' selected' : ''}>${l}</option>`).join('');
  return `<label class="field"><span>Plays as</span><select name="role${i}">${opts}</select></label>`;
}

/** The match length, after the seats. */
export function extraFieldsHtml(setup) {
  const { mode } = extrasOf(setup);
  return `<fieldset class="modeform">
          <legend>Mode</legend>
          <label class="radio"><input type="radio" name="mode" value="tournament"${mode === 'tournament' ? ' checked' : ''}> <span><b>Full game</b> First to win 3 hands, about 30 minutes. Roles swap after every hand.</span></label>
          <label class="radio"><input type="radio" name="mode" value="single"${mode === 'single' ? ' checked' : ''}> <span><b>Single hand</b> Twelve tricks, about ten minutes.</span></label>
        </fieldset>`;
}

/** Reads the fields into the setup's extras (plain JSON). A form without them gives the defaults. */
export function readExtras(form) {
  const v = (n) => (form.elements && form.elements[n] ? form.elements[n].value : '');
  const checked = form.querySelector ? form.querySelector('input[name="mode"]:checked') : null;
  return {
    roles: [v('role0') || 'random', v('role1') || 'random'],
    mode: checked && MODES.includes(checked.value) ? checked.value : 'tournament',
  };
}

/**
 * Keeps the role selects honest (no two fixed seats on the same role): a role chosen on one
 * seat is disabled on the other, and a clash is reset to Random.
 */
export function syncExtras(form) {
  const roles = [form.elements && form.elements.role0, form.elements && form.elements.role1];
  if (!roles[0] || !roles[1]) return;
  roles.forEach((sel, i) => {
    const other = roles[1 - i];
    for (const opt of sel.options) opt.disabled = opt.value !== 'random' && opt.value === other.value;
    if (sel.selectedOptions[0] && sel.selectedOptions[0].disabled) sel.value = 'random';
  });
}
