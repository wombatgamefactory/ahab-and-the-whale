// random.js - Easy bot: a uniformly random legal card.
//
// Bot interface: chooseAction(view, rng) -> action. `view` is viewFor() output only;
// `rng` is the bot's own stream (rng.js). Pure: no clock, no global randomness, no I/O.
// Every bot level chooses a CARD, then asks the shared policy (engine/whale-card.js) whether to play the
// Whale card with it, exactly as the Python sim's engine applies its token policy to every bot level.

import { legalCardsFromView, actionWithPolicy, rngPick } from '../engine/index.js';

export const randomBot = {
  id: 'easy',
  label: 'Easy',
  chooseAction(view, rng) {
    // The card is uniformly random; the Whale card follows the fixed bot policy (R12.7), as in the Python sim.
    return actionWithPolicy(view, rngPick(rng, legalCardsFromView(view)));
  },
};
