// components.js - HTML builders for the game screen. Pure string functions: view-model in, markup out.
//
// The page itself (timing, events, the setup page, the cover, the end frames, the dialogs) is the browser game kit
// (src/kit/app.js); this file is the game's own content: the sea chart, the seats, the trick, the hand, the log and
// the bodies of the hand-end and game-end frames. Nothing here touches the DOM or the clock. All art goes through
// assets.js. Look lives in style.css (class names here, geometry as inline style).
//
// `vm` is the kit's view-model (see PORTING.md 3.10). The live state is vm.state, the kit's shell (src/game/engine.js);
// the engine's own tournament state is vm.state.match and the hand in play vm.state.match.game.

import { cardSuit, cardRank, cardName, SUIT_NAMES, ROLE_NAMES, isOpenSea } from '../engine/index.js';
import { getPlayBlockReason } from '../game/engine.js';
import { getBot } from '../game/bots.js';
import { esc, img, GLYPH_ID, ARROW_ID, FACE_ID, boardArtId } from './assets.js';
import { ROLE_LABEL, trickSentence, trickHeadline, moveDir, stepWord, whaleCardCaption, modeName } from './text.js';
import { memory } from './effects.js';

export { esc };

/** The hand in play, and the seats and flags every builder below reads off the view-model. */
const matchOf = (vm) => vm.state.match;
const gameOf = (vm) => vm.state.match.game;
const isMatch = (vm) => vm.state.mode === 'tournament';
const humanCount = (vm) => vm.humanSeats.length;
/** True when the whale and its card were last drawn in this session and game (so a change can be animated). */
const drawnBefore = (vm) => memory.state === vm.state && memory.gameNo === matchOf(vm).gameNo;

export const GOAL = {
  ahab: 'wants the whale inside harpoon range after the last trick',
  whale: 'wants the whale out on the open sea after the last trick',
};

// ---------- small pieces ----------

/** The words for a seat type everywhere: "Human", "Easy bot", "Medium bot", "Hard bot" (the kit's ranking and stats screen use it too: ui.typeLabel). */
export function typeLabel(type) {
  if (type === 'human') return 'Human';
  let label = type;
  try { label = getBot(type).label; } catch { /* an unknown level shows its id */ }
  return `${label} bot`;
}

/** The seat type as a badge. */
export function typeBadge(type) {
  if (type === 'human') return `<span class="badge badge--human">${esc(typeLabel(type))}</span>`;
  return `<span class="badge badge--bot badge--${esc(type)}">${esc(typeLabel(type))}</span>`;
}

export function roleImg(role, cls = 'role-img') {
  return img(role === 'ahab' ? 'role-ahab' : 'role-whale', { alt: ROLE_LABEL[role], cls });
}

export function windGlyph(suit, cls = 'glyph') {
  return img(GLYPH_ID[suit], { alt: SUIT_NAMES[suit], cls, label: SUIT_NAMES[suit][0] });
}

export function arrowImg(suit, cls = 'arrow') {
  return img(ARROW_ID[suit], { alt: SUIT_NAMES[suit], cls, label: SUIT_NAMES[suit][0] });
}

/**
 * A card face: suit art, the rank as HTML text in the suit colour (ace shows as 1) and the
 * wind glyph, top-left and mirrored bottom-right.
 * opts: tag 'button' | 'div'; cls extra classes; attrs raw attribute string.
 */
export function cardHtml(card, { tag = 'div', cls = '', attrs = '', label = '' } = {}) {
  const suit = cardSuit(card);
  const rank = cardRank(card);
  const aria = label || cardName(card);
  const role = tag === 'button' ? '' : ' role="img"';
  return `<${tag} class="card suit-${suit} ${cls}" ${attrs}${role} aria-label="${esc(aria)}">`
    + img(FACE_ID[suit], { alt: '', cls: 'card__face', label: SUIT_NAMES[suit] })
    + `<span class="card__corner" aria-hidden="true"><span class="card__num">${rank}</span>${windGlyph(suit, 'card__glyph')}</span>`
    + `<span class="card__corner card__corner--br" aria-hidden="true"><span class="card__num">${rank}</span>${windGlyph(suit, 'card__glyph')}</span>`
    + `</${tag}>`;
}

export function cardBack(cls = '') {
  return img('card-back', { alt: '', cls: `card-back ${cls}`, label: 'card' });
}

export function emptySlot(text) {
  return `<div class="card card--empty" aria-hidden="true"><span>${esc(text)}</span></div>`;
}

// ---------- board ----------

/**
 * The sea chart: the board image with a CSS grid laid over its 7x7 cells (17.45% inset,
 * cells 9.3% wide), the whale token, and an empty layer for preview ghosts.
 * opts: from = cell the token is drawn at first (the UI then moves it to `whale`), bump = dir
 * suit to nudge toward when the last step was blocked, mini = static small board, trail = the last
 * trick when it was a Move Twice trick: its steps are marked 1, 2 on the cells.
 */
export function boardHtml(g, { from = null, bump = null, mini = false, trail = null } = {}) {
  const n = g.rules.GRID_SIZE;
  const start = from || g.whale;
  const open = isOpenSea(g.whale, g.rules);
  const where = open ? 'on the open sea' : 'in harpoon range';
  const aria = `Sea chart, ${n} by ${n}. The whale is in column ${g.whale.x + 1}, row ${g.whale.y + 1} from the top left, ${where}.`;
  let cells = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      cells += `<span class="cell ${isOpenSea({ x, y }, g.rules) ? 'cell--open' : 'cell--range'}"></span>`;
    }
  }
  const bumpVars = bump ? { N: '0,-1', E: '1,0', S: '0,1', W: '-1,0' }[bump].split(',') : null;
  return `<div class="board${mini ? ' board--mini' : ''}" role="group" aria-label="${esc(aria)}" style="--n:${n}">`
    + img(boardArtId(g.rules), { alt: '', cls: 'board__img', label: 'Sea chart' })
    + `<div class="board__grid" aria-hidden="true">${cells}`
    + '<div class="ghosts"></div>'
    + (trail && !mini ? trailHtml(trail) : '')
    + `<div class="whale${open ? ' whale--open' : ''}" data-x="${g.whale.x}" data-y="${g.whale.y}" data-fx="${start.x}" data-fy="${start.y}" style="transform:translate(${start.x * 100}%,${start.y * 100}%)">`
    + `<div class="whale__inner${bumpVars ? ' whale__inner--bump' : ''}"${bumpVars ? ` style="--bx:${bumpVars[0]};--by:${bumpVars[1]}"` : ''}>`
    + img('whale-token', { alt: 'The whale', cls: 'whale__img', label: 'Whale' })
    + '</div></div></div></div>';
}

/** The steps of a Move Twice trick: a ring on the cell it left, a numbered badge on each cell it landed on. */
function trailHtml(t) {
  if (!t || !t.breach || !t.path || !t.path.length) return '';
  const at = (c) => `transform:translate(${c.x * 100}%,${c.y * 100}%)`;
  return '<div class="trail" aria-hidden="true">'
    + `<span class="trail__from" style="${at(t.from)}"></span>`
    + t.path.map((c, i) => `<span class="trail__step" style="${at(c)}"><b>${i + 1}</b></span>`).join('')
    + '</div>';
}

/** Ghost markers for a preview (see preview.js): where the whale would go. */
export function ghostsHtml(ghosts, n) {
  return ghosts.map((gh) => {
    const label = gh.stays ? 'stays at the edge' : (gh.tone === 'lose' ? 'if they win' : gh.tone === 'win' ? 'if you win' : 'lands here');
    return `<span class="ghost ghost--${gh.tone}${gh.stays ? ' ghost--stays' : ''}${gh.mid ? ' ghost--mid' : ''}" title="${esc(`${SUIT_NAMES[gh.dir]}, ${label}`)}" style="transform:translate(${gh.cell.x * 100}%,${gh.cell.y * 100}%)">`
      + `<span class="ghost__dot">${arrowImg(gh.dir, 'ghost__arrow')}</span></span>`;
  }).join('');
}

/** The mode's name in a game started with one; '' otherwise. */
function modeHtml(level, cls, tag = 'p') {
  const name = modeName(level);
  return name ? `<${tag} class="${cls}">${esc(name)}</${tag}>` : '';
}

export function legendHtml() {
  return '<p class="legend"><span class="legend__item"><i class="swatch swatch--open"></i> Open sea: the Whale wins</span>'
    + '<span class="legend__item"><i class="swatch swatch--range"></i> Harpoon range: Ahab wins</span></p>';
}

// ---------- seats ----------

function seatStatus(vm, seat) {
  const g = gameOf(vm);
  if (g.phase === 'over') return '';
  if (vm.state.toAct !== seat) return 'Waiting';
  const bot = vm.types[seat] !== 'human';
  const verb = g.phase === 'lead' ? 'Leading' : `Following ${SUIT_NAMES[cardSuit(g.lead)]}`;
  return bot ? `<span class="thinking">${verb}<i></i><i></i><i></i></span>` : `<strong>${verb}</strong>`;
}

/**
 * The Move Twice card (code: the Whale card) beside the Whale's seat: both sides are in the DOM and it turns (CSS) from
 * data-side to data-to; effects.js sets data-side after the first paint so the flip animates.
 * memory.card = the side drawn on the previous screen (or null: no flip).
 */
export function whaleCardHtml(vm) {
  const g = gameOf(vm);
  if (!g.whaleCard) return '';
  const to = g.whaleCard;
  const from = drawnBefore(vm) && memory.card ? memory.card : to;
  const cap = whaleCardCaption(to, g.tricks.find((t) => t.breach) || null);
  const alt = to === 'breach' ? 'Move Twice card, played side up' : 'Move Twice card, waiting side up';
  return '<div class="seat__card">'
    + `<div class="wcard" data-side="${from}" data-to="${to}" role="img" aria-label="${alt}"><div class="wcard__inner">`
    + img('whale-card-wait', { alt: '', cls: 'wcard__face wcard__face--waiting', label: 'Move Twice waits' })
    + img('whale-card-breach', { alt: '', cls: 'wcard__face wcard__face--breach', label: 'Move Twice' })
    + '</div></div>'
    + `<p class="seat__cardtext"><b>${esc(cap.title)}</b><span>${esc(cap.sub)}</span></p>`
    + '</div>';
}

export function seatPanelHtml(vm, seat, { showBacks }) {
  const g = gameOf(vm);
  const role = g.roles[seat];
  const turn = g.phase !== 'over' && vm.state.toAct === seat;
  const n = g.hands[seat].length;
  const backs = showBacks
    ? `<div class="seat__backs" role="img" aria-label="${n} cards in hand" title="${n} cards in hand">${`<span class="seat__back">${cardBack()}</span>`.repeat(n)}<span class="seat__count">&times;${n}</span></div>`
    : '';
  return `<div class="seat seat--${role}${turn ? ' is-turn' : ''}">`
    + roleImg(role, 'seat__role-img')
    + '<div class="seat__body">'
    + `<div class="seat__name"><strong>${esc(vm.names[seat])}</strong> ${typeBadge(vm.types[seat])}</div>`
    + `<div class="seat__role"><b>${esc(ROLE_NAMES[role].replace(/^the /, ''))}</b> <span>${esc(GOAL[role])}</span></div>`
    + '</div>'
    + (role === 'whale' ? whaleCardHtml(vm) : '')
    + `<div class="seat__side">${backs}<div class="seat__status">${seatStatus(vm, seat)}</div></div>`
    + '</div>';
}

// ---------- scoreboard (a full game, code name: tournament) ----------

export function scoreboardHtml(vm) {
  const g = gameOf(vm);
  const t = matchOf(vm);
  const need = t.rules.TOURNAMENT_WINS_NEEDED;
  const max = t.rules.TOURNAMENT_MAX_GAMES;
  const row = (seat) => {
    let pips = '';
    for (let i = 0; i < need; i++) pips += `<i class="pip${i < t.wins[seat] ? ' pip--won' : ''}"></i>`;
    return `<li class="score__seat score__seat--${g.roles[seat]}">`
      + roleImg(g.roles[seat], 'score__role')
      + `<span class="score__who"><strong>${esc(vm.names[seat])}</strong> ${typeBadge(vm.types[seat])}`
      + `<small>${esc(ROLE_LABEL[g.roles[seat]])} this hand</small></span>`
      + `<span class="score__wins" aria-label="${t.wins[seat]} hands won of ${need}">${pips}<b>${t.wins[seat]}</b></span></li>`;
  };
  return `<div class="score" aria-label="Game score"><p class="score__title">Hand ${t.gameNo} of up to ${max} <span>First to ${need} hands</span></p><ul>${row(0)}${row(1)}</ul></div>`;
}

// ---------- trick area and log ----------

export function trickHtml(vm) {
  const g = gameOf(vm);
  const roleOf = (seat) => ROLE_LABEL[g.roles[seat]];
  const wslot = () => '<div class="trick__slot"><span class="trick__label">Move Twice</span>'
    + `<span class="wmini">${img('whale-card-breach', { alt: 'The Move Twice card, played side', cls: 'wmini__img', label: 'Move Twice' })}</span></div>`;
  const slot = (seat, card, label) => `<div class="trick__slot">`
    + `<span class="trick__label">${esc(label)}${seat !== null ? ` &middot; ${esc(roleOf(seat))}` : ''}</span>`
    + (card ? cardHtml(card, { cls: 'card--trick' }) : emptySlot('?'))
    + '</div>';

  if (g.lead) {
    const f = 1 - g.leader;
    return `<div class="trick${g.leadBreach ? ' trick--breach' : ''}" aria-live="polite"><div class="trick__cards">${slot(g.leader, g.lead, 'Led')}${g.leadBreach ? wslot() : ''}${slot(f, null, 'Follow')}</div>`
      + `<p class="trick__line">${esc(roleOf(g.leader))} led <b>${esc(SUIT_NAMES[cardSuit(g.lead)])}</b>${g.leadBreach ? ' and played <b>Move Twice</b>: this trick moves the whale 2 steps' : ''}. ${esc(roleOf(f))} must follow ${esc(SUIT_NAMES[cardSuit(g.lead)])} if able; if not, the leader wins and the follower's discard steers.</p></div>`;
  }
  const last = g.tricks[g.tricks.length - 1];
  if (!last) {
    const first = vm.state.toAct !== null ? roleOf(vm.state.toAct) : roleOf(g.leader);
    return `<div class="trick trick--empty"><div class="trick__cards">${slot(null, null, 'Led')}${slot(null, null, 'Follow')}</div>`
      + `<p class="trick__line">No cards played yet. ${esc(first)} leads the first trick.</p></div>`;
  }
  const dir = moveDir(last);
  const moveLabel = dir ? `${SUIT_NAMES[dir]}${last.blocked ? ' (blocked)' : (last.breach ? `, ${stepWord(last.steps)}` : '')}` : '';
  const arrows = dir ? (last.breach && !last.blocked ? arrowImg(dir, 'trick__arrow').repeat(Math.max(1, last.steps)) : arrowImg(dir, 'trick__arrow')) : '';
  return `<div class="trick trick--done${last.breach ? ' trick--breach' : ''}" aria-live="polite"><div class="trick__cards">${slot(last.leader, last.lead, `Trick ${last.n} led`)}${slot(last.follower, last.follow, last.followed ? 'Followed' : 'Discard')}${last.breach ? wslot() : ''}`
    + (dir ? `<div class="trick__move" title="${esc(moveLabel)}"><span class="trick__arrows">${arrows}</span><span>${esc(moveLabel)}</span></div>` : '')
    + `</div><p class="trick__line"><b>${esc(trickHeadline(last))}.</b></p></div>`;
}

export function logHtml(vm) {
  const g = gameOf(vm);
  if (!g.tricks.length) return '<h3 class="log__title">Trick log</h3><p class="log__empty">Each trick will be written up here.</p>';
  const items = [...g.tricks].reverse().map((t) => {
    const dir = moveDir(t);
    return `<li class="log__item${t.breach ? ' log__item--breach' : ''}"><span class="log__n">${t.n}</span>${dir ? arrowImg(dir, 'log__arrow') : ''}<span class="log__text">${esc(trickSentence(t, g.roles))}</span></li>`;
  }).join('');
  return `<h3 class="log__title">Trick log</h3><ol class="log__list" reversed>${items}</ol>`;
}

// ---------- my hand ----------

/** Whether the Move Twice switch is usable now, and whether it is on. The engine's own flag says whether this seat may play the card. */
function breachState(vm) {
  const canBreach = !!vm.myTurn && !!vm.view && vm.view.canBreach === true;
  const options = (vm.ui && vm.ui.options) || {};
  return { canBreach, on: canBreach && options.breach === true };
}

/**
 * The shown hand, sorted by suit (the engine keeps hands sorted). Illegal cards are dimmed,
 * stay clickable and carry the engine's reason as title and aria-label.
 * vm.reasons: card -> block reason (null = playable); it is empty when it is not the shown seat's turn.
 */
export function handHtml(vm) {
  const cards = vm.hand || [];
  if (!cards.length) return '<p class="hand__empty">No cards left.</p>';
  const { on } = breachState(vm);
  const body = cards.map((card) => {
    const reason = vm.myTurn ? vm.reasons.get(card) : getPlayBlockReason(vm.state, vm.shown, card);
    const playable = reason === null;
    const state = !vm.myTurn ? 'is-wait' : (playable ? 'is-legal' : 'is-blocked');
    const title = !vm.myTurn || !playable ? reason : `Play ${cardName(card)}`;
    const sel = vm.ui.selected === card ? ' is-selected' : '';
    return cardHtml(card, {
      tag: 'button',
      cls: `${state}${sel}`,
      attrs: `type="button" data-action="play" data-card="${card}" title="${esc(title)}" aria-disabled="${playable && vm.myTurn ? 'false' : 'true'}"`,
      label: playable && vm.myTurn ? `${cardName(card)}, playable` : `${cardName(card)}, cannot play now: ${reason}`,
    });
  }).join('');
  return `<div class="hand${on ? ' hand--breach' : ''}${gameOf(vm).rules.HAND_SIZE > 12 ? ' hand--long' : ''}" style="--n:${cards.length}" role="group" aria-label="Your hand, sorted by suit">${body}</div>`;
}

/**
 * The Move Twice switch above the human Whale's hand. Shown while the card is still waiting
 * (so the hand does not jump about), live on the Whale's own turn only. It is the kit's option button
 * (data-action="option"): the page flips ui.options.breach and engine.cardAction sends it with the next card.
 */
export function breachToggleHtml(vm) {
  const g = gameOf(vm);
  if (vm.shown === null || g.roles[vm.shown] !== 'whale' || g.whaleCard !== 'waiting' || g.phase === 'over') return '';
  const { canBreach, on } = breachState(vm);
  const title = canBreach ? 'Play Move Twice with the card you choose, once this hand' : 'You can play Move Twice on your turn';
  return `<button type="button" class="breach${on ? ' is-on' : ''}${canBreach ? '' : ' is-idle'}" data-action="option" data-option="breach" aria-pressed="${on ? 'true' : 'false'}" aria-disabled="${canBreach ? 'false' : 'true'}" title="${esc(title)}">`
    + '<span class="breach__box" aria-hidden="true"></span>'
    + '<span class="breach__text">Play Move Twice: this trick moves the whale 2 steps</span>'
    + `<span class="breach__state">${on ? 'On' : 'Off'}</span></button>`;
}

// ---------- status banner ----------

export function statusHtml(vm) {
  const g = gameOf(vm);
  let pips = '';
  for (let i = 0; i < g.rules.HAND_SIZE; i++) pips += `<i class="tpip${i < g.trickNo ? ' tpip--done' : (i === g.trickNo && g.phase !== 'over' ? ' tpip--now' : '')}"></i>`;
  const shownTrick = Math.min(g.trickNo + (g.phase === 'over' ? 0 : 1), g.rules.HAND_SIZE);
  let line;
  if (g.phase === 'over') line = 'Game over.';
  else {
    const seat = vm.state.toAct;
    const bot = vm.types[seat] !== 'human';
    const who = `${esc(vm.names[seat])} (${esc(ROLE_LABEL[g.roles[seat]])})`;
    if (bot) line = `${who} is ${g.phase === 'lead' ? 'choosing a card to lead' : 'choosing a reply'}…`;
    else if (humanCount(vm) === 1) line = g.phase === 'lead' ? `Your turn: lead any card.` : `Your turn: follow ${esc(SUIT_NAMES[cardSuit(g.lead)])} if you can.`;
    else line = `${who}: ${g.phase === 'lead' ? 'lead any card' : `follow ${esc(SUIT_NAMES[cardSuit(g.lead)])} if able`}.`;
  }
  return `<div class="status"><div class="status__trick"><b>Trick ${shownTrick}</b><span>of ${g.rules.HAND_SIZE}</span></div>`
    + `<div class="status__main"><p class="status__line">${line}</p><div class="status__foot"><div class="tpips" aria-hidden="true">${pips}</div>${modeHtml(vm.state.level, 'status__mode', 'span')}</div></div></div>`;
}

// ---------- the regions the kit asks for: table, hand box, side ----------

/** The sea chart and my seat. `.area-centre` is the element a click skips a playback pause on. */
export function tableHtml(vm) {
  const g = gameOf(vm);
  const animate = drawnBefore(vm) && g.trickNo > memory.trickNo && memory.whale;
  const last = g.tricks[g.tricks.length - 1];
  const board = boardHtml(g, {
    from: animate ? memory.whale : null,
    bump: animate && last && last.blocked ? moveDir(last) : null,
    trail: last && last.breach ? last : null, // a Whale card trick stays marked on the chart until the next trick
  });
  return `<div class="g-board area-centre">${board}${legendHtml()}</div>`
    + `<div class="g-me">${seatPanelHtml(vm, vm.me, { showBacks: vm.shown === null })}</div>`;
}

/** The hand with its title, the Move Twice switch, `#preview` and `#note` (the kit's markup contract). */
export function handBoxHtml(vm) {
  if (vm.shown === null) return '';
  const title = humanCount(vm) === 2 ? `${vm.names[vm.shown]}'s hand` : 'Your hand';
  return `<div class="g-me"><div class="handbox">
      <p class="handbox__title">${esc(title)} <span>sorted by suit</span></p>
      ${breachToggleHtml(vm)}
      <div class="hand-wrap">${handHtml(vm)}</div>
      <p class="preview" id="preview" aria-live="polite"></p>
      <p class="note" id="note" role="status">${esc(vm.ui.note || '')}</p>
    </div></div>`;
}

/** The right-hand column: status, score (a full game), the other seat, the trick and the log. */
export function sideHtml(vm) {
  return `<div class="col col--side">
        <div class="g-status">${statusHtml(vm)}</div>
        ${isMatch(vm) ? `<div class="g-score">${scoreboardHtml(vm)}</div>` : ''}
        <div class="g-opp">${seatPanelHtml(vm, 1 - vm.me, { showBacks: true })}</div>
        <div class="g-trick">${trickHtml(vm)}</div>
        <div class="g-log">${logHtml(vm)}</div>
      </div>`;
}

// ---------- the bodies of the frames the kit draws ----------

function whyLine(result) {
  return result.winnerRole === 'ahab'
    ? 'The whale ended inside harpoon range: Ahab wins.'
    : 'The whale ended out on the open sea: the Whale wins.';
}

/** "Move Twice card: played on trick 9, the whale moved 2 steps." or "... not played." */
function endCardLine(g) {
  const t = g.tricks.find((x) => x.breach);
  if (!t) return 'Move Twice card: not played this hand.';
  return `Move Twice card: played on trick ${t.n}${t.steps === 0 ? ', but the whale was at the edge and stayed put' : `, the whale moved ${stepWord(t.steps)}`}.`;
}

/**
 * The hand-end frame of a full game (the engine rests in 'between'): who won the hand, the chart, the Move Twice card
 * and the score. The kit draws the frame, the kicker, the title and the button (Next hand).
 */
export function dealEndPanel(vm) {
  const t = matchOf(vm);
  if (t.phase !== 'between') return null;
  const g = t.game;
  const r = g.result;
  const humanWon = vm.types[r.winnerSeat] === 'human';
  const title = humanCount(vm) === 1 && humanWon ? 'You win the hand!' : `${vm.names[r.winnerSeat]} wins the hand`;
  return {
    kicker: `Hand ${t.history[t.history.length - 1].gameNo} over`,
    title,
    html: `${modeHtml(vm.state.level, 'end__mode')}${roleImg(r.winnerRole, 'end__role')}<p class="end__line">${esc(vm.names[r.winnerSeat])} played ${esc(ROLE_LABEL[r.winnerRole])}. ${esc(whyLine(r))}</p>`
      + `<div class="end__board">${boardHtml(g, { mini: true })}</div>`
      + (g.whaleCard ? `<p class="end__card">${esc(endCardLine(g))}</p>` : '')
      + `<p class="end__seats">${[0, 1].map((s) => `<span>${esc(vm.names[s])} ${typeBadge(vm.types[s])} <em>${esc(ROLE_LABEL[g.roles[s]])}</em></span>`).join('')}</p>`
      + scoreboardHtml(vm),
    last: false,
    button: 'Next hand',
  };
}

/** What goes inside `.rank__total` on the game-end frame: the hands won in a full game, nothing in a single hand. */
export function rankTotalHtml(vm, entry) {
  if (!isMatch(vm)) return ''; // a single hand: the score pad says who won it, so the ranking carries no total
  return `<b>${entry.total}</b> ${entry.total === 1 ? 'hand' : 'hands'}`;
}

/**
 * The score pad of the game-end frame. A full game: the chart, the last hand, the score and every hand in turn.
 * A single hand: who won it and why, the Move Twice card and the seats' roles.
 */
export function scorePadHtml(vm) {
  const t = matchOf(vm);
  const g = t.game;
  const last = g.result;
  if (!isMatch(vm)) {
    return `${modeHtml(vm.state.level, 'end__mode')}${roleImg(last.winnerRole, 'end__role')}<p class="end__line">${esc(vm.names[last.winnerSeat])} played ${esc(ROLE_LABEL[last.winnerRole])}. ${esc(whyLine(last))}</p>`
      + `<div class="end__board">${boardHtml(g, { mini: true })}</div>`
      + (g.whaleCard ? `<p class="end__card">${esc(endCardLine(g))}</p>` : '')
      + `<p class="end__seats">${[0, 1].map((s) => `<span>${esc(vm.names[s])} ${typeBadge(vm.types[s])} <em>${esc(ROLE_LABEL[g.roles[s]])}</em></span>`).join('')}</p>`;
  }
  const rows = t.history.map((h) => {
    const wr = ROLE_LABEL[h.winnerRole];
    return `<li>Hand ${h.gameNo}: <b>${esc(vm.names[h.winnerSeat])}</b> won as ${esc(wr)} <span>(whale ${isOpenSea(h.whale, t.rules) ? 'on the open sea' : 'in harpoon range'}${h.breachTrick === undefined ? '' : `, Move Twice card ${h.breachTrick ? `on trick ${h.breachTrick}` : 'not played'}`})</span></li>`;
  }).join('');
  return `${modeHtml(vm.state.level, 'end__mode')}${roleImg(g.roles[t.winnerSeat], 'end__role')}<div class="end__board">${boardHtml(g, { mini: true })}</div>`
    + `<p class="end__line">Last hand: ${esc(whyLine(last))}</p>`
    + scoreboardHtml(vm)
    + `<ol class="end__history">${rows}</ol>`;
}

/** The game-end frame names the tiebreak here: a first-to-3 game cannot be drawn, so never. */
export const tiebreakText = () => '';
