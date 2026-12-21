# Flood Rescue

A 2D rescue game addressing **urban flash floods in Cameroon**, where rising water quickly blocks roads and responders must decide who to save first and which route stays safe.

---


## Live Demo

🌐 **https://floodrescure.netlify.app/**

Hosted on Netlify — built automatically from the `main` branch of `nguembu/flood-rescure`.
## Getting Started

## Setup and Controls


```bash
npm install
npm run dev
```

- Open the local URL shown in the terminal (default: `http://localhost:5173`).
- **Production build:** `npm run build`
- **Controls:**
  - **Left-click** any blue water tile to move the rescue boat.
  - **Click `1–5`** on the start screen to pick difficulty (scales timer, boat seats, survivor groups, flood speed, and AI weights).
  - **Accept Route / Ignore** buttons in the **AI Advisor** panel to follow or override the AI.
  - **Restart Mission** button to reset the current level.

---

## Architecture

```text
+-----------------------------------+        +-----------------------------------+
|  Dev 1: Game & UI (Phaser + DOM)  |        |   Dev 2: AI & Simulation (Pure JS)|
|                                   |        |                                   |
|  HUD.js / AIAdvisor.js            |        |  FloodSimulator.js                |
|        ^          |               |        |  FloodRiskPredictor.js            |
|        |          v               |  read  |  DifficultyConfig.js              |
|    GameScene.js <---+-------------+------->|  Pathfinding.js (Weighted A*)     |
|     |        |                    |  only  |  PriorityEngine.js                |
|  Boat.js  Survivor.js             | clone  |  RescuePlanner.js                 |
|     |                             |        |                                   |
|  GameSystems.js                   |        +-----------------------------------+
+-----------------+-----------------+
                  |
                  v
     +-------------------------+
     | Shared (WorldState.js,  |
     | constants.js)           |
     +-------------------------+
```

- `src/shared/constants.js` — 12×12 map layout, colors, and difficulty levels (1–5).
- `src/shared/WorldState.js` — shared game state and read-only `cloneWorldState()` snapshot helper.
- `src/game/GameScene.js` — Phaser scene, pixel-art map, mouse input, overlays, rerouting, and Dev 2 integration.
- `src/game/Boat.js` — rescue boat sprite, smooth tile movement, and passenger badge.
- `src/game/Survivor.js` — survivor group sprites, urgency pulse rings, and flood-risk indicator.
- `src/game/GameSystems.js` — pickup/drop-off rules, scoring, timer, win/loss, emergency alerts, and state updates.
- `src/ui/HUD.js` — top stats bar, difficulty picker, boat seats, flood bar, alerts, and end-of-game summary (`S–D` grade).
- `src/ui/AIAdvisor.js` — displays AI target, priority bar, route length, risk warning, and Accept/Ignore buttons.
- `src/simulation/FloodSimulator.js` — advances flood level, road passability, and survivor risk each tick.
- `src/simulation/FloodRiskPredictor.js` — forecasts flood risk 60 seconds ahead per cell.
- `src/simulation/DifficultyConfig.js` — flood speed and AI weight profiles per level (1–5).
- `src/ai/Pathfinding.js` — risk-weighted **A\*** pathfinding avoiding deeper floodwater.
- `src/ai/PriorityEngine.js` — ranks survivor groups by urgency, flood risk, distance, size, and accessibility.
- `src/ai/RescuePlanner.js` — checks boat capacity and timer feasibility, picks the best target, and explains why.

---

## AI Component

- **Technique:** Risk-weighted **A\* search** (Manhattan heuristic, cell cost `1 + (floodDepth / 100) * 0.5`) + **60s flood-risk forecast** + **weighted multi-factor priority scoring**.
- **Input / Output:** Receives a read-only `WorldState` clone; returns `{ targetId, targetLabel, targetCoords, route, priorityScore, reason, riskWarnings }` (or `null` when boat is full / unreachable).
- **Interface:** `findPath(worldState, start, goal)`, `rankSurvivorGroups(worldState)`, `getRescueRecommendation(worldState)`, and `updateFloodSimulation(worldState, deltaMs)`.
- **Why this choice:** Fast on a 12×12 grid, optimal for dynamic weights, works with zero training data, and is fully explainable so players can trust or override it.

---

## Evaluation

- **Baseline:** Unweighted BFS (shortest path ignoring flood depth) + nearest-first target selection (ignoring urgency and group size).
- **How we measured:** Compared route safety, rescue order, end-of-game summary stats (rescued %, time used, distance, dock trips, peak flood, AI followed), and tested levels 1–5 manually in playtests.
- **Result:** The AI prioritizes **critical, high-risk, larger groups** (e.g., East Market before closer low-urgency groups), avoids deeper water when alternate paths exist, and keeps the player in control. *(Automated headless AI-vs-baseline batch benchmark is listed under Next Steps.)*

---

## Team and Roles

- **Tchaptche Morel (Developer 1 — Game & Integration):** Phaser 3 + Vite setup, 12×12 pixel-art map, boat/survivor entities, gameplay rules, difficulty levels (1–5), HUD, emergency alerts, AI Advisor UI, end-of-game summary stats, dynamic rerouting, and module integration.
- **Nguembu Jaures (Developer 2 — AI & Simulation):** `FloodSimulator`, `FloodRiskPredictor`, `DifficultyConfig`, risk-weighted A\* `Pathfinding`, `PriorityEngine`, and `RescuePlanner`.

---

## Reuse

| Item | Licence / Source | Use |
|---|---|---|
| **Phaser 3** (`^3.88.2`) | MIT License | 2D rendering, scenes, input, tweens |
| **Vite** (`^6.2.0`) | MIT License | Dev server and build tool |
| **Sprites, tiles, icons** | Team-authored (procedural Canvas/SVG) | Zero external asset files; works offline |
| **AI coding assistant** | Antigravity (Google DeepMind) | Assisted with scaffolding, UI polish, debugging, and documentation |

---

## Limits, Risks, Next Steps & Extensions

- **Limits:** Linear flood model (no rainfall/elevation physics), single boat, fixed 12×12 map, manually tuned AI weights.
- **Risks:** Players may blindly follow the AI (*automation bias*). Mitigated with short explanations, risk alerts, manual click-to-move, and the **Ignore** button.
- **Next steps:** Add multi-boat dispatch, storm/debris blockage events, sound effects, real-map import, and an automated AI-vs-baseline benchmark screen.
- **Extensions:** Same architecture can adapt to other emergencies (wildfire evacuation, earthquake rubble routing, medical supply delivery) and other flood-prone cities.
