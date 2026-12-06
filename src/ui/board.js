// board.js - the table model the kit's page shell reads: what is on the table now, as plain data.
//
// Ahab and the Whale draws its table from the live state (components.js reads vm.state), and its movement is a CSS
// transition started after each render (effects.js), so no action needs a slow frame-by-frame replay: buildFrames
// returns one frame that holds for no time, the kit shows the live table after every action, and the board holds only what the shell itself
// reads (the phase, to draw the hand-end frame; the hands, for a replay) plus what two boards must agree on.

import { trickSentence } from './text.js';

/** The live table: { phase, hands, whale, trickNo, gameNo, toAct }. `hands` is every seat's hand (a replay shows the one on view). */
export function boardFromState(state) {
  const g = state.match.game;
  return {
    phase: state.phase,
    hands: g.hands.map((h) => [...h]),
    whale: { x: g.whale.x, y: g.whale.y },
    trickNo: g.trickNo,
    gameNo: state.match.gameNo,
    toAct: state.toAct,
  };
}

/**
 * The frames that show one action's events: one frame that holds for no time, with the table as it now stands. The kit
 * shows the live table at once and the whale slides (effects.js); a frame is still returned so that the last frame of
 * every action is the live board, which is what the kit's board walk checks. When a trick was completed the frame's log
 * line is that trick written up (text.js), which the kit's live region announces to a screen reader.
 */
export function buildFrames(board, events, ctl) {
  const frame = { board: boardFromState(ctl.state), hold: 0 };
  if (events.some((e) => e.type === 'trick-won')) {
    const g = ctl.state.match.game;
    frame.log = trickSentence(g.tricks[g.tricks.length - 1], g.roles);
  }
  return [frame];
}

/** Two boards are the same table. */
export function sameBoard(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
