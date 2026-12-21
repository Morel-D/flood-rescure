/**
 * AI Tactical Advisor Panel (Developer 1).
 * Renders the recommended rescue target, priority bar, route distance,
 * summarized flood-risk warning, and Accept/Ignore controls.
 */
export class AIAdvisor {
  constructor(containerId, { onAccept, onIgnore } = {}) {
    this.container = document.getElementById(containerId);
    this.onAccept = onAccept;
    this.onIgnore = onIgnore;
    this.lastRenderKey = '';
    this.lastRevision = 0;

    this.container.innerHTML = `
      <h2 class="card-title">
        <span class="card-title-left">
          <span class="ai-dot" id="ai-dot"></span>
          <span>AI Advisor</span>
        </span>
        <span class="ai-status-pill" id="ai-status-pill">Standby</span>
      </h2>
      <div id="ai-body"></div>
    `;

    this.dotEl = document.getElementById('ai-dot');
    this.pillEl = document.getElementById('ai-status-pill');
    this.bodyEl = document.getElementById('ai-body');
  }

  /**
   * Collapses verbose per-cell warnings from RescuePlanner into one clean game alert.
   */
  summarizeWarnings(warnings) {
    if (!Array.isArray(warnings) || warnings.length === 0) return '';

    const hasBlocked = warnings.some((w) => /inaccessible/i.test(w));
    const hasCritical = warnings.some((w) => /critical/i.test(w));
    const count = warnings.length;

    if (hasBlocked) {
      return count > 1
        ? `Flood risk ahead — ${count} tiles may become blocked`
        : 'Route passes a tile that may become blocked';
    }
    if (hasCritical) {
      return count > 1
        ? `Critical flood risk on ${count} route tiles`
        : 'Route crosses a critical flood-risk zone';
    }
    return count > 1
      ? `High flood risk on ${count} route tiles`
      : 'Route crosses a high flood-risk zone';
  }

  update(state) {
    const rec = state.aiRecommendation;
    const isBoatFull = state.boat.passengers >= state.boat.maxCapacity;
    const warningSummary = this.summarizeWarnings(rec?.riskWarnings);

    const renderKey = JSON.stringify({
      aiStatus: state.aiStatus,
      aiRevision: state.aiRevision ?? 0,
      status: state.status,
      isBoatFull,
      warningSummary,
      rec: rec
        ? {
            targetId: rec.targetId,
            targetLabel: rec.targetLabel,
            priorityScore: rec.priorityScore,
            reason: rec.reason,
            routeLen: rec.route?.length ?? 0
          }
        : null
    });

    if (renderKey === this.lastRenderKey) return;
    this.lastRenderKey = renderKey;

    const currentRev = state.aiRevision ?? 0;
    const justAdapted = currentRev > this.lastRevision && this.lastRevision > 0;
    this.lastRevision = currentRev;

    if (justAdapted) {
      this.container.classList.remove('ai-flash');
      void this.container.offsetWidth;
      this.container.classList.add('ai-flash');
    }

    if (isBoatFull && state.status === 'playing') {
      this.dotEl.classList.add('live');
      this.pillEl.textContent = 'Dock Now';
      this.pillEl.className = 'ai-status-pill active';
      this.bodyEl.innerHTML = `
        <div class="ai-empty">
          <strong style="color: var(--gold);">Boat is at full capacity.</strong><br />
          Return to the <strong>Rescue Dock</strong> to safely drop off passengers.
        </div>
      `;
      return;
    }

    if (!rec) {
      this.dotEl.classList.remove('live');
      this.pillEl.textContent = 'Standby';
      this.pillEl.className = 'ai-status-pill';
      this.bodyEl.innerHTML = `
        <div class="ai-empty">
          ${state.status === 'playing'
            ? 'Analyzing routes and survivor urgency…'
            : 'Start the mission to receive live rescue recommendations.'}
        </div>
      `;
      return;
    }

    const statusMeta = {
      active: { label: justAdapted ? 'Route Updated' : 'Live Advice', cls: 'active' },
      accepted: { label: 'Following', cls: 'accepted' },
      ignored: { label: 'Ignored', cls: '' },
      idle: { label: 'Standby', cls: '' }
    };
    const meta = statusMeta[state.aiStatus] ?? statusMeta.active;

    this.dotEl.classList.toggle('live', state.aiStatus === 'active' || state.aiStatus === 'accepted');
    this.pillEl.textContent = meta.label;
    this.pillEl.className = `ai-status-pill ${meta.cls}`.trim();

    const priority = typeof rec.priorityScore === 'number'
      ? Math.max(0, Math.min(100, Math.round(rec.priorityScore)))
      : null;

    const steps = Array.isArray(rec.route) && rec.route.length > 1 ? rec.route.length - 1 : null;
    const routeBadge = steps !== null ? `<span class="ai-route-badge">${steps} tiles</span>` : '';

    const priorityHtml = priority !== null
      ? `
        <div class="ai-priority-row">
          <span>Priority</span>
          <div class="ai-priority-track">
            <div class="ai-priority-fill" style="width: ${priority}%"></div>
          </div>
          <span class="ai-priority-num">${priority}</span>
        </div>
      `
      : '';

    const warningHtml = warningSummary
      ? `<div class="ai-warning-box"><span>⚠</span><span>${warningSummary}</span></div>`
      : '';

    const disabled = state.status !== 'playing' ? 'disabled' : '';

    this.bodyEl.innerHTML = `
      <div class="ai-target-card">
        <div class="ai-target-top">
          <span class="ai-target-name">${rec.targetLabel ?? rec.targetId}</span>
          ${routeBadge}
        </div>
        ${priorityHtml}
      </div>
      <p class="ai-reason">${rec.reason ?? 'Recommended target based on urgency and route.'}</p>
      ${warningHtml}
      <div class="ai-actions">
        <button class="btn btn-accept" id="ai-accept-btn" ${disabled}>Accept Route</button>
        <button class="btn btn-ignore" id="ai-ignore-btn" ${disabled}>Ignore</button>
      </div>
    `;

    document.getElementById('ai-accept-btn')?.addEventListener('click', () => {
      this.onAccept?.();
    });
    document.getElementById('ai-ignore-btn')?.addEventListener('click', () => {
      this.onIgnore?.();
    });
  }
}
