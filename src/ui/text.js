// text.js - the readable sentences of the UI. Pure: data in, strings out, so Node can test it.
//
// Nothing here decides a rule. It only words what the engine already decided: a completed
// trick record ({ leader, follower, lead, follow, followed, winner, dirSuit, reversed, blocked,
// breach, breachSeat, steps, stoppedOnRim }) from game.tricks.

import { SUIT_NAMES, OPPOSITE, cardName, cardSuit } from '../engine/index.js';
import { LEVELS, LEVEL_IDS } from '../game/levels.js';

export const ROLE_LABEL = { ahab: 'Ahab', whale: 'Whale' };

// ---------- the play modes: the words. Every number comes from src/game/levels.js. ----------

/** The inner zone and everything outside it, in this game's words. */
export const ZONE_WORD = 'harpoon range';
export const OUTSIDE_WORD = 'open sea';

/** "3×3". */
export const zoneSize = (info) => `${info.zoneSide}\u00d7${info.zoneSide}`;
/** The rings of the 7×7 chart outside the zone: "the outer ring" or "the two outer rings". */
export const outsideRings = (info) => ((7 - info.zoneSide) / 2 === 2 ? 'the two outer rings' : 'the outer ring');

/** The setup page's line for each mode: who it is for and what changes. */
const MODE_LINES = {
  beginner: (m) => `Start here. All ${m.deckSize} cards and a ${zoneSize(m)} ${ZONE_WORD}: ${outsideRings(m)} of the chart are ${OUTSIDE_WORD}. ${m.tricks} tricks, with ${m.setAside} cards set aside unseen.`,
  regular: (m) => `For players who know the game. The 8s and 9s come out and ${ZONE_WORD} is ${zoneSize(m)}: only ${outsideRings(m)} is ${OUTSIDE_WORD}. ${m.tricks} tricks, with ${m.setAside} cards set aside unseen, so you can work out more of the other hand.`,
  advanced: (m) => `For players who like to read the other hand. The same chart and cards as Regular, but ${m.handSize} cards each: ${m.tricks} tricks, with only ${m.setAside} cards set aside unseen.`,
};
export const modeLine = (id) => MODE_LINES[id](LEVELS[id]);

/** "Beginner mode"; '' for a game started with no mode (the original rules). */
export const modeName = (id) => (LEVELS[id] ? `${LEVELS[id].name} mode` : '');

/** The mode whose rules these resolved engine rules are, or null (no mode, or rules not resolved). */
export function levelOfRules(rules) {
  if (!rules) return null;
  return LEVEL_IDS.find((id) => Object.entries(LEVELS[id].rules).every(([k, v]) => rules[k] === v)) || null;
}

/** The wind the whale actually travelled (or was pushed) along, or null if it was not pushed. */
export function moveDir(trick) {
  if (!trick || !trick.dirSuit) return null;
  return trick.reversed ? OPPOSITE[trick.dirSuit] : trick.dirSuit;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** "2 steps"-style count for a Move Twice trick. */
export const stepWord = (n) => (n === 1 ? '1 step' : `${n} steps`);

/**
 * How far and which way, as words: "East" for a plain step; for a Move Twice trick
 * "2 steps East", or "1 step East and stops on the open sea" when the walk ended early on the rim.
 */
export function goWords(trick, dirName) {
  if (!trick.breach) return dirName;
  const n = trick.steps;
  return `${stepWord(n)} ${dirName}${n === 1 && trick.stoppedOnRim ? ' and stops on the open sea' : ''}`;
}

/** "the whale moves East" and its variants (opposite, drift, blocked at the edge, 2 steps). */
export function moveClause(trick) {
  const dir = moveDir(trick);
  if (!dir) return 'the whale does not move';
  const name = SUIT_NAMES[dir];
  if (trick.blocked) return `the whale is pushed ${name} but is at the edge, so it stays put`;
  const go = goWords(trick, name);
  if (!trick.followed) return `the whale drifts ${go}`;
  return trick.reversed ? `the whale moves ${go}, the opposite of the led wind` : `the whale moves ${go}`;
}

const withCard = (trick, seat) => (trick.breach && trick.breachSeat === seat ? ' with the Move Twice card' : '');

/**
 * One trick as a sentence, by role:
 * "Whale led East 9, Ahab followed East 4: the leader wins, the whale moves East."
 * A Move Twice trick says so: "... the leader wins. Move Twice! The whale moves 2 steps East."
 * @param {object} trick  a completed trick record
 * @param {string[]} roles  roles by seat
 */
export function trickSentence(trick, roles) {
  const L = ROLE_LABEL[roles[trick.leader]];
  const F = ROLE_LABEL[roles[trick.follower]];
  const move = moveClause(trick);
  const tail = (who) => (trick.breach ? `${who}. Move Twice! ${cap(move)}.` : `${who}, ${move}.`);
  const led = `${L} led ${cardName(trick.lead)}${withCard(trick, trick.leader)}`;
  if (trick.followed) {
    const who = trick.winner === trick.leader ? 'the leader wins' : 'the follower wins';
    return `${led}, ${F} followed ${cardName(trick.follow)}${withCard(trick, trick.follower)}: ${tail(who)}`;
  }
  const wind = SUIT_NAMES[cardSuit(trick.lead)];
  return `${led}, ${F} had no ${wind} and played ${cardName(trick.follow)}${withCard(trick, trick.follower)}: ${tail(`${L} wins`)}`;
}

/** A short form for the trick area: "Leader wins - the whale moves East". */
export function trickHeadline(trick) {
  const dir = moveDir(trick);
  const who = trick.followed ? (trick.winner === trick.leader ? 'Leader wins' : 'Follower wins') : 'Drift: leader wins';
  if (!dir) return who;
  const name = SUIT_NAMES[dir];
  if (trick.breach) {
    if (trick.blocked) return `${who}. Move Twice! The whale is pushed ${name} but stays (edge)`;
    return `${who}. Move Twice! The whale ${trick.followed ? 'moves' : 'drifts'} ${goWords(trick, name)}`;
  }
  if (trick.blocked) return `${who}, whale pushed ${name} but stays (edge)`;
  return `${who}, the whale ${trick.followed ? 'moves' : 'drifts'} ${name}`;
}

/**
 * The phrase for "if you play this card" when following; `t` is the trick the engine would record.
 * With the Move Twice card (t.breach) it says so and gives the steps.
 */
export function followPreviewText(t, followCard) {
  const name = cardName(followCard);
  const dir = moveDir(t);
  const dirName = dir ? SUIT_NAMES[dir] : '';
  const go = goWords(t, dirName);
  const card = t.breach ? `${name}${t.breachSeat === t.follower ? ' with the Move Twice card' : ' (the Move Twice card is in play)'}` : name;
  if (!t.followed) {
    if (t.blocked) return `${card}: you cannot follow, so the leader wins. Your wind would push the whale ${dirName}, but it is at the edge and stays put.`;
    return `${card}: you cannot follow, so the leader wins and the whale drifts ${go}, the wind of your card.`;
  }
  if (t.blocked) return `${card}: ${t.winner === t.leader ? 'the leader wins' : 'you win'}. The whale would be pushed ${dirName} but is at the edge, so it stays put.`;
  if (t.winner === t.leader) return `${card}: the leader wins, so the whale moves ${go}.`;
  return `${card}: you win, so the whale moves ${go}, the opposite of the led wind.`;
}

/** The phrase for "if you lead this card"; `win`/`lose` are the engine's outcome cells for the whale. */
export function leadPreviewText(card, whale, winCell, loseCell) {
  const suit = cardSuit(card);
  const fwd = SUIT_NAMES[suit];
  const back = SUIT_NAMES[OPPOSITE[suit]];
  const same = (a, b) => a.x === b.x && a.y === b.y;
  const winTxt = same(winCell, whale) ? `${fwd} (stays: edge)` : fwd;
  const loseTxt = same(loseCell, whale) ? `${back} (stays: edge)` : back;
  return `Lead ${cardName(card)}: if ${fwd} is followed, the higher card wins. You win: the whale goes ${winTxt}. They win: ${loseTxt}. If they hold no ${fwd}, their discard steers instead.`;
}

/** One walk of a Move Twice lead preview, as words ("2 steps North", "stays: edge"). `w` is walkWhale's result. */
function walkWords(w) {
  const name = SUIT_NAMES[w.dir];
  if (!w.path.length) return `${name} (stays: edge)`;
  if (w.path.length === 1 && w.stoppedOnRim) return `1 step ${name}, stopping on the open sea`;
  return `${stepWord(w.path.length)} ${name}`;
}

/** "If you lead this card with the Move Twice card"; `winWalk` / `loseWalk` are the engine's 2-step walks (walkWhale). */
export function leadBreachPreviewText(card, winWalk, loseWalk) {
  const fwd = SUIT_NAMES[cardSuit(card)];
  return `Lead ${cardName(card)} with the Move Twice card: if ${fwd} is followed, the higher card wins. You win: the whale goes ${walkWords(winWalk)}. They win: ${walkWords(loseWalk)}. If they hold no ${fwd}, their discard steers instead, also with the Move Twice card.`;
}

// ---------- the Move Twice card itself (code name: the Whale card, breach) ----------

export const WHALE_CARD_RULE = 'Once a hand, the Whale may play the Move Twice card together with any card, leading or following. That trick moves the whale 2 steps instead of 1.';

/** Caption and small print for the Move Twice card as it stands: side 'waiting' | 'breach'; `trick` = the trick it was played on (or null). */
export function whaleCardCaption(side, trick) {
  if (side === 'breach') {
    const moved = trick ? (trick.steps === 0 ? 'the whale was at the edge and stayed put' : `the whale moved ${stepWord(trick.steps)}`) : 'the whale moved 2 steps';
    return { title: 'Move Twice!', sub: trick ? `Played on trick ${trick.n}: ${moved}.` : 'Played this hand.' };
  }
  return { title: 'Move Twice waits', sub: 'Face down. Play it with a card, once a hand, and turn it face up: that trick moves the whale 2 steps.' };
}
