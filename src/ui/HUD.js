import { GAME_STATUS } from '../shared/constants.js';

/**
 * Mission HUD & Overlay manager (Developer 1).
 * Displays timer, rescued population, boat capacity, flood level,
 * score, survivor status list, and start/end overlays.
 */
export class HUD {
  constructor(containerId, { onStart, onRestart } = {}) {
    this.container = document.getElementById(containerId);
    this.headerStatus = document.getElementById('header-status');
    this.overlay = document.getElementById('game-overlay');
    this.overlayTitle = document.getElementById('overlay-title');
    this.overlaySubtitle = document.getElementById('overlay-subtitle');
    this.overlayStats = document.getElementById('overlay-stats');
    this.overlayBtn = document.getElementById('overlay-btn');

    this.onStart = onStart;
    this.onRestart = onRestart;
    this.currentStatus = GAME_STATUS.READY;

    this.buildDOM();
    this.bindEvents();
  }

  buildDOM() {
    this.container.innerHTML = `
      <h2 class="card-title">
        <span>Mission Status</span>
        <span id="hud-phase">READY</span>
      </h2>

      <div class="stat-grid">
        <div class="stat-box">
          <div class="stat-label">Timer</div>
          <div class="stat-value" id="hud-timer">02:00</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Score</div>
          <div class="stat-value score-val" id="hud-score">0</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Rescued</div>
          <div class="stat-value" id="hud-rescued">0 / 9</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">On Boat</div>
          <div class="stat-value" id="hud-onboard">0 / 4</div>
        </div>
      </div>

      <div class="meter">
        <div class="meter-header">
          <span>Boat Capacity</span>
          <span id="hud-cap-text">0 / 4</span>
        </div>
        <div class="capacity-pips" id="hud-cap-pips"></div>
      </div>

      <div class="meter">
        <div class="meter-header">
          <span>Flood Level</span>
          <span id="hud-flood-text">15%</span>
        </div>
        <div class="meter-track">
          <div class="meter-fill flood" id="hud-flood-fill" style="width: 15%"></div>
        </div>
      </div>

      <div class="survivor-list" id="hud-survivors"></div>

      <p class="hud-hint" id="hud-message">
        Click any blue water cell to move the rescue boat.
      </p>

      <div class="hud-actions">
        <button class="btn btn-secondary" id="hud-restart-btn" style="width: 100%">
          Restart Mission
        </button>
      </div>
    `;

    this.phaseEl = document.getElementById('hud-phase');
    this.timerEl = document.getElementById('hud-timer');
    this.scoreEl = document.getElementById('hud-score');
    this.rescuedEl = document.getElementById('hud-rescued');
    this.onboardEl = document.getElementById('hud-onboard');
    this.capTextEl = document.getElementById('hud-cap-text');
    this.capPipsEl = document.getElementById('hud-cap-pips');
    this.floodTextEl = document.getElementById('hud-flood-text');
    this.floodFillEl = document.getElementById('hud-flood-fill');
    this.survivorsEl = document.getElementById('hud-survivors');
    this.messageEl = document.getElementById('hud-message');
    this.restartBtn = document.getElementById('hud-restart-btn');
  }

  bindEvents() {
    this.restartBtn.addEventListener('click', () => {
      this.onRestart?.();
    });

    this.overlayBtn.addEventListener('click', () => {
      if (this.currentStatus === GAME_STATUS.READY) {
        this.onStart?.();
      } else {
        this.onRestart?.();
      }
    });
  }

  formatTime(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const m = String(Math.floor(total / 60)).padStart(2, '0');
    const s = String(total % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  update(state) {
    this.currentStatus = state.status;

    // Timer & warning state
    this.timerEl.textContent = this.formatTime(state.timeRemaining);
    this.timerEl.classList.toggle('timer-warn', state.timeRemaining <= 20);

    // Core counters
    this.scoreEl.textContent = String(state.score);
    this.rescuedEl.textContent = `${state.rescuedCount} / ${state.totalSurvivors}`;
    this.onboardEl.textContent = `${state.boat.passengers} / ${state.boat.maxCapacity}`;
    this.capTextEl.textContent = `${state.boat.passengers} / ${state.boat.maxCapacity}`;

    // Capacity pips
    const isFull = state.boat.passengers >= state.boat.maxCapacity;
    let pipsHtml = '';
    for (let i = 0; i < state.boat.maxCapacity; i += 1) {
      const filled = i < state.boat.passengers;
      const cls = filled ? (isFull ? 'pip filled full' : 'pip filled') : 'pip';
      pipsHtml += `<span class="${cls}"></span>`;
    }
    this.capPipsEl.innerHTML = pipsHtml;

    // Flood level bar
    const floodPct = Math.round(state.floodLevel);
    this.floodTextEl.textContent = `${floodPct}%`;
    this.floodFillEl.style.width = `${Math.max(0, Math.min(100, floodPct))}%`;

    // Survivor list
    this.survivorsEl.innerHTML = state.survivors
      .map((g) => {
        const cls = g.rescued ? 'survivor-row rescued' : `survivor-row ${g.urgency}`;
        const statusText = g.rescued ? 'Rescued' : `${g.remaining} left · ${g.urgency}`;
        return `<div class="${cls}"><span>${g.label}</span><span>${statusText}</span></div>`;
      })
      .join('');

    // Status message
    this.messageEl.textContent = state.lastEventMessage ?? '';

    const phaseMap = {
      [GAME_STATUS.READY]: 'Ready to Launch',
      [GAME_STATUS.PLAYING]: 'Mission Active',
      [GAME_STATUS.WON]: 'Mission Complete',
      [GAME_STATUS.LOST]: 'Time Expired'
    };
    const phaseLabel = phaseMap[state.status] ?? 'Ready';
    this.phaseEl.textContent = state.status.toUpperCase();
    if (this.headerStatus) this.headerStatus.textContent = phaseLabel;

    this.updateOverlay(state);
  }

  updateOverlay(state) {
    if (state.status === GAME_STATUS.PLAYING) {
      this.overlay.classList.add('hidden');
      return;
    }

    this.overlay.classList.remove('hidden');

    if (state.status === GAME_STATUS.READY) {
      this.overlayTitle.textContent = 'Flood Rescue';
      this.overlaySubtitle.textContent =
        'Click water tiles to steer your rescue boat, pick up stranded survivor groups, and deliver them to the Rescue Dock before time runs out.';
      this.overlayStats.classList.add('hidden');
      this.overlayBtn.textContent = 'Start Mission';
      return;
    }

    if (state.status === GAME_STATUS.WON) {
      this.overlayTitle.textContent = 'Mission Complete!';
      this.overlaySubtitle.textContent = 'All survivor groups were safely evacuated to the Rescue Dock.';
      this.overlayStats.classList.remove('hidden');
      this.overlayStats.innerHTML = `
        <div class="overlay-stat">Rescued<strong>${state.rescuedCount} / ${state.totalSurvivors}</strong></div>
        <div class="overlay-stat">Time Left<strong>${this.formatTime(state.timeRemaining)}</strong></div>
        <div class="overlay-stat">Time Bonus<strong>+${state.timeBonus}</strong></div>
        <div class="overlay-stat">Final Score<strong>${state.score}</strong></div>
      `;
      this.overlayBtn.textContent = 'Play Again';
      return;
    }

    if (state.status === GAME_STATUS.LOST) {
      this.overlayTitle.textContent = 'Mission Ended';
      this.overlaySubtitle.textContent = 'The rescue timer expired before everyone could be evacuated.';
      this.overlayStats.classList.remove('hidden');
      this.overlayStats.innerHTML = `
        <div class="overlay-stat">Rescued<strong>${state.rescuedCount} / ${state.totalSurvivors}</strong></div>
        <div class="overlay-stat">On Boat<strong>${state.boat.passengers}</strong></div>
        <div class="overlay-stat">Flood Level<strong>${Math.round(state.floodLevel)}%</strong></div>
        <div class="overlay-stat">Final Score<strong>${state.score}</strong></div>
      `;
      this.overlayBtn.textContent = 'Try Again';
    }
  }
}
