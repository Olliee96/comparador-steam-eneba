(() => {
  if (globalThis.SXETrackedUI) return;

  const OVERLAY_ID = "sxe-tracked-manager-overlay";
  const TRACKED_PREFIX = "sxe_tracked_v1_";
  const IS_LOOKUP_WORKER = (() => {
    try { return new URL(globalThis.location?.href || "").searchParams.get("sxe_lookup") === "1"; }
    catch (_) { return false; }
  })();
  const listeners = new Set();
  let games = [];
  let planStatus = null;
  let refreshMeta = null;
  let initialized = false;
  let loading = false;
  let storageReloadTimer = null;
  let managerSearch = "";
  let managerSort = "saved";
  let managerNotice = "";

  function compactText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function normalize(value) {
    return compactText(value)
      .toLocaleLowerCase("pt-BR")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function formatBRLFromCents(cents) {
    if (cents === null || cents === undefined || cents === "") return "—";
    const number = Number(cents);
    if (!Number.isFinite(number)) return "—";
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL"
    }).format(number / 100);
  }

  function formatCount(value) {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return "0";
    return new Intl.NumberFormat("pt-BR", {
      notation: number >= 1000 ? "compact" : "standard",
      maximumFractionDigits: 1
    }).format(number);
  }

  function formatAge(value) {
    const at = Number(value || 0);
    if (!at) return "ainda não atualizado";
    const age = Math.max(0, Date.now() - at);
    if (age < 60_000) return "agora";
    if (age < 3_600_000) return `há ${Math.floor(age / 60_000)} min`;
    if (age < 86_400_000) return `há ${Math.floor(age / 3_600_000)} h`;
    return `há ${Math.floor(age / 86_400_000)} d`;
  }

  function trackingIdFor(candidate = {}) {
    const appId = Number(candidate.appId);
    if (Number.isInteger(appId) && appId > 0) return `steam_app_${appId}`;
    return compactText(candidate.trackingId || candidate.productKey);
  }

  function isTracked(candidate = {}) {
    const identity = trackingIdFor(candidate);
    const appId = Number(candidate.appId);
    const title = normalize(candidate.title || candidate.steamTitle || candidate.enebaTitle);
    return games.some((game) =>
      (identity && game.trackingId === identity)
      || (Number.isInteger(appId) && appId > 0 && Number(game.appId) === appId)
      || (!appId && title && normalize(game.title) === title)
    );
  }

  function findGame(identity) {
    return games.find((game) => game.trackingId === identity || game.storageKey === identity);
  }

  function validPriceCents(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function comparableEneba(game) {
    if (game.matchReviewRequired || game.matchStatus === "blocked") return null;
    const estimated = validPriceCents(game.enebaEstimatedCents);
    return Number.isFinite(estimated) ? estimated : validPriceCents(game.enebaPriceCents);
  }

  function bestStore(game) {
    const steam = validPriceCents(game.steamPriceCents);
    const eneba = comparableEneba(game);
    if (Number.isFinite(steam) && (!Number.isFinite(eneba) || steam <= eneba)) {
      return { name: "Steam", cents: steam, url: game.steamUrl || "" };
    }
    if (Number.isFinite(eneba)) return { name: "Eneba", cents: eneba, url: game.enebaUrl || "" };
    return { name: "Sem preço", cents: null, url: game.steamUrl || game.enebaUrl || "" };
  }

  function offerScore(game) {
    const steam = validPriceCents(game.steamPriceCents);
    const eneba = comparableEneba(game);
    const values = [steam, eneba].filter(Number.isFinite);
    const relativeSaving = values.length === 2 && Math.max(...values) > 0
      ? Math.abs(steam - eneba) / Math.max(steam, eneba) * 100
      : 0;
    const approval = Number(game.review?.positivePercent);
    const match = Number(game.matchScore || 0) * 100;
    const discount = Number(game.steamDiscountPercent || 0);
    return Math.max(0, Math.min(100, Math.round(
      relativeSaving * 0.45
      + (Number.isFinite(approval) ? approval * 0.20 : 10)
      + match * 0.25
      + discount * 0.10
    )));
  }

  function scoreBand(score) {
    if (score >= 85) return "excellent";
    if (score >= 70) return "good";
    if (score >= 50) return "regular";
    return "review";
  }

  function reviewMarkup(game, compact = false) {
    const review = game.review || {};
    if (!review.available || review.positivePercent == null) {
      return compact
        ? '<span class="sxe-tracked-review unavailable">Sem avaliações</span>'
        : '<div class="sxe-tracked-review unavailable"><strong>Sem nota disponível</strong><span>A Steam ainda não informou avaliações.</span></div>';
    }
    const percent = Number(review.positivePercent);
    const band = percent >= 85 ? "excellent" : percent >= 70 ? "good" : percent >= 50 ? "mixed" : "bad";
    if (compact) {
      return `<span class="sxe-tracked-review ${band}"><b>${percent}%</b> • ${escapeHtml(formatCount(review.totalReviews))} avaliações</span>`;
    }
    return `<div class="sxe-tracked-review ${band}"><strong>${percent}% positivas</strong><span>${escapeHtml(formatCount(review.totalReviews))} avaliações${review.description ? ` • ${escapeHtml(review.description)}` : ""}</span></div>`;
  }

  function changeMarkup(game) {
    const change = Number(game.priceChangeCents);
    if (!Number.isFinite(change) || change === 0) return '<span class="sxe-tracked-change same">→ sem alteração</span>';
    return change < 0
      ? `<span class="sxe-tracked-change down">↓ baixou ${escapeHtml(formatBRLFromCents(Math.abs(change)))}</span>`
      : `<span class="sxe-tracked-change up">↑ subiu ${escapeHtml(formatBRLFromCents(change))}</span>`;
  }

  function matchMarkup(game, compact = false) {
    let type = "pending";
    let label = "Correspondência pendente";
    if (game.matchReviewRequired || game.matchStatus === "blocked") {
      type = "blocked";
      label = "Comparação bloqueada";
    } else if (game.matchStatus === "verified") {
      type = "verified";
      label = "Produto e edição confirmados";
    } else if (game.matchStatus === "safe") {
      type = "safe";
      label = "Correspondência segura";
    } else if (game.matchStatus === "review") {
      type = "review";
      label = "Revisar produto e edição";
    }
    const tag = compact ? "span" : "div";
    return `<${tag} class="sxe-tracked-match ${type}" title="${escapeHtml(game.matchReason || label)}">${type === "verified" || type === "safe" ? "✓" : type === "blocked" || type === "review" ? "⚠" : "○"} ${escapeHtml(label)}</${tag}>`;
  }

  function opportunityMarkup(game, compact = false) {
    const opportunity = game.opportunity;
    if (!opportunity) return "";
    const icon = {
      buy: "✓",
      wait: "⌛",
      watch: "○",
      review: "⚠"
    }[opportunity.recommendation] || "○";
    const tag = compact ? "span" : "div";
    const reason = opportunity.reasons?.[0] || opportunity.recommendationLabel;
    return `<${tag} class="sxe-tracked-opportunity ${escapeHtml(opportunity.recommendation || "watch")}" title="${escapeHtml(reason)}"><b>${icon} ${escapeHtml(opportunity.recommendationLabel || "Continue acompanhando")}</b>${compact ? "" : `<span>${escapeHtml(reason)} • ${Number(opportunity.opportunityScore || 0)}/100</span>`}</${tag}>`;
  }

  function smartTargetMarkup(game) {
    const smart = game.opportunity?.smartTarget;
    if (!smart?.available) return "";
    const canApply = planStatus?.features?.smartTargets === true;
    return `<div class="sxe-smart-target ${smart.applied ? "applied" : ""}">
      <span><em>META INTELIGENTE · PRO</em><strong>${escapeHtml(formatBRLFromCents(smart.suggestedCents))}</strong><small>Confiança ${escapeHtml(smart.confidence || "inicial")} • ${escapeHtml(smart.basis || "")}</small></span>
      <button type="button" data-sxe-smart-target="${escapeHtml(game.trackingId)}" ${smart.applied ? "disabled" : ""}>${smart.applied ? "Meta ativa" : (canApply ? "Aplicar meta" : "Recurso Pro")}</button>
    </div>`;
  }

  async function send(message) {
    const response = await chrome.runtime.sendMessage(message);
    if (!response?.ok) {
      const error = new Error(response?.error || "A operação falhou.");
      error.code = response?.code || "";
      error.plan = response?.plan || null;
      throw error;
    }
    return response;
  }

  function planLabel() {
    if (planStatus?.plan === "founder") return "Fundador";
    if (planStatus?.proAccess) return "Pro";
    return "Gratuito";
  }

  function notify() {
    for (const listener of listeners) {
      try { listener(games.slice()); } catch (_) {}
    }
  }

  function sortGames(items) {
    return items.slice().sort((a, b) => {
      if (managerSort === "price") return Number(bestStore(a).cents ?? Infinity) - Number(bestStore(b).cents ?? Infinity);
      if (managerSort === "reviews") return Number(b.review?.totalReviews || 0) - Number(a.review?.totalReviews || 0);
      if (managerSort === "score") return offerScore(b) - offerScore(a);
      if (managerSort === "opportunity") return Number(b.opportunity?.opportunityScore || 0) - Number(a.opportunity?.opportunityScore || 0);
      if (managerSort === "change") return Number(a.priceChangeCents ?? Infinity) - Number(b.priceChangeCents ?? Infinity);
      return Number(a.savedAt || 0) - Number(b.savedAt || 0);
    });
  }

  function previewCard(game) {
    const best = bestStore(game);
    const cover = game.coverUrl
      ? `<img src="${escapeHtml(game.coverUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : "<span>🎮</span>";
    return `<article class="sxe-tracked-mini ${game.paused ? "paused" : ""}">
      <div class="sxe-tracked-mini-cover">${cover}</div>
      <div class="sxe-tracked-mini-main">
        <strong title="${escapeHtml(game.title)}">${escapeHtml(game.title || "Jogo")}</strong>
        <span>${escapeHtml(best.name)} <b>${escapeHtml(formatBRLFromCents(best.cents))}</b></span>
        ${opportunityMarkup(game, true)}
        ${matchMarkup(game, true)}
        ${reviewMarkup(game, true)}
        ${changeMarkup(game)}
      </div>
      <button type="button" data-sxe-tracked-open="${escapeHtml(game.trackingId)}" title="Abrir melhor preço">↗</button>
    </article>`;
  }

  function renderPreviews() {
    const ordered = sortGames(games);
    for (const count of document.querySelectorAll("[data-sxe-tracked-count]")) {
      count.textContent = String(games.length);
    }
    for (const target of document.querySelectorAll("[data-sxe-tracked-preview]")) {
      const automaticStatus = refreshMeta?.mode === "automatic" && Number(refreshMeta.remaining || 0) > 0
        ? ` • atualização gradual: ${Number(refreshMeta.remaining)} na próxima abertura`
        : "";
      target.innerHTML = `
        <div class="sxe-tracked-preview-head">
          <span><strong>Acompanhados <em class="sxe-tracked-plan">${escapeHtml(planLabel())}</em></strong><small>${games.length ? `${games.length} salvo${games.length === 1 ? "" : "s"} nas duas lojas${automaticStatus}` : "seus jogos fixos nas duas lojas"}</small></span>
          <span>
            <button type="button" data-sxe-tracked-refresh title="Atualizar preços">↻</button>
            <button type="button" data-sxe-tracked-manager>Ver todos</button>
          </span>
        </div>
        ${games.length
          ? `<div class="sxe-tracked-mini-list">${ordered.slice(0, 3).map(previewCard).join("")}</div>`
          : '<div class="sxe-tracked-empty"><b>☆</b><span>Acompanhe um jogo para vê-lo sempre aqui, na Steam e na Eneba.</span></div>'}
      `;
    }
  }

  function renderManager() {
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) return;
    const query = normalize(managerSearch);
    const visible = sortGames(games.filter((game) =>
      !query || normalize(`${game.title} ${game.steamTitle} ${game.enebaTitle}`).includes(query)
    ));
    const target = overlay.querySelector("[data-sxe-tracked-manager-content]");
    const potentialSavings = games.reduce((sum, game) => (
      game.opportunity?.safeMatch
        ? sum + Math.max(0, Number(game.opportunity?.savingsCents || 0))
        : sum
    ), 0);
    for (const button of overlay.querySelectorAll("[data-sxe-tracked-sort]")) {
      button.classList.toggle("active", button.dataset.sxeTrackedSort === managerSort);
    }
    target.innerHTML = visible.length
      ? `<div class="sxe-tracked-manager-summary">
          <span><b>${games.length}</b> acompanhados</span>
          <span><b>${games.filter((game) => !game.paused).length}</b> ativos</span>
          <span><b>${games.filter((game) => Number(game.priceChangeCents) < 0).length}</b> baixaram de preço</span>
          <span><b>${games.filter((game) => game.opportunity?.recommendation === "buy").length}</b> recomendados agora</span>
          <span><b>${escapeHtml(formatBRLFromCents(potentialSavings))}</b> economia potencial</span>
          <span><b>${escapeHtml(planLabel())}</b> acesso atual</span>
        </div>
        ${managerNotice ? `<div class="sxe-tracked-manager-notice">${escapeHtml(managerNotice)}</div>` : ""}
        <div class="sxe-tracked-manager-list">${visible.map((game) => {
          const best = bestStore(game);
          const score = offerScore(game);
          const cover = game.coverUrl
            ? `<img src="${escapeHtml(game.coverUrl)}" alt="Capa de ${escapeHtml(game.title)}" loading="lazy" referrerpolicy="no-referrer">`
            : "<span>🎮</span>";
          return `<article class="sxe-tracked-manager-card ${game.paused ? "paused" : ""}">
            <div class="sxe-tracked-manager-cover">${cover}</div>
            <div class="sxe-tracked-manager-main">
              <div class="sxe-tracked-manager-title">
                <strong>${escapeHtml(game.title || "Jogo")}</strong>
                <em class="${scoreBand(score)}">${score}/100 <small>oferta</small></em>
              </div>
              ${opportunityMarkup(game)}
              ${smartTargetMarkup(game)}
              ${reviewMarkup(game)}
              ${matchMarkup(game)}
              <div class="sxe-tracked-manager-prices">
                <span>Steam <b>${escapeHtml(formatBRLFromCents(game.steamPriceCents))}</b>${game.steamDiscountPercent ? `<i>-${Number(game.steamDiscountPercent)}%</i>` : ""}</span>
                <span>Eneba <b>${escapeHtml(formatBRLFromCents(comparableEneba(game)))}</b></span>
                <span class="winner">${escapeHtml(best.name)} está melhor por <b>${escapeHtml(formatBRLFromCents(best.cents))}</b></span>
              </div>
              <div class="sxe-tracked-manager-meta">${changeMarkup(game)}<span>Atualizado ${escapeHtml(formatAge(game.lastCheckedAt))}</span></div>
              ${game.lastError ? `<small class="sxe-tracked-error">${escapeHtml(game.lastError)}</small>` : ""}
              <div class="sxe-tracked-manager-actions">
                <button type="button" data-sxe-tracked-steam="${escapeHtml(game.trackingId)}">Steam</button>
                <button type="button" data-sxe-tracked-eneba="${escapeHtml(game.trackingId)}">Eneba</button>
                <button type="button" data-sxe-tracked-pause="${escapeHtml(game.trackingId)}">${game.paused ? "Retomar" : "Pausar"}</button>
                <button type="button" class="review" data-sxe-tracked-report="${escapeHtml(game.trackingId)}" ${!game.enebaUrl || game.matchReviewRequired ? "disabled" : ""}>Comparação errada</button>
                <button type="button" class="primary" data-sxe-tracked-open="${escapeHtml(game.trackingId)}">Abrir melhor preço</button>
                <button type="button" class="danger" data-sxe-tracked-remove="${escapeHtml(game.trackingId)}">Remover</button>
              </div>
            </div>
          </article>`;
        }).join("")}</div>
        <p class="sxe-tracked-commercial-note">Os preços e destinos são mostrados antes da abertura. A extensão só abre uma loja depois do seu clique e não substitui links silenciosamente.</p>`
      : '<div class="sxe-tracked-manager-empty">Nenhum jogo acompanhado corresponde à busca.</div>';
  }

  function openManager() {
    document.getElementById(OVERLAY_ID)?.remove();
    managerSearch = "";
    const overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
    overlay.className = "sxe-tracked-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `
      <section class="sxe-tracked-dialog">
        <header>
          <div><strong>Meus jogos acompanhados</strong><span>Os mesmos jogos na Steam e na Eneba, com preços e avaliações</span></div>
          <button type="button" data-sxe-tracked-close aria-label="Fechar">×</button>
        </header>
        <div class="sxe-tracked-toolbar">
          <label><span>⌕</span><input type="search" data-sxe-tracked-search placeholder="Buscar jogo acompanhado…"></label>
          <button type="button" data-sxe-tracked-refresh>Atualizar preços</button>
        </div>
        <div class="sxe-tracked-sorts">
          <button type="button" data-sxe-tracked-sort="saved">Ordem salva</button>
          <button type="button" data-sxe-tracked-sort="price">Menor preço</button>
          <button type="button" data-sxe-tracked-sort="score">Nota da oferta</button>
          <button type="button" data-sxe-tracked-sort="opportunity">Melhor hora de comprar</button>
          <button type="button" data-sxe-tracked-sort="reviews">Mais avaliados</button>
          <button type="button" data-sxe-tracked-sort="change">Maior queda</button>
        </div>
        <div class="sxe-tracked-manager-content" data-sxe-tracked-manager-content></div>
      </section>`;
    document.body.appendChild(overlay);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) overlay.remove();
    });
    overlay.querySelector("[data-sxe-tracked-close]").addEventListener("click", () => overlay.remove());
    overlay.querySelector("[data-sxe-tracked-search]").addEventListener("input", (event) => {
      managerSearch = event.target.value;
      renderManager();
    });
    for (const button of overlay.querySelectorAll("[data-sxe-tracked-sort]")) {
      button.addEventListener("click", () => {
        managerSort = button.dataset.sxeTrackedSort || "saved";
        renderManager();
      });
    }
    renderManager();
  }

  async function load() {
    const response = await send({ type: "GET_TRACKED_GAMES" });
    games = Array.isArray(response.games) ? response.games : [];
    planStatus = response.plan || planStatus;
    renderPreviews();
    renderManager();
    notify();
    return games;
  }

  async function refresh(force = false) {
    if (loading) return games;
    loading = true;
    for (const button of document.querySelectorAll("[data-sxe-tracked-refresh]")) {
      button.disabled = true;
      button.dataset.sxePreviousText = button.textContent;
      button.textContent = "…";
    }
    try {
      const response = await send({ type: "REFRESH_TRACKED_GAMES", force });
      games = Array.isArray(response.games) ? response.games : games;
      planStatus = response.plan || planStatus;
      refreshMeta = {
        mode: response.mode || (force ? "manual" : "automatic"),
        checked: Number(response.checked || 0),
        remaining: Number(response.remaining || 0)
      };
      renderPreviews();
      renderManager();
      notify();
      return games;
    } finally {
      loading = false;
      for (const button of document.querySelectorAll("[data-sxe-tracked-refresh]")) {
        button.disabled = false;
        button.textContent = button.dataset.sxePreviousText
          || (button.closest(".sxe-tracked-toolbar") ? "Atualizar preços" : "↻");
      }
    }
  }

  async function saveGame(game) {
    const response = await send({ type: "SAVE_TRACKED_GAME", game });
    await load();
    return response.game;
  }

  async function removeGame(trackingId) {
    await send({ type: "REMOVE_TRACKED_GAME", trackingId });
    await load();
  }

  async function toggleGame(game) {
    const identity = trackingIdFor(game);
    const current = games.find((item) =>
      item.trackingId === identity
      || (game.appId && Number(item.appId) === Number(game.appId))
    );
    if (current) {
      await removeGame(current.trackingId);
      return { tracked: false };
    }
    const saved = await saveGame(game);
    refresh(false).catch(() => {});
    return { tracked: true, game: saved };
  }

  async function togglePaused(trackingId) {
    const game = findGame(trackingId);
    if (!game) return;
    await send({ type: "SET_TRACKED_PAUSED", trackingId, paused: !game.paused });
    await load();
  }

  async function reportMatch(trackingId) {
    const game = findGame(trackingId);
    if (!game?.enebaUrl || game.matchReviewRequired) return;
    await send({
      type: "REPORT_MATCH_ISSUE",
      trackingId,
      reason: "O usuário informou que pode ser outro jogo, DLC, pacote ou edição."
    });
    await load();
  }

  async function applySmartTargetForGame(trackingId) {
    const game = findGame(trackingId);
    if (!game) return;
    try {
      managerNotice = `Calculando a Meta Inteligente de ${game.title}…`;
      renderManager();
      const response = await send({ type: "APPLY_SMART_TARGET", trackingId });
      managerNotice = `Meta de ${formatBRLFromCents(response.target?.suggestedCents)} aplicada a ${game.title}.`;
      await load();
    } catch (error) {
      managerNotice = error?.message || "Não foi possível aplicar a Meta Inteligente.";
      renderManager();
    }
  }

  function openGame(game, store = "best") {
    if (!game) return;
    let url = "";
    if (store === "steam") url = game.steamUrl;
    else if (store === "eneba") url = game.enebaUrl;
    else url = bestStore(game).url;
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }

  function bindActions(root) {
    if (!root || root.dataset?.sxeTrackedBound === "true") return;
    if (root.dataset) root.dataset.sxeTrackedBound = "true";
    root.addEventListener("click", (event) => {
      const manager = event.target.closest("[data-sxe-tracked-manager]");
      if (manager) return openManager();
      const refreshButton = event.target.closest("[data-sxe-tracked-refresh]");
      if (refreshButton) return void refresh(true);
      const open = event.target.closest("[data-sxe-tracked-open]");
      if (open) return openGame(findGame(open.dataset.sxeTrackedOpen));
      const steam = event.target.closest("[data-sxe-tracked-steam]");
      if (steam) return openGame(findGame(steam.dataset.sxeTrackedSteam), "steam");
      const eneba = event.target.closest("[data-sxe-tracked-eneba]");
      if (eneba) return openGame(findGame(eneba.dataset.sxeTrackedEneba), "eneba");
      const pause = event.target.closest("[data-sxe-tracked-pause]");
      if (pause) return void togglePaused(pause.dataset.sxeTrackedPause);
      const report = event.target.closest("[data-sxe-tracked-report]");
      if (report) return void reportMatch(report.dataset.sxeTrackedReport);
      const smartTarget = event.target.closest("[data-sxe-smart-target]");
      if (smartTarget) return void applySmartTargetForGame(smartTarget.dataset.sxeSmartTarget);
      const remove = event.target.closest("[data-sxe-tracked-remove]");
      if (remove) return void removeGame(remove.dataset.sxeTrackedRemove);
    });
  }

  function subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    listeners.add(listener);
    try { listener(games.slice()); } catch (_) {}
    return () => listeners.delete(listener);
  }

  async function init() {
    if (initialized) return load();
    initialized = true;
    if (IS_LOOKUP_WORKER) return games;
    bindActions(document);
    chrome.storage?.onChanged?.addListener((changes, area) => {
      if (area === "local" && Object.keys(changes).some((key) => key.startsWith(TRACKED_PREFIX))) {
        clearTimeout(storageReloadTimer);
        storageReloadTimer = setTimeout(() => load().catch(() => {}), 80);
      }
    });
    await load();
    // Dá prioridade aos jogos visíveis da página antes de usar a fila técnica
    // para atualizar acompanhados antigos.
    setTimeout(() => refresh(false).catch(() => {}), 20000);
    return games;
  }

  globalThis.SXETrackedUI = Object.freeze({
    init,
    load,
    refresh,
    render: renderPreviews,
    openManager,
    saveGame,
    removeGame,
    toggleGame,
    isTracked,
    subscribe,
    getGames: () => games.slice()
  });
})();
