import { DIFFICULTY_LEVELS, GAME_CONFIG, GAME_STATUS } from '../shared/constants.js';

/**
 * Mission HUD & Overlay manager (Developer 1).
 * Keeps the top bar chips, emergency alerts, side mission panel,
 * difficulty selector, and start/end overlays in sync.
 */
export class HUD {
  constructor(containerId, { onStart, onRestart, onDifficultyChange, onDismissAlert } = {}) {
    this.container = document.getElementById(containerId);
    this.headerStatus = document.getElementById('header-status');
    this.topLevelEl = document.getElementById('top-level');
    this.topTimerChip = document.getElementById('top-timer-chip');
    this.topTimerEl = document.getElementById('top-timer');
    this.topSavedEl = document.getElementById('top-saved');
    this.topScoreEl = document.getElementById('top-score');
    this.alertStackEl = document.getElementById('alert-stack');

    this.overlay = document.getElementById('game-overlay');
    this.overlayEyebrow = document.getElementById('overlay-eyebrow');
    this.overlayTitle = document.getElementById('overlay-title');
    this.overlaySubtitle = document.getElementById('overlay-subtitle');
    this.overlayStats = document.getElementById('overlay-stats');
    this.difficultyButtonsEl = document.getElementById('difficulty-buttons');
    this.difficultyMetaEl = document.getElementById('difficulty-meta');
    this.overlayBtn = document.getElementById('overlay-btn');

    this.onStart = onStart;
    this.onRestart = onRestart;
    this.onDifficultyChange = onDifficultyChange;
    this.onDismissAlert = onDismissAlert;
    this.currentStatus = GAME_STATUS.READY;
    this.selectedDifficulty = GAME_CONFIG.DEFAULT_DIFFICULTY;
    this.lastAlertKey = '';

    this.buildDOM();
    this.buildDifficultyPicker();
    this.bindEvents();
  }

  buildDifficultyPicker() {
    if (!this.difficultyButtonsEl) return;
    this.difficultyButtonsEl.innerHTML = Object.values(DIFFICULTY_LEVELS)
      .map(
        (cfg) => `
          <button
            type="button"
            class="diff-btn ${cfg.level === this.selectedDifficulty ? 'active' : ''}"
            data-level="${cfg.level}"
            title="${cfg.name}"
          >
            ${cfg.level}
          </button>
        `
      )
      .join('');

    this.difficultyButtonsEl.querySelectorAll('.diff-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = Number(btn.dataset.level);
        this.selectedDifficulty = level;
        this.updateDifficultyPickerUI(level);
        this.onDifficultyChange?.(level);
      });
    });

    this.updateDifficultyPickerUI(this.selectedDifficulty);
  }

  updateDifficultyPickerUI(level) {
    const cfg = DIFFICULTY_LEVELS[level] ?? DIFFICULTY_LEVELS[GAME_CONFIG.DEFAULT_DIFFICULTY];
    if (this.difficultyButtonsEl) {
      this.difficultyButtonsEl.querySelectorAll('.diff-btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.level) === cfg.level);
      });
    }
    if (this.difficultyMetaEl) {
      const groupCount = cfg.survivors?.length ?? 3;
      const peopleCount = (cfg.survivors ?? []).reduce((sum, g) => sum + g.count, 0);
      this.difficultyMetaEl.textContent = `${cfg.name} · ${groupCount} groups (${peopleCount} people) · ${cfg.maxBoatCapacity} seats · ${cfg.scoreMultiplier.toFixed(1)}×`;
    }
  }

  buildDOM() {
    this.container.innerHTML = `
      <h2 class="card-title">
        <span>Boat &amp; Mission</span>
        <span class="meter-val" id="hud-boat-count">0 / 4 seats</span>
      </h2>

      <div class="meter">
        <div class="capacity-seats" id="hud-cap-seats"></div>
      </div>

      <div class="meter">
        <div class="meter-header">
          <span>Flood Level</span>
          <span class="meter-val" id="hud-flood-label">15% · Low</span>
        </div>
        <div class="meter-track">
          <div class="meter-fill flood" id="hud-flood-fill" style="width: 15%"></div>
        </div>
      </div>

      <div class="section-label">Survivor Groups</div>
      <div class="survivor-list" id="hud-survivors"></div>

      <div class="hud-toast" id="hud-message">
        Click any water tile to move the rescue boat.
      </div>

      <div class="hud-actions">
        <button class="btn btn-secondary" id="hud-restart-btn">Restart Mission</button>
      </div>
    `;

    this.boatCountEl = document.getElementById('hud-boat-count');
    this.capSeatsEl = document.getElementById('hud-cap-seats');
    this.floodLabelEl = document.getElementById('hud-flood-label');
    this.floodFillEl = document.getElementById('hud-flood-fill');
    this.survivorsEl = document.getElementById('hud-survivors');
    this.messageEl = document.getElementById('hud-message');
    this.restartBtn = document.getElementById('hud-restart-btn');
  }

  bindEvents() {
    this.restartBtn.addEventListener('click', () => {
      this.onRestart?.(this.selectedDifficulty);
    });

    this.overlayBtn.addEventListener('click', () => {
      if (this.currentStatus === GAME_STATUS.READY) {
        this.onStart?.(this.selectedDifficulty);
      } else {
        this.onRestart?.(this.selectedDifficulty);
      }
    });
  }

  formatTime(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const m = String(Math.floor(total / 60)).padStart(2, '0');
    const s = String(total % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  getFloodLabel(pct) {
    if (pct >= 80) return { text: 'Critical', cls: 'danger' };
    if (pct >= 55) return { text: 'High', cls: 'warn' };
    if (pct >= 30) return { text: 'Rising', cls: 'gold' };
    return { text: 'Low', cls: '' };
  }

  update(state) {
    this.currentStatus = state.status;
    if (typeof state.difficulty === 'number' && state.status === GAME_STATUS.READY) {
      this.selectedDifficulty = state.difficulty;
      this.updateDifficultyPickerUI(state.difficulty);
    }

    // Top bar live metrics
    if (this.topLevelEl) this.topLevelEl.textContent = String(state.difficulty ?? 2);
    const timeStr = this.formatTime(state.timeRemaining);
    if (this.topTimerEl) this.topTimerEl.textContent = timeStr;
    if (this.topTimerChip) this.topTimerChip.classList.toggle('warn', state.timeRemaining <= 20 && state.status === GAME_STATUS.PLAYING);
    if (this.topSavedEl) this.topSavedEl.textContent = `${state.rescuedCount}/${state.totalSurvivors}`;
    if (this.topScoreEl) this.topScoreEl.textContent = String(state.score);

    this.updateAlerts(state);

    // Status pill in top bar
    if (this.headerStatus) {
      const labels = {
        [GAME_STATUS.READY]: 'Ready',
        [GAME_STATUS.PLAYING]: 'Active',
        [GAME_STATUS.WON]: 'Victory',
        [GAME_STATUS.LOST]: 'Time Up'
      };
      this.headerStatus.textContent = labels[state.status] ?? 'Ready';
      this.headerStatus.className = `status-badge ${state.status}`;
    }

    // Boat seat indicators
    const isFull = state.boat.passengers >= state.boat.maxCapacity;
    this.boatCountEl.textContent = isFull
      ? `${state.boat.passengers} / ${state.boat.maxCapacity} · FULL`
      : `${state.boat.passengers} / ${state.boat.maxCapacity} seats`;
    this.boatCountEl.className = `meter-val ${isFull ? 'gold' : ''}`;

    let seatsHtml = '';
    this.capSeatsEl.style.gridTemplateColumns = `repeat(${state.boat.maxCapacity}, 1fr)`;
    for (let i = 0; i < state.boat.maxCapacity; i += 1) {
      const filled = i < state.boat.passengers;
      const cls = filled ? (isFull ? 'seat filled full' : 'seat filled') : 'seat';
      seatsHtml += `<div class="${cls}"></div>`;
    }
    this.capSeatsEl.innerHTML = seatsHtml;

    // Flood level meter
    const floodPct = Math.max(0, Math.min(100, Math.round(state.floodLevel)));
    const floodMeta = this.getFloodLabel(floodPct);
    this.floodLabelEl.textContent = `${floodPct}% · ${floodMeta.text}`;
    this.floodLabelEl.className = `meter-val ${floodMeta.cls}`;
    this.floodFillEl.style.width = `${floodPct}%`;

    // Survivor group rows
    this.survivorsEl.innerHTML = state.survivors
      .map((g) => {
        const cls = g.rescued ? 'survivor-row rescued' : `survivor-row ${g.urgency}`;
        const badge = g.rescued ? 'Saved' : `${g.remaining} · ${g.urgency.toUpperCase()}`;
        return `
          <div class="${cls}">
            <div class="survivor-row-left">
              <span class="urgency-dot"></span>
              <span class="survivor-name">${g.label}</span>
            </div>
            <span class="survivor-meta">${badge}</span>
          </div>
        `;
      })
      .join('');

    // Compact event feedback bar
    this.messageEl.textContent = state.lastEventMessage ?? '';

    this.updateOverlay(state);
  }

  updateAlerts(state) {
    if (!this.alertStackEl) return;
    const alerts = Array.isArray(state.alerts)
      ? state.alerts.slice(0, GAME_CONFIG.MAX_VISIBLE_ALERTS)
      : [];

    const key = alerts.map((a) => `${a.id}:${a.severity}:${a.message}`).join('|');
    if (key === this.lastAlertKey) return;
    this.lastAlertKey = key;

    if (alerts.length === 0) {
      this.alertStackEl.innerHTML = '';
      return;
    }

    this.alertStackEl.innerHTML = alerts
      .map(
        (alert) => `
          <div class="alert-item ${alert.severity}">
            <div class="alert-content">
              <div class="alert-title">${alert.title}</div>
              <div class="alert-message">${alert.message}</div>
            </div>
            <button type="button" class="alert-close" data-alert-id="${alert.id}" aria-label="Dismiss alert">×</button>
          </div>
        `
      )
      .join('');

    this.alertStackEl.querySelectorAll('.alert-close').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onDismissAlert?.(btn.dataset.alertId);
      });
    });
  }

  computeGrade(state) {
    const rate = state.totalSurvivors > 0 ? state.rescuedCount / state.totalSurvivors : 0;
    const timeRatio = state.difficultyConfig?.timerSeconds
      ? state.timeRemaining / state.difficultyConfig.timerSeconds
      : 0;

    if (rate >= 1 && timeRatio >= 0.35) return { letter: 'S', cls: 'grade-s' };
    if (rate >= 1 && timeRatio >= 0.15) return { letter: 'A', cls: 'grade-a' };
    if (rate >= 1) return { letter: 'B', cls: 'grade-b' };
    if (rate >= 0.65) return { letter: 'C', cls: 'grade-c' };
    return { letter: 'D', cls: 'grade-d' };
  }

  buildSummaryHTML(state) {
    const stats = state.stats ?? {};
    const rescuePct = state.totalSurvivors > 0
      ? Math.round((state.rescuedCount / state.totalSurvivors) * 100)
      : 0;
    const elapsed = this.formatTime(stats.elapsedSeconds ?? 0);
    const grade = this.computeGrade(state);
    const aiTotal = (stats.aiAccepted ?? 0) + (stats.aiIgnored ?? 0);
    const aiText = aiTotal > 0 ? `${stats.aiAccepted ?? 0} / ${aiTotal}` : '—';
    const mult = state.difficultyConfig?.scoreMultiplier ?? 1;

    return `
      <div class="summary-header">
        <div class="grade-badge ${grade.cls}">${grade.letter}</div>
        <div class="summary-score-block">
          <span class="summary-score-label">Final Score · Lvl ${state.difficulty} (${state.difficultyConfig?.name ?? ''})</span>
          <strong class="summary-score-value">${state.score}</strong>
        </div>
      </div>

      <div class="overlay-stats-grid">
        <div class="overlay-stat">Rescued<strong>${state.rescuedCount}/${state.totalSurvivors} (${rescuePct}%)</strong></div>
        <div class="overlay-stat">Time Used<strong>${elapsed}</strong></div>
        <div class="overlay-stat">Distance<strong>${stats.tilesTraveled ?? 0} tiles</strong></div>
        <div class="overlay-stat">Dock Trips<strong>${stats.tripsToDock ?? 0}</strong></div>
        <div class="overlay-stat">Peak Flood<strong>${Math.round(stats.peakFloodLevel ?? state.floodLevel)}%</strong></div>
        <div class="overlay-stat">AI Followed<strong>${aiText}</strong></div>
      </div>

      <div class="summary-breakdown">
        <span>Rescue: +${state.rescueScore ?? 0}</span>
        <span>Time Bonus: +${state.timeBonus ?? 0}</span>
        <span>${mult.toFixed(1)}× Mult</span>
        ${stats.reroutes > 0 ? `<span>Reroutes: ${stats.reroutes}</span>` : ''}
      </div>
    `;
  }

  updateOverlay(state) {
    if (state.status === GAME_STATUS.PLAYING) {
      this.overlay.classList.add('hidden');
      return;
    }

    this.overlay.classList.remove('hidden');

    if (state.status === GAME_STATUS.READY) {
      this.overlayEyebrow.textContent = 'Rescue Mission';
      this.overlayTitle.textContent = 'Flood Rescue';
      this.overlaySubtitle.textContent =
        'Pilot your rescue boat through the flooded neighborhood, evacuate stranded groups, and return them to the dock before time runs out.';
      this.overlayStats.classList.add('hidden');
      this.overlayBtn.textContent = 'Start Mission';
      return;
    }

    if (state.status === GAME_STATUS.WON) {
      this.overlayEyebrow.textContent = 'Mission Complete';
      this.overlayTitle.textContent = 'Everyone Saved!';
      this.overlaySubtitle.textContent =
        'All survivor groups reached the Rescue Dock safely.';
      this.overlayStats.classList.remove('hidden');
      this.overlayStats.innerHTML = this.buildSummaryHTML(state);
      this.overlayBtn.textContent = 'Play Again';
      return;
    }

    if (state.status === GAME_STATUS.LOST) {
      this.overlayEyebrow.textContent = 'Mission Summary';
      this.overlayTitle.textContent = 'Time Expired';
      this.overlaySubtitle.textContent =
        'The timer ran out before everyone could reach the dock.';
      this.overlayStats.classList.remove('hidden');
      this.overlayStats.innerHTML = this.buildSummaryHTML(state);
      this.overlayBtn.textContent = 'Try Again';
    }
  }
}
