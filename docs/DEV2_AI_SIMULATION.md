# Developer 2 : couche IA et simulation

Documentation technique des modules IA et simulation de **Flood Rescue**.
Périmètre : `src/ai/`, `src/simulation/`, `tests/`.

---

## 1. Vue d'ensemble

La couche IA et simulation apporte trois capacités au jeu :

1. **Simulation** : montée progressive de l'eau, mise à jour des cellules, détection des changements d'accessibilité.
2. **Prédiction** : estimation du risque futur par cellule (horizons de 30, 60 et 120 secondes).
3. **Décision** : classement des groupes de survivants et recommandation d'intervention explicable.

```
┌───────────────────────────────────────────────────────────────┐
│                  GameScene (Developer 1)                      │
│                                                               │
│  updateFloodSimulation(state, deltaMs) → applyFloodUpdate()   │
│  getRescueRecommendation(state)  → applyAIRecommendation()    │
│  findPath(state, start, goal)    → commandBoatAlongPath()     │
└──────────────┬───────────────────────────────┬────────────────┘
               │                               │
               ▼                               ▼
   ┌───────────────────────┐      ┌──────────────────────────┐
   │ FloodSimulator.js     │      │ RescuePlanner.js         │
   │ updateFloodSimulation │      │ getRescueRecommendation  │
   └───────────────────────┘      └────────────┬─────────────┘
                                               │
                    ┌──────────────────────────┼─────────────────────┐
                    ▼                          ▼                     ▼
        ┌──────────────────────┐   ┌────────────────────┐  ┌──────────────────┐
        │ FloodRiskPredictor.js│   │ PriorityEngine.js  │  │ Pathfinding.js   │
        │ predictFloodRisk     │   │ rankSurvivorGroups │  │ findPath (A*)    │
        │ getRiskLevel         │   └────────────────────┘  └──────────────────┘
        └──────────────────────┘
```

---

## 2. Décisions de design (validées avec Developer 1)

### 2.1 FloodSimulator (`src/simulation/FloodSimulator.js`)

| Sujet | Décision |
|---|---|
| Taux de montée | 0,5 par seconde (linéaire), plafonné à `MAX_FLOOD_LEVEL` (100) |
| Passabilité | `water` et `dock` : toujours passables. `road` : passable si `floodDepth >= 20`. `house` et `blocked` : jamais |
| `floodDepth` par cellule | `water` / `dock` = `floodLevel`. `road` = `floodLevel / 2`. `house` / `blocked` = 0 |
| Risque d'un groupe | `floodRisk = min(1, cell.floodDepth / 100)` (cellule du groupe) |
| Lien avec le prédicteur | Le simulateur n'utilise **pas** `FloodRiskPredictor` |

### 2.2 FloodRiskPredictor (`src/simulation/FloodRiskPredictor.js`)

| Sujet | Décision |
|---|---|
| Horizons | `DEFAULT_HORIZONS = [30, 60, 120]` secondes |
| Formule | Linéaire : `projectedDepth = depth + 0.5 × horizon`, puis `risk = min(100, projectedDepth)` |
| Consommateurs | `PriorityEngine` et `RescuePlanner` uniquement (module interne) |
| Sortie | Tableau plat de `{x, y, type, currentRisk, predictedRisk, riskLevel, predictedInaccessibility, estimatedTimeToCritical}` |

Seuils de risque (0 à 100) :

| Score | Niveau |
|---|---|
| 0 à 24 | `LOW` |
| 25 à 49 | `MODERATE` |
| 50 à 74 | `HIGH` |
| 75 à 100 | `CRITICAL` |

### 2.3 Pathfinding (`src/ai/Pathfinding.js`)

| Sujet | Décision |
|---|---|
| Algorithme | A\* avec `f(n) = g(n) + h(n)` |
| Heuristique | Distance de Manhattan (`abs(dx) + abs(dy)`), admissible |
| Directions | 4 (haut, bas, gauche, droite) |
| Coût par pas | 1 |
| Retour | `Array<{x, y}>` **sans** `start`, **avec** `goal` (aligné sur `computeBasicClickPath` de Dev 1) |
| Cas limites | `start === goal` → `[]`. Destination non passable → `null`. Aucun chemin → `null` |

### 2.4 PriorityEngine (`src/ai/PriorityEngine.js`)

| Sujet | Décision |
|---|---|
| Pondérations | urgence 30 %, risque d'inondation 30 %, temps d'intervention 20 %, taille du groupe 10 %, accessibilité 10 % |
| Mapping de l'urgence | `medium` → 30, `high` → 70, `critical` → 100 |
| Sortie | `Array<{id, priorityScore, reason}>` trié par score décroissant |
| Groupe inatteignable | Exclu du classement |
| Taille | `sizeScore = min(100, (remaining / maxCapacity) × 100)` |

Formule du score de priorité :

```
priorityScore = (urgencyScore × 30
               + riskScore × 30
               + timeScore × 20
               + sizeScore × 10
               + accessScore × 10) / 100
```

- `timeScore = 100 × (1 − min(pathLength, 24) / 24)` : un chemin court donne un score élevé.
- `accessScore = 100 − predictedRisk` (ou 0 si `predictedInaccessibility`).

### 2.5 RescuePlanner (`src/ai/RescuePlanner.js`)

| Sujet | Décision |
|---|---|
| Export | `getRescueRecommendation(worldState)` → objet ou `null` |
| Égalité de score | Départage par la **route la plus courte** |
| `riskWarnings` | Tableau de chaînes généré depuis `FloodRiskPredictor` (horizon 60 s) |
| Faisabilité | `path !== null` ET `boat.passengers < boat.maxCapacity` ET `timeRemaining >= travelTime` |
| Temps de trajet | `route.length × (BOAT_MOVE_DURATION_MS / 1000)` secondes (environ 0,185 s par pas) |

---

## 3. Modules et responsabilités

### 3.1 `src/ai/Pathfinding.js`

Export : `findPath(worldState, start, goal) → Array<{x, y}> | null`

- A\* avec heuristique de Manhattan, 4 directions, coût uniforme de 1.
- Fonction pure : ne modifie jamais `worldState`.
- Retourne `null` si aucun chemin, `[]` si `start === goal`.

### 3.2 `src/simulation/FloodSimulator.js`

Export : `updateFloodSimulation(worldState, deltaMs) → { floodLevel, cellUpdates, survivorRiskUpdates } | null`

- Retourne des **patchs** que `GameSystems.applyFloodUpdate()` applique.
- `deltaMs <= 0` retourne `null`.
- Ne modifie jamais `worldState`.
- `floodLevel` est plafonné à `MAX_FLOOD_LEVEL` (100).

### 3.3 `src/simulation/FloodRiskPredictor.js`

Exports :

- `predictFloodRisk(worldState, horizonSeconds) → Array<Prediction>`
- `predictFloodRiskAllHorizons(worldState) → { 30: [...], 60: [...], 120: [...] }`
- `getRiskLevel(score) → 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL'`
- `RISK_THRESHOLDS` et `DEFAULT_HORIZONS` (constantes)

Module interne : `GameScene` ne l'appelle pas. Il est utilisé par `PriorityEngine` et `RescuePlanner`.

### 3.4 `src/ai/PriorityEngine.js`

Exports :

- `rankSurvivorGroups(worldState) → Array<{id, priorityScore, reason}>`
- `PRIORITY_WEIGHTS` (constante)

### 3.5 `src/ai/RescuePlanner.js`

Export : `getRescueRecommendation(worldState) → Recommendation | null`

---

## 4. Contrats de données

### Entrée (produite par Developer 1 via `WorldState`)

```js
{
  gridSize: 12,
  grid: [ /* indexé [y][x] */ {
    x, y,
    type: 'water' | 'road' | 'house' | 'blocked' | 'dock',
    floodDepth: 0..100,
    riskLevel: 0..1,
    passable: boolean
  } ],
  boat: { x, y, passengers, maxCapacity },
  survivors: [{
    id, label, x, y, count, remaining,
    urgency: 'critical' | 'high' | 'medium',
    rescued, floodRisk
  }],
  floodLevel: 0..100,
  timeRemaining: /* secondes */
}
```

### Sorties

Toutes les sorties sont sérialisables en JSON (pas de `Map`, de `Set` ni de fonctions). Elles sont conformes aux attentes de `GameSystems.applyFloodUpdate` et `applyAIRecommendation`.

---

## 5. Garanties

| Garantie | Vérifiée par |
|---|---|
| Immuabilité : aucun module ne modifie `worldState` | Tests « never mutates worldState » dans les 5 suites |
| Déterminisme : mêmes entrées, mêmes sorties | Tests « is deterministic » dans les 5 suites |
| Robustesse : entrées invalides donnent `null` ou `[]` | Tests « returns null for invalid input » |
| Aucune dépendance à Phaser | Aucun import Phaser dans `ai/`, `simulation/`, `shared/` |
| Contrat respecté | Aligné sur les stubs JSDoc de Developer 1 |

---

## 6. Tests

Framework : **Vitest** (dans `devDependencies`).

```bash
npm test             # exécution unique
npm run test:watch   # mode surveillance
```

Environ 70 tests répartis en 5 suites :

| Suite | Tests | Couvre |
|---|---|---|
| `Pathfinding.test.js` | 12 | A\*, heuristique, obstacles, cas limites |
| `FloodSimulator.test.js` | 14 | Montée de l'eau, passabilité, risques, immuabilité |
| `FloodRiskPredictor.test.js` | 16 | Seuils, horizons, formules, temps critique |
| `PriorityEngine.test.js` | 11 | Pondérations, tri, exclusion, capacité |
| `RescuePlanner.test.js` | environ 20 | Sélection, faisabilité, avertissements, départage |

---

## 7. Configuration centralisée

| Constante | Module | Valeur |
|---|---|---|
| `RISK_THRESHOLDS` | `FloodRiskPredictor.js` | `{ LOW: 24, MODERATE: 49, HIGH: 74 }` |
| `DEFAULT_HORIZONS` | `FloodRiskPredictor.js` | `[30, 60, 120]` |
| `PRIORITY_WEIGHTS` | `PriorityEngine.js` | `{ urgency: 30, floodRisk: 30, interventionTime: 20, groupSize: 10, accessibility: 10 }` |

Modifier ces constantes suffit à ajuster le comportement sans toucher à la logique.

---

## 8. Limites et évolutions possibles

| Limite | Impact | Évolution |
|---|---|---|
| Simulation linéaire (0,5 par seconde) | Pression constante, pas de pic | Courbe non linéaire (accélération vers la fin) |
| Heuristique de Manhattan | Optimale seulement sur grille à 4 directions | 8 directions avec heuristique octile |
| Coût de pas uniforme (1) | Ne tient pas compte du danger | Coût pondéré par `floodDepth` |
| Prédiction linéaire | Aucune part d'aléa | Modèle exponentiel ou bruit contrôlé |
| Pondérations fixes | Ne s'adapte pas au joueur | Pondérations dynamiques selon la difficulté |
| Pas de cache | Recalcul complet à chaque tick | Cache incrémental si la performance l'exige |

---

## 9. Références

- `src/shared/constants.js` : contrat partagé (Dev 1)
- `src/shared/WorldState.js` : contrat partagé (Dev 1)
- `src/game/GameSystems.js` : points d'intégration (Dev 1)
- `docs/INTEGRATION_GUIDE.md` : guide pour Developer 1


## 10. Extensions (fonctionnalités additionnelles)

### 10.1 Difficulty levels (1–5)

`src/simulation/DifficultyConfig.js` expose 5 niveaux :

| Level | Label | floodRatePerSecond | horizonMultiplier |
|---|---|---|---|
| 1 | Very Easy | 0.25 | 1.0 |
| 2 | Easy | 0.35 | 1.0 |
| 3 | Normal | 0.50 | 1.0 |
| 4 | Hard | 0.70 | 1.2 |
| 5 | Extreme | 1.00 | 1.5 |

Chaque niveau définit aussi `riskThresholds` et `aiWeights`. Utilisé par `FloodSimulator` (taux de montée) via `worldState.difficultyLevel`.

### 10.2 Dynamic flood events

`src/simulation/FloodEventManager.js` génère des événements déterministes (PRNG mulberry32) :
- `surge` — augmente `floodDepth` dans un rayon
- `debris` — bloque des cellules
- `drain` — réduit `floodDepth`

Un événement toutes les 20s, cap à 5. `computeAffectedArea` calcule les cellules touchées.

### 10.3 Changing routes

`src/ai/RouteMonitor.js` :
- `isRouteStillValid(route, worldState)` — vérifie chaque cellule
- `monitorAndRecalculateRoute(worldState)` — recalcule via A* si bloqué

### 10.4 AI adaptation

`RescuePlanner` recalcule déjà les priorités à chaque tick IA (`GAME_CONFIG.AI_UPDATE_TICK_MS`). `PriorityEngine` utilise les pondérations du niveau de difficulté.

### 10.5 Emergency alerts

`src/ai/AlertEngine.js` — 5 types d'alertes triées par sévérité :
- `critical-survivor` — survivant en risque critique
- `route-cut` — route bloquée
- `time-low` — temps restant < 15s
- `boat-full` — bateau plein
- `survivor-stranded` — survivant inaccessible