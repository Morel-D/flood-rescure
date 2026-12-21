# Flood Rescue - Technical and Architecture Documentation

## 1. Project Summary

Flood Rescue is a browser-based, two-dimensional emergency-response simulation. The player controls a rescue boat on a 12 x 12 flood map, follows passable water or road cells, picks up stranded survivor groups, and returns them to the rescue dock before the two-minute timer expires.

The implemented application uses:

- **Phaser 3** for the game scene, canvas rendering, animations, input, and state transitions.
- **Vite** for local development and production builds.
- **Vanilla JavaScript ES modules** for modular application code.
- **HTML and CSS** for the command-center interface around the Phaser canvas.

The project separates:

1. **Game engine and presentation**: implemented by Developer 1.
2. **Flood simulation and intelligent planning**: prepared as safe integration contracts for Developer 2.
3. **Shared world model**: the common data structure used by both sides.

This separation means the game is currently playable even though the Developer 2 AI and flood modules return no simulation data.

---

## 2. Technology Roles

| Technology | Responsibility |
|---|---|
| Phaser 3 | Creates the game canvas, scene lifecycle, grid rendering, pointer input, tweens, and visual entities |
| Vite | Starts the development server, resolves ES modules, and creates an optimized production bundle |
| JavaScript modules | Divide responsibilities into scene, systems, entities, UI, AI, simulation, and shared state |
| HTML | Provides the application layout and DOM containers |
| CSS | Defines the emergency-command-center appearance and responsive panel styling |

The central runtime packages are declared in [package.json](package.json). The site entry page is [index.html](index.html).

---

## 3. High-Level Architecture

```mermaid
flowchart TD
    BROWSER[Browser] --> HTML[index.html]
    HTML --> MAIN[src/main.js]
    MAIN --> PHASER[Phaser Game]
    MAIN --> HUD[src/ui/HUD.js]
    MAIN --> ADVISOR[src/ui/AIAdvisor.js]

    PHASER --> SCENE[src/game/GameScene.js]
    SCENE --> BOAT[src/game/Boat.js]
    SCENE --> SURVIVORS[src/game/Survivor.js]
    SCENE --> RULES[src/game/GameSystems.js]
    SCENE --> STATE[src/shared/WorldState.js]
    STATE --> CONSTANTS[src/shared/constants.js]

    SCENE -->|snapshot| FLOOD[src/simulation/FloodSimulator.js]
    SCENE -->|snapshot| PATH[src/ai/Pathfinding.js]
    SCENE -->|snapshot| PLANNER[src/ai/RescuePlanner.js]
    FLOOD -->|state patch| RULES
    PLANNER -->|recommendation| ADVISOR
```

The architecture follows a **shared-state, snapshot-in/snapshot-out** design:

- `GameScene` owns the live `WorldState`.
- The Developer 2 modules receive a clone rather than direct access to the live state.
- The modules may return structured recommendations or updates.
- `GameSystems` validates and merges those updates into the live state.
- The HUD and AI Advisor receive state-change notifications and update the DOM.

This protects the live game from unintended mutation by AI or simulation code.

---

## 4. Source Structure

```text
src/
├── main.js                     Application entry point
├── config.js                   Phaser configuration
├── game/
│   ├── GameScene.js            Scene lifecycle, input, rendering, integration hooks
│   ├── GameSystems.js          Rescue, scoring, timer, path fallback, and state updates
│   ├── Boat.js                 Boat visual and tile-by-tile movement
│   └── Survivor.js             Survivor-group visual and flood-risk badge
├── ai/
│   ├── Pathfinding.js          A* integration contract
│   ├── PriorityEngine.js       Survivor priority contract
│   └── RescuePlanner.js        Rescue recommendation contract
├── simulation/
│   └── FloodSimulator.js       Dynamic flood integration contract
├── ui/
│   ├── HUD.js                  Mission status and DOM interface
│   └── AIAdvisor.js            AI recommendation and accept/ignore controls
└── shared/
    ├── WorldState.js            Shared state factory and state helpers
    └── constants.js             Grid, map, gameplay, urgency, and color constants
```

---

## 5. Application Startup

### 5.1 Page Loading

The browser loads [index.html](index.html), which:

- Creates the top header and mission layout.
- Creates `#game-container` as the Phaser canvas host.
- Creates `#hud-container` for mission status.
- Creates `#ai-advisor-container` for recommendations.
- Loads [src/main.js](src/main.js) as a JavaScript module.

### 5.2 Game Boot

[src/main.js](src/main.js) performs the following steps:

1. Imports Phaser and the configuration.
2. Creates a `Phaser.Game`.
3. Creates the `HUD` and `AIAdvisor` DOM controllers.
4. Waits for the Phaser `ready` event.
5. Gets the active `GameScene`.
6. Registers a state-change listener.
7. Sends live state updates to both UI controllers.

[src/config.js](src/config.js) defines:

- Phaser WebGL/Canvas automatic renderer selection.
- A 576 x 576 logical canvas.
- Pixel-art scaling behavior.
- The `GameScene` as the application scene.

---

## 6. Shared WorldState

[src/shared/WorldState.js](src/shared/WorldState.js) is the central runtime model. It contains:

- `gridSize` and the 12 x 12 `grid`.
- The rescue dock coordinates.
- Boat position, capacity, passengers, target, and route.
- Survivor groups and remaining counts.
- Mission timer, rescued count, total survivors, score, and status.
- Global flood level.
- AI recommendation and AI interaction status.

Each grid cell contains:

```js
{
  x,
  y,
  type,
  floodDepth,
  riskLevel,
  passable
}
```

The allowed cell types are water, road, house, blocked, and dock. Initial passability is based on water and dock cells. Houses and blocked debris are never passable.

The state is reset with `createInitialWorldState()`. `cloneWorldState()` creates a deep-enough snapshot for Developer 2 so it can inspect and reason about the world without mutating the live objects.

---

## 7. Main Game Loop

[src/game/GameScene.js](src/game/GameScene.js) implements the main Phaser scene lifecycle:

### `create()`

At scene creation, the game:

- Generates procedural pixel-art textures.
- Builds the map from `WorldState.grid`.
- Creates risk, AI route, and player route graphics.
- Creates the hover cursor.
- Creates all survivor entities.
- Creates the rescue boat.
- Registers pointer input.
- Emits the initial state to the HUD.

### `update(time, deltaMs)`

The update loop runs only while the mission status is `playing`:

1. Convert frame elapsed time to seconds.
2. Decrement the mission timer.
3. End the mission as `lost` when time reaches zero.
4. Every 1 second, run the flood-simulation hook.
5. Every 1 second, run the AI recommendation hook.
6. Every 120 milliseconds, refresh the HUD.

The scene uses accumulator variables so that its periodic AI and simulation work is independent of frame rendering speed.

---

## 8. Grid and Map

The map is defined in [src/shared/constants.js](src/shared/constants.js) using a 12-row text blueprint:

- `W`: water, passable
- `R`: road, initially not passable
- `H`: house, not passable
- `B`: blocked debris, not passable
- `D`: rescue dock, passable

The canvas is 576 x 576 pixels, with each grid tile sized at 48 x 48 pixels.

Map textures are drawn procedurally in `GameScene.createTileTextures()`. This avoids external map sprite assets and makes the visual style consistent and deterministic.

---

## 9. Movement Flow

```mermaid
sequenceDiagram
    actor Player
    participant Pointer as Phaser Input
    participant Scene as GameScene
    participant Path as findPath / BFS
    participant Boat as Boat Entity
    participant Rules as GameSystems

    Player->>Pointer: Click passable map tile
    Pointer->>Scene: pointerdown grid coordinates
    Scene->>Scene: Validate destination
    Scene->>Path: Request AI or fallback route
    Path-->>Scene: Ordered grid cells
    Scene->>Boat: followPath(route)
    loop Each movement step
        Boat-->>Scene: onStep(cell)
        Scene->>Rules: Rescue check
        Scene->>Rules: Dock drop-off check
        Scene->>Scene: Emit state to UI
    end
    Boat-->>Scene: onComplete()
```

The movement process is as follows:

1. The player clicks a grid coordinate.
2. `GameScene` verifies that the destination is passable.
3. It attempts to call Developer 2's `findPath()`.
4. If no AI path is available, it uses a breadth-first-search fallback in `computeBasicClickPath()`.
5. The path is normalized and filtered by passability.
6. `Boat.followPath()` moves the boat one tile at a time using Phaser tweens.
7. Every completed step updates the live boat position.
8. Every step checks for survivor pickup and dock drop-off.

The fallback BFS guarantees orthogonal movement and is also used by the A* integration slot until Developer 2's pathfinding module is implemented.

---

## 10. Rescue Rules

### 10.1 Survivor Pickup

`handleRescueAtCell(state)` is responsible for pickup:

- Finds an unrescued survivor group on the boat's current cell.
- Calculates free capacity.
- Transfers as many survivors as possible up to the boat capacity of 4.
- Decreases the survivor group's remaining count.
- Marks the group rescued when no survivors remain.
- Updates the event message.

A full boat cannot pick up another group. The player must return to the dock.

### 10.2 Dock Drop-Off

`handleDropOffAtDock(state)` is responsible for unloading:

- Checks whether the boat is on the dock.
- Checks whether passengers exist.
- Clears the passenger count.
- Adds 100 points per delivered survivor.
- Increases the rescued count.
- Checks whether all survivors have been delivered.

### 10.3 Win and Lose Conditions

The mission is won when `rescuedCount` equals `totalSurvivors`. The remaining seconds are converted into a time bonus at 10 points per second.

The mission is lost when the timer reaches zero. The boat stops, the path is cleared, and the loss overlay is displayed.

---

## 11. UI and State Communication

The UI does not directly know about Phaser entities. It receives the plain `WorldState` object through `onStateChange`.

### HUD

[src/ui/HUD.js](src/ui/HUD.js) displays:

- Time remaining
- Score
- Rescued survivors
- Boat passengers
- Boat capacity
- Flood level
- Survivor urgency and status
- Latest event message
- Mission start, win, and loss overlays

### AI Advisor

[src/ui/AIAdvisor.js](src/ui/AIAdvisor.js) displays:

- Recommended target
- Priority score
- AI reason
- Flood-risk warnings
- Suggested route length
- Accept and Ignore actions

Accepting a recommendation changes AI status to `accepted` and commands the boat along the recommended route. Ignoring it changes status to `ignored` and removes the gold AI route line. The player remains in control; the AI never directly moves the boat.

---

## 12. Developer 2 Integration Contracts

All AI and simulation modules are currently stubs that safely return `null` or `[]`.

### 12.1 Flood Simulation

File: [src/simulation/FloodSimulator.js](src/simulation/FloodSimulator.js)

```js
updateFloodSimulation(worldState, deltaMs)
```

The module receives a cloned world snapshot and elapsed time. It may return:

```js
{
  floodLevel,
  cellUpdates,
  survivorRiskUpdates
}
```

The scene sends this update to `applyFloodUpdate()`, which validates bounds and applies optional fields.

Expected cell update fields:

- `floodDepth`
- `riskLevel`
- `passable`
- `type`

After a successful update, the scene refreshes:

- Map tile textures
- Survivor warning badges
- Flood risk overlays
- Flood meter
- HUD state

### 12.2 Pathfinding

File: [src/ai/Pathfinding.js](src/ai/Pathfinding.js)

```js
findPath(worldState, start, goal)
```

It should return an ordered array of `{ x, y }` cells or `null`. The scene rejects a path if it is empty or no longer passable.

### 12.3 Priority Engine

File: [src/ai/PriorityEngine.js](src/ai/PriorityEngine.js)

```js
rankSurvivorGroups(worldState)
```

It should return:

```js
[
  { id, priorityScore, reason }
]
```

This module is not yet called directly in `GameScene`; it is a separate contract expected to be used by the Rescue Planner.

### 12.4 Rescue Planner

File: [src/ai/RescuePlanner.js](src/ai/RescuePlanner.js)

```js
getRescueRecommendation(worldState)
```

It may return a target, target coordinates, route, priority score, reason, and risk warnings.

The scene applies the recommendation every second. A new target replaces the recommendation. Ignoring an unchanged target keeps the player's ignore choice until the target changes.

---

## 13. Current Implementation Status

| Area | Status |
|---|---|
| Phaser setup | Implemented |
| 12 x 12 map | Implemented |
| Boat entity | Implemented |
| Survivor entities | Implemented |
| Pointer navigation | Implemented |
| BFS movement fallback | Implemented |
| Rescue pickup and dock drop-off | Implemented |
| Timer, win, lose, score | Implemented |
| HUD | Implemented |
| AI Advisor interface | Implemented |
| Accept/Ignore behavior | Implemented |
| Flood simulation | Stub contract only |
| A* pathfinding | Stub contract only |
| Priority engine | Stub contract only |
| Rescue planner | Stub contract only |

This is an intentional MVP design: the playable engine and UI exist first, while Developer 2 algorithms can be added without rewriting the scene.

---

## 14. Data Flow Example

For a player rescue:

1. The player clicks a survivor destination.
2. `GameScene` builds or requests a route.
3. `Boat.followPath()` visits each grid cell.
4. At each step, the live `WorldState.boat.x/y` changes.
5. `handleRescueAtCell()` changes passenger and survivor counts.
6. `emitState()` sends the updated state to `HUD` and `AIAdvisor`.
7. The visual passenger badge and survivor list update.
8. The player reaches the dock.
9. `handleDropOffAtDock()` adds score and rescued count.
10. `checkMissionCompletion()` determines whether the mission is complete.

For a Developer 2 flood update:

1. `update()` calls `runFloodSimulationHook()` once per second.
2. The simulator receives `cloneWorldState(state)`.
3. It returns an update object.
4. `applyFloodUpdate()` validates and merges the object.
5. Map tiles, survivor risk indicators, and overlays are refreshed.
6. The HUD flood meter and event state are updated.

---

## 15. Important Design Decisions

### Shared state instead of direct object coupling

Developer 2 modules do not manipulate Phaser objects. They read a snapshot and return structured data. This keeps game rules and presentation independent from AI logic.

### Human remains in control

The AI recommendation is advisory. The player can accept or ignore it, and the game may continue with direct player navigation.

### Safe fallback behavior

If pathfinding or AI output is unavailable:

- Navigation uses BFS.
- Missing recommendations leave the advisor in standby.
- Missing flood updates leave the game state unchanged.

### Procedural graphics

Tiles and characters are generated as Phaser textures in code. This keeps assets lightweight and demonstrates a complete MVP without asset-pipeline dependencies.

---

## 16. Running and Building

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Create a production build:

```bash
npm run build
```

The Vite development server is configured for port `5173` in [vite.config.js](vite.config.js).

---

## 17. Judge Presentation Summary

A judge can explain the project as follows:

> Flood Rescue is a Phaser 3 and Vite application built around a shared `WorldState` object. The Phaser scene owns rendering and input, while pure gameplay helpers manage movement, rescue, drop-off, scoring, and mission status. The UI receives state changes and renders the HUD and AI Advisor. Developer 2's flood simulation and AI modules are connected through snapshot-in/update-out contracts, allowing them to add A*, prioritization, flood dynamics, and recommendations without modifying Phaser entities or bypassing player control.

The key separation is:

- `WorldState` is the common data contract.
- `GameScene` controls the live application and integration timing.
- `GameSystems` implements rules.
- `HUD/AIAdvisor` render state.
- Developer 2 modules compute suggestions and environmental updates.
- Player input remains authoritative.
