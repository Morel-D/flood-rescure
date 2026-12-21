# Guide d'intégration : Developer 2 → Developer 1

Comment brancher les modules IA et simulation de Developer 2 dans le jeu **Flood Rescue**.

---

## 1. Ce qui est déjà intégré (par Developer 1)

`GameScene.js` et `GameSystems.js` appellent déjà les modules de Developer 2 :

| Appel dans `GameScene.js` | Module Dev 2 | Point d'accroche Dev 1 |
|---|---|---|
| `findPath(state, start, goal)` | `src/ai/Pathfinding.js` | `GameScene.resolveAndMoveTo()` (repli sur `computeBasicClickPath`) |
| `updateFloodSimulation(state, deltaMs)` | `src/simulation/FloodSimulator.js` | `GameSystems.applyFloodUpdate(state, update)` |
| `getRescueRecommendation(state)` | `src/ai/RescuePlanner.js` | `GameSystems.applyAIRecommendation(state, rec)` |

**Aucune modification de `GameScene.js` ni de `GameSystems.js` n'est nécessaire.** Les stubs ont été remplacés par les vraies implémentations et les appels restent identiques.

---

## 2. Vérification de l'intégration

### 2.1 Lancer le jeu

```bash
npm run dev
```

Ouvrir http://localhost:5173.

### 2.2 Points à vérifier

| Comportement | Résultat attendu |
|---|---|
| Déplacement du bateau | Après un clic sur une cellule d'eau, le bateau suit le chemin A\* (et non le repli BFS) |
| Montée de l'eau | `floodLevel` augmente dans le HUD (environ 0,5 par seconde) |
| Passabilité des routes | Les routes deviennent navigables quand `floodDepth >= 20` |
| Panneau AI Advisor | Affiche une cible recommandée avec `reason` et `riskWarnings` |
| « Follow Recommendation » | Le bateau suit la route recommandée |
| Groupes sauvés | `rescuedCount` augmente après dépôt au dock |

### 2.3 Distinguer A\* du repli

Le repli `computeBasicClickPath` de Dev 1 est un BFS (parcours en largeur, sans coût ni heuristique). Sur une grille uniforme, A\* trouve le même chemin, mais :

- A\* retourne `null` s'il n'y a aucun chemin (le BFS retourne `[]`) ;
- A\* est plus rapide sur les longues distances ;
- A\* est prêt pour des coûts pondérés.

Pour confirmer que A\* est bien utilisé, ajoute temporairement `console.log('A* path:', aiPath)` dans `GameScene`, ou teste `findPath` directement.

---

## 3. Contrat de `updateFloodSimulation`

### Signature

```js
updateFloodSimulation(worldState, deltaMs) → {
  floodLevel: number,
  cellUpdates: Array<{ x, y, floodDepth, passable }>,
  survivorRiskUpdates: Array<{ id, floodRisk }>
} | null
```

### Appel dans `GameScene` (déjà en place)

```js
// Dans GameScene.update(time, delta)
this.simAccumulator += delta;
if (this.simAccumulator >= GAME_CONFIG.SIMULATION_TICK_MS) {
  const update = updateFloodSimulation(cloneWorldState(this.state), this.simAccumulator);
  if (update) applyFloodUpdate(this.state, update);
  this.simAccumulator = 0;
}
```

### Ce que fait `applyFloodUpdate`

- limite `floodLevel` à l'intervalle `[0, MAX_FLOOD_LEVEL]` ;
- applique les `cellUpdates` aux cellules correspondantes ;
- met à jour `survivor.floodRisk` pour chaque `survivorRiskUpdates`.

---

## 4. Contrat de `getRescueRecommendation`

### Signature

```js
getRescueRecommendation(worldState) → {
  targetId: string,
  targetLabel: string,
  targetCoords: { x, y },
  route: Array<{ x, y }>,
  priorityScore: number,   // 0..100
  reason: string,
  riskWarnings: Array<string>
} | null
```

### Appel dans `GameScene` (déjà en place)

```js
// Dans GameScene.update(time, delta)
this.aiAccumulator += delta;
if (this.aiAccumulator >= GAME_CONFIG.AI_UPDATE_TICK_MS) {
  const rec = getRescueRecommendation(cloneWorldState(this.state));
  applyAIRecommendation(this.state, rec);
  this.aiAccumulator = 0;
}
```

### Ce que fait `applyAIRecommendation`

- stocke la recommandation dans `state.aiRecommendation` ;
- complète `targetLabel` et `targetCoords` depuis `WorldState` s'ils manquent (Dev 2 les fournit déjà) ;
- met `state.aiStatus` à `'active'` (ou `'idle'` si la recommandation est `null`).

---

## 5. Contrat de `findPath`

### Signature

```js
findPath(worldState, start, goal) → Array<{ x, y }> | null
```

- Le retour **exclut** `start` et **inclut** `goal`.
- `null` : aucun chemin.
- `[]` : `start === goal`.

### Appel dans `GameScene` (déjà en place)

```js
let path = null;
const aiPath = findPath(cloneWorldState(this.state), start, goal);
if (Array.isArray(aiPath) && aiPath.length > 0) {
  path = this.normalizeRouteFromCurrentBoat(aiPath);
}
if (!path) {
  path = computeBasicClickPath(this.state, start, goal); // repli BFS
}
```

---

## 6. Checklist Developer 1

- [ ] Rien de bloquant : les modules sont déjà branchés.
- [ ] Vérifier manuellement le comportement dans le jeu (voir section 2.2).
- [ ] Optionnel : ajouter un log de debug pour confirmer que `findPath` retourne un chemin et que `updateFloodSimulation` retourne un objet non nul.
- [ ] Optionnel : vérifier que `aiRecommendation` apparaît dans le panneau `AIAdvisor`.
- [ ] Important : ne pas modifier les signatures de `findPath`, `updateFloodSimulation` et `getRescueRecommendation` sans coordination, car les tests de Dev 2 en dépendent.

---

## 7. Ce que Developer 1 n'a pas à faire

- Modifier `GameSystems.js` (les points d'accroche sont prêts).
- Modifier `GameScene.js` (les appels sont prêts).
- Modifier `shared/constants.js` ou `shared/WorldState.js` sans accord des deux développeurs.
- Installer de nouvelles dépendances (Vitest est déjà installé par Dev 2).

---

## 8. Points d'attention

### 8.1 `FloodRiskPredictor.js` est interne

Developer 1 n'a pas besoin de l'appeler. Il est utilisé uniquement par `PriorityEngine` et `RescuePlanner`. Il ne faut pas ajouter de stub dans `GameScene` pour ce module.

### 8.2 `rankSurvivorGroups` est interne

Il n'est appelé que par `RescuePlanner`. Pas de stub dans `GameScene` non plus.

### 8.3 Ordre d'exécution

Dans `GameScene.update`, l'ordre est :

1. `updateFloodSimulation` (met à jour l'eau) ;
2. `getRescueRecommendation` (utilise l'eau à jour).

L'ordre est important : la recommandation doit refléter l'état d'eau le plus récent.

### 8.4 `cloneWorldState`

`GameScene` passe `cloneWorldState(this.state)` à `findPath` et `getRescueRecommendation`. Les modules ne modifient jamais ce clone, donc l'état du jeu ne peut pas être corrompu.

---

## 9. Tests d'intégration manuels

### Scénario 1 : montée de l'eau

1. Lancer `npm run dev`.
2. Attendre 10 secondes.
3. Vérifier dans le HUD : `floodLevel` ≈ niveau initial + 0,5 × 10.
4. Vérifier que les cellules `water` ont `floodDepth` égal à `floodLevel`.

### Scénario 2 : route navigable

1. Attendre que `floodLevel` atteigne environ 40.
2. Vérifier qu'une cellule `road` est devenue `passable = true`.
3. Cliquer sur une route : le bateau doit pouvoir s'y rendre.

### Scénario 3 : recommandation de l'IA

1. Lancer le jeu.
2. Attendre 1 seconde (premier tick de l'IA).
3. Vérifier que le panneau AI Advisor affiche une cible.
4. Cliquer sur « Follow Recommendation » : le bateau suit la route.

### Scénario 4 : plus aucune intervention possible

1. Mettre `timeRemaining` à 0 dans `WorldState` (ou attendre la fin du minuteur).
2. Vérifier que `aiRecommendation` devient `null`.
3. Vérifier que le panneau AI Advisor affiche l'état « idle ».

---

## 10. Coordination

- **Signatures de fonctions :** ne pas les changer sans accord mutuel.
- **Contrat `WorldState` :** toute modification doit être validée par les deux développeurs.
- **Tests :** Dev 2 maintient `tests/`, Dev 1 n'a pas à les modifier.
- **Pull request :** Dev 2 ouvre la PR vers