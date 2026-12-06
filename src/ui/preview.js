// preview.js - "where would the whale go if I played this card?" Pure, runs in Node.
//
// The kit calls previewCard(simState, card, action) on a throwaway copy of the live state, with the action a click on
// the card would send (engine.cardAction: the card, and the Whale card with it when the Move Twice switch is on).
//
// Never re-derives a rule. As the FOLLOWER the answer is certain, so the engine plays the
// card on a clone of the game and the resulting trick record is read back. As the LEADER the
// answer depends on the opponent's reply, so the engine's own geometry (outcomeCells) gives
// the two followed-suit outcomes (leader wins / follower wins) and the text says that a drift
// reply is decided by the opponent's discard.

import { applyAction, outcomeCells, walkWhale, cardSuit, OPPOSITE, BREACH_MULTIPLIER } from '../engine/index.js';
import { moveDir, followPreviewText, leadPreviewText, leadBreachPreviewText } from './text.js';

/**
 * @param {object} simState  a copy of the live state (the kit's shell: the engine's tournament is simState.match); the viewer must be the seat to act
 * @param {string} card  a card id the seat holds
 * @param {{ type: 'play', card: string, breach?: boolean }} [action]  breach: the Whale card would be played with the card
 * @returns {null | { kind: 'follow'|'lead', text: string, ghosts: {cell, dir, tone, stays, mid?}[] }}
 *   ghosts: tone 'sure' (certain), 'win' / 'lose' (leader's two possible outcomes);
 *   stays: the step is blocked at the edge, so the ghost sits on the whale's own cell;
 *   mid: a cell the whale passes through on the way (a Whale card walk), drawn smaller.
 */
export function previewCard(simState, card, action) {
  const game = simState && simState.match && simState.match.game;
  const breach = !!(action && action.breach === true);
  if (!game || game.phase === 'over' || simState.phase !== 'playing') return null;
  if (game.phase === 'follow') {
    const copy = JSON.parse(JSON.stringify(game)); // the kit's copy stays untouched, so one copy may be asked about every card
    try {
      applyAction(copy, breach ? { type: 'play', card, breach: true } : { type: 'play', card }, {});
    } catch {
      return null; // an illegal card has no preview
    }
    const t = copy.tricks[copy.tricks.length - 1];
    const dir = moveDir(t);
    const mids = (t.path || []).slice(0, -1).map((cell) => ({ cell, dir, tone: 'sure', stays: false, mid: true }));
    return {
      kind: 'follow',
      text: followPreviewText(t, card),
      ghosts: dir ? [{ cell: t.to, dir, tone: 'sure', stays: t.blocked }, ...mids] : [], // the real destination first
    };
  }
  const suit = cardSuit(card);
  if (breach) {
    // The Whale card on a lead: two-step walks for each followed-suit outcome (engine geometry).
    const win = walkWhale(game.whale, suit, false, BREACH_MULTIPLIER, game.rules);
    const lose = walkWhale(game.whale, suit, true, BREACH_MULTIPLIER, game.rules);
    const ghostsOf = (w, tone) => (w.path.length
      ? w.path.map((cell, i) => ({ cell, dir: w.dir, tone, stays: false, mid: i < w.path.length - 1 }))
      : [{ cell: game.whale, dir: w.dir, tone, stays: true }]);
    return {
      kind: 'lead',
      text: leadBreachPreviewText(card, win, lose),
      ghosts: [...ghostsOf(win, 'win'), ...ghostsOf(lose, 'lose')],
    };
  }
  const cells = outcomeCells(game.whale, suit, game.rules);
  const same = (a) => a.x === game.whale.x && a.y === game.whale.y;
  return {
    kind: 'lead',
    text: leadPreviewText(card, game.whale, cells.leaderWins, cells.followerWins),
    ghosts: [
      { cell: cells.leaderWins, dir: suit, tone: 'win', stays: same(cells.leaderWins) },
      { cell: cells.followerWins, dir: OPPOSITE[suit], tone: 'lose', stays: same(cells.followerWins) },
    ],
  };
}
