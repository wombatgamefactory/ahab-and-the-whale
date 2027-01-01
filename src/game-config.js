// game-config.js - the one place the game's name, slug and public address live in code.
// Tests read these constants instead of hard-coding the name.

/** Display name. */
export const GAME_NAME = 'Ahab and the Whale';
/** kebab-case: the repo-style name and the analytics game_name. (Storage keys are literals in src/game/port.js.) */
export const GAME_SLUG = 'ahab-and-the-whale';
/** One short strap line for the landing page hero. */
export const GAME_TAGLINE = 'The suit you lead is the wind that blows.';
/** Where the finished game is published (trailing slash). */
export const PUBLISH_URL = 'https://www.wombatgamefactory.com/ahab-and-the-whale/';
/** The rule book the landing page and the How to play dialog link to (a file under rules/). The one place that names it. */
export const RULEBOOK_URL = 'rules/ahab-and-the-whale-rule-book-v13.pdf';
/** Footer line under the setup form. */
export const FOOTER_VERSION = `© 2026 Dean Morris. All rights reserved. · Rule book ${(/-(v\d+)\.pdf$/.exec(RULEBOOK_URL) || [])[1] || ''} · Prototype art`;

/** The public contact address for bug reports (never a personal address). */
export const CONTACT_EMAIL = 'info@wombatgamefactory.com';

// Two seats, always (the engine is a two-player duel).
export const PLAYER_COUNTS = [2];
export const MAX_SEATS = 2;

/** Prefix for the setup page's at-a-glance strip. */
export const AT_A_GLANCE = { players: '2', minutes: '30', age: '10+' };
