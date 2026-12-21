# Flood Rescue — AI-Powered Emergency Response Game

2D top-down pixel-art rescue simulation built with **Phaser 3 + Vite**.

This repository currently implements **Developer 1's complete game engine, UI, and integration layer**. Developer 2's AI and flood simulation modules are wired in via clean contract stubs returning `null` / `[]` so the game is immediately playable and ready for plug-and-play integration.

## Live Demo

🌐 **https://floodrescure.netlify.app/**

Hosted on Netlify — built automatically from the `main` branch of `nguembu/flood-rescure`.
## Getting Started

```bash
npm install
npm run dev
```

To create a production build:

```bash
npm run build
```

## Project Structure

```
src/
├── game/                # Developer 1
│   ├── GameScene.js     # Phaser scene, 12x12 pixel-art map, input, overlays, Dev 2 hooks
│   ├── Boat.js          # Pixel-art rescue boat, smooth movement, passenger badge
│   ├── Survivor.js      # Pixel-art survivor groups, urgency pulse, risk indicator
│   └── GameSystems.js   # Rescue rules, dock drop-off, scoring, timer, state appliers
│
├── ui/                  # Developer 1
│   ├── HUD.js           # Timer, score, rescued count, capacity pips, flood bar, overlays
│   └── AIAdvisor.js     # Displays AI recommendations + Accept / Ignore buttons
│
├── simulation/          # Developer 2 (stub only)
│   └── FloodSimulator.js
│
├── ai/                  # Developer 2 (stubs only)
│   ├── Pathfinding.js
│   ├── PriorityEngine.js
│   └── RescuePlanner.js
│
├── shared/              # Both developers
│   ├── WorldState.js    # Shared state factory & helpers
│   └── constants.js     # Grid size, map blueprint, initial survivors, config, palette
│
├── config.js            # Phaser configuration
├── main.js              # Boots Phaser + connects HUD & AIAdvisor
└── styles.css           # Command-center UI styling
```

## Developer 2 Integration Contract

`GameScene.js` passes a **read-only snapshot** (`cloneWorldState(state)`) to each Developer 2 module:

1. **`src/simulation/FloodSimulator.js`** — `updateFloodSimulation(worldState, deltaMs)`
   Return `null` or:
   ```js
   {
     floodLevel: 28,
     cellUpdates: [
       { x: 3, y: 1, floodDepth: 55, riskLevel: 0.7, passable: true }
     ],
     survivorRiskUpdates: [
       { id: 'group-b', floodRisk: 0.8 }
     ]
   }
   ```
   When returned, the map tiles, risk overlays, survivor warning badges, and flood meter update automatically.

2. **`src/ai/Pathfinding.js`** — `findPath(worldState, start, goal)`
   Return an array of `{ x, y }` grid cells (or `null`). While it returns `null`, the game falls back to basic click-to-move navigation.

3. **`src/ai/PriorityEngine.js`** — `rankSurvivorGroups(worldState)`
   Return an array of `{ id, priorityScore, reason }`.

4. **`src/ai/RescuePlanner.js`** — `getRescueRecommendation(worldState)`
   Return `null` or:
   ```js
   {
     targetId: 'group-b',
     targetLabel: 'East Market',
     targetCoords: { x: 10, y: 2 },
     route: [{ x: 0, y: 10 }, /* ... */ { x: 10, y: 2 }],
     priorityScore: 92,
     reason: 'Critical urgency with 4 survivors and rising flood risk.',
     riskWarnings: ['North canal risk rising']
   }
   ```
   When returned, the **AI Advisor** panel populates automatically and draws the gold suggested route on the map. The player stays in control and can click **Accept Route** or **Ignore**.
