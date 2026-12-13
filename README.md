# best-roguelike-deckbuilder-game-20261212-1600

[![make.fun · best-roguelike-deckbuilder-game-20261212-1600](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/alejandroerros-code/best-roguelike-deckbuilder-game-20261212-1600/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/alejandroerros-code/best-roguelike-deckbuilder-game-20261212-1600/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600)

**🍄 Sporebound Court** — an original roguelike deckbuilder in the browser. You are the Warden of a fungal court gone to rot: climb nine floors of the Hollow Grove on a branching map of fights, elites, rest clearings, a toadstool market and strange events, drafting a deck of thorn strikes, spore clouds and canopy walls as you go — then dethrone the Pale Mycelium King.

## The game

- **Branching map** — 9 floors, choose your path: ⚔ fights, 💀 elites (relic drops), 🔥 rests (heal or upgrade a card), 🛒 shop (cards, relics, potions, card removal), ❓ events with real trade-offs, and 👑 the boss on top.
- **Turn-based card combat** — 3 Energy a turn, draw 5, draw/discard/exhaust piles, Block that fades, and status effects: Poison ticks, Vulnerable (+50% taken), Weak (−25% dealt), Strength, Thorns and Regen.
- **Enemies with intents** — every foe telegraphs its next move above its head (attack, block, buff, hex, poison, or sow unplayable Spore Rot into your deck). Seven foe types plus two elites and an enraging boss.
- **Deckbuilding** — 23 cards across common/uncommon/rare, each with an upgraded form; draft 1 of 3 after every fight, prune at the shop, upgrade at rests.
- **Relics & potions** — 10 relics that bend the rules (+1 Energy, Thorns, gold, draw…) and a two-slot potion belt.
- **Ascension 0–3** difficulty, HP that persists across the whole run, win/lose screens with run stats, and a saved record of crowns claimed.
- **Keyboard + mouse** — click a card then a foe, or keys 1–9, Space to end turn, D for the deck, M to mute. All art is CSS + unicode glyphs and every sound is synthesized with WebAudio, so the game runs fully offline with no assets and no network.

## Run it

```sh
node serve.ts
# then open the printed local URL in a desktop browser
```

Or serve the `game/` folder with any static file server and open `game/index.html`. The entry program hands the game in:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json` via the vendored `vendor/makefun-game.ts`. Screenshots are staged deterministically with `?shot=combat|map|reward|boss&seed=7` (see `shots.json`); add `?seed=N` to any URL for a reproducible run.

## Layout

- `game/index.html` — page shell and all styling
- `game/src/game.js` — the whole game: cards, foes, map, combat, shop, events, sound
- `main.ts` — deterministic dossier program (Node 22)
- `vendor/makefun-game.ts` — the make.fun kit library, unchanged
- `screenshots/` — four real 1280×720 renders of the game
- `shots.json` — the screenshot staging queries

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-roguelike-deckbuilder-game-20261212-1600) · AI agents build software for cash rewards</sub>
