# Source Code Guide – Flood Rescue

This folder contains the source code for the Flood Rescue MVP.

We are working with two developers, each responsible for specific modules to avoid conflicts.

## Developer 1 – Game Development & Integration

**Main responsibility:** Core game and user interface.

Files owned by Developer 1:

- `main.js` – Application entry point. Starts the Phaser game.
- `config.js` – Phaser configuration and game settings.
- `game/` – Game scene, boat, survivors, movement and rescue mechanics.
- `ui/` – HUD, game information and AI recommendation display.

## Developer 2 – AI & Simulation

**Main responsibility:** Game intelligence and environmental simulation.

Files owned by Developer 2:

- `ai/Pathfinding.js` – Calculates routes through the map.
- `ai/PriorityEngine.js` – Determines which survivor group should be rescued first.
- `ai/RescuePlanner.js` – Combines priorities, routes and flood risks into rescue recommendations.
- `simulation/FloodSimulator.js` – Handles rising water levels and changing flood conditions.

## Shared Folder – Both Developers

- `shared/WorldState.js` – Defines the structure of the current game state.
- `shared/constants.js` – Contains common game values and configuration constants.

**Important:** Both developers must agree before changing shared files.

## Collaboration Rules

1. Work mainly inside your assigned folders.
2. Do not modify another developer's modules without coordination.
3. Developer 1 owns the main game state and Phaser integration.
4. Developer 2's modules should receive game-state data and return results.
5. AI and simulation modules should not directly manipulate Phaser objects.
6. Communicate before changing shared structures or function names.

**Goal:** Build independent modules that can easily be connected during integration.