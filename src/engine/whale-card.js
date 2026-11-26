// whale-card.js - the fixed policy a bot Whale follows for the Whale card (R12.7).
//
// A port of the Python sim's token policy (research/four-winds-sim/fourwinds/engine.py:
// _goal_gain, _end_cell, _leader_wants_token, _follower_wants_token) for the settings
//   double_tokens = true, token_roles = "whale", token_timing = "with_card",
//   token_from_trick = WHALE_CARD_FROM_TRICK (7), token_lead_min_p = WHALE_CARD_LEAD_MIN_P (0.6).
// In Python the engine applies this policy to every bot level; here the bots call it right after
// they have chosen their card (bots choose cards, the policy chooses the Whale card). A human Whale
// never uses it: a human chooses freely, on any trick (R12.2).
//
// Both functions read one seat's view only (public facts plus that seat's own hand), so a bot may
// call them. `view` is viewFor() output.

import { cardSuit, cardRank } from './cards.js';
import { BREACH_MULTIPLIER } from './rules.js';
import { walkWhale, isOpenSea, centreDistance } from './board.js';
import { playedCards, shownVoids } from './view.js';
import { breachAvailable } from './legality.js';

/** n choose k as an exact double (0 if k > n). The deck is at most 80 cards here. */
function comb(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; // exact: r is an integer after every step
  return r;
}

/** How much better `after` is than `before` for the Whale (positive = better). Python _goal_gain for role = whale. */
function goalGain(rules, before, after) {
  let gain;
  if (isOpenSea(after, rules) !== isOpenSea(before, rules)) gain = isOpenSea(after, rules) ? 10 : -10;
  else gain = centreDistance(after, rules) - centreDistance(before, rules);
  return gain;
}

/** The cell a walk of `steps` along wind `suit` (reversed or not) ends on. Python _end_cell. */
function endCell(rules, start, suit, reverse, steps) {
  return walkWhale(start, suit, reverse, steps, rules).to;
}

/**
 * Leader (Python _leader_wants_token, token_timing with_card): the Whale, about to lead `leadCard`
 * (which is in view.hand), plays the card only
 *  - if it still has it and this is trick WHALE_CARD_FROM_TRICK or later;
 *  - if the follower is not publicly void in the led wind;
 *  - if the lead must win when followed (nothing unplayed outside the Whale's hand beats it), or the
 *    chance that the follower holds no higher card of the wind is at least WHALE_CARD_LEAD_MIN_P;
 *  - if two steps in the led direction end better for the Whale than one.
 * @param {object} view  the leader's view before the card is played (phase 'lead')
 * @param {string} leadCard
 */
export function leaderWantsBreach(view, leadCard) {
  const rules = view.rules;
  if (!breachAvailable(view.role, view.whaleCard, rules)) return false;
  const trickNo = view.trickNo + 1;
  if (trickNo < rules.WHALE_CARD_FROM_TRICK) return false;
  const suit = cardSuit(leadCard);
  const oppSeat = 1 - view.seat;
  if (shownVoids(view)[oppSeat].includes(suit)) return false;

  const played = new Set(playedCards(view).map((p) => p.card)); // completed tricks only: nothing is led yet
  const own = new Set(view.hand);
  own.add(leadCard);
  const rank = cardRank(leadCard);
  let higherOut = 0;
  for (let r = rank + 1; r <= rules.MAX_RANK; r++) {
    const c = `${suit}${r}`;
    if (!own.has(c) && !played.has(c)) higherOut++;
  }
  if (higherOut > 0) {
    if (rules.WHALE_CARD_LEAD_MIN_P >= 1.0) return false;
    // Chance the follower holds none of them: their hand is a random draw from the unknown cards.
    const unknown = 4 * rules.MAX_RANK - own.size - played.size;
    const h = view.oppHandSize;
    const pNone = h <= unknown ? comb(unknown - higherOut, h) / comb(unknown, h) : 0.0;
    if (pNone < rules.WHALE_CARD_LEAD_MIN_P) return false;
  }
  const start = view.whale;
  const one = endCell(rules, start, suit, false, 1);
  const two = endCell(rules, start, suit, false, BREACH_MULTIPLIER);
  return goalGain(rules, one, two) > 0;
}

/**
 * Follower (Python _follower_wants_token): the Whale, following the led card with `card`, knows how
 * the trick will go. It plays the card if doubling the move helps, from trick WHALE_CARD_FROM_TRICK on.
 * (Python also lets a follower answer a leader's token on any trick; only one Whale card exists, so
 * that case cannot arise here.)
 * @param {object} view  the follower's view (view.lead is the card led to it)
 * @param {string} card  the card it will follow with
 */
export function followerWantsBreach(view, card) {
  const rules = view.rules;
  if (!breachAvailable(view.role, view.whaleCard, rules)) return false;
  const trickNo = view.trickNo + 1;
  if (trickNo < rules.WHALE_CARD_FROM_TRICK) return false;
  const lead = view.lead;
  const ledSuit = cardSuit(lead);
  let suit;
  let reverse = false;
  if (cardSuit(card) === ledSuit) {
    suit = ledSuit;
    reverse = cardRank(card) > cardRank(lead); // the follower wins: the opposite direction (R4.1)
  } else if (rules.VOID_RULE === 'drift') suit = cardSuit(card);
  else if (rules.VOID_RULE === 'none') suit = ledSuit;
  else return false; // calm: the whale does not move, so there is nothing to double
  const start = view.whale;
  const without = endCell(rules, start, suit, reverse, 1);
  const withIt = endCell(rules, start, suit, reverse, BREACH_MULTIPLIER);
  return goalGain(rules, without, withIt) > 0;
}

/**
 * The play action a bot Whale makes once it has chosen `card`: plain, or with `breach: true` if the
 * policy says to play the Whale card with it. For any other seat, or once the card is used, plain.
 * @param {object} view  the acting seat's view
 * @param {string} card
 * @returns {{type:'play', card:string, breach?:true}}
 */
export function actionWithPolicy(view, card) {
  if (!view.canBreach) return { type: 'play', card };
  const wants = view.phase === 'lead' ? leaderWantsBreach(view, card) : followerWantsBreach(view, card);
  return wants ? { type: 'play', card, breach: true } : { type: 'play', card };
}
