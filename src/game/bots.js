// bots.js - the bot registry as the kit reads it: src/bots/ untouched, wrapped for two things the kit asks of a bot.
//
//   * At a hand's end (the resting phase 'between') a bot's one answer is { type: 'continue' }. Everywhere else the
//     wrapper calls the real bot with the same view and rng, so every decision is the real bot's.
//   * The Hard bot carries `fallback: 'medium'`: when the Worker is blocked the page answers with Medium instead of
//     running a second Hard search on the main thread.
//
// No DOM: the bot Worker imports this file through the port.

import { getBot as realBot, botLevels as realLevels } from '../bots/index.js';
import { CONTINUE } from './engine.js';

const atHandEnd = (view) => !!view && (view.phase === 'between' || (!!view.series && view.series.phase === 'between'));

const wrapped = new Map();

export function getBot(level) {
  const bot = realBot(level); // throws for an unknown level
  if (!wrapped.has(level)) {
    const out = {
      ...bot,
      chooseAction: (view, rng, ctx) => (atHandEnd(view) ? { ...CONTINUE } : bot.chooseAction(view, rng, ctx)),
    };
    if (level === 'hard') out.fallback = 'medium';
    wrapped.set(level, out);
  }
  return wrapped.get(level);
}

export function botLevels() {
  return realLevels().map((l) => ({ ...l, offered: true }));
}
