// board.js - sea chart geometry and the whale's one-step move.
//
// A cell is { x, y }, each 0..GRID_SIZE-1; x grows East, y grows South (R1.4).
// Every function takes the resolved `rules` object (state.rules or view.rules).

import { VECTORS, OPPOSITE } from './rules.js';

export function centre(rules) {
  return Math.floor(rules.GRID_SIZE / 2);
}

export function startCell(rules) {
  const c = centre(rules);
  return { x: c, y: c }; // R1.7
}

/** Chebyshev distance from the centre (R1.8). */
export function centreDistance(cell, rules) {
  const c = centre(rules);
  return Math.max(Math.abs(cell.x - c), Math.abs(cell.y - c));
}

/** Open sea = the outer ring (R1.6), or with OPEN_SEA 'outside_range' every cell outside harpoon range (R13.1). */
export function isOpenSea(cell, rules) {
  if (rules.OPEN_SEA === 'outside_range') return !inHarpoonRange(cell, rules);
  const last = rules.GRID_SIZE - 1;
  return cell.x === 0 || cell.y === 0 || cell.x === last || cell.y === last;
}

/** Harpoon range = within HARPOON_RADIUS of the centre (R1.6). */
export function inHarpoonRange(cell, rules) {
  return centreDistance(cell, rules) <= rules.HARPOON_RADIUS;
}

export function isOffChart(cell, rules) {
  const last = rules.GRID_SIZE - 1;
  return cell.x < 0 || cell.y < 0 || cell.x > last || cell.y > last;
}

/**
 * One whale step from `cell` in the direction of wind `suit`, reversed if `reverse`
 * (R4.1). A step off the chart is blocked: the whale stays (R4.3).
 * @returns {{ to: {x:number,y:number}, blocked: boolean, dir: string }}
 */
export function stepWhale(cell, suit, reverse, rules) {
  const dir = reverse ? OPPOSITE[suit] : suit;
  const [dx, dy] = VECTORS[dir];
  const next = { x: cell.x + dx, y: cell.y + dy };
  if (isOffChart(next, rules)) return { to: { x: cell.x, y: cell.y }, blocked: true, dir };
  return { to: next, blocked: false, dir };
}

/**
 * Walks the whale up to `steps` single steps from `cell` along wind `suit` (reversed if `reverse`),
 * exactly as the Python sim's move_whale does (R12.4):
 *  - one step at a time;
 *  - a step that would leave the chart is blocked: the walk ends there (earlier steps stand);
 *  - a step that lands on open sea ends the walk there (the whale never carries on past the rim).
 * With steps = 1 it equals stepWhale. `path` lists the cells landed on in order (empty if the
 * first step was blocked); `to` is the last of them, or `cell` if none.
 * @returns {{ to: {x:number,y:number}, path: {x:number,y:number}[], blocked: boolean, stoppedOnRim: boolean, dir: string }}
 */
export function walkWhale(cell, suit, reverse, steps, rules) {
  const dir = reverse ? OPPOSITE[suit] : suit;
  const [dx, dy] = VECTORS[dir];
  let x = cell.x;
  let y = cell.y;
  const path = [];
  let blocked = false;
  let stoppedOnRim = false;
  for (let i = 0; i < steps; i++) {
    const next = { x: x + dx, y: y + dy };
    if (isOffChart(next, rules)) { blocked = true; break; }
    x = next.x;
    y = next.y;
    path.push({ x, y });
    if (isOpenSea(next, rules)) { stoppedOnRim = true; break; }
  }
  return { to: { x, y }, path, blocked, stoppedOnRim, dir };
}

/**
 * Where a followed-suit trick on `ledSuit` would put the whale:
 * { leaderWins, followerWins } (the led direction, then its opposite). `steps` is 1, or 2 for a
 * trick played with the Whale card (a walk, see walkWhale).
 */
export function outcomeCells(cell, ledSuit, rules, steps = 1) {
  return {
    leaderWins: walkWhale(cell, ledSuit, false, steps, rules).to,
    followerWins: walkWhale(cell, ledSuit, true, steps, rules).to,
  };
}
