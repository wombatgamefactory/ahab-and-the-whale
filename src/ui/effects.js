// effects.js - the two things on the Ahab and the Whale screen that move: the whale token slides to its new cell, and
// the Move Twice card turns over. The kit redraws the whole screen on every render, so each effect is done in two steps:
//
//   1. the markup (components.js tableHtml / whaleCardHtml) draws the token on the cell it was last drawn on and the card
//      on the side it was last drawn on, read from `memory` below;
//   2. onFrame, which the kit calls after every render, moves the token to where the engine says it is (a CSS
//      transition) and turns the card, then writes down what is drawn now.
//
// A Move Twice trick walks the token one step at a time so both steps can be seen. No DOM at load: everything touches
// the page only inside a function.

import { ghostsHtml } from './components.js';

/** What the screen last drew: the session's state, the hand, the trick count, the whale's cell and the Move Twice card's side. */
export const memory = { state: null, gameNo: -1, trickNo: -1, whale: null, card: null };

const cellMove = (c) => `translate(${c.x * 100}%,${c.y * 100}%)`;

/** Forgets what was drawn (a new session starts with nothing to animate from). */
export function resetMemory() {
  Object.assign(memory, { state: null, gameNo: -1, trickNo: -1, whale: null, card: null });
}

/**
 * Moves the token from where it was last drawn to where the engine says it is (CSS transition),
 * and turns the Whale card over if it was played since the last screen.
 */
export function syncWhale(root, vm) {
  const g = vm.state.match.game;
  const tok = root.querySelector('.board:not(.board--mini) .whale');
  if (tok) {
    const { x, y } = g.whale;
    if (tok.dataset.fx !== String(x) || tok.dataset.fy !== String(y)) {
      const last = g.tricks[g.tricks.length - 1];
      const walk = last && last.breach && Array.isArray(last.path) && last.path.length > 1
        && tok.dataset.fx === String(last.from.x) && tok.dataset.fy === String(last.from.y);
      void tok.offsetWidth; // commit the starting position so the change animates
      if (walk) {
        tok.style.transitionDuration = '0.32s';
        tok.style.transform = cellMove(last.path[0]);
        setTimeout(() => { if (tok.isConnected) tok.style.transform = cellMove(last.path[last.path.length - 1]); }, 340);
      } else {
        tok.style.transform = cellMove({ x, y });
      }
    }
  }
  const wc = root.querySelector('.wcard');
  if (wc && wc.dataset.side !== wc.dataset.to) {
    void wc.offsetWidth; // the card is drawn on its old side first, then turned
    wc.dataset.side = wc.dataset.to;
  }
  Object.assign(memory, { state: vm.state, gameNo: vm.state.match.gameNo, trickNo: g.trickNo, whale: { x: g.whale.x, y: g.whale.y }, card: g.whaleCard || null });
}

/** ui.onFrame: after every render of the game screen. */
export function onFrame(root, vm) {
  syncWhale(root, vm);
}

/** ui.onPreview: the ghost markers for the card on show (where the whale would go), or none. */
export function onPreview(hint, root) {
  const layer = root.querySelector('.board:not(.board--mini) .ghosts');
  if (!layer) return;
  layer.innerHTML = hint ? ghostsHtml(hint.ghosts, 0) : '';
}
