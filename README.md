# Ahab and the Whale

A two-player trick-taking duel after *Moby-Dick*, played in the browser. About 30 minutes, ages 10 and up.

One player is Captain Ahab, the other is the White Whale. Every trick drags a whale token across a 7×7 sea chart. **The suit you lead is the wind that blows**: it decides which way the whale moves. After the last trick, if the whale is out on the open sea the Whale wins the hand. If it is still inside harpoon range, Ahab wins it. The first player to win three hands, swapping roles after each one, wins the game.

The Whale leads the first trick of every hand, and holds the **Move Twice card**: once a hand it may be played with any card, leading or following, and that trick moves the whale 2 steps instead of 1 (the card starts face down and is turned face up to show "Move Twice"). The card goes back to waiting when roles swap.

**Play it online: <https://www.wombatgamefactory.com/ahab-and-the-whale/>**

There are three ways to play:

| | Beginner | Regular | Advanced |
|---|---|---|---|
| Harpoon range (the rest of the chart is open sea) | 3×3 | 5×5 | 5×5 |
| Cards used | all 36 | 28: no 8s or 9s | 28: no 8s or 9s |
| Cards each, and tricks in a hand | 12 | 12 | 13 |
| Set aside face down, unseen | 12 | 4 | 2 |

## What is in the game

- The full game (first to win three hands, roles swapping and the Move Twice card resetting every hand; the code calls it a tournament, and each hand a game), or a single hand.
- Each seat can be a Human or an Easy, Medium or Hard bot, and plays Ahab, the Whale or a random role (the other seat takes the other). Two humans can pass and play on one device (the hands are hidden between turns). Two bots play each other, which is a good way to watch a game.
- A preview as you hover over (or tap) a card: where the whale would go. A human Whale has a switch, "Play Move Twice: this trick moves the whale 2 steps", above the hand; with it on, the preview shows the two-step move. Bot Whales use the card by a fixed rule (never before trick 7), and a breach by anyone is shown on the card, the chart (the two steps are numbered), the trick area and the trick log.
- A local stats screen with CSV and JSON export (one row for each game, with its hands), including how often, and on which trick, the Move Twice card was used. Results stay in your browser; nothing about who won is sent anywhere. The live site counts anonymous usage (games started and finished, never results) with Google Analytics, behind a cookie-consent banner; neither loads on localhost.
- The printed rule book, as a PDF, in [`rules/`](rules/ahab-and-the-whale-rule-book-v12.pdf), and a short how-to-play on the page.
- A built-in "report a problem" button (also Ctrl+Shift+B) that saves a JSON snapshot of the game as it stands, for bug reports.

## Run it locally

There is no build step and nothing to install. The game is plain JavaScript modules, HTML and CSS.

```sh
npm run dev
```

This serves the folder on <http://localhost:8080> (it uses `npx http-server`, so it needs Node.js and an internet connection the first time). Any other static file server works too: serve the repository root and open `index.html` through it. Opening the file directly from disk will not work in most browsers, because modules need a server.

Two URL options are handy while testing: `?seed=7` makes the deals repeatable, and `?botdelay=50` sets the pause (in milliseconds) before each bot move.

## Tests

The page shell, the local stats, the analytics, the bug report and the shared test suites are one shared browser game kit (the files in `src/kit/`, `tests/kit/` and `kit.css`, listed in `kit-lock.json`). They are the same in every game that uses the kit and are never edited here. The game keeps its engine, its bots, the sea chart and its screens, and one file that joins them to the kit, `src/game/port.js`.

```sh
npm test
```

Runs every Node test suite: the kit's (the port's contract, purity, a smoke run of the game through its port, the controller, the bot driver, the stats, analytics and bug report, the page's markup) and the game's own (the rules including the Move Twice card, a replay of games recorded from an independent Python implementation with the card on and off, an engine smoke run of thousands of bot games, the bots, the game flow, the stats of a whole game, the interface helpers). `npm run test:engine` runs only the engine and the bots.

```sh
npm run test:browser
```

Drives the real page in headless Chromium: the kit's checks of the page and the stats screen, then the game's own (full games against each bot, pass-and-play, a full game with role swaps, the Move Twice card with its switch, the two-step move, the card turning over and a bot Whale playing it, the whale sliding, the stats screen, the exports and several screen widths). `npm run test:ui` runs only the first of the two. This needs [Playwright](https://playwright.dev) (`npm install -g playwright`, then `npx playwright install chromium`); the tests look for it in the global npm folder, or in the folder named by the `PLAYWRIGHT_PATH` environment variable.

Three more scripts are for people preparing a release:

```sh
npm run qa           # a longer browser run from a sub-path, with screenshots in your temp folder
npm run sweep        # checks that nothing private or oversized is in the files that would be published
npm run sweep:plant  # proves the sweep catches a planted leak
```

## Simulations

The bots and the rules can be measured without a browser. `npm run sim` plays many bot-versus-bot games and writes a JSON record; `tests/sim-report.mjs` summarises it.

```sh
# 2000 games, Medium Ahab against Medium Whale, with 5% random noise so the two seats are not copies of each other
npm run sim -- --ahab=medium --whale=medium --games=2000 --seed=1 --jitter=5 --out=tests/tmp/medium-v-medium.json

# 500 first-to-three tournaments, Hard against Medium, roles swapping between games
npm run sim -- --mode=tournament --seat0=hard --seat1=medium --games=500 --seed=1 --out=tests/tmp/hard-v-medium.json

node tests/sim-report.mjs tests/tmp/medium-v-medium.json
```

The header of `tests/sim.mjs` lists every option; any rule constant can be changed with `--const.NAME=VALUE`. Output goes to `tests/tmp/`, which is not tracked.

## Project layout

```text
index.html, style.css      the page (its entry is src/kit/app.js) and the game's own styles
kit.css                    the shared page shell's styles (shared, never edited here)
src/engine/                the rules: pure functions on a plain-JSON game state (no DOM, no clock)
src/bots/                  Easy (random), Medium (greedy) and Hard (look-ahead) bots
src/game/                  what joins the game to the kit: port.js (the one file the kit reads), the engine shell
                           (a match of hands as the kit plays it), the bots as the kit sees them, the stats spec
src/ui/                    the game's own screens: the sea chart, seats, hand, trick and log, the setup fields,
                           How to play, the whale's movement (the page itself is the kit)
src/kit/                   the shared page shell, stats, analytics, bug report and bot driver (shared, never edited here)
src/game-config.js         the game's name, address and rule book file
assets/                    runtime art, and manifest.json listing every image
rules/                     the printed rule book v12 (PDF)
tests/                     the game's Node and Playwright suites, the simulator, tests/qa (the game's QA scenarios),
                           tests/game-support.mjs (what the kit's tests need to know about the game)
tests/kit/                 the shared test suites and kit-lock.json's hashes (shared, never edited here)
```

The engine never touches the page, so the same code runs in the browser, in the Node tests and in the simulator. Hard-bot moves are worked out in a Web Worker so the page stays responsive.

## Credits

Game design: Dean Morris, Wombat Game Factory. Prototype art.

## Copyright

© 2026 Dean Morris. All rights reserved. See [LICENSE](LICENSE.md).
