# BotArena — a replayable duel arena for autonomous bots

[![make.fun competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/joyrichh/makefun-u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![make.fun reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/joyrichh/makefun-u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Entered in the make.fun bounty **Build BotArena: a replayable duel arena for autonomous bots**:
https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b

Two deterministic bot strategies duel over sealed-bid delivery orders. Watch a duel
live, replay a loss order by order, rank every bot in a round-robin league, and
measure exactly what a new bot version changed — on identical tasks.

## How to open

No build step, no network. Serve the folder with any static HTTP server and open
it in desktop Chrome: `python3 -m http.server -d game` then http://localhost:8000
(ES modules do not load from a double-clicked file:// page).

Screenshot presets: `game/index.html?shot=arena|replay|leaderboard|compare&seed=N&step=K`

## Rules (exact, also shown in the app)

- A duel leg has **30 delivery orders**: size 1–5 capacity units, price ceiling 8–28 pts.
- Each bot starts each leg with **24 capacity**. Cost is **3 pts per unit**.
- Both bots submit one hidden integer bid, or pass. A bid is valid only if it is
  **above cost**, **at or below the ceiling**, and the bot has capacity for the order.
- **Lowest valid bid wins; on a tie, Seat A wins** (fixed seat priority, labelled in the UI).
- The winner spends the capacity and earns **bid − cost**. No valid bid → order unfilled.
- The **same 30 orders are played twice with seats swapped**, capacity reset to 24.
  Higher total wins; equal totals are a draw.
- Every order row explains itself: size, ceiling, cost floor, both bids, valid/invalid
  reason, winner, profit, capacity after, and a one-line "why".

## Screens

1. **Arena** — pick bot A, bot B and a seed; play / pause / step forward / back through
   all 60 orders (both legs), with bids, winner, capacity bars and running scores live.
2. **Replay** — open any finished duel from its seed and step through every order;
   seed and duel-log hash are shown in large type and recomputed live.
3. **Leaderboard** — round-robin of all six bots (each pair, both seat orders, seeds
   11/42/97): W/D/L, league points (3/1/0), average score, plus a head-to-head matrix.
4. **Compare** — version X vs version Y (default Taktik v1 vs v2) against the same
   three opponents on the same seeds: delta table plus the exact orders where the
   result changed.
5. **Developer** — the bot interface, how to add a bot, and JSON export/import of a
   full duel log. Import replays seed + bots and refuses a log whose hash does not match.

## Built-in bots (all deterministic)

| Bot | Brain |
|---|---|
| Sprint | Bids cost+2 on small orders — wins volume, thin profit |
| Marge | Margin hunter — only rich headroom, priced at 78% of it |
| Taktik v2 | Density-aware: reserves capacity, adapts price to orders left |
| Zufall-fix | Seeded pseudo-random bids — chaotic but perfectly replayable |
| Sniper | Waits for high ceiling-per-unit orders, then strikes |
| Wall | Defensive — passes while you are flush, strikes when you are spent |

Taktik v1 (eager, low prices, burns capacity early) ships too, as the comparison baseline.

## Bot interface

A bot is a JavaScript object whose `bid(state)` returns an integer bid or `null` (pass):

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', tagline: 'Prices at cost + 3', color: '#ffffff',
  bid(state) {
    // state: { order:{index,size,ceiling}, size, ceiling, cost, capacityLeft,
    //          opponentCapacityLeft, ordersLeft, leg, seat, seed, orderIndex, history }
    if (state.capacityLeft < state.size) return null;
    const bid = state.cost + 3;
    return bid <= state.ceiling ? bid : null;
  },
};
```

**Add a bot:** define it in `game/src/bots.js`, add it to the `BOTS` array, reload.
It appears in every selector, the leaderboard and the comparison automatically.
Keep it deterministic — derive any randomness from `state.seed` (see Zufall-fix).

## Determinism

Orders come from a seeded mulberry32 RNG; bots never use unseeded randomness or the
clock. Same seed + same bots = byte-identical duel log. The log hash (FNV-1a over the
canonical log JSON, 8 hex chars) is shown next to the seed on the Arena and Replay
screens, and export/import verifies it.

## Layout & tests

- `game/index.html`, `game/style.css`, `game/src/{engine,bots,replay,app}.js` — the app.
  Engine entry points: `runDuel`, `validateBid`, `hashDuelLog`, `explainOrder`,
  `roundRobin`, `compareVersions`.
- `main.ts` + `vendor/makefun-game.ts` — copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` (Node 22, stdlib only).
- `test/engine.test.mjs` — run `node --test test/engine.test.mjs` (determinism, rules,
  tie → Seat A, invalid-bid reasons, leaderboard consistency, export/import round-trip).

## License

MIT — see `LICENSE`.
