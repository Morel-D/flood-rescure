/**
 * AI Advisor Panel (Developer 1).
 * Displays recommendations returned by Developer 2's AI modules
 * and lets the player accept or ignore the suggested rescue target/route.
 */
export class AIAdvisor {
  constructor(containerId, { onAccept, onIgnore } = {}) {
    this.container = document.getElementById(containerId);
    this.onAccept = onAccept;
    this.onIgnore = onIgnore;
    this.lastRenderKey = '';

    this.container.innerHTML = `
      <h2 class="card-title">
        <span>AI Advisor</span>
        <span class="ai-status-pill" id="ai-status-pill">Standby</span>
      </h2>
      <div id="ai-body"></div>
    `;

    this.pillEl = document.getElementById('ai-status-pill');
    this.bodyEl = document.getElementById('ai-body');
  }

  update(state) {
    const rec = state.aiRecommendation;
    const renderKey = JSON.stringify({
      aiStatus: state.aiStatus,
      status: state.status,
      rec: rec
        ? {
            targetId: rec.targetId,
            targetLabel: rec.targetLabel,
            priorityScore: rec.priorityScore,
            reason: rec.reason,
            riskWarnings: rec.riskWarnings,
            routeLen: rec.route?.length ?? 0
          }
        : null
    });

    if (renderKey === this.lastRenderKey) return;
    this.lastRenderKey = renderKey;

    if (!rec) {
      this.pillEl.textContent = 'Waiting';
      this.pillEl.classList.remove('active');
      this.bodyEl.innerHTML = `
        <div class="ai-empty">
          No active recommendation yet.<br />
          Ready to display target priority, suggested A* route, and flood-risk reasoning from <strong>Developer 2's AI modules</strong>.
        </div>
      `;
      return;
    }

    const statusLabels = {
      active: 'Recommended',
      accepted: 'Accepted',
      ignored: 'Ignored',
      idle: 'Standby'
    };

    this.pillEl.textContent = statusLabels[state.aiStatus] ?? 'Recommended';
    this.pillEl.classList.toggle('active', state.aiStatus === 'active' || state.aiStatus === 'accepted');

    const priorityText =
      typeof rec.priorityScore === 'number'
        ? `Priority ${Math.round(rec.priorityScore)}`
        : 'Priority —';

    const routeText =
      Array.isArray(rec.route) && rec.route.length > 1
        ? `Suggested route: ${rec.route.length - 1} steps.`
        : '';

    const warnings = Array.isArray(rec.riskWarnings) ? rec.riskWarnings : [];
    const warningsHtml =
      warnings.length > 0
        ? `<div class="ai-risks">${warnings.map((w) => `<span class="risk-chip">${w}</span>`).join('')}</div>`
        : '';

    const disabled = state.status !== 'playing' ? 'disabled' : '';

    this.bodyEl.innerHTML = `
      <div class="ai-target">
        <span class="ai-target-name">${rec.targetLabel ?? rec.targetId}</span>
        <span class="ai-priority">${priorityText}</span>
      </div>
      <p class="ai-reason">
        ${rec.reason ?? 'Recommended rescue target based on current world state.'}
        ${routeText ? `<br /><small style="color: var(--muted)">${routeText}</small>` : ''}
      </p>
      ${warningsHtml}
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
