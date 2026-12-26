// assets.js - the game's art ids and typed image helpers.
//
// Every image in the UI is asked for by manifest id (assets/manifest.json): `img('board-7x7')`.
// Missing art never leaves a broken image: an unknown id, a failed manifest load or a 404 on
// the file all end in a small text chip carrying the id's label. The page is built to look
// finished with the chips, and to improve by itself when the art is there.
// Keep BUILT_IN in step with assets/manifest.json (tests/kit/ui-node.mjs checks it).

// The generic half (the manifest loader, img, chip, the image fallback) is the kit's: src/kit/assets.js.
export { esc, loadManifest, useManifest, assetUrl, builtInIds, chip, img, installImageFallback, resetAssets } from '../kit/assets.js';

// Built-in id -> file table, used until (and if) assets/manifest.json loads. It mirrors the
// manifest, so the page works even if the manifest fetch fails (offline, file://, 404).
const BUILT_IN = {
  'hero-wide': 'hero/hero-wide.jpg',
  'hero-square': 'hero/hero-square.jpg',
  'board-7x7': 'board/board-7x7.jpg',
  'board-3x3': 'board/board-3x3.jpg',
  'card-back': 'cards/card-back.jpg',
  'whale-card-wait': 'cards/whale-card-wait.webp',
  'whale-card-breach': 'cards/whale-card-breach.webp',
  'suit-north-face': 'cards/face-north.webp',
  'suit-east-face': 'cards/face-east.webp',
  'suit-south-face': 'cards/face-south.webp',
  'suit-west-face': 'cards/face-west.webp',
  'glyph-north': 'glyphs/glyph-north.png',
  'glyph-east': 'glyphs/glyph-east.png',
  'glyph-south': 'glyphs/glyph-south.png',
  'glyph-west': 'glyphs/glyph-west.png',
  'arrow-north': 'arrows/arrow-north.png',
  'arrow-east': 'arrows/arrow-east.png',
  'arrow-south': 'arrows/arrow-south.png',
  'arrow-west': 'arrows/arrow-west.png',
  'whale-token': 'tokens/whale-token.png',
  'role-whale': 'roles/role-whale.png',
  'role-ahab': 'roles/role-ahab.png',
  'favicon-64': 'favicon/favicon-64.png',
  'favicon-32': 'favicon/favicon-32.png',
};


/** A copy of the id table, for the port's art.builtIn(). */
export const builtInTable = () => ({ ...BUILT_IN });

/** The sea chart's side for these rules: the Beginner side shades a 3×3 harpoon range, the other 5×5. */
export const boardArtId = (rules) => (rules.HARPOON_RADIUS === 1 ? 'board-3x3' : 'board-7x7');

/** The art id for a wind's glyph / arrow / card face. */
export const GLYPH_ID = { N: 'glyph-north', E: 'glyph-east', S: 'glyph-south', W: 'glyph-west' };
export const ARROW_ID = { N: 'arrow-north', E: 'arrow-east', S: 'arrow-south', W: 'arrow-west' };
export const FACE_ID = { N: 'suit-north-face', E: 'suit-east-face', S: 'suit-south-face', W: 'suit-west-face' };
