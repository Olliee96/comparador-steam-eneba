/**
 * RENDERIZAÇÃO DAS 120 FEATURES
 * Integra os módulos de features-implementation.js na UI
 */

const SXEFeaturesRendering = {
  /**
   * Renderiza o card completo com todas as 8 quick wins
   */
  renderQuickWinsPanel(timeline, container) {
    const html = `
      <div class="sxe-quick-wins-panel" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 12px 0;">
        <!-- #3 Menor Preço -->
        <div class="sxe-quick-win-card" style="background: rgba(34,197,94,.08); border: 1px solid rgba(34,197,94,.3); border-radius: 8px; padding: 10px;">
          <div style="color: #94a3b8; font-size: 9px;">Menor Preço</div>
          <div style="color: #86efac; font-weight: 700; font-size: 13px;">R$ ${(timeline.lowestPriceCents / 100).toFixed(2)}</div>
        </div>

        <!-- #10 Quanto Falta -->
        <div class="sxe-quick-win-card" style="background: rgba(96,165,250,.08); border: 1px solid rgba(96,165,250,.3); border-radius: 8px; padding: 10px;">
          <div style="color: #94a3b8; font-size: 9px;">Falta Cair</div>
          <div style="color: #93c5fd; font-weight: 700; font-size: 13px;">R$ ${(timeline.faltaCairCents / 100).toFixed(2)}</div>
        </div>

        <!-- #12 Delta -->
        ${timeline.deltaSinceYesterday ? `
        <div class="sxe-quick-win-card" style="background: rgba(${timeline.deltaSinceYesterday.deltaPercent < 0 ? '34,197,94' : '239,68,68'},.08); border: 1px solid rgba(${timeline.deltaSinceYesterday.deltaPercent < 0 ? '34,197,94' : '239,68,68'},.3); border-radius: 8px; padding: 10px;">
          <div style="color: #94a3b8; font-size: 9px;">Desde Ontem</div>
          <div style="color: ${timeline.deltaSinceYesterday.deltaPercent < 0 ? '#86efac' : '#fecaca'}; font-weight: 700; font-size: 13px;">${timeline.deltaSinceYesterday.deltaPercent < 0 ? '↓' : '↑'} ${Math.abs(timeline.deltaSinceYesterday.deltaPercent)}%</div>
        </div>
        ` : ''}

        <!-- #6 Volatilidade -->
        <div class="sxe-quick-win-card" style="background: rgba(250,204,21,.08); border: 1px solid rgba(250,204,21,.3); border-radius: 8px; padding: 10px;">
          <div style="color: #94a3b8; font-size: 9px;">Volatilidade</div>
          <div style="color: #fde68a; font-weight: 700; font-size: 13px;">${timeline.volatility?.level || '?'}</div>
        </div>
      </div>
    `;
    container.insertAdjacentHTML("beforeend", html);
  },

  /**
   * Renderiza menu de compartilhamento (#17)
   */
  renderShareMenu(gameTitle, price, url) {
    const menu = document.createElement("div");
    menu.style.cssText = `
      position: absolute;
      background: rgba(12,16,28,.95);
      border: 1px solid rgba(255,255,255,.1);
      border-radius: 8px;
      padding: 8px;
      min-width: 150px;
      z-index: 1000;
    `;

    const shareOptions = [
      { label: "WhatsApp", icon: "💬", id: "whatsapp" },
      { label: "Discord", icon: "🎮", id: "discord" },
      { label: "Twitter", icon: "𝕏", id: "twitter" },
      { label: "Copiar", icon: "📋", id: "copy" }
    ];

    menu.innerHTML = shareOptions.map(opt => `
      <button data-share="${opt.id}" style="display: block; width: 100%; text-align: left; padding: 6px 8px; background: none; border: none; color: #e5e7eb; cursor: pointer; font-size: 11px;">
        ${opt.icon} ${opt.label}
      </button>
    `).join("");

    return menu;
  },

  /**
   * Renderiza checklist pré-compra (#32)
   */
  renderPurchaseChecklist(checks) {
    const checklist = document.createElement("div");
    checklist.className = "sxe-purchase-checklist";
    checklist.style.cssText = `
      background: rgba(34,197,94,.08);
      border: 1px solid rgba(34,197,94,.2);
      border-radius: 8px;
      padding: 10px;
      margin: 8px 0;
      font-size: 11px;
    `;

    checklist.innerHTML = checks.map(check => `
      <div style="display: flex; align-items: center; gap: 6px; margin: 4px 0; color: #cbd5e1;">
        <span style="color: ${check.status === 'check' ? '#86efac' : '#fecaca'}; font-weight: 700;">
          ${check.status === 'check' ? '✓' : '✗'}
        </span>
        <span>${check.item}</span>
      </div>
    `).join("");

    return checklist;
  },

  /**
   * Renderiza retrospectiva anual (#1)
   */
  renderAnnualRetrospective(retrospective) {
    const card = document.createElement("div");
    card.className = "sxe-retrospective-card";
    card.style.cssText = `
      background: linear-gradient(135deg, rgba(250,204,21,.15) 0%, rgba(96,165,250,.1) 100%);
      border: 1px solid rgba(250,204,21,.3);
      border-radius: 12px;
      padding: 16px;
      margin: 12px 0;
      text-align: center;
    `;

    card.innerHTML = `
      <div style="font-size: 24px; margin-bottom: 8px;">🎉</div>
      <div style="font-weight: 700; color: #fde68a; margin-bottom: 4px;">Seu Ano em Economia</div>
      <div style="font-size: 28px; font-weight: 700; color: #86efac; margin: 8px 0;">
        R$ ${(retrospective.totalSavings / 100).toFixed(2)}
      </div>
      <div style="color: #94a3b8; font-size: 11px;">
        em ${retrospective.gamesCompared} comparações
      </div>
      <div style="margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(250,204,21,.2); color: #cbd5e1; font-size: 11px;">
        Melhor jogo: ${retrospective.bestGame.title}
      </div>
    `;

    return card;
  },

  /**
   * Renderiza dashboard caça-promoção (#43)
   */
  renderHuntingDashboard(games) {
    const dashboard = document.createElement("div");
    dashboard.className = "sxe-hunting-dashboard";
    dashboard.style.cssText = `
      background: #0e131c;
      border-radius: 10px;
      overflow: hidden;
    `;

    dashboard.innerHTML = `
      <div style="background: #12161f; padding: 12px; border-bottom: 1px solid rgba(255,255,255,.08);">
        <div style="font-weight: 700; color: #fde68a;">🎯 Caça-Promoção</div>
        <div style="font-size: 10px; color: #94a3b8; margin-top: 4px;">Ordenado por melhor desconto</div>
      </div>
      <div style="max-height: 400px; overflow-y: auto;">
        ${games.map((game, i) => `
          <div style="padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,.04); display: flex; justify-content: space-between; align-items: center;">
            <div style="flex: 1; min-width: 0;">
              <div style="font-weight: 600; color: #cbd5e1; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${game.gameTitle}
              </div>
              <div style="font-size: 10px; color: #94a3b8; margin-top: 2px;">
                Alvo: R$ ${game.targetPrice.toFixed(2)} • Agora: R$ ${game.currentPrice.toFixed(2)}
              </div>
            </div>
            <div style="margin-left: 12px; text-align: right;">
              <div style="font-weight: 700; color: ${game.status.includes('✅') ? '#86efac' : '#fecaca'}; font-size: 11px;">
                ${game.discount}%
              </div>
              <div style="font-size: 9px; color: #7f8dab;">${game.status}</div>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    return dashboard;
  },

  /**
   * Renderiza metas trimestrais (#45)
   */
  renderGoalProgress(goal) {
    const card = document.createElement("div");
    card.style.cssText = `
      background: #0e131c;
      border: 1px solid rgba(96,165,250,.2);
      border-radius: 10px;
      padding: 12px;
      margin: 12px 0;
    `;

    const progressColor = goal.isOnTrack ? "#86efac" : "#fecaca";

    card.innerHTML = `
      <div style="font-weight: 700; color: #e5e7eb; margin-bottom: 8px;">
        📈 Meta Trimestral
      </div>
      <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 8px;">
        <div style="flex: 1;">
          <div style="background: rgba(255,255,255,.08); border-radius: 4px; height: 8px; overflow: hidden;">
            <div style="background: ${progressColor}; height: 100%; width: ${goal.progressPercent}%;"></div>
          </div>
        </div>
        <div style="font-weight: 700; color: ${progressColor}; font-size: 12px;">
          ${goal.progressPercent}%
        </div>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 10px; color: #94a3b8;">
        <div>Economizado: R$ ${(goal.currentSavings / 100).toFixed(2)}</div>
        <div>Alvo: R$ ${(goal.targetSavings / 100).toFixed(2)}</div>
        <div>Faltam: ${goal.daysLeft} dias</div>
        <div ${goal.isOnTrack ? 'style="color: #86efac;"' : 'style="color: #fecaca;"'}>
          ${goal.isOnTrack ? "✓ No prazo" : "⚠️ Atrasado"}
        </div>
      </div>
    `;

    return card;
  }
};

// Export
if (typeof globalThis !== "undefined") {
  globalThis.SXEFeaturesRendering = SXEFeaturesRendering;
}
