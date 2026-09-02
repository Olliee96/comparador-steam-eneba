(() => {
  // Ao recarregar/atualizar a extensão, scripts antigos permanecem na aba até
  // a página ser atualizada. Evita erros não tratados nesse intervalo.
  function isExtensionContextInvalidated(error) {
    const message = String(error?.message || error || "");
    return /Extension context invalidated|context invalidated/i.test(message);
  }

  function extensionContextAvailable() {
    try {
      return Boolean(globalThis.chrome?.runtime?.id);
    } catch (_) {
      return false;
    }
  }

  globalThis.addEventListener?.("unhandledrejection", (event) => {
    if (isExtensionContextInvalidated(event.reason)) event.preventDefault();
    else reportRuntimeError(event.reason, "unhandled_rejection");
  });
  // v2.21.0 — só erros de Promise eram capturados; erros síncronos inesperados
  // (ex: um TypeError por causa de uma mudança no HTML da Eneba) não chegavam
  // ao diagnóstico. Reaproveita o mesmo canal LOG_DIAGNOSTIC que já existe.
  globalThis.addEventListener?.("error", (event) => {
    reportRuntimeError(event.error || event.message, "sync_error");
  });
  function reportRuntimeError(error, source) {
    if (isExtensionContextInvalidated(error)) return;
    if (!extensionContextAvailable()) return;
    chrome.runtime.sendMessage({
      type: "LOG_DIAGNOSTIC",
      level: "error",
      event: source,
      data: { url: location.href, message: compactText(String(error?.message || error || "")).slice(0, 300) }
    }).catch(() => {});
  }
  const MAX_WAIT_MS = 5200;
  const SECURITY_CHECK_MAX_WAIT_MS = 45000;
  const SCAN_INTERVAL_MS = 200;
  const WORKER_MIN_SETTLED_MS = 1600;
  const WORKER_DOM_QUIET_MS = 500;
  const LOOKUP_DEBOUNCE_MS = 450;
  const LOOKUP_BATCH_SIZE = 10;
  const FILTER_KEY = "sxe_eneba_filter_mode_v4";
  const LEGACY_FILTER_KEY = "sxe_filter_mode_v3";
  const SETTINGS_KEY = "sxe_settings_v2";
  const PANEL_PREFS_KEY = "sxe_eneba_panel_ui_v5";
  const LEGACY_PANEL_PREFS_KEY = "sxe_panel_ui_v4";
  const MOBILE_BREAKPOINT = 760;
  const MAPPING_PREFIX = "sxe_mapping_v1_";
  const IGNORE_PREFIX = "sxe_ignore_v1_";
  const FAVORITE_PREFIX = "sxe_favorite_v1_";
  const MIN_VALID_HISTORY_PRICE_CENTS = 100;
  const startTime = Date.now();
  let IS_LOOKUP_WORKER = new URLSearchParams(location.search).get("sxe_lookup") === "1"
    || /(?:^|[&#])sxe_lookup=1(?:&|$)/.test(location.hash);
  let workerLastMutationAt = startTime;
  let workerSecurityCheckSeen = false;
  let workerSecurityStatusSent = false;
  let workerScanTimer = null;
  let workerMutationObserver = null;

  const DEFAULT_SETTINGS = {
    feePercent: 8,
    compareMode: "estimated",
    minSavings: 5,
    minPrice: 0,
    maxPrice: 0,
    minSteamDiscount: 0,
    autoCompare: true,
    visibleOnly: true,
    historyEnabled: true,
    alertsEnabled: true,
    alertIntervalHours: 6,
    maxHistory: 90,
    hideUnavailable: false,
    hideRisky: false,
    scepticMode: false,
    colorblindSafe: false,
    readableMode: false,
    fullNarrationMode: false,
    shortcuts: {
      filterAll: "1",
      filterExcellent: "2",
      filterGood: "3",
      filterRegular: "4",
      filterReview: "5",
      focusSearch: "f",
      togglePause: "p",
      jumpToBestDeal: "b"
    },
    badgeMode: "compact",
    highContrastMode: false,
    largeTextMode: false,
    textOnlyMode: false,
    reduceMotion: false,
    minimalMode: false,
    shapeIndicators: false,
    hideUrgencyMode: false,
    dyslexiaFont: false,
    accentColor: "",
    keyboardOnlyMode: false,
    diagnosticsEnabled: true
  };

  const lookupState = new Map();
  const entriesByProduct = new Map();
  const visibleProducts = new Set();
  const observationSignatures = new Map();
  let sentEnebaResults = false;
  let lookupTimer = null;
  let observer = null;
  let cardObserver = null;
  let processing = false;
  let rescanRequested = false;
  let filterMode = "all";
  let settings = { ...DEFAULT_SETTINGS };
  let paused = false;
  let filterSearch = "";
  let sessionCompared = 0;
  let sessionErrors = 0;
  let scanStartedAt = Date.now();
  let everDetectedEntries = false;
  let lastEntriesSeenAt = Date.now();
  // v2.22.0 — minScoreFilter removido junto com o slider "Nota mínima".
  // A variável some por completo: manter um filtro invisível aplicado sobre
  // a lista, sem controle na interface, esconderia jogos sem o usuário saber
  // por quê (exatamente o que acontecia com preferências antigas salvas).
  let safeOnlyFilter = false;
  let panelDensity = "compact";
  let panelDock = "left";
  let panelZoom = 100;
  let mobilePanelOpen = false;
  let mobilePanelTab = "ranking";
  let mobileViewportActive = null;
  const PANEL_ZOOM_STEPS = [50, 60, 70, 80, 90, 100, 110, 125, 140, 160];
  let rankingMode = "smart";
  let rankingBudget = "all";
  const topHighlightedCards = new Set();
  let rankingSearch = "";
  let rankingReviewsLoading = false;
  let rankingCollapsed = false;
  let previousRankingPositions = new Map();
  const steamReviewSummaries = new Map();

  function compactText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  async function resolveLookupWorkerContext() {
    if (IS_LOOKUP_WORKER) return true;
    try {
      const response = await chrome.runtime.sendMessage({ type: "CHECK_ENEBA_LOOKUP_WORKER" });
      return response?.isWorker === true;
    } catch (error) {
      if (!isExtensionContextInvalidated(error)) console.debug("[Steam × Eneba] Contexto da consulta não confirmado.", error);
      return false;
    }
  }

  function lookupWorkerHasSteamFilter() {
    if (!IS_LOOKUP_WORKER) return true;
    const params = new URLSearchParams(location.search);
    return params.getAll("drms[]").some((value) => value.toLowerCase() === "steam");
  }

  function repairLookupWorkerSteamFilter() {
    if (!IS_LOOKUP_WORKER || lookupWorkerHasSteamFilter()) return true;
    const url = new URL(location.href);
    const attempts = Math.max(0, Number(url.searchParams.get("sxe_filter_repair") || 0));
    if (attempts >= 2) {
      sendEnebaResults([], {
        filterMissing: true,
        elapsedMs: Date.now() - startTime
      });
      return false;
    }
    url.pathname = "/br/store/all";
    url.searchParams.set("currency", "BRL");
    url.searchParams.delete("drms");
    url.searchParams.delete("drms[]");
    url.searchParams.append("drms[]", "steam");
    url.searchParams.set("page", "1");
    url.searchParams.set("sxe_lookup", "1");
    url.hash = "sxe_lookup=1";
    url.searchParams.set("sxe_filter_repair", String(attempts + 1));
    location.replace(
      url.toString()
        .replace(/drms%5B%5D=/ig, "drms[]=")
        .replace(/\+/g, "%20")
    );
    return false;
  }

  function isEnebaSecurityCheckPage() {
    const pageText = compactText(
      `${document.title || ""} ${document.body?.innerText || document.body?.textContent || ""}`
    ).slice(0, 12000);
    return /captcha|cf-chl-|challenge-platform|access denied|executando verificação de segurança|serviço de segurança|proteção contra bots|verifica(?:r|ção)? se você não é um bot|não é um bot|cloudflare|security verification|checking your browser/i.test(pageText);
  }

  function normalizeTitle(value) {
    return compactText(value)
      .toLocaleLowerCase("pt-BR")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[™®©]/g, "")
      .replace(/&/g, " and ")
      .replace(/\bgame of the year\b/g, " goty ")
      .replace(/\bx\b/g, " 10 ")
      .replace(/\bix\b/g, " 9 ")
      .replace(/\bviii\b/g, " 8 ")
      .replace(/\bvii\b/g, " 7 ")
      .replace(/\bvi\b/g, " 6 ")
      .replace(/\bv\b/g, " 5 ")
      .replace(/\biv\b/g, " 4 ")
      .replace(/\biii\b/g, " 3 ")
      .replace(/\bii\b/g, " 2 ")
      .replace(/\bthe\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function tokenSet(value) {
    return new Set(normalizeTitle(value).split(" ").filter((token) => token.length > 1));
  }

  function similarity(searchTitle, candidateTitle) {
    const a = normalizeTitle(searchTitle);
    const b = normalizeTitle(candidateTitle);
    if (!a || !b) return 0;
    if (a === b) return 1;
    const setA = tokenSet(a);
    const setB = tokenSet(b);
    const intersection = [...setA].filter((token) => setB.has(token)).length;
    const precision = setB.size ? intersection / setB.size : 0;
    const recall = setA.size ? intersection / setA.size : 0;
    let score = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    if (a.includes(b) || b.includes(a)) score = Math.max(score, 0.88);
    return Math.max(0, Math.min(1, score));
  }

  function parseBRL(text) {
    const match = compactText(text).match(/R\$\s*([\d.]+,\d{2})/i);
    if (!match) return null;
    const value = Number(match[1].replace(/\./g, "").replace(",", "."));
    return Number.isFinite(value) ? value : null;
  }

  function parseNumberInput(value) {
    const normalized = String(value || "").trim().replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function formatBRL(value) {
    if (!Number.isFinite(value)) return "Preço indisponível";
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
  }

  function formatDate(value) {
    if (!Number.isFinite(Number(value))) return "—";
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(Number(value)));
  }

  function ageLabel(value) {
    const age = Date.now() - Number(value || 0);
    if (!Number.isFinite(age) || age < 0) return "agora";
    if (age < 60_000) return "agora";
    if (age < 3_600_000) return `${Math.floor(age / 60_000)} min`;
    if (age < 86_400_000) return `${Math.floor(age / 3_600_000)} h`;
    return `${Math.floor(age / 86_400_000)} d`;
  }

  function trendText(cents) {
    if (!Number.isFinite(Number(cents)) || Number(cents) === 0) return "→ estável";
    const value = Math.abs(Number(cents)) / 100;
    return Number(cents) < 0 ? `↓ ${formatBRL(value)}` : `↑ ${formatBRL(value)}`;
  }

  function riskInfo(entry, result) {
    const warnings = compatibilityWarnings(entry, result);
    let points = 0;
    if (entry.meta.activationType === "gift") points += 25;
    if (entry.meta.activationType === "account") points += 100;
    if (["Argentina", "Turquia", "Europa", "EUA"].includes(entry.meta.region)) points += 35;
    if (result?.requiresReview) points += 25;
    if (warnings.length) points += Math.min(35, warnings.length * 15);
    const level = points >= 60 ? "alto" : points >= 25 ? "médio" : "baixo";
    return { points: Math.min(100, points), level, risky: points >= 25 };
  }

  function dealScoreBreakdown(entry, result) {
    const info = comparisonInfo(entry, result);
    if (!info.available) {
      return { total: 0, savings: 0, discount: 0, confidence: 0, riskPenalty: 0 };
    }

    // A nota anterior saturava a economia em 55 pontos quando a diferença
    // passava de 44%, fazendo muitas ofertas distintas terminarem em 75/100.
    // Agora a economia relativa e a economia absoluta contribuem separadamente.
    const percentageSavings = Math.min(40, Math.max(0, info.percentage) * 0.45);
    const absoluteSavings = Math.min(25, Math.log10(1 + Math.max(0, info.difference)) * 12);
    const savings = percentageSavings + absoluteSavings;
    const discount = Math.min(10, Math.max(0, Number(result?.discountPercent || 0)) * 0.12);
    const confidence = Math.min(20, Math.max(0, Number(result?.score || 0)) * 20);
    const riskPenalty = Math.min(30, riskInfo(entry, result).points * 0.40);
    const total = Math.max(0, Math.min(100, Math.round(savings + discount + confidence - riskPenalty)));

    return {
      total,
      savings: Math.round(savings),
      discount: Math.round(discount),
      confidence: Math.round(confidence),
      riskPenalty: Math.round(riskPenalty)
    };
  }

  function dealScore(entry, result) {
    return dealScoreBreakdown(entry, result).total;
  }

  function scoreBand(score) {
    const value = Number(score || 0);
    if (value >= 85) return { key: "excellent", label: "Excelente", range: "85–100" };
    if (value >= 70) return { key: "good", label: "Boa", range: "70–84" };
    return { key: "regular", label: "Regular", range: "0–69" };
  }

  function formatCompactCount(value) {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return "0";
    return new Intl.NumberFormat("pt-BR", {
      notation: number >= 1000 ? "compact" : "standard",
      maximumFractionDigits: 1
    }).format(number);
  }

  function translateReviewDescription(value) {
    const descriptions = {
      "Overwhelmingly Positive": "Extremamente positivas",
      "Very Positive": "Muito positivas",
      "Mostly Positive": "Majoritariamente positivas",
      Positive: "Positivas",
      Mixed: "Neutras",
      "Mostly Negative": "Majoritariamente negativas",
      Negative: "Negativas",
      "Very Negative": "Muito negativas",
      "Overwhelmingly Negative": "Extremamente negativas",
      "No user reviews": "Sem avaliações"
    };
    return descriptions[compactText(value)] || compactText(value) || "Avaliação não informada";
  }

  function reviewForRankingMetric(metric) {
    const appId = String(metric?.state?.result?.appId || "");
    return appId ? steamReviewSummaries.get(appId) : null;
  }

  function rankingReviewMarkup(metric) {
    const appId = String(metric?.state?.result?.appId || "");
    const review = reviewForRankingMetric(metric);
    if (!appId) {
      return '<div class="sxe-ranking-review unavailable"><strong>Sem AppID confirmado</strong><span>A avaliação da Steam não pôde ser vinculada.</span></div>';
    }
    if (!review) {
      return '<div class="sxe-ranking-review loading"><strong>Carregando avaliações…</strong><span>Buscando nota e quantidade na Steam.</span></div>';
    }
    if (!review.available || review.positivePercent == null) {
      return `<div class="sxe-ranking-review unavailable"><strong>Sem nota disponível</strong><span>${escapeHtml(review.error || "Este jogo ainda não tem avaliações públicas.")}</span></div>`;
    }
    const approval = Number(review.positivePercent);
    const band = approval >= 85 ? "excellent" : approval >= 70 ? "good" : approval >= 50 ? "mixed" : "bad";
    return `<div class="sxe-ranking-review ${band}">
      <strong>${approval}% positivas</strong>
      <span>${escapeHtml(formatCompactCount(review.totalReviews))} avaliações • ${escapeHtml(translateReviewDescription(review.description))}</span>
    </div>`;
  }

  async function loadRankingReviews(overlay) {
    if (rankingReviewsLoading) return;
    const appIds = [...new Set(collectCurrentMetrics()
      .filter((metric) => metric.state?.result?.found)
      .map((metric) => String(metric.state.result.appId || ""))
      .filter((appId) => appId && !steamReviewSummaries.has(appId)))];
    if (!appIds.length) return;
    rankingReviewsLoading = true;
    try {
      const response = await chrome.runtime.sendMessage({
        type: "GET_STEAM_REVIEW_SUMMARIES",
        appIds
      });
      if (response?.ok) {
        for (const review of response.reviews || []) {
          if (review?.appId) steamReviewSummaries.set(String(review.appId), review);
        }
        for (const appId of appIds) {
          if (!steamReviewSummaries.has(appId)) {
            steamReviewSummaries.set(appId, {
              appId,
              available: false,
              error: "A Steam não retornou um resumo de avaliações para este jogo."
            });
          }
        }
      } else {
        for (const appId of appIds) {
          steamReviewSummaries.set(appId, {
            appId,
            available: false,
            error: response?.error || "Avaliações indisponíveis."
          });
        }
      }
    } catch (error) {
      for (const appId of appIds) {
        steamReviewSummaries.set(appId, {
          appId,
          available: false,
          error: error?.message || "Avaliações indisponíveis."
        });
      }
    } finally {
      rankingReviewsLoading = false;
      if (overlay?.isConnected) openRankingDialog(rankingMode, rankingBudget);
      const sidePanel = document.getElementById("sxe-filter-panel");
      if (sidePanel?.isConnected) renderRankingPanel(sidePanel, collectCurrentMetrics());
    }
  }

  // v2.23.0 — busca sob demanda (com micro-lote) da avaliação Steam para o
  // badge compacto do card, sem depender do painel de ranking estar aberto.
  const badgeReviewFetchQueue = new Set();
  const badgeReviewWatchers = new Map();
  let badgeReviewFetchTimer = null;

  function requestBadgeReviewSummary(appId, onReady) {
    const key = String(appId || "");
    if (!key) return;
    if (steamReviewSummaries.has(key)) {
      onReady?.();
      return;
    }
    if (onReady) {
      if (!badgeReviewWatchers.has(key)) badgeReviewWatchers.set(key, new Set());
      badgeReviewWatchers.get(key).add(onReady);
    }
    badgeReviewFetchQueue.add(key);
    if (badgeReviewFetchTimer) return;
    badgeReviewFetchTimer = setTimeout(flushBadgeReviewQueue, 220);
  }

  async function flushBadgeReviewQueue() {
    const appIds = [...badgeReviewFetchQueue];
    badgeReviewFetchQueue.clear();
    badgeReviewFetchTimer = null;
    if (!appIds.length) return;
    try {
      const response = await chrome.runtime.sendMessage({ type: "GET_STEAM_REVIEW_SUMMARIES", appIds });
      if (response?.ok) {
        for (const review of response.reviews || []) {
          if (review?.appId) steamReviewSummaries.set(String(review.appId), review);
        }
      }
    } catch (error) {
      // segue sem avaliação — não deve bloquear o restante do card.
    }
    for (const appId of appIds) {
      if (!steamReviewSummaries.has(appId)) {
        steamReviewSummaries.set(appId, { appId, available: false, error: "Avaliações indisponíveis." });
      }
      const watchers = badgeReviewWatchers.get(appId);
      if (watchers) {
        for (const callback of watchers) callback();
        badgeReviewWatchers.delete(appId);
      }
    }
  }

  function badgeReviewInline(review) {
    if (!review || !review.available || review.positivePercent == null) return "";
    const approval = Number(review.positivePercent);
    const band = approval >= 85 ? "excellent" : approval >= 70 ? "good" : approval >= 50 ? "mixed" : "bad";
    return `<span class="sxe-badge-rating sxe-rating-${band}">${approval}% <i>&middot;</i> ${escapeHtml(formatCompactCount(review.totalReviews))}</span>`;
  }


  function bestComparablePrice(metric) {
    if (!metric?.info?.available) return null;
    return Math.min(metric.info.enebaPrice, metric.info.steamPrice);
  }

  function rankingHistorySignals(metric) {
    const insights = metric?.state?.insights || null;
    const result = metric?.state?.result || null;
    const enebaCents = Number.isFinite(enebaComparablePrice(metric.entry))
      ? Math.round(enebaComparablePrice(metric.entry) * 100)
      : null;
    const winnerIsSteam = metric.info.winner === "steam";
    const currentWinnerCents = winnerIsSteam ? Number(result?.priceCents) : enebaCents;
    const lowestWinnerCents = winnerIsSteam
      ? Number(insights?.lowestSteamCents)
      : Number(insights?.lowestEnebaCents);
    const atLocalLow = Number.isFinite(currentWinnerCents)
      && Number.isFinite(lowestWinnerCents)
      && currentWinnerCents <= lowestWinnerCents;
    const change7d = Number(insights?.steamChange7dCents);
    const falling = Number.isFinite(change7d) && change7d < 0;
    const rising = Number.isFinite(change7d) && change7d > 0;
    return { insights, atLocalLow, falling, rising, change7d };
  }

  function opportunityIndex(metric, maxSaving = 1) {
    const history = rankingHistorySignals(metric);
    const savingStrength = maxSaving > 0 ? Math.min(1, metric.info.difference / maxSaving) : 0;
    const percentageStrength = Math.min(1, metric.info.percentage / 75);
    const confidence = Math.min(1, Number(metric.state?.result?.score || 0));
    const safety = Math.max(0, 1 - Number(metric.risk?.points || 0) / 100);
    const historyBonus = history.atLocalLow ? 1 : history.falling ? 0.65 : history.rising ? 0 : 0.3;
    const value = metric.score * 0.55
      + savingStrength * 14
      + percentageStrength * 10
      + confidence * 8
      + safety * 7
      + historyBonus * 6;
    return Math.max(0, Math.min(100, Math.round(value)));
  }

  function rankingReason(metric) {
    const reasons = [];
    const history = rankingHistorySignals(metric);
    const confidence = Math.round(Number(metric.state?.result?.score || 0) * 100);
    if (history.atLocalLow) reasons.push("menor preço local");
    else if (history.falling) reasons.push("preço em queda");
    if (metric.info.percentage >= 60) reasons.push(`${metric.info.percentage.toFixed(0)}% mais barato`);
    else if (metric.info.difference >= 50) reasons.push(`economia de ${formatBRL(metric.info.difference)}`);
    if (!metric.risk.risky) reasons.push("baixo risco");
    if (confidence >= 95) reasons.push(`match ${confidence}%`);
    if (!reasons.length) reasons.push(`nota ${metric.score}/100`);
    return reasons.slice(0, 3).join(" • ");
  }

  function rankingMovement(productKey, currentIndex) {
    const previous = previousRankingPositions.get(productKey);
    if (!Number.isFinite(previous)) return { key: "new", label: "NOVO" };
    const delta = previous - currentIndex;
    if (delta > 0) return { key: "up", label: `▲${delta}` };
    if (delta < 0) return { key: "down", label: `▼${Math.abs(delta)}` };
    return { key: "same", label: "•" };
  }

  function eligibleRankingMetrics(metrics, budget = rankingBudget) {
    const maxBudget = budget === "all" ? Infinity : Number(budget);
    return metrics.filter((item) => {
      const price = bestComparablePrice(item);
      return item.info.available
        && item.info.difference >= Number(settings.minSavings || 0)
        && !["review", "unavailable", "ignored", "pending"].includes(item.category)
        && Number.isFinite(price)
        && price <= maxBudget
        && (
          !rankingSearch
          || normalizeTitle(`${item.entry.rawTitle} ${item.entry.title} ${item.state?.result?.title || ""}`).includes(rankingSearch)
        );
    });
  }

  function sortedRankingMetrics(metrics, mode = rankingMode, budget = rankingBudget) {
    const eligible = eligibleRankingMetrics(metrics, budget);
    const maxSaving = Math.max(1, ...eligible.map((item) => item.info.difference));
    for (const item of eligible) item.opportunityIndex = opportunityIndex(item, maxSaving);
    return eligible.sort((a, b) => {
      if (mode === "saving") return b.info.difference - a.info.difference || b.score - a.score;
      if (mode === "percentage") return b.info.percentage - a.info.percentage || b.score - a.score;
      if (mode === "approval") {
        return Number(reviewForRankingMetric(b)?.positivePercent ?? -1)
          - Number(reviewForRankingMetric(a)?.positivePercent ?? -1)
          || b.score - a.score;
      }
      if (mode === "reviews") {
        return Number(reviewForRankingMetric(b)?.totalReviews || 0)
          - Number(reviewForRankingMetric(a)?.totalReviews || 0)
          || b.score - a.score;
      }
      if (mode === "safe") return a.risk.points - b.risk.points || b.score - a.score || b.info.difference - a.info.difference;
      if (mode === "trend") {
        const trendValue = (item) => {
          const signal = rankingHistorySignals(item);
          if (signal.atLocalLow) return 1_000_000;
          return Number.isFinite(signal.change7d) ? -signal.change7d : -Infinity;
        };
        return trendValue(b) - trendValue(a) || b.score - a.score;
      }
      return b.opportunityIndex - a.opportunityIndex || b.score - a.score || b.info.difference - a.info.difference;
    });
  }

  function collectCurrentMetrics() {
    const seenCards = new Set();
    const metrics = [];
    for (const entry of entriesByProduct.values()) {
      if (!entry.card?.isConnected || seenCards.has(entry.card)) continue;
      seenCards.add(entry.card);
      const metric = entryMetrics(entry);
      metric.quality = qualityCategory(metric);
      metrics.push(metric);
    }
    return metrics;
  }

  function winnerUrl(metric) {
    return metric.info.winner === "steam" ? metric.state?.result?.url : metric.entry.href;
  }

  function updateRankingSnapshot(ranked) {
    previousRankingPositions = new Map(ranked.map((item, index) => [item.entry.productKey, index]));
  }

  function renderRankingPanel(panel, metrics) {
    const ranked = sortedRankingMetrics(metrics, rankingMode, rankingBudget);
    const topContainer = panel.querySelector(".sxe-top-deals");
    if (!topContainer) return;

    // Preserva a posição mesmo quando novos resultados atualizam o ranking.
    // Sem isso, cada renderização recriava a lista e voltava para o topo.
    const previousScrollArea = topContainer.querySelector(".sxe-rank-scroll");
    const previousScrollTop = previousScrollArea?.scrollTop || 0;
    const previousScrollHeight = previousScrollArea?.scrollHeight || 0;
    const previousClientHeight = previousScrollArea?.clientHeight || 0;
    const wasNearBottom = previousScrollHeight > 0
      && previousScrollTop + previousClientHeight >= previousScrollHeight - 12;

    if (!ranked.length) {
      topContainer.innerHTML = '<small>Compare alguns jogos para formar o ranking.</small>';
      return;
    }

    topContainer.innerHTML = `
      <div class="sxe-rank-scroll" tabindex="0" aria-label="Ranking de oportunidades. Use a roda do mouse para navegar.">
        <div class="sxe-rank-compact-list">
          ${ranked.map((item, index) => {
            const movement = rankingMovement(item.entry.productKey, index);
            const winner = item.info.winner === "steam" ? "Steam" : "Eneba";
            const band = scoreBand(item.score).key;
            const discountPercent = Number(item.state?.result?.discountPercent || 0);
            const savingPercentage = Number(item.info.percentage || 0);
            const savingWidth = Math.max(4, Math.min(100, savingPercentage));
            // v2.23.0 — card igual ao do ranking da Steam: duas linhas de
            // preço (Steam/Eneba) + linha "X vence" + barra, em vez do
            // resumo de uma linha só que escondia o preço de cada loja.
            const cover = item.entry.image
              ? `<img src="${escapeHtml(item.entry.image)}" alt="" loading="lazy">`
              : `<span>🎮</span>`;
            return `<article class="sxe-rank-compact" data-rank-key="${escapeHtml(item.entry.productKey)}">
              <span class="sxe-rank-compact-position">${index + 1}</span>
              <button type="button" class="sxe-rank-compact-main" data-top-product="${escapeHtml(item.entry.productKey)}" title="Localizar ${escapeHtml(item.entry.title)} na página">
                <span class="sxe-rank-compact-cover">${cover}</span>
                <span class="sxe-rank-compact-info">
                  <span class="sxe-rank-compact-name"><strong title="${escapeHtml(item.entry.title)}">${escapeHtml(item.entry.title)}</strong><em class="${band}">${item.score}/100</em></span>
                  <span class="sxe-rank-compact-prices">
                    <small>Steam <b>${Number.isFinite(item.info.steamPrice) ? escapeHtml(formatBRL(item.info.steamPrice)) : "—"}</b>${discountPercent ? ` <i>-${discountPercent}%</i>` : ""}</small>
                    <small>Eneba <b>${Number.isFinite(item.info.enebaPrice) ? escapeHtml(formatBRL(item.info.enebaPrice)) : "—"}</b></small>
                  </span>
                  <span class="sxe-rank-compact-saving"><b>${escapeHtml(winner)} vence</b><small>${escapeHtml(formatBRL(item.info.difference))} • ${savingPercentage.toFixed(0)}%</small></span>
                  <span class="sxe-rank-compact-progress"><i style="width:${savingWidth}%"></i></span>
                </span>
              </button>
              <button type="button" class="sxe-rank-compact-track${item.favorite ? " active" : ""}" data-rank-track="${escapeHtml(item.entry.productKey)}" title="${item.favorite ? "Editar acompanhamento" : "Acompanhar este jogo"}">${item.favorite ? "★" : "☆"}</button>
              <button type="button" class="sxe-rank-compact-open" data-rank-open="${escapeHtml(item.entry.productKey)}" title="Abrir a melhor oferta na ${escapeHtml(winner)}">↗</button>
              <i class="sxe-rank-compact-movement ${movement.key}">${movement.label}</i>
            </article>`;
          }).join("")}
        </div>
      </div>
      <div class="sxe-rank-footer">
        <small>↕ Role para navegar por ${ranked.length} ofertas</small>
        <button type="button" class="sxe-open-ranking" data-open-ranking>Ver mais</button>
      </div>`;

    for (const button of topContainer.querySelectorAll("[data-top-product]")) {
      button.addEventListener("click", () => {
        const entry = entriesByProduct.get(button.dataset.topProduct);
        entry?.card?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
    for (const button of topContainer.querySelectorAll("[data-rank-track]")) {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const entry = entriesByProduct.get(button.dataset.rankTrack);
        if (entry) openFavoriteDialog(entry, lookupState.get(entry.productKey));
      });
    }
    for (const button of topContainer.querySelectorAll("[data-rank-open]")) {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const entry = entriesByProduct.get(button.dataset.rankOpen);
        const metric = entry ? entryMetrics(entry) : null;
        const url = metric ? winnerUrl(metric) : null;
        if (url) window.open(url, "_blank", "noopener,noreferrer");
      });
    }

    const scrollArea = topContainer.querySelector(".sxe-rank-scroll");
    if (scrollArea) {
      const maxScrollTop = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
      scrollArea.scrollTop = wasNearBottom ? maxScrollTop : Math.min(previousScrollTop, maxScrollTop);

      scrollArea.addEventListener("wheel", (event) => {
        if (scrollArea.scrollHeight <= scrollArea.clientHeight) return;

        // Nos limites da lista, deixa a roda seguir para o corpo do painel.
        // Sem isto o ranking engolia o gesto (ele ocupa toda a faixa inferior
        // do painel) e o rodapé com "Ver mais" era inalcançável. A propagação
        // para a página da Eneba continua barrada pelo overscroll-behavior
        // do próprio corpo do painel.
        const noFim = scrollArea.scrollTop + scrollArea.clientHeight >= scrollArea.scrollHeight - 1;
        const noTopo = scrollArea.scrollTop <= 0;
        if ((event.deltaY > 0 && noFim) || (event.deltaY < 0 && noTopo)) return;

        // Não é passivo porque preventDefault é necessário.
        event.preventDefault();
        event.stopPropagation();
        scrollArea.scrollTop += event.deltaY;
      }, { passive: false });
    }

    // "Ver mais" sempre abre todas as ofertas, independentemente do orçamento
    // usado no ranking lateral.
    topContainer.querySelector("[data-open-ranking]")?.addEventListener("click", () => openRankingDialog(rankingMode, "all", true));
    updateRankingSnapshot(ranked);
    // A aprovação Steam no resumo do ranking (v2.22.0) depende desse resumo já
    // ter sido buscado; dispara em segundo plano e o próprio loadRankingReviews
    // re-renderiza este painel quando os dados chegarem.
    loadRankingReviews();
  }

  // Destaca visualmente as 3 melhores ofertas encontradas na página (sem mover
  // nenhum card no DOM — a Eneba usa React e reordenar fisicamente arriscaria
  // conflitar com a reconciliação dela). Reaproveita as métricas já calculadas
  // em applyCurrentFilter, então não adiciona nenhuma passagem extra sobre os
  // jogos nem nenhuma consulta de rede.
  function applyTopHighlights(metrics) {
    const eligible = metrics
      .filter((metric) => metric.entry?.card?.isConnected && (metric.quality === "excellent" || metric.quality === "good"))
      .sort((a, b) => b.score - a.score || (b.info?.difference || 0) - (a.info?.difference || 0));
    const top = eligible.slice(0, 3);
    const nextCards = new Set(top.map((metric) => metric.entry.card));

    for (const card of topHighlightedCards) {
      if (nextCards.has(card)) continue;
      card.classList.remove("sxe-card-top");
      card.querySelector(":scope > .sxe-top-ribbon")?.remove();
      topHighlightedCards.delete(card);
    }

    top.forEach((metric, index) => {
      const card = metric.entry.card;
      if (getComputedStyle(card).position === "static") card.classList.add("sxe-card-position");
      card.classList.add("sxe-card-top");
      let ribbon = card.querySelector(":scope > .sxe-top-ribbon");
      if (!ribbon) {
        ribbon = document.createElement("div");
        ribbon.className = "sxe-top-ribbon";
        card.appendChild(ribbon);
      }
      ribbon.textContent = `Nº${index + 1} da página`;
      ribbon.title = "Uma das melhores ofertas encontradas nesta página";
      topHighlightedCards.add(card);
    });
  }

  function openRankingDialog(mode = rankingMode, budget = rankingBudget, resetSearch = false) {
    if (resetSearch) rankingSearch = "";
    rankingMode = mode;
    rankingBudget = budget;
    savePanelPrefs();
    const metrics = collectCurrentMetrics();
    const ranked = sortedRankingMetrics(metrics, mode, budget);
    const totalSaving = ranked.reduce((sum, item) => sum + item.info.difference, 0);
    const average = ranked.length ? Math.round(ranked.reduce((sum, item) => sum + item.score, 0) / ranked.length) : 0;
    const reviews = ranked
      .map(reviewForRankingMetric)
      .filter((review) => review?.available && review.positivePercent != null);
    const averageApproval = reviews.length
      ? Math.round(reviews.reduce((sum, review) => sum + Number(review.positivePercent), 0) / reviews.length)
      : null;
    const totalReviews = reviews.reduce((sum, review) => sum + Number(review.totalReviews || 0), 0);
    // v2.24.0 — "loja que mais venceu": conta, entre os jogos comparados
    // nesta sessão, quantas vezes Steam x Eneba saiu mais barata. Complementa
    // a "economia potencial" que já existia, fechando a ideia de um resumo
    // de economia sem precisar de uma tela nova.
    const steamWinCount = ranked.filter((item) => item.info.winner === "steam").length;
    const enebaWinCount = ranked.filter((item) => item.info.winner === "eneba").length;
    const dominantStoreLabel = steamWinCount === enebaWinCount
      ? null
      : steamWinCount > enebaWinCount ? "Steam" : "Eneba";
    const dominantStoreWins = Math.max(steamWinCount, enebaWinCount);
    const modeLabels = {
      smart: "Inteligente",
      score: "Nota da oferta",
      approval: "Avaliação Steam",
      reviews: "Mais avaliados",
      saving: "Economia R$",
      percentage: "Economia %",
      safe: "Segurança",
      trend: "Queda recente"
    };
    const budgetLabels = { all: "Todos", 20: "Até R$ 20", 50: "Até R$ 50", 100: "Até R$ 100" };
    const overlay = createOverlay(`
      <header>
        <div><strong>Gerenciador de oportunidades Eneba</strong><span>Capas, preços, avaliações Steam e notas em uma visão legível</span></div>
        <button type="button" class="sxe-dialog-close" aria-label="Fechar">×</button>
      </header>
      <div class="sxe-ranking-dialog-body">
        <label class="sxe-ranking-search"><span>⌕</span><input type="search" data-rank-search value="${escapeHtml(rankingSearch)}" placeholder="Buscar jogo no gerenciador…"></label>
        <div class="sxe-ranking-toolbar">
          <div class="sxe-ranking-modes">
            ${Object.entries(modeLabels).map(([key, label]) => `<button type="button" data-rank-mode="${key}" class="${mode === key ? "active" : ""}">${label}</button>`).join("")}
          </div>
          <div class="sxe-ranking-budgets">
            ${Object.entries(budgetLabels).map(([key, label]) => `<button type="button" data-rank-budget="${key}" class="${String(budget) === key ? "active" : ""}">${label}</button>`).join("")}
          </div>
        </div>
        <div class="sxe-ranking-summary">
          <span><b>${ranked.length}</b> jogos comparados</span>
          <span><b>${average}/100</b> nota média da oferta</span>
          <span><b>${averageApproval == null ? "—" : `${averageApproval}%`}</b> aprovação média Steam</span>
          <span><b>${escapeHtml(formatCompactCount(totalReviews))}</b> avaliações somadas</span>
          <span><b>${formatBRL(totalSaving)}</b> economia potencial</span>
          ${dominantStoreLabel ? `<span><b>${escapeHtml(dominantStoreLabel)}</b> venceu mais (${dominantStoreWins}/${ranked.length})</span>` : ""}
        </div>
        <div class="sxe-ranking-list">
          ${ranked.length ? ranked.map((item, index) => {
            const movement = rankingMovement(item.entry.productKey, index);
            const history = rankingHistorySignals(item);
            const winner = item.info.winner === "steam" ? "Steam" : "Eneba";
            const cover = item.entry.image
              ? `<img src="${escapeHtml(item.entry.image)}" alt="Capa de ${escapeHtml(item.entry.title)}" loading="lazy">`
              : `<div class="sxe-ranking-cover-placeholder">SEM CAPA</div>`;
            return `<article class="sxe-ranking-item">
              <div class="sxe-ranking-position"><b>${index + 1}</b><span class="${movement.key}">${movement.label}</span></div>
              <div class="sxe-ranking-cover">${cover}</div>
              <div class="sxe-ranking-main">
                <div class="sxe-ranking-name"><strong>${escapeHtml(item.entry.title)}</strong><span class="sxe-rank-score ${scoreBand(item.score).key}">${item.score}/100</span></div>
                <p>${escapeHtml(rankingReason(item))}</p>
                ${rankingReviewMarkup(item)}
                <div class="sxe-ranking-prices">
                  <span>Steam <b>${Number.isFinite(item.info.steamPrice) ? formatBRL(item.info.steamPrice) : "—"}</b>${Number(item.state?.result?.discountPercent || 0) ? ` <i>-${Number(item.state.result.discountPercent)}%</i>` : ""}</span>
                  <span>Eneba <b>${Number.isFinite(item.info.enebaPrice) ? formatBRL(item.info.enebaPrice) : "—"}</b></span>
                  <span class="winner">${winner} vence</span>
                </div>
                <div class="sxe-ranking-gap"><i style="width:${Math.max(4, Math.min(100, item.info.percentage))}%"></i></div>
                <div class="sxe-ranking-signals">
                  <span>Economia ${formatBRL(item.info.difference)}</span>
                  <span>${item.info.percentage.toFixed(0)}%</span>
                  <span>Risco ${item.risk.level}</span>
                  ${history.atLocalLow ? '<span class="hot">🔥 menor local</span>' : history.falling ? '<span class="down">↓ em queda</span>' : ''}
                </div>
              </div>
              <div class="sxe-ranking-actions">
                <button type="button" class="sxe-rank-action-locate" data-rank-locate="${escapeHtml(item.entry.productKey)}" title="Localizar este jogo na página">⌖ <span>Localizar jogo</span></button>
                <button type="button" class="sxe-rank-action-open" data-rank-open="${escapeHtml(item.entry.productKey)}" title="Abrir a melhor oferta na ${winner}">↗ <span>Abrir ${winner}</span></button>
                <button type="button" class="sxe-rank-action-favorite ${item.favorite ? "active" : ""}" data-rank-favorite="${escapeHtml(item.entry.productKey)}" title="${item.favorite ? "Editar acompanhamento" : "Acompanhar este jogo"}">${item.favorite ? "★" : "☆"} <span>${item.favorite ? "Acompanhando" : "Acompanhar"}</span></button>
                <button type="button" class="sxe-rank-action-copy" data-rank-copy="${escapeHtml(item.entry.productKey)}" title="Copiar os dados da oferta">⧉ <span>Copiar oferta</span></button>
              </div>
            </article>`;
          }).join("") : '<p class="sxe-empty-options">Nenhuma promoção atende ao critério e orçamento selecionados.</p>'}
        </div>
      </div>`, "Radar de oportunidades");
    overlay.querySelector(".sxe-match-dialog")?.classList.add("sxe-ranking-dialog");
    overlay.querySelector("[data-rank-search]")?.addEventListener("input", (event) => {
      rankingSearch = normalizeTitle(event.target.value);
      for (const item of overlay.querySelectorAll(".sxe-ranking-item")) {
        const haystack = normalizeTitle(item.textContent);
        item.hidden = Boolean(rankingSearch && !haystack.includes(rankingSearch));
      }
    });
    for (const button of overlay.querySelectorAll("[data-rank-mode]")) button.addEventListener("click", () => openRankingDialog(button.dataset.rankMode, budget));
    for (const button of overlay.querySelectorAll("[data-rank-budget]")) button.addEventListener("click", () => openRankingDialog(rankingMode, button.dataset.rankBudget));
    for (const button of overlay.querySelectorAll("[data-rank-locate]")) button.addEventListener("click", () => {
      const entry = entriesByProduct.get(button.dataset.rankLocate);
      closeOverlay();
      entry?.card?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    for (const button of overlay.querySelectorAll("[data-rank-open]")) button.addEventListener("click", () => {
      const entry = entriesByProduct.get(button.dataset.rankOpen);
      const metric = entry ? entryMetrics(entry) : null;
      const url = metric ? winnerUrl(metric) : null;
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    });
    for (const button of overlay.querySelectorAll("[data-rank-favorite]")) button.addEventListener("click", () => {
      const entry = entriesByProduct.get(button.dataset.rankFavorite);
      if (entry) openFavoriteDialog(entry, lookupState.get(entry.productKey));
    });
    for (const button of overlay.querySelectorAll("[data-rank-copy]")) button.addEventListener("click", () => {
      const entry = entriesByProduct.get(button.dataset.rankCopy);
      const result = entry ? lookupState.get(entry.productKey)?.result : null;
      if (entry) copyOffer(entry, result);
    });
    loadRankingReviews(overlay);
  }

  function applyBadgeMode() {
    document.documentElement.dataset.sxeBadgeMode = settings.badgeMode || "normal";
  }

  function applyAccentColor(settings) {
    const style = document.documentElement.style;
    if (!settings.accentColor || settings.colorblindSafe) {
      style.removeProperty("--sxe-good");
      style.removeProperty("--sxe-good-bg");
      style.removeProperty("--sxe-good-text");
      return;
    }
    const hex = settings.accentColor.replace("#", "");
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    style.setProperty("--sxe-good", settings.accentColor);
    style.setProperty("--sxe-good-bg", `rgba(${r}, ${g}, ${b}, .22)`);
    style.setProperty("--sxe-good-text", settings.accentColor);
  }

  function applyAccessibilityClasses() {
    const root = document.documentElement.classList;
    root.toggle("sxe-colorblind-safe", settings.colorblindSafe === true);
    root.toggle("sxe-high-contrast", settings.highContrastMode === true);
    root.toggle("sxe-large-text", settings.largeTextMode === true);
    root.toggle("sxe-text-only", settings.textOnlyMode === true);
    root.toggle("sxe-reduce-motion", settings.reduceMotion === true);
    root.toggle("sxe-minimal-mode", settings.minimalMode === true);
    root.toggle("sxe-shape-indicators", settings.shapeIndicators === true);
    root.toggle("sxe-hide-urgency", settings.hideUrgencyMode === true);
    root.toggle("sxe-dyslexia-font", settings.dyslexiaFont === true);
    applyAccentColor(settings);
  }

  function hashText(value) {
    const text = String(value || "");
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }

  function canonicalProductUrl(href) {
    try {
      const url = new URL(href, location.href);
      url.search = "";
      url.hash = "";
      return url.toString();
    } catch (_) {
      return href || "";
    }
  }

  function productKeyFromHref(href) {
    try {
      return new URL(href, location.href).pathname.toLocaleLowerCase("pt-BR");
    } catch (_) {
      return canonicalProductUrl(href);
    }
  }

  function mappingStorageKey(productKey) {
    return `${MAPPING_PREFIX}${hashText(productKey)}`;
  }

  function ignoreStorageKey(productKey) {
    return `${IGNORE_PREFIX}${hashText(productKey)}`;
  }

  function favoriteStorageKey(productKey) {
    return `${FAVORITE_PREFIX}${hashText(productKey)}`;
  }

  function isProductHref(href) {
    try {
      const url = new URL(href, location.href);
      if (url.hostname !== "www.eneba.com") return false;
      if (!url.pathname.startsWith("/br/")) return false;
      return !/^\/br\/(?:$|store(?:\/|$)|promo(?:\/|$)|support(?:\/|$)|cart(?:\/|$)|wishlist(?:\/|$)|collection(?:\/|$)|blog(?:\/|$))/i.test(url.pathname);
    } catch (_) {
      return false;
    }
  }

  function isSteamProduct(anchor, card) {
    const href = canonicalProductUrl(anchor.href);
    let path = "";
    try { path = new URL(href).pathname.toLowerCase(); } catch (_) {}
    if (/\/br\/steam(?:-|\/)|\/br\/steam-gift(?:-|\/)/i.test(path)) return true;
    return [...card.querySelectorAll("img[alt]")]
      .some((image) => /^steam(?:\s+gift)?$/i.test(compactText(image.alt)));
  }

  function isNonComparableSteamProduct(title, href) {
    const text = normalizeTitle(`${title} ${href}`);
    const randomProduct = /\b(random|aleatorio|surpresa)\b/.test(text) && /\b(key|codigo|chave)\b/.test(text);
    const storedValue = /\b(gift card|wallet|saldo|carteira)\b/.test(text);
    const account = /\b(account|conta)\b/.test(text);
    return randomProduct || storedValue || account;
  }

  function cleanEnebaTitle(title) {
    return compactText(title)
      .replace(/[™®©]/g, "")
      .replace(/\s*\(PC\)\s*/gi, " ")
      .replace(/\s+(?:PC\s+)?Steam\s+(?:Key|Gift|Account)\b.*$/i, "")
      .replace(/\s+Steam\s+(?:Key|Gift|Account)\b.*$/i, "")
      .replace(/\s+(?:GLOBAL|LATAM|BRASIL|BRAZIL|ROW|EUROPE|EMEA|ARGENTINA|TURKEY|EU|US|USA)\s*$/i, "")
      .replace(/\s+-\s+(?:PC|Steam).*$/i, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extractProductMeta(title, href) {
    const raw = compactText(`${title} ${href}`);
    const normalized = normalizeTitle(raw);
    let activationType = "key";
    if (/\bsteam gift\b|\bgift\b/.test(normalized)) activationType = "gift";
    if (/\baccount\b|\bconta\b/.test(normalized)) activationType = "account";

    let region = "Não informada";
    const regionRules = [
      [/\bglobal\b/i, "Global"], [/\blatam\b/i, "LATAM"], [/\bbrasil\b|\bbrazil\b/i, "Brasil"],
      [/\beurope\b|\bemea\b|\beu\b/i, "Europa"], [/\brow\b/i, "ROW"],
      [/\bargentina\b/i, "Argentina"], [/\bturkey\b|\bturquia\b/i, "Turquia"], [/\busa\b|\bus\b/i, "EUA"]
    ];
    for (const [pattern, label] of regionRules) {
      if (pattern.test(raw)) { region = label; break; }
    }

    const editions = ["ultimate", "deluxe", "complete", "gold", "premium", "definitive", "goty", "collection", "standard"];
    const edition = editions.find((term) => new RegExp(`\\b${term}\\b`, "i").test(normalized)) || "Padrão/não informada";
    let contentType = "Jogo";
    if (/\bdlc\b|\bexpansion\b/.test(normalized)) contentType = "DLC/expansão";
    else if (/\bsoundtrack\b/.test(normalized)) contentType = "Trilha sonora";
    else if (/\bseason pass\b/.test(normalized)) contentType = "Season Pass";
    else if (/\bbundle\b|\bcollection\b/.test(normalized)) contentType = "Pacote/coleção";

    return { activationType, region, edition, contentType };
  }

  function exactPriceLeaves(card) {
    const leaves = [];
    for (const element of card.querySelectorAll("span, div")) {
      if (element.closest(".sxe-steam-badge, .sxe-match-dialog, #sxe-filter-panel, .sxe-generic-overlay")) continue;
      const own = compactText(element.textContent);
      if (!/^R\$\s*[\d.]+,\d{2}$/i.test(own)) continue;
      const hasChildExact = [...element.children]
        .some((child) => /^R\$\s*[\d.]+,\d{2}$/i.test(compactText(child.textContent)));
      if (!hasChildExact) leaves.push(element);
    }
    return leaves;
  }

  function extractNativePrice(card) {
    const leaves = exactPriceLeaves(card);
    const leafValues = leaves
      .map((element) => parseBRL(element.textContent))
      .filter((value) => Number.isFinite(value) && value >= 0);
    if (leafValues.length) return Math.min(...leafValues);

    // Fallback para layouts em que o símbolo e o número ficam em elementos
    // separados. O menor valor monetário do card é normalmente o preço final;
    // preços riscados/de referência aparecem acima dele.
    const values = [];
    const pattern = /R\$\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2})/gi;
    const text = compactText(card.textContent);
    let match;
    while ((match = pattern.exec(text))) {
      const value = parseBRL(`R$ ${match[1]}`);
      if (Number.isFinite(value) && value >= 0) values.push(value);
    }
    return values.length ? Math.min(...values) : null;
  }

  function findCardRoot(anchor, title) {
    let node = anchor.parentElement;
    for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
      if (node.matches("header, nav, footer, body, html")) break;
      const text = compactText(node.textContent);
      if (!/R\$\s*[\d.]+,\d{2}/i.test(text)) continue;
      const hasProductImage = [...node.querySelectorAll("img[alt]")]
        .some((image) => compactText(image.alt) === compactText(title));
      if (hasProductImage) return node;
    }
    return null;
  }

  function extractProductImage(card, rawTitle) {
    const images = [...card.querySelectorAll("img")];
    if (!images.length) return null;

    const exact = images.find((image) => compactText(image.alt) === compactText(rawTitle));
    const candidate = exact || images.find((image) => {
      const source = image.currentSrc || image.src || image.getAttribute("data-src") || image.getAttribute("data-lazy-src") || "";
      return source && !/logo|icon|badge|cashback/i.test(source);
    }) || images[0];

    const srcset = candidate.getAttribute("srcset") || candidate.getAttribute("data-srcset") || "";
    const srcsetUrl = srcset.split(",").map((part) => part.trim().split(/\s+/)[0]).filter(Boolean).pop();
    return candidate.currentSrc || candidate.src || candidate.getAttribute("data-src") || candidate.getAttribute("data-lazy-src") || srcsetUrl || null;
  }

  function productTitleFromAnchor(anchor) {
    const attributes = [anchor.getAttribute("title"), anchor.getAttribute("aria-label")]
      .map((value) => compactText(value)
        .replace(/^Ver ofertas\s*-\s*/i, "")
        .replace(/^Adicionar ao carrinho\s*-\s*/i, ""))
      .filter((value) => value && !/^(Ver ofertas|Adicionar ao carrinho|Comprar agora)$/i.test(value));
    if (attributes[0]) return attributes[0];

    const imageTitle = compactText(anchor.querySelector("img[alt]")?.getAttribute("alt"));
    if (imageTitle) return imageTitle;

    try {
      const slug = decodeURIComponent(new URL(anchor.href, location.href).pathname.split("/").filter(Boolean).pop() || "");
      return compactText(slug.replace(/-/g, " "));
    } catch (_) {
      return "";
    }
  }

  function productAnchors() {
    return [...document.querySelectorAll([
      'a[title][href^="/br/"]',
      'a[title][href*="www.eneba.com/br/"]',
      'a[aria-label][href^="/br/"]',
      'a[aria-label][href*="www.eneba.com/br/"]',
      'a[href*="/br/steam-"]',
      'a[href*="/br/steam-gift-"]'
    ].join(","))]
      .filter((anchor) => !anchor.closest(".sxe-steam-badge"))
      .filter((anchor) => isProductHref(anchor.href))
      .filter((anchor) => {
        const title = productTitleFromAnchor(anchor);
        return title.length >= 3 && title.length <= 260;
      });
  }

  function findProductEntries({ steamOnly = true } = {}) {
    const byUrl = new Map();
    for (const anchor of productAnchors()) {
      const rawTitle = productTitleFromAnchor(anchor);
      const href = canonicalProductUrl(anchor.href);
      if (byUrl.has(href)) continue;
      const card = findCardRoot(anchor, rawTitle);
      if (!card || card.closest("header, nav, footer")) continue;
      const steamProduct = isSteamProduct(anchor, card);
      if (steamOnly && !steamProduct) continue;
      if (steamProduct && isNonComparableSteamProduct(rawTitle, href)) continue;
      const title = cleanEnebaTitle(rawTitle);
      if (!title || normalizeTitle(title).length < 2) continue;
      const enebaPrice = extractNativePrice(card);
      const productKey = productKeyFromHref(href);
      const meta = extractProductMeta(rawTitle, href);
      const image = extractProductImage(card, rawTitle);
      const entry = { anchor, card, href, productKey, rawTitle, title, enebaPrice, steamProduct, meta, image };
      byUrl.set(href, entry);
      entriesByProduct.set(productKey, entry);
    }
    return [...byUrl.values()];
  }

  function purgeExistingBadges() {
    for (const badge of document.querySelectorAll(".sxe-steam-badge")) badge.remove();
    for (const card of document.querySelectorAll(".sxe-filter-hidden")) card.classList.remove("sxe-filter-hidden");
    document.querySelector("#sxe-filter-panel")?.remove();
    document.querySelector(".sxe-generic-overlay")?.remove();
  }

  function getSearchTitle() {
    return compactText(new URLSearchParams(location.search).get("text") || "");
  }

  function collectEnebaCandidatesForSteamPage() {
    const searchTitle = getSearchTitle();
    if (!searchTitle) return [];
    const candidates = [];
    for (const entry of findProductEntries({ steamOnly: true })) {
      if (!Number.isFinite(entry.enebaPrice)) continue;
      const score = similarity(searchTitle, entry.title);
      if (score < 0.48) continue;
      candidates.push({
        title: entry.rawTitle,
        price: entry.enebaPrice,
        priceText: formatBRL(entry.enebaPrice),
        url: entry.href,
        score,
        steamCompatible: true,
        details: compactText(entry.card.textContent).slice(0, 500),
        region: entry.meta.region,
        activationType: entry.meta.activationType
      });
    }
    return candidates
      .sort((a, b) => Math.abs(b.score - a.score) > 0.06 ? b.score - a.score : a.price - b.price)
      .slice(0, 10);
  }

  async function sendEnebaResults(candidates, worker = {}) {
    if (sentEnebaResults) return;
    sentEnebaResults = true;
    clearTimeout(workerScanTimer);
    workerMutationObserver?.disconnect();
    try {
      await chrome.runtime.sendMessage({
        type: "ENEBA_RESULTS",
        candidates,
        worker: {
          pageComplete: worker.pageComplete === true,
          pageHasProductCards: worker.pageHasProductCards === true,
          timedOut: worker.timedOut === true,
          challenge: worker.challenge === true,
          filterMissing: worker.filterMissing === true,
          elapsedMs: Math.max(0, Number(worker.elapsedMs || 0))
        }
      });
    } catch (_) {}
  }

  function reportWorkerSecurityStatus(elapsedMs) {
    if (workerSecurityStatusSent || !extensionContextAvailable()) return;
    workerSecurityStatusSent = true;
    chrome.runtime.sendMessage({
      type: "ENEBA_WORKER_STATUS",
      worker: {
        challenge: true,
        elapsedMs: Math.max(0, Number(elapsedMs || 0))
      }
    }).catch((error) => {
      if (!isExtensionContextInvalidated(error)) workerSecurityStatusSent = false;
    });
  }

  function scheduleLookupWorkerScan(delay = SCAN_INTERVAL_MS) {
    if (sentEnebaResults) return;
    clearTimeout(workerScanTimer);
    workerScanTimer = setTimeout(scanForSteamPageComparison, delay);
  }

  function scanForSteamPageComparison() {
    if (sentEnebaResults) return;
    const now = Date.now();
    const elapsed = now - startTime;
    const candidates = collectEnebaCandidatesForSteamPage();
    const pageComplete = document.readyState === "complete";
    const pageHasProductCards = productAnchors().length > 0;
    const challenge = isEnebaSecurityCheckPage();
    if (challenge) {
      workerSecurityCheckSeen = true;
      reportWorkerSecurityStatus(elapsed);
    }
    const maxWaitMs = workerSecurityCheckSeen ? SECURITY_CHECK_MAX_WAIT_MS : MAX_WAIT_MS;
    if (candidates.length) {
      return void sendEnebaResults(candidates, {
        pageComplete,
        pageHasProductCards,
        elapsedMs: elapsed
      });
    }
    const pageSettled = now - workerLastMutationAt >= WORKER_DOM_QUIET_MS;
    if (
      elapsed >= maxWaitMs
      || (!challenge && pageComplete && pageHasProductCards && pageSettled && elapsed >= WORKER_MIN_SETTLED_MS)
    ) {
      return void sendEnebaResults([], {
        pageComplete,
        pageHasProductCards,
        timedOut: elapsed >= maxWaitMs,
        challenge: challenge || (workerSecurityCheckSeen && elapsed >= maxWaitMs && !pageHasProductCards),
        elapsedMs: elapsed
      });
    }
    scheduleLookupWorkerScan();
  }

  function stateKey(entry) {
    return entry.productKey;
  }

  function enebaComparablePrice(entry) {
    if (!Number.isFinite(entry.enebaPrice)) return null;
    if (settings.compareMode === "advertised") return entry.enebaPrice;
    return entry.enebaPrice * (1 + Number(settings.feePercent || 0) / 100);
  }

  function comparisonInfo(entry, steamResult) {
    const enebaPrice = enebaComparablePrice(entry);
    const steamPrice = Number.isFinite(steamResult?.priceCents) ? steamResult.priceCents / 100 : null;
    if (!Number.isFinite(enebaPrice) || !Number.isFinite(steamPrice)) {
      return { available: false, enebaPrice, steamPrice, difference: null, percentage: null, winner: "unavailable" };
    }
    const difference = Math.abs(enebaPrice - steamPrice);
    const base = Math.max(enebaPrice, steamPrice);
    const percentage = base > 0 ? difference / base * 100 : 0;
    const winner = difference < 0.01 ? "equal" : steamPrice < enebaPrice ? "steam" : "eneba";
    return { available: true, enebaPrice, steamPrice, difference, percentage, winner };
  }

  function trackedGameFromEntry(entry, result = null) {
    if (!entry) return null;
    const enebaPriceCents = Number.isFinite(entry.enebaPrice) ? Math.round(entry.enebaPrice * 100) : null;
    const warnings = result?.found ? compatibilityWarnings(entry, result) : [];
    const safeMatch = Boolean(result?.found && !result.requiresReview && warnings.length === 0);
    const matchScore = Number(result?.score || 0);
    return {
      trackingId: result?.appId ? `steam_app_${result.appId}` : entry.productKey,
      productKey: entry.productKey,
      appId: result?.appId || null,
      title: result?.title || entry.title,
      steamTitle: result?.title || "",
      steamUrl: result?.url || "",
      coverUrl: result?.image || entry.image || "",
      steamPriceCents: result?.priceCents ?? null,
      steamInitialPriceCents: result?.initialPriceCents ?? null,
      steamDiscountPercent: Number(result?.discountPercent || 0),
      enebaTitle: entry.rawTitle,
      enebaUrl: entry.href,
      enebaPriceCents,
      enebaEstimatedCents: Number.isFinite(enebaComparablePrice(entry)) ? Math.round(enebaComparablePrice(entry) * 100) : null,
      matchScore,
      matchStatus: safeMatch ? (matchScore >= 0.90 || result?.confirmed ? "verified" : "safe") : (result?.found ? "review" : "pending"),
      matchReason: safeMatch
        ? "Jogo, tipo de conteúdo e edição passaram pela verificação rigorosa."
        : (warnings[0] || result?.reason || "Aguardando correspondência segura."),
      matchCheckedAt: Number(result?.fetchedAt || Date.now()),
      matchReviewRequired: Boolean(result?.found && !safeMatch),
      productType: result?.productType || "game"
    };
  }

  function buildDifferenceText(entry, steamResult) {
    const info = comparisonInfo(entry, steamResult);
    if (!info.available) return "Abra para conferir o preço";
    if (info.winner === "equal") return "Mesmo preço comparado";
    const label = info.winner === "steam" ? "Steam" : "Eneba";
    return `${label} ${formatBRL(info.difference)} mais barata (${info.percentage.toFixed(0)}%)`;
  }

  function confidenceLabel(result) {
    if (result?.confirmed) return "Confirmado";
    const score = Math.round(Number(result?.score || 0) * 100);
    if (score >= 97) return `Exata ${score}%`;
    if (score >= 90) return `Alta ${score}%`;
    if (score >= 80) return `Provável ${score}%`;
    return `Revisar ${score}%`;
  }

  function compatibilityWarnings(entry, result) {
    const warnings = [...(result?.compatibility?.warnings || [])];
    if (entry.meta.activationType === "gift") warnings.push("A oferta é Steam Gift, não uma chave padrão.");
    if (["Argentina", "Turquia", "Europa", "EUA"].includes(entry.meta.region)) warnings.push(`Região informada: ${entry.meta.region}. Confirme ativação no Brasil.`);
    return [...new Set(warnings)];
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;").replaceAll("'", "&#039;");
  }

  function ensureBadge(entry) {
    let badge = entry.card.querySelector(":scope > .sxe-steam-badge");
    for (const duplicate of entry.card.querySelectorAll(".sxe-steam-badge")) {
      if (!badge) badge = duplicate;
      else if (duplicate !== badge) duplicate.remove();
    }

    if (!badge) {
      badge = document.createElement("div");
      badge.className = "sxe-steam-badge sxe-waiting";
      badge.dataset.sxeProduct = entry.productKey;
      badge.tabIndex = 0;
      badge.addEventListener("click", handleBadgeClick);
      if (getComputedStyle(entry.card).position === "static") entry.card.classList.add("sxe-card-position");
      entry.card.appendChild(badge);
    }
    badge.__sxeEntry = entry;
    return badge;
  }

  function renderWaiting(entry, text = "Aguardando visualização…") {
    const badge = ensureBadge(entry);
    badge.className = "sxe-steam-badge sxe-waiting";
    badge.innerHTML = `
      <div class="sxe-badge-main">
        <span class="sxe-steam-logo">STEAM</span>
        <strong>${paused ? "Comparação pausada" : "Pronto para comparar"}</strong>
        <small>${escapeHtml(text)}</small>
      </div>`;
    entry.card.dataset.sxeCategory = "pending";
  }

  function buildTimelineInsightBlocks(timeline) {
    const summary = timeline.summary || {};
    const seasonality = timeline.seasonality;
    const radar = timeline.priceDropRadar;
    const urgency = timeline.urgencyIndex;
    const validPrices = (Array.isArray(timeline.points) ? timeline.points : [])
      .map((point) => Number(point?.priceCents))
      .filter((cents) => Number.isFinite(cents) && cents > 0);
    const currentCents = Number(summary.currentPriceCents);
    const lowCents = Number.isFinite(Number(timeline.lowestPriceCents)) ? Number(timeline.lowestPriceCents) : (validPrices.length ? Math.min(...validPrices) : NaN);
    const highCents = validPrices.length ? Math.max(...validPrices) : NaN;

    const statsHtml = `
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 10px;">
        <div style="background: rgba(96,165,250,.08); border: 1px solid rgba(96,165,250,.2); border-radius: 6px; padding: 8px; text-align: center;">
          <div style="font-size: 8px; color: #94a3b8;">Atual</div>
          <div style="font-size: 12px; font-weight: 700; color: #93c5fd;">${Number.isFinite(currentCents) ? escapeHtml(formatBRL(currentCents / 100)) : "—"}</div>
        </div>
        <div style="background: rgba(34,197,94,.08); border: 1px solid rgba(34,197,94,.2); border-radius: 6px; padding: 8px; text-align: center;">
          <div style="font-size: 8px; color: #94a3b8;">Menor</div>
          <div style="font-size: 12px; font-weight: 700; color: #86efac;">${Number.isFinite(lowCents) ? escapeHtml(formatBRL(lowCents / 100)) : "—"}</div>
        </div>
        <div style="background: rgba(239,68,68,.08); border: 1px solid rgba(239,68,68,.2); border-radius: 6px; padding: 8px; text-align: center;">
          <div style="font-size: 8px; color: #94a3b8;">Maior</div>
          <div style="font-size: 12px; font-weight: 700; color: #fca5a5;">${Number.isFinite(highCents) ? escapeHtml(formatBRL(highCents / 100)) : "—"}</div>
        </div>
      </div>`;

    const seasonalityHtml = seasonality?.available ? `
      <div style="background: rgba(250,204,21,.08); border-left: 3px solid #fde68a; border-radius: 4px; padding: 8px 10px; margin-bottom: 8px;">
        <div style="font-size: 9px; color: #94a3b8; text-transform: uppercase; letter-spacing: .3px;">Sazonalidade</div>
        <div style="font-size: 11px; font-weight: 700; color: #fde68a; margin: 2px 0;">Mais barato em ${escapeHtml(seasonality.cheapestMonth)}</div>
        <div style="font-size: 9.5px; color: #94a3b8;">Média de ${escapeHtml(formatBRL(Number(seasonality.cheapestMonthAvgCents) / 100))}, contra ${escapeHtml(formatBRL(Number(seasonality.priciestMonthAvgCents) / 100))} em ${escapeHtml(seasonality.priciestMonth)} • baseado em ${Number(seasonality.monthsWithData)} meses com dados</div>
      </div>` : "";

    const radarHtml = radar?.available ? (radar.atHistoricalLow ? `
      <div style="background: rgba(34,197,94,.08); border-left: 3px solid #86efac; border-radius: 4px; padding: 8px 10px; margin-bottom: 8px;">
        <div style="font-size: 9px; color: #94a3b8; text-transform: uppercase; letter-spacing: .3px;">Radar de queda</div>
        <div style="font-size: 11px; font-weight: 700; color: #86efac; margin-top: 2px;">Já está no menor preço registrado</div>
      </div>` : `
      <div style="background: rgba(96,165,250,.08); border-left: 3px solid #93c5fd; border-radius: 4px; padding: 8px 10px; margin-bottom: 8px;">
        <div style="font-size: 9px; color: #94a3b8; text-transform: uppercase; letter-spacing: .3px;">Radar de queda</div>
        <div style="font-size: 11px; font-weight: 700; color: #93c5fd; margin: 2px 0;">${Number(radar.estimatedDaysUntilNextDrop || 0) <= 3 ? "Uma nova queda pode estar próxima" : `Historicamente, uma nova queda costuma levar cerca de ${Number(radar.estimatedDaysUntilNextDrop)} dias`}</div>
        <div style="font-size: 9.5px; color: #94a3b8;">Intervalo típico entre quedas: ${Number(radar.medianDaysBetweenDrops)} dias • ${Number(radar.daysSinceLastDrop)} dias desde a última</div>
      </div>`) : "";

    const urgencyHtml = urgency?.label ? `
      <div style="background: ${urgency.verdict === "buy" ? "rgba(34,197,94,.08)" : urgency.verdict === "wait" ? "rgba(234,179,8,.08)" : "rgba(148,163,184,.08)"}; border-left: 3px solid ${urgency.verdict === "buy" ? "#86efac" : urgency.verdict === "wait" ? "#fde68a" : "#94a3b8"}; border-radius: 4px; padding: 8px 10px;">
        <div style="font-size: 9px; color: #94a3b8; text-transform: uppercase; letter-spacing: .3px;">Índice de urgência</div>
        <div style="font-size: 11px; font-weight: 700; color: ${urgency.verdict === "buy" ? "#86efac" : urgency.verdict === "wait" ? "#fde68a" : "#cbd5e1"}; margin-top: 2px;">${escapeHtml(urgency.label)}</div>
      </div>` : "";

    return statsHtml + seasonalityHtml + radarHtml + urgencyHtml;
  }

  /**
   * Painel lateral de detalhe de um produto da Eneba.
   *
   * v2.22.0 — HIERARQUIA REORDENADA (mesma lógica aplicada na página do jogo
   * na Steam). A ordem anterior era: Preços → Informações → Análise Preditiva
   * → Histórico. Ou seja, "Região / Tipo / Nota da oferta" — dados de
   * conferência — vinham antes da previsão de queda, que é o que de fato
   * responde "compro agora ou espero?".
   *
   * Ordem nova:
   *   1. Veredito + os dois preços lado a lado
   *   2. Previsão de queda
   *   3. Histórico da Steam
   *   4. Ficha do produto (região, ativação) — conferência, fica por último
   *
   * O painel também deixou de carregar ~50 linhas de style="" inline: usa as
   * classes do tema (sxe-theme.css), como o resto da extensão.
   */
  async function openDetailPanel(entry, result) {
    document.getElementById("sxe-detail-panel")?.remove();

    const panel = document.createElement("aside");
    panel.id = "sxe-detail-panel";

    const appTitle = result.title || entry.title || "Produto";
    const enebaValue = Number.isFinite(entry.enebaPrice) ? entry.enebaPrice : null;
    const steamValue = Number.isFinite(Number(result.priceCents)) ? Number(result.priceCents) / 100 : null;
    const enebaPriceText = enebaValue == null ? "—" : formatBRL(enebaValue);
    const steamPriceText = steamValue == null ? "—" : formatBRL(steamValue);

    const info = comparisonInfo(entry, result);
    const winner = info.available ? info.winner : "";
    const verdict = !info.available
      ? "Comparação indisponível"
      : winner === "eneba"
        ? "Compensa comprar na Eneba"
        : winner === "steam"
          ? "A Steam está mais barata"
          : "Preços equivalentes nas duas lojas";
    const verdictSub = info.available
      ? buildDifferenceText(entry, result)
      : "Não foi possível comparar os preços das duas lojas agora.";

    panel.innerHTML = `
      <header class="sxe-detail-head">
        <div>
          <strong>Detalhes</strong>
          <small title="${escapeAttribute(appTitle)}">${escapeHtml(appTitle)}</small>
        </div>
        <button type="button" id="sxe-detail-close" aria-label="Fechar painel">×</button>
      </header>

      <div class="sxe-detail-body">
        <!-- 1. DECISÃO -->
        <section class="sxe-verdict-block">
          <span class="sxe-verdict-kicker">Veredito</span>
          <strong class="sxe-verdict-headline">${escapeHtml(verdict)}</strong>
          <span class="sxe-verdict-sub">${escapeHtml(verdictSub)}</span>
          <div class="sxe-price-duo">
            <div class="${winner === "steam" ? "win" : ""}">
              <small>Steam</small>
              <strong>${escapeHtml(steamPriceText)}</strong>
            </div>
            <div class="${winner === "eneba" ? "win" : ""}">
              <small>Eneba</small>
              <strong>${escapeHtml(enebaPriceText)}</strong>
            </div>
          </div>
        </section>

        <!-- 2. PREVISÃO DE QUEDA -->
        <section class="sxe-panel-section" id="sxe-detail-predictive" style="display: none;">
          <h3 class="sxe-section-title">📉 Previsão de queda</h3>
          <div id="sxe-detail-predictive-content"></div>
        </section>

        <!-- 3. HISTÓRICO -->
        <section class="sxe-panel-section">
          <h3 class="sxe-section-title">📈 Histórico de preço (Steam)</h3>
          <div id="sxe-detail-history-content">Carregando histórico…</div>
          <button type="button" id="sxe-detail-history">Ver comparação local Eneba × Steam</button>
        </section>

        <!-- 4. FICHA DO PRODUTO (conferência) -->
        <details class="sxe-section-collapsible">
          <summary>ℹ️ Ficha do produto</summary>
          <div class="sxe-analysis-body">
            <div><strong>Região:</strong> ${escapeHtml(entry.meta.region || "—")}</div>
            <div><strong>Ativação:</strong> ${escapeHtml(entry.meta.activationType === "gift" ? "Steam Gift" : "Steam Key")}</div>
            <div><strong>Correspondência:</strong> ${escapeHtml(String(Math.round(Number(result.score || 0) * 100)))}%</div>
          </div>
        </details>
      </div>`;

    document.body.appendChild(panel);

    panel.querySelector("#sxe-detail-close").addEventListener("click", () => panel.remove());
    panel.querySelector("#sxe-detail-history").addEventListener("click", () => {
      openHistoryDialog(entry).catch((error) => {
        console.debug("[SXE] Falha ao abrir histórico:", error);
        showToast("Não foi possível abrir o histórico local.", true);
      });
    });

    // Histórico da Steam + previsão
    const state = lookupState.get(stateKey(entry));
    const historyContent = panel.querySelector("#sxe-detail-history-content");

    if (!state?.result?.appId) {
      if (historyContent) historyContent.textContent = "Histórico da Steam indisponível — jogo não identificado na Steam.";
      return;
    }

    try {
      const timelineResponse = await chrome.runtime.sendMessage({
        type: "GET_STEAM_TIMELINE",
        appId: state.result.appId,
        currentPriceCents: state.result.priceCents || 0,
        regularPriceCents: state.result.initialPriceCents || 0,
        discountPercent: state.result.discountPercent || 0,
        force: false
      });

      // v2.22.0 — o retorno era usado sem checar `ok`. Quando o background
      // respondia { ok:false, error }, `timeline` era undefined e o painel
      // ficava eternamente em "Carregando histórico…" sem dizer o motivo.
      if (!timelineResponse?.ok || !timelineResponse.timeline) {
        if (historyContent) {
          historyContent.textContent = timelineResponse?.error || "Histórico da Steam indisponível.";
        }
        return;
      }

      const timeline = timelineResponse.timeline;
      if (historyContent) historyContent.innerHTML = buildTimelineInsightBlocks(timeline);

      const predSection = panel.querySelector("#sxe-detail-predictive");
      renderPredictiveDetail(panel.querySelector("#sxe-detail-predictive-content"), timeline.dropPrediction);
      if (predSection) predSection.style.display = timeline.dropPrediction?.available ? "block" : "none";
    } catch (error) {
      console.debug("[SXE] Falha ao carregar timeline:", error);
      if (historyContent) historyContent.textContent = "Histórico da Steam indisponível.";
    }
  }

  async function handleBadgeClick(event) {
    event.preventDefault();
    event.stopPropagation();
    const badge = event.currentTarget;
    const entry = badge.__sxeEntry;
    const actionNode = event.target.closest("[data-sxe-action]");
    if (!entry || !actionNode) return;
    const action = actionNode.dataset.sxeAction;
    const state = lookupState.get(stateKey(entry));

    if (action === "open") {
      const url = state?.result?.url || `https://store.steampowered.com/search/?term=${encodeURIComponent(entry.title)}&cc=br&l=brazilian`;
      window.open(url, "_blank", "noopener,noreferrer");
    } else if (action === "choose") {
      openCandidatePicker(entry, state?.result || { candidates: [] });
    } else if (action === "ignore") {
      await ignoreEntry(entry);
    } else if (action === "restore") {
      await restoreEntry(entry);
    } else if (action === "favorite") {
      openFavoriteDialog(entry, state);
    } else if (action === "history") {
      await openHistoryDialog(entry, state);
    } else if (action === "copy") {
      await copyOffer(entry, state?.result);
    } else if (action === "details") {
      const expanded = badge.classList.toggle("sxe-details-open");
      actionNode.setAttribute("aria-expanded", String(expanded));
      actionNode.textContent = expanded ? "Menos" : "Mais";
      // Abrir painel detalhado ao lado quando expande
      if (expanded && state?.result) {
        openDetailPanel(entry, state.result).catch(() => {});
      }
    } else if (action === "compare") {
      visibleProducts.add(entry.productKey);
      await requestSteamPrices([entry], { force: true });
    }
  }

  function resultCategory(entry, result, ignored = false) {
    if (ignored) return "ignored";
    if (!result?.found) return result?.candidates?.length ? "review" : "unavailable";
    const warnings = compatibilityWarnings(entry, result);
    if ((result.requiresReview || warnings.length) && !result.confirmed) return "review";
    return comparisonInfo(entry, result).winner;
  }

  function setEntryCategory(entry, category) {
    entry.card.dataset.sxeCategory = category;
    const state = lookupState.get(stateKey(entry));
    const info = comparisonInfo(entry, state?.result);
    entry.card.dataset.sxeSavings = Number.isFinite(info.difference) ? String(info.difference) : "0";
    applyCurrentFilter();
  }

  function renderIgnored(entry) {
    const badge = ensureBadge(entry);
    badge.className = "sxe-steam-badge sxe-ignored";
    badge.innerHTML = `
      <div class="sxe-empty-compact">
        <span class="sxe-steam-logo">STEAM</span>
        <span><strong>Produto ignorado</strong><small>Comparação desativada</small></span>
        <button type="button" data-sxe-action="restore">Reativar</button>
      </div>`;
    setEntryCategory(entry, "ignored");
  }

  function renderSteamResult(entry, result) {
    const badge = ensureBadge(entry);
    badge.className = "sxe-steam-badge";
    const state = lookupState.get(stateKey(entry));
    const tracked = Boolean(globalThis.SXETrackedUI?.isTracked(trackedGameFromEntry(entry, result)));
    const favorite = state?.favorite || (tracked ? { trackedOnly: true } : null);

    if (!result?.found) {
      const hasOptions = Array.isArray(result?.candidates) && result.candidates.length > 0;
      badge.classList.add(result?.temporaryError ? "sxe-error" : hasOptions ? "sxe-review" : "sxe-unavailable");
      badge.innerHTML = `
        <div class="sxe-empty-compact">
          <span class="sxe-steam-logo">STEAM</span>
          <span>
            <strong>${result?.temporaryError ? "Erro temporário" : hasOptions ? "Correspondência pendente" : "Não localizado"}</strong>
            <small>${escapeHtml(result?.reason || "Produto ou edição não localizado")}</small>
          </span>
          <button type="button" data-sxe-action="choose">${hasOptions ? "Revisar" : "Pesquisar"}</button>
        </div>
        <div class="sxe-badge-actions sxe-actions-compact">
          <button type="button" data-sxe-action="favorite" class="${favorite ? "active" : ""}" title="Favorito">${favorite ? "★" : "☆"}</button>
          <button type="button" data-sxe-action="ignore" title="Ignorar">Ignorar</button>
        </div>`;
      setEntryCategory(entry, hasOptions ? "review" : "unavailable");
      return;
    }

    const category = resultCategory(entry, result, false);
    badge.classList.add("sxe-found", `sxe-category-${category}`);
    if (category === "review") badge.classList.add("sxe-review");

    const warnings = compatibilityWarnings(entry, result);
    const risk = riskInfo(entry, result);
    const scoreBreakdown = dealScoreBreakdown(entry, result);
    const score = scoreBreakdown.total;
    const scoreMeta = scoreBand(score);
    const info = comparisonInfo(entry, result);
    const updatedAt = Number(result?.fetchedAt || Date.now());
    const insights = state?.insights || null;
    const steamIsLow = insights && Number.isFinite(insights.lowestSteamCents) && Number(result?.priceCents) <= Number(insights.lowestSteamCents);
    const enebaCurrent = Number.isFinite(enebaComparablePrice(entry)) ? Math.round(enebaComparablePrice(entry) * 100) : null;
    const enebaIsLow = insights && Number.isFinite(insights.lowestEnebaCents) && Number(enebaCurrent) <= Number(insights.lowestEnebaCents);
    const enebaEstimated = Number.isFinite(entry.enebaPrice)
      ? entry.enebaPrice * (1 + Number(settings.feePercent || 0) / 100)
      : null;
    const enebaPriceText = Number.isFinite(info.enebaPrice) ? formatBRL(info.enebaPrice) : "—";
    const steamPriceText = result.priceText || (Number.isFinite(info.steamPrice) ? formatBRL(info.steamPrice) : "—");
    // v2.22.0 — o texto anterior ("Steam -24% • economize R$111,31") estourava
    // a largura do badge e cortava no meio ("...econo..."). O nome da loja já
    // aparece nos pills acima, então aqui só a economia, mais curta.
    const savingsText = info.available
      ? info.winner === "equal"
        ? "Mesmo preço"
        : `-${info.percentage.toFixed(0)}% • ${formatBRL(info.difference)}`
      : "Preço indisponível";
    const activationLabel = entry.meta.activationType === "gift" ? "Steam Gift" : "Steam Key";
    const securityLabel = category === "review" || risk.risky ? "Revisar produto" : "Produto correto";

    // v2.23.0 — avaliação da Steam (% positivas) buscada sob demanda e
    // cacheada em steamReviewSummaries; se ainda não chegou, o card some sem
    // travar o resto da renderização e é atualizado in-place quando chegar.
    const appIdKey = result.appId != null ? String(result.appId) : "";
    const review = appIdKey ? steamReviewSummaries.get(appIdKey) : null;
    if (appIdKey && !review) {
      requestBadgeReviewSummary(appIdKey, () => {
        const current = lookupState.get(stateKey(entry));
        if (current?.result !== result || !entry.card?.isConnected) return;
        const liveBadge = entry.card.querySelector(":scope > .sxe-steam-badge");
        const slot = liveBadge?.querySelector(":scope .sxe-badge-rating-slot");
        if (!slot) return;
        const freshReview = steamReviewSummaries.get(appIdKey);
        slot.innerHTML = badgeReviewInline(freshReview) || `<span class="sxe-badge-rating sxe-rating-none">Sem avaliação</span>`;
      });
    }
    const ratingMarkup = review
      ? (badgeReviewInline(review) || `<span class="sxe-badge-rating sxe-rating-none">Sem avaliação</span>`)
      : `<span class="sxe-badge-rating sxe-rating-loading">Avaliação…</span>`;

    const detailTags = [
      activationLabel,
      entry.meta.region,
      confidenceLabel(result),
      `Risco ${risk.level}`,
      `Atualizado ${ageLabel(updatedAt)}`,
      review?.available && review.positivePercent != null ? translateReviewDescription(review.description) : ""
    ].filter(Boolean);
    const trendTags = [
      steamIsLow ? "Menor Steam" : "",
      enebaIsLow ? "Menor Eneba" : "",
      insights ? `24h ${trendText(insights.steamChange24hCents)}` : "",
      insights ? `7d ${trendText(insights.steamChange7dCents)}` : ""
    ].filter(Boolean);

    const isReview = securityLabel !== "Produto correto";

    // v2.23.0 — layout "Steam Native compacto": logo + avaliação + nota da
    // compra numa linha, desconto + preços na linha de baixo (escolhido pelo
    // usuário como "Compacto 2" entre os mockups apresentados).
    const dealBand = !info.available ? "unavailable" : info.winner === "eneba" ? "eneba" : info.winner === "steam" ? "steam" : "equal";
    // v2.24.1 — a pedido do usuário: o preço da Steam fica sempre em destaque
    // no selo (o cabeçalho já diz "STEAM"), nunca riscado, independente de
    // quem for mais barato. O preço da Eneba vira a comparação secundária,
    // com a diferença percentual explícita, então nada fica ambíguo sobre
    // qual número pertence a qual loja.
    const compareClass = !info.available ? "unavailable" : info.winner === "eneba" ? "cheaper" : info.winner === "steam" ? "pricier" : "equal";
    const compareDiff = info.available && info.winner !== "equal" ? `${info.winner === "eneba" ? "-" : "+"}${info.percentage.toFixed(0)}%` : "";
    // v2.24.2 — o pill do cabeçalho já diz "STEAM", então repetir a palavra
    // aqui do lado do preço era redundante. Sem rótulo = é da Steam; a Eneba
    // continua rotulada por ser a comparação secundária.
    const dealInner = `
      <span class="sxe-badge-new">${escapeHtml(steamPriceText)}</span>
      <span class="sxe-badge-compare sxe-compare-${compareClass}"><small>Eneba</small> ${info.available ? escapeHtml(enebaPriceText) : "—"}${compareDiff ? ` <b>${escapeHtml(compareDiff)}</b>` : ""}</span>`;

    // v2.24.0 — "Padrão histórico" no painel "Mais": só aparece quando existe
    // histórico real (>=2 pontos observados). Nada de dado inventado — se a
    // extensão não tem base suficiente pra estimar frequência de queda, a
    // linha simplesmente não aparece, em vez de mostrar um número forçado.
    const newLowFlag = Boolean(steamIsLow || enebaIsLow);
    const lowestSteamText = insights && Number.isFinite(insights.lowestSteamCents) ? formatBRL(insights.lowestSteamCents / 100) : null;
    const lowestEnebaText = insights && Number.isFinite(insights.lowestEnebaCents) ? formatBRL(insights.lowestEnebaCents / 100) : null;
    const lowestParts = [];
    if (lowestSteamText) lowestParts.push(`Steam ${lowestSteamText}`);
    if (lowestEnebaText) lowestParts.push(`Eneba ${lowestEnebaText}`);
    const historyLine1 = lowestParts.length ? `Menor já visto: ${lowestParts.join(" · ")}` : "";
    const dropPatternText = insights && Number.isFinite(insights.avgDropIntervalDays)
      ? `cai em média a cada ${insights.avgDropIntervalDays} dias`
      : "";
    const currentDiscount = Number(result?.discountPercent || 0);
    const discountVsAvgText = insights && Number.isFinite(insights.avgDiscountPercent) && currentDiscount > 0
      ? Math.abs(currentDiscount - insights.avgDiscountPercent) < 3
        ? `desconto igual à média histórica (${insights.avgDiscountPercent}%)`
        : currentDiscount > insights.avgDiscountPercent
          ? `desconto acima da média histórica (${insights.avgDiscountPercent}%)`
          : `desconto abaixo da média histórica (${insights.avgDiscountPercent}%)`
      : "";
    const historyLine2 = [dropPatternText, discountVsAvgText].filter(Boolean).join(" · ");
    const showHistoryBlock = Boolean(insights && insights.count >= 2 && (historyLine1 || historyLine2));

    badge.innerHTML = `
      <div class="sxe-badge-head" title="${escapeHtml(result.title)}">
        <span class="sxe-pill sxe-badge-store">STEAM</span>
        <span class="sxe-badge-rating-slot">${ratingMarkup}</span>
        <span class="sxe-pill sxe-score-pill sxe-score-${scoreMeta.key}" title="Nota da compra: ${score}/100 — ${scoreMeta.label}">
          <b>${score}</b><small>/100</small>
        </span>
        ${isReview ? `<span class="sxe-risk-flag" title="${escapeHtml(securityLabel)}" aria-hidden="true">⚠</span>` : ""}
      </div>
      <button type="button" data-sxe-action="open" class="sxe-badge-deal sxe-deal-${dealBand}" title="${escapeHtml(savingsText)} — abrir ${escapeHtml(result.title)} na Steam">
        ${dealInner}
      </button>
      <div class="sxe-badge-actions sxe-actions-compact ${result.confirmed ? "sxe-actions-2" : "sxe-actions-3"}">
        ${result.confirmed ? "" : `<button type="button" data-sxe-action="choose">Revisar</button>`}
        <button type="button" data-sxe-action="favorite" class="${favorite ? "active" : ""}" title="Favorito">${favorite ? "★" : "☆"}</button>
        <button type="button" data-sxe-action="details" aria-expanded="false">Mais</button>
      </div>
      <div class="sxe-card-more">
        <div class="sxe-more-title">
          <strong title="${escapeHtml(result.title)}">${escapeHtml(result.title)}</strong>
        </div>
        <div class="sxe-essential-summary">
          <span class="${isReview ? "review" : "safe"}">${isReview ? "⚠ " : "✓ "}${escapeHtml(securityLabel)}</span>
          <small>${escapeHtml(`${activationLabel} • ${entry.meta.region}`)}</small>
        </div>
        <div class="sxe-more-price">
          <span>Anunciado <strong>${Number.isFinite(entry.enebaPrice) ? formatBRL(entry.enebaPrice) : "—"}</strong></span>
          <span>Estimado <strong>${Number.isFinite(enebaEstimated) ? formatBRL(enebaEstimated) : "—"}</strong></span>
        </div>
        <div class="sxe-score-breakdown" title="Como a nota foi calculada">
          <span>Economia <b>+${scoreBreakdown.savings}</b></span>
          <span>Desconto <b>+${scoreBreakdown.discount}</b></span>
          <span>Confiança <b>+${scoreBreakdown.confidence}</b></span>
          <span>Risco <b>−${scoreBreakdown.riskPenalty}</b></span>
        </div>
        ${showHistoryBlock ? `
        <div class="sxe-history-insights">
          ${newLowFlag ? `<span class="sxe-history-flag">🏆 Novo mínimo histórico</span>` : ""}
          ${historyLine1 ? `<div class="sxe-history-row">${escapeHtml(historyLine1)}</div>` : ""}
          ${historyLine2 ? `<div class="sxe-history-row">${escapeHtml(historyLine2)}</div>` : ""}
        </div>` : ""}
        <div class="sxe-predictive-detail-section" data-predictive="container" style="display: none; margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(148, 163, 184, 0.2);"></div>
        <div class="sxe-more-chips">
          ${detailTags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}
          ${trendTags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}
        </div>
        <div class="sxe-more-actions">
          <button type="button" data-sxe-action="history">Histórico</button>
          <button type="button" data-sxe-action="copy">Copiar oferta</button>
          <button type="button" data-sxe-action="ignore">Ignorar produto</button>
        </div>
        ${warnings.length ? `<div class="sxe-warning-line" title="${escapeHtml(warnings.join(" "))}">⚠ ${escapeHtml(warnings[0])}</div>` : ""}
      </div>`;

    setEntryCategory(entry, category);
    recordObservation(entry, result);

    // ========================================================================
    // CARD COMPACTO DE PREVISÃO DE QUEDA (Eneba)
    // ========================================================================
    // v2.22.0 — reescrito. O que existia aqui:
    //
    //   * ~175 linhas de HTML com style="" inline, duplicando cores e
    //     espaçamentos que já existem como tokens no CSS;
    //   * uma linha "Xd até queda" ENFIADA DENTRO do selo (.sxe-badge-
    //     predictive-row), que empurrava as ações do card e distorcia a altura
    //     do tile da Eneba;
    //   * duas requisições em sequência por card (GET_PREDICTION_FOR_APP e
    //     depois GET_STEAM_TIMELINE) quando a primeira não trazia savings, sem
    //     cache nenhum — o mesmo jogo em dois carrosséis pedia tudo de novo;
    //   * leitura do preço da Steam via document.querySelector('.discount_
    //     final_price') — seletor de página da STEAM, rodando dentro da ENEBA,
    //     onde nunca casa. Ou seja, steamPriceCents era sempre 0.
    //
    // Agora: um card compacto, LOGO ABAIXO do selo (como pedido), montado pelo
    // componente compartilhado SXEPredictiveCard, que já tem cache por appId,
    // deduplicação de chamadas em voo e o popover com os 4 números no hover.
    if (result?.appId && globalThis.SXEPredictiveCard) {
      const predictiveAppId = Number(result.appId);
      const steamPriceCents = Number.isFinite(Number(result.priceCents)) ? Number(result.priceCents) : 0;

      globalThis.SXEPredictiveCard
        .fetchPrediction(predictiveAppId, {
          currentPriceCents: steamPriceCents,
          regularPriceCents: Number(result.initialPriceCents || 0),
          discountPercent: Number(result.discountPercent || 0)
        })
        .then((prediction) => {
          if (!prediction?.available || !entry.card?.isConnected) return;

          // Limpa formatos antigos: a linha dentro do selo e os cards que a
          // v2.21 anexava direto no tile nativo.
          entry.card.querySelector("[id^='sxe-predictive-']")?.remove();
          entry.card.querySelector(":scope > .sxe-predictive-container")?.remove();
          badge.querySelector(":scope > .sxe-badge-predictive-row")?.remove();

          // O posicionamento depende da altura já pintada do selo.
          requestAnimationFrame(() => {
            if (!entry.card?.isConnected || !badge?.isConnected) return;
            try {
              globalThis.SXEPredictiveCard.mountEneba(entry.card, badge, prediction);
            } catch (error) {
              console.debug("[SXE] Falha ao montar card de previsão na Eneba:", error);
            }
          });

          // Versão completa dentro do painel "Mais" do próprio selo.
          renderPredictiveDetail(entry.card.querySelector(".sxe-predictive-detail-section"), prediction);
        })
        .catch((error) => console.debug("[SXE] Previsão indisponível:", error));
    }
  }

  /**
   * Bloco completo de previsão dentro do painel "Mais" do selo.
   * Usa as mesmas classes do card do painel lateral, então herda o tema em vez
   * de repetir dezenas de style="" inline.
   */
  function renderPredictiveDetail(container, prediction) {
    if (!container) return;
    if (!prediction?.available) {
      container.style.display = "none";
      container.replaceChildren();
      return;
    }

    const overdue = prediction.overdue === true;
    const days = Number(prediction.daysUntilNext) || 0;
    const urgency = overdue ? "warning" : days <= 3 ? "danger" : days <= 10 ? "warning" : "good";
    const icon = overdue ? "⌛" : days <= 3 ? "⚡" : days <= 10 ? "⏱️" : "📅";
    const headline = overdue
      ? "Queda atrasada"
      : days <= 0 ? "Queda esperada hoje" : days === 1 ? "Queda esperada amanhã" : `Queda em ${days}d`;
    const advice = overdue
      ? `Já passou ${prediction.daysOverdue}d do intervalo médio — pode cair a qualquer momento.`
      : days <= 3
        ? "Vale esperar: a queda costuma acontecer nos próximos dias."
        : days <= 10
          ? "Monitore — a janela de promoção está se aproximando."
          : "Tempo suficiente para esperar sem pressa.";

    const stats = [
      `<span><b>${escapeHtml(String(prediction.avgInterval))}d</b>intervalo</span>`,
      Number.isFinite(Number(prediction.avgDuration))
        ? `<span><b>${escapeHtml(String(prediction.avgDuration))}d</b>duração</span>`
        : "",
      `<span><b>-${escapeHtml(String(prediction.avgDropPercent))}%</b>queda média</span>`,
      `<span><b>${escapeHtml(String(prediction.totalDropsDetected))}</b>quedas</span>`
    ].filter(Boolean).join("");

    container.innerHTML = `
      <div class="sxe-alert-card sxe-predictive-card ${urgency}">
        <div class="sxe-predictive-head">
          <span class="sxe-predictive-icon" aria-hidden="true">${icon}</span>
          <div class="sxe-predictive-main">
            <strong>${escapeHtml(headline)}</strong>
            <small>±${escapeHtml(String(prediction.uncertainty))}d de margem</small>
          </div>
          <span class="sxe-predictive-confidence" title="Confiança da previsão">${escapeHtml(String(prediction.confidence))}%</span>
        </div>
        <div class="sxe-predictive-stats">${stats}</div>
        <p class="sxe-predictive-advice">${escapeHtml(advice)}</p>
      </div>`;
    container.style.display = "block";
  }

  async function recordObservation(entry, result) {
    if (!result?.found || !settings.historyEnabled) return;
    const signature = [entry.enebaPrice, result.priceCents, settings.feePercent, settings.compareMode].join(":");
    if (observationSignatures.get(entry.productKey) === signature) return;
    observationSignatures.set(entry.productKey, signature);
    try {
      const response = await chrome.runtime.sendMessage({
        type: "RECORD_OBSERVATION",
        observation: {
          productKey: entry.productKey,
          title: entry.title,
          enebaTitle: entry.rawTitle,
          enebaUrl: entry.href,
          enebaPriceCents: Number.isFinite(entry.enebaPrice) ? Math.round(entry.enebaPrice * 100) : null,
          enebaEstimatedCents: Number.isFinite(enebaComparablePrice(entry)) ? Math.round(enebaComparablePrice(entry) * 100) : null,
          steamTitle: result.title,
          steamUrl: result.url,
          appId: result.appId,
          steamPriceCents: result.priceCents,
          steamInitialPriceCents: result.initialPriceCents,
          steamDiscountPercent: result.discountPercent,
          at: Date.now()
        }
      });
      if (response?.ok && response.insights) {
        const current = lookupState.get(stateKey(entry)) || {};
        current.insights = response.insights;
        lookupState.set(stateKey(entry), current);
        const row = ensureBadge(entry).querySelector(".sxe-trend-row");
        if (row) {
          const enebaCurrent = Number.isFinite(enebaComparablePrice(entry)) ? Math.round(enebaComparablePrice(entry) * 100) : null;
          const steamLow = Number.isFinite(response.insights.lowestSteamCents) && Number(result.priceCents) <= Number(response.insights.lowestSteamCents);
          const enebaLow = Number.isFinite(response.insights.lowestEnebaCents) && Number(enebaCurrent) <= Number(response.insights.lowestEnebaCents);
          row.innerHTML = `${steamLow ? '<span class="sxe-low">🔥 menor Steam</span>' : ''}${enebaLow ? '<span class="sxe-low">🔥 menor Eneba</span>' : ''}<span>24h ${trendText(response.insights.steamChange24hCents)}</span><span>7d ${trendText(response.insights.steamChange7dCents)}</span>`;
        }
      }
    } catch (_) {}
  }

  async function loadPreferences(entries) {
    const keys = [];
    for (const entry of entries) {
      keys.push(mappingStorageKey(entry.productKey), ignoreStorageKey(entry.productKey), favoriteStorageKey(entry.productKey));
    }
    return keys.length ? chrome.storage.local.get(keys) : {};
  }

  async function requestSteamPrices(entries, { force = false } = {}) {
    if (paused) return;
    if (processing) {
      rescanRequested = true;
      return;
    }

    const uniqueEntries = [...new Map(entries.map((entry) => [entry.productKey, entry])).values()];
    if (!uniqueEntries.length) return;
    const preferences = await loadPreferences(uniqueEntries);
    const pending = [];

    for (const entry of uniqueEntries) {
      const key = stateKey(entry);
      const mapping = preferences[mappingStorageKey(entry.productKey)] || null;
      const ignored = Boolean(preferences[ignoreStorageKey(entry.productKey)]);
      const favorite = preferences[favoriteStorageKey(entry.productKey)] || null;
      const previous = lookupState.get(key);
      ensureBadge(entry);

      if (ignored) {
        lookupState.set(key, { status: "done", ignored: true, mapping, favorite, result: null });
        renderIgnored(entry);
        continue;
      }

      if (!force && previous?.status === "done" && previous.mappingSignature === JSON.stringify(mapping?.selected || null)) {
        previous.favorite = favorite;
        renderSteamResult(entry, previous.result);
        continue;
      }
      if (!force && previous?.status === "loading") continue;

      lookupState.set(key, {
        status: "loading",
        ignored: false,
        mapping,
        favorite,
        mappingSignature: JSON.stringify(mapping?.selected || null),
        result: null
      });
      const badge = ensureBadge(entry);
      badge.className = "sxe-steam-badge sxe-loading";
      badge.innerHTML = `
        <div class="sxe-badge-main">
          <span class="sxe-steam-logo">STEAM</span>
          <strong>Consultando…</strong>
          <small>Preço oficial no Brasil</small>
        </div>`;
      pending.push({ entry, mapping, favorite });
    }

    if (!pending.length) return;
    processing = true;
    const panel = ensureFilterPanel();
    const progress = panel.querySelector("[data-progress]");
    if (progress) progress.textContent = `0/${pending.length}`;
    let processedCount = 0;

    try {
      for (let start = 0; start < pending.length; start += LOOKUP_BATCH_SIZE) {
        const batch = pending.slice(start, start + LOOKUP_BATCH_SIZE);
        const response = await chrome.runtime.sendMessage({
          type: "LOOKUP_STEAM_BATCH",
          items: batch.map(({ entry, mapping }) => ({
            title: entry.title,
            productKey: entry.productKey,
            mapping
          }))
        });
        if (!response?.ok) throw new Error(response?.error || "Falha ao consultar a Steam.");

        const byProduct = new Map((response.results || []).map((item) => [item.productKey, item.result]));
        for (const { entry, mapping, favorite } of batch) {
          const result = byProduct.get(entry.productKey) || {
            found: false,
            temporaryError: true,
            candidates: [],
            reason: "A Steam não retornou resposta para este produto."
          };
          lookupState.set(stateKey(entry), {
            status: "done",
            ignored: false,
            mapping,
            favorite,
            mappingSignature: JSON.stringify(mapping?.selected || null),
            result
          });
          renderSteamResult(entry, result);
          processedCount += 1;
          sessionCompared += result?.found ? 1 : 0;
          sessionErrors += result?.temporaryError ? 1 : 0;
          if (progress) progress.textContent = `${processedCount}/${pending.length}`;
        }
      }
    } catch (error) {
      for (const { entry, mapping, favorite } of pending) {
        const result = {
          found: false,
          temporaryError: true,
          candidates: [],
          reason: error?.message || "Erro temporário ao consultar a Steam."
        };
        lookupState.set(stateKey(entry), {
          status: "done",
          ignored: false,
          mapping,
          favorite,
          mappingSignature: JSON.stringify(mapping?.selected || null),
          result
        });
        renderSteamResult(entry, result);
      }
    } finally {
      processing = false;
      if (progress) progress.textContent = "pronto";
      updatePanel();
      if (rescanRequested) {
        rescanRequested = false;
        scheduleSteamBadgeScan();
      }
    }
  }

  async function ignoreEntry(entry) {
    await chrome.storage.local.set({
      [ignoreStorageKey(entry.productKey)]: {
        productKey: entry.productKey,
        enebaTitle: entry.rawTitle,
        savedAt: Date.now()
      }
    });
    lookupState.set(stateKey(entry), { status: "done", ignored: true, result: null });
    renderIgnored(entry);
  }

  async function restoreEntry(entry) {
    await chrome.storage.local.remove(ignoreStorageKey(entry.productKey));
    lookupState.delete(stateKey(entry));
    await requestSteamPrices([entry], { force: true });
  }

  async function saveMapping(entry, candidate) {
    const mapping = {
      productKey: entry.productKey,
      enebaTitle: entry.rawTitle,
      selected: {
        entityType: candidate.entityType,
        entityId: candidate.entityId,
        appId: candidate.appId || null,
        title: candidate.title,
        url: candidate.url,
        image: candidate.image || null,
        priceCents: Number.isFinite(candidate.priceCents) ? candidate.priceCents : null,
        initialPriceCents: Number.isFinite(candidate.initialPriceCents) ? candidate.initialPriceCents : null,
        priceText: candidate.priceText || "Preço indisponível",
        initialPriceText: candidate.initialPriceText || "",
        discountPercent: Number(candidate.discountPercent || 0)
      },
      savedAt: Date.now()
    };
    await chrome.storage.local.set({ [mappingStorageKey(entry.productKey)]: mapping });
    await chrome.storage.local.remove(ignoreStorageKey(entry.productKey));
    lookupState.delete(stateKey(entry));
    closeOverlay();
    await requestSteamPrices([entry], { force: true });
  }

  async function clearMapping(entry) {
    await chrome.storage.local.remove(mappingStorageKey(entry.productKey));
    lookupState.delete(stateKey(entry));
    closeOverlay();
    await requestSteamPrices([entry], { force: true });
  }

  function candidateTypeLabel(candidate) {
    if (candidate.entityType === "bundle") return "Bundle";
    if (candidate.entityType === "sub") return "Pacote";
    return "Jogo";
  }

  function renderPickerCandidates(container, entry, result) {
    const candidates = Array.isArray(result?.candidates) ? result.candidates : [];
    if (!candidates.length) {
      container.innerHTML = '<div class="sxe-empty-options">Nenhum resultado seguro. Pesquise usando outro nome.</div>';
      return;
    }

    container.innerHTML = candidates.map((candidate, index) => `
      <article class="sxe-candidate-option">
        ${candidate.image ? `<img src="${escapeHtml(candidate.image)}" alt="">` : '<div class="sxe-candidate-placeholder">STEAM</div>'}
        <div class="sxe-candidate-info">
          <strong>${escapeHtml(candidate.title)}</strong>
          <span>${candidateTypeLabel(candidate)} • ${escapeHtml(candidate.priceText || "Preço indisponível")}</span>
          <small>Compatibilidade estimada: ${Math.round(Number(candidate.score || 0) * 100)}%</small>
        </div>
        <button type="button" data-candidate-index="${index}">Selecionar</button>
      </article>`).join("");

    for (const button of container.querySelectorAll("[data-candidate-index]")) {
      button.addEventListener("click", () => {
        const candidate = candidates[Number(button.dataset.candidateIndex)];
        if (candidate) saveMapping(entry, candidate);
      });
    }
  }

  async function searchOtherTitle(entry, query, dialog) {
    const status = dialog.querySelector(".sxe-picker-status");
    const list = dialog.querySelector(".sxe-candidate-list");
    status.textContent = "Pesquisando na Steam…";
    const response = await chrome.runtime.sendMessage({
      type: "LOOKUP_STEAM_BATCH",
      items: [{ title: compactText(query), productKey: entry.productKey, mapping: null }]
    });
    if (!response?.ok) throw new Error(response?.error || "Não foi possível pesquisar.");
    const result = response.results?.[0]?.result || { candidates: [] };
    status.textContent = result.candidates?.length
      ? `${result.candidates.length} resultado(s) encontrado(s).`
      : "Nenhum resultado encontrado.";
    renderPickerCandidates(list, entry, result);
  }

  function closeOverlay() {
    document.querySelector(".sxe-generic-overlay")?.remove();
  }

  function createOverlay(content, label) {
    closeOverlay();
    const overlay = document.createElement("div");
    overlay.className = "sxe-generic-overlay";
    overlay.innerHTML = `<section class="sxe-match-dialog" role="dialog" aria-modal="true" aria-label="${escapeHtml(label)}">${content}</section>`;
    document.body.appendChild(overlay);
    overlay.addEventListener("click", (event) => { if (event.target === overlay) closeOverlay(); });
    overlay.querySelector(".sxe-dialog-close")?.addEventListener("click", closeOverlay);
    return overlay;
  }

  function openCandidatePicker(entry, result) {
    const state = lookupState.get(stateKey(entry));
    const hasSavedMapping = Boolean(state?.mapping?.selected);
    const overlay = createOverlay(`
      <header>
        <div><strong>Escolher correspondência</strong><span>${escapeHtml(entry.rawTitle)}</span></div>
        <button type="button" class="sxe-dialog-close" aria-label="Fechar">×</button>
      </header>
      <div class="sxe-search-row">
        <input type="text" value="${escapeHtml(entry.title)}" aria-label="Nome para pesquisar na Steam">
        <button type="button" class="sxe-search-button">Pesquisar</button>
      </div>
      <div class="sxe-picker-status">Selecione o produto exatamente equivalente.</div>
      <div class="sxe-candidate-list"></div>
      <footer>
        <a href="https://store.steampowered.com/search/?term=${encodeURIComponent(entry.title)}&cc=br&l=brazilian" target="_blank" rel="noopener noreferrer">Abrir busca manual</a>
        ${hasSavedMapping ? '<button type="button" class="sxe-clear-mapping">Remover vínculo salvo</button>' : ""}
      </footer>`, "Escolher jogo da Steam");

    const dialog = overlay.querySelector(".sxe-match-dialog");
    const input = dialog.querySelector("input");
    const status = dialog.querySelector(".sxe-picker-status");
    renderPickerCandidates(dialog.querySelector(".sxe-candidate-list"), entry, result);
    dialog.querySelector(".sxe-search-button").addEventListener("click", async () => {
      try { await searchOtherTitle(entry, input.value, dialog); }
      catch (error) { status.textContent = error?.message || "Não foi possível pesquisar."; }
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") dialog.querySelector(".sxe-search-button").click();
      if (event.key === "Escape") closeOverlay();
    });
    dialog.querySelector(".sxe-clear-mapping")?.addEventListener("click", () => clearMapping(entry));
    setTimeout(() => input.focus(), 0);
  }

  function openFavoriteDialog(entry, state) {
    const result = state?.result || null;
    const trackedGame = globalThis.SXETrackedUI?.getGames().find((game) =>
      (result?.appId && Number(game.appId) === Number(result.appId))
      || game.productKey === entry.productKey
    );
    const favorite = state?.favorite || trackedGame || null;
    const currentBest = [enebaComparablePrice(entry), Number.isFinite(result?.priceCents) ? result.priceCents / 100 : null]
      .filter(Number.isFinite).sort((a, b) => a - b)[0];
    const value = (cents, fallback = "") => cents !== null && cents !== undefined && cents !== "" && Number.isFinite(Number(cents)) ? (Number(cents) / 100).toFixed(2).replace(".", ",") : fallback;
    const overlay = createOverlay(`
      <header>
        <div><strong>${favorite ? "Editar acompanhamento" : "Acompanhar oferta"}</strong><span>${escapeHtml(entry.rawTitle)}</span></div>
        <button type="button" class="sxe-dialog-close" aria-label="Fechar">×</button>
      </header>
      <div class="sxe-form-body sxe-favorite-grid">
        <label>Alvo da melhor loja
          <input data-field="target" type="text" inputmode="decimal" value="${value(favorite?.targetCents, Number.isFinite(currentBest) ? currentBest.toFixed(2).replace(".", ",") : "")}" placeholder="49,90">
        </label>
        <label>Faixa de preço — mínimo
          <input data-field="targetMin" type="text" inputmode="decimal" value="${value(favorite?.targetMinCents)}" placeholder="Opcional">
        </label>
        <label>Faixa de preço — máximo
          <input data-field="targetMax" type="text" inputmode="decimal" value="${value(favorite?.targetMaxCents)}" placeholder="Opcional">
        </label>
        <label>Alvo somente Steam
          <input data-field="targetSteam" type="text" inputmode="decimal" value="${value(favorite?.targetSteamCents)}" placeholder="Opcional">
        </label>
        <label>Alvo somente Eneba
          <input data-field="targetEneba" type="text" inputmode="decimal" value="${value(favorite?.targetEnebaCents)}" placeholder="Opcional">
        </label>
        <label>Economia mínima para alertar
          <input data-field="targetSavings" type="text" inputmode="decimal" value="${value(favorite?.targetSavingsCents)}" placeholder="Ex.: 20,00">
        </label>
        <label>Desconto Steam para alertar (%)
          <input data-field="targetDiscount" type="number" min="0" max="100" value="${favorite?.targetDiscountPercent !== null && favorite?.targetDiscountPercent !== undefined && Number.isFinite(Number(favorite.targetDiscountPercent)) ? Number(favorite.targetDiscountPercent) : ""}" placeholder="Ex.: 70">
        </label>
        <label>Grupo
          <input data-field="group" type="text" value="${escapeHtml(favorite?.group || "Geral")}" placeholder="Ex.: RPG">
        </label>
        <label class="full">Tags separadas por vírgula
          <input data-field="tags" type="text" value="${escapeHtml(Array.isArray(favorite?.tags) ? favorite.tags.join(", ") : "")}" placeholder="coop, presente, prioridade">
        </label>
        <label class="full">Observação
          <textarea data-field="note" rows="3" placeholder="Anotação pessoal">${escapeHtml(favorite?.note || "")}</textarea>
        </label>
        <p class="full">Você pode usar um ou vários gatilhos. Os alertas respeitam horário silencioso e intervalo configurados no popup.</p>
        <div class="sxe-current-prices full">
          <span>Eneba comparada: <strong>${formatBRL(enebaComparablePrice(entry))}</strong></span>
          <span>Steam: <strong>${Number.isFinite(result?.priceCents) ? formatBRL(result.priceCents / 100) : "indisponível"}</strong></span>
        </div>
        <div class="sxe-form-actions full">
          ${favorite ? '<button type="button" class="sxe-remove-favorite danger">Remover acompanhamento</button>' : ""}
          <button type="button" class="sxe-save-favorite">Salvar acompanhamento</button>
        </div>
        <div class="sxe-form-status full"></div>
      </div>`, "Configurar acompanhamento");

    const field = (name) => overlay.querySelector(`[data-field="${name}"]`);
    const parseOptionalMoney = (name) => {
      const raw = compactText(field(name)?.value);
      if (!raw) return null;
      const parsed = parseNumberInput(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : NaN;
    };
    const status = overlay.querySelector(".sxe-form-status");
    overlay.querySelector(".sxe-save-favorite").addEventListener("click", async () => {
      const targetCents = parseOptionalMoney("target");
      const targetMinCents = parseOptionalMoney("targetMin");
      const targetMaxCents = parseOptionalMoney("targetMax");
      const targetSteamCents = parseOptionalMoney("targetSteam");
      const targetEnebaCents = parseOptionalMoney("targetEneba");
      const targetSavingsCents = parseOptionalMoney("targetSavings");
      const targetDiscountPercent = compactText(field("targetDiscount").value) ? Number(field("targetDiscount").value) : null;
      if ([targetCents, targetMinCents, targetMaxCents, targetSteamCents, targetEnebaCents, targetSavingsCents].some(Number.isNaN)
        || (Number.isFinite(targetDiscountPercent) && (targetDiscountPercent < 0 || targetDiscountPercent > 100))
        || (Number.isFinite(targetMinCents) && Number.isFinite(targetMaxCents) && targetMinCents > targetMaxCents)) {
        status.textContent = "Revise os valores dos alertas — o mínimo da faixa não pode ser maior que o máximo.";
        return;
      }
      const favoritePayload = {
        productKey: entry.productKey,
        title: entry.title,
        enebaTitle: entry.rawTitle,
        enebaUrl: entry.href,
        enebaPriceCents: Number.isFinite(entry.enebaPrice) ? Math.round(entry.enebaPrice * 100) : null,
        enebaEstimatedCents: Number.isFinite(enebaComparablePrice(entry)) ? Math.round(enebaComparablePrice(entry) * 100) : null,
        steamTitle: result?.title || "",
        steamUrl: result?.url || "",
        appId: result?.appId || null,
        steamPriceCents: result?.priceCents ?? null,
        steamDiscountPercent: Number(result?.discountPercent || 0),
        targetCents,
        targetMinCents,
        targetMaxCents,
        targetSteamCents,
        targetEnebaCents,
        targetSavingsCents,
        targetDiscountPercent: Number.isFinite(targetDiscountPercent) ? targetDiscountPercent : null,
        group: field("group").value,
        note: field("note").value,
        tags: field("tags").value.split(",").map((item) => compactText(item)).filter(Boolean)
      };
      const response = await chrome.runtime.sendMessage({
        type: "SAVE_FAVORITE",
        favorite: favoritePayload
      });
      if (!response?.ok) { status.textContent = response?.error || "Não foi possível salvar."; return; }
      try {
        await globalThis.SXETrackedUI?.saveGame({
          ...trackedGameFromEntry(entry, result),
          targetCents,
          targetMinCents,
          targetMaxCents,
          group: favoritePayload.group,
          note: favoritePayload.note,
          tags: favoritePayload.tags
        });
      } catch (error) {
        status.textContent = error?.message || "O alerta foi salvo, mas o acompanhamento não pôde ser atualizado.";
        return;
      }
      const current = lookupState.get(stateKey(entry)) || {};
      current.favorite = response.favorite;
      lookupState.set(stateKey(entry), current);
      closeOverlay();
      renderSteamResult(entry, current.result);
      updatePanel();
    });
    overlay.querySelector(".sxe-remove-favorite")?.addEventListener("click", async () => {
      const response = await chrome.runtime.sendMessage({ type: "REMOVE_FAVORITE", productKey: entry.productKey });
      if (!response?.ok) { status.textContent = response?.error || "Não foi possível remover."; return; }
      const trackedGame = globalThis.SXETrackedUI?.getGames().find((game) =>
        (result?.appId && Number(game.appId) === Number(result.appId))
        || game.productKey === entry.productKey
      );
      if (trackedGame) await globalThis.SXETrackedUI.removeGame(trackedGame.trackingId);
      const current = lookupState.get(stateKey(entry)) || {};
      current.favorite = null;
      lookupState.set(stateKey(entry), current);
      closeOverlay();
      if (current.result) renderSteamResult(entry, current.result);
      updatePanel();
    });
  }

  /**
   * v2.22.0 — BUG DA CONSULTA DE HISTÓRICO DO CARD.
   *
   * Tanto o gráfico quanto a tabela liam SEMPRE `enebaEstimatedCents` (preço
   * anunciado + taxa configurada), ignorando o `settings.compareMode`. Quem usa
   * o modo "anunciado" via, no card, um preço e, no histórico, outro — mais
   * alto — sem nenhuma indicação de que eram medidas diferentes. Parecia que o
   * histórico estava errado.
   *
   * `enebaHistoryCents` passa a escolher o campo conforme o modo ativo, com
   * fallback para o outro campo quando o registro antigo não tem o escolhido
   * (registros gravados antes de o par de campos existir).
   */
  function enebaHistoryCents(record) {
    const advertised = Number(record?.enebaPriceCents);
    const estimated = Number(record?.enebaEstimatedCents);
    const preferred = settings.compareMode === "advertised" ? advertised : estimated;
    const fallback = settings.compareMode === "advertised" ? estimated : advertised;
    if (Number.isFinite(preferred) && preferred > MIN_VALID_HISTORY_PRICE_CENTS) return preferred;
    if (Number.isFinite(fallback) && fallback > MIN_VALID_HISTORY_PRICE_CENTS) return fallback;
    return null;
  }

  function enebaHistoryLabel() {
    return settings.compareMode === "advertised" ? "Eneba anunciada" : "Eneba estimada";
  }

  function buildHistorySvg(records) {
    const validPrice = (value) => Number.isFinite(Number(value)) && Number(value) > MIN_VALID_HISTORY_PRICE_CENTS;
    const sanitized = records.map((record) => ({
      ...record,
      enebaEstimatedCents: enebaHistoryCents(record),
      steamPriceCents: validPrice(record.steamPriceCents) ? Number(record.steamPriceCents) : null
    }));
    const values = sanitized.flatMap((record) => [record.enebaEstimatedCents, record.steamPriceCents]).filter(Number.isFinite);
    if (sanitized.length < 2 || !values.length) return '<div class="sxe-no-chart">Ainda não há pontos suficientes para o gráfico.</div>';
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = Math.max(1, max - min);
    const width = 520;
    const height = 170;
    const pad = 18;
    const point = (value, index) => {
      const x = pad + index * ((width - pad * 2) / Math.max(1, sanitized.length - 1));
      const y = height - pad - ((value - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    };
    const steam = sanitized.map((record, index) => Number.isFinite(record.steamPriceCents) ? point(record.steamPriceCents, index) : null).filter(Boolean).join(" ");
    const eneba = sanitized.map((record, index) => Number.isFinite(record.enebaEstimatedCents) ? point(record.enebaEstimatedCents, index) : null).filter(Boolean).join(" ");
    return `<svg class="sxe-history-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Histórico de preços">
      <line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" class="axis"/>
      ${eneba ? `<polyline points="${eneba}" class="eneba-line"/>` : ""}
      ${steam ? `<polyline points="${steam}" class="steam-line"/>` : ""}
    </svg>
    <div class="sxe-chart-legend"><span class="eneba">${escapeHtml(enebaHistoryLabel())}</span><span class="steam">Steam</span></div>`;
  }

  async function openHistoryDialog(entry) {
    // v2.22.0 — a chamada não tinha try/catch nem checagem de `ok`. Com o
    // service worker dormindo ou a extensão recarregada, o sendMessage rejeita
    // e o clique no botão "Histórico" morria numa promise rejeitada não
    // tratada: o diálogo simplesmente não abria e nada aparecia para o usuário.
    let records = [];
    let loadError = "";
    try {
      const response = await chrome.runtime.sendMessage({ type: "GET_HISTORY", productKey: entry.productKey });
      if (response?.ok === false) loadError = response.error || "Não foi possível carregar o histórico.";
      records = Array.isArray(response?.history?.records) ? response.history.records : [];
    } catch (error) {
      loadError = "Não foi possível falar com a extensão. Recarregue a página e tente de novo.";
      console.debug("[SXE] GET_HISTORY falhou:", error);
    }

    const latest = records.slice(-10).reverse();
    const enebaLabel = enebaHistoryLabel();

    createOverlay(`
      <header>
        <div><strong>Histórico local de preços</strong><span>${escapeHtml(entry.rawTitle)}</span></div>
        <button type="button" class="sxe-dialog-close" aria-label="Fechar">×</button>
      </header>
      <div class="sxe-history-body">
        ${loadError ? `<div class="sxe-alert-card warning"><strong>Histórico indisponível</strong>${escapeHtml(loadError)}</div>` : buildHistorySvg(records)}
        <div class="sxe-history-table">
          ${latest.length ? latest.map((record) => {
            const enebaCents = enebaHistoryCents(record);
            return `<div>
            <time>${formatDate(record.at)}</time>
            <span>${escapeHtml(enebaLabel)} ${Number.isFinite(enebaCents) ? formatBRL(enebaCents / 100) : "—"}</span>
            <span>Steam ${Number.isFinite(record.steamPriceCents) ? formatBRL(record.steamPriceCents / 100) : "—"}</span>
          </div>`;
          }).join("") : `<p class="sxe-empty-options">${loadError ? "Nenhum registro pôde ser lido." : "O histórico começará após a primeira comparação válida."}</p>`}
        </div>
      </div>`, "Histórico de preços");
  }

  async function copyOffer(entry, result) {
    const info = comparisonInfo(entry, result);
    const lines = [
      entry.title,
      `Eneba anunciada: ${formatBRL(entry.enebaPrice)}`,
      settings.compareMode === "estimated" ? `Eneba estimada: ${formatBRL(enebaComparablePrice(entry))}` : null,
      `Steam: ${Number.isFinite(result?.priceCents) ? formatBRL(result.priceCents / 100) : "indisponível"}`,
      info.available ? buildDifferenceText(entry, result) : null,
      `Região: ${entry.meta.region} • Tipo: ${entry.meta.activationType === "gift" ? "Steam Gift" : "Steam Key"}`,
      `Pontuação da oferta: ${dealScore(entry, result)}/100`,
      entry.href,
      result?.url
    ].filter(Boolean);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast("Oferta copiada para a área de transferência.");
    } catch (_) {
      showToast("Não foi possível copiar a oferta.", true);
    }
  }

  function showToast(message, error = false) {
    document.querySelector(".sxe-toast")?.remove();
    const toast = document.createElement("div");
    toast.className = `sxe-toast ${error ? "error" : ""}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2600);
  }

  function isMobileViewport() {
    const narrow = window.innerWidth <= MOBILE_BREAKPOINT;
    const shortTouchLandscape = window.innerHeight <= 520
      && Boolean(globalThis.matchMedia?.("(pointer: coarse)")?.matches);
    return narrow || shortTouchLandscape;
  }

  function setMobilePanelTab(panel, tab, persist = true) {
    const allowed = ["overview", "filters", "ranking"];
    mobilePanelTab = allowed.includes(tab) ? tab : "ranking";
    panel.dataset.mobileTab = mobilePanelTab;
    for (const button of panel.querySelectorAll("[data-mobile-tab]")) {
      const active = button.dataset.mobileTab === mobilePanelTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    }
    if (persist) savePanelPrefs();
  }

  function setMobilePanelOpen(panel, open) {
    mobilePanelOpen = Boolean(open && isMobileViewport());
    panel.classList.toggle("sxe-mobile-open", mobilePanelOpen);
    const launcher = document.getElementById("sxe-mobile-launcher");
    const backdrop = document.getElementById("sxe-mobile-backdrop");
    launcher?.setAttribute("aria-expanded", String(mobilePanelOpen));
    backdrop?.classList.toggle("active", mobilePanelOpen);
    document.documentElement.classList.toggle("sxe-mobile-panel-open", mobilePanelOpen);
    if (mobilePanelOpen) {
      requestAnimationFrame(() => panel.querySelector(".sxe-panel-body")?.focus({ preventScroll: true }));
    }
  }

  function ensureMobilePanelControls(panel) {
    let launcher = document.getElementById("sxe-mobile-launcher");
    if (!launcher) {
      launcher = document.createElement("button");
      launcher.id = "sxe-mobile-launcher";
      launcher.type = "button";
      launcher.setAttribute("aria-label", "Abrir comparador Steam e Eneba");
      launcher.setAttribute("aria-controls", "sxe-filter-panel");
      launcher.setAttribute("aria-expanded", "false");
      launcher.innerHTML = '<span>SE</span><strong>Ofertas</strong><em data-mobile-count>0</em>';
      document.body.appendChild(launcher);
      launcher.addEventListener("click", () => {
        const currentPanel = document.getElementById("sxe-filter-panel") || panel;
        setMobilePanelOpen(currentPanel, true);
      });
    }

    let backdrop = document.getElementById("sxe-mobile-backdrop");
    if (!backdrop) {
      backdrop = document.createElement("button");
      backdrop.id = "sxe-mobile-backdrop";
      backdrop.type = "button";
      backdrop.setAttribute("aria-label", "Fechar painel");
      document.body.appendChild(backdrop);
      backdrop.addEventListener("click", () => {
        const currentPanel = document.getElementById("sxe-filter-panel") || panel;
        setMobilePanelOpen(currentPanel, false);
      });
    }
  }

  function applyMobilePanelState(panel) {
    const mobile = isMobileViewport();
    if (mobileViewportActive !== mobile) {
      mobileViewportActive = mobile;
      mobilePanelOpen = false;
    }
    panel.dataset.mobile = mobile ? "true" : "false";
    panel.classList.toggle("sxe-ranking-collapsed", rankingCollapsed && !mobile);
    setMobilePanelTab(panel, mobilePanelTab, false);
    panel.classList.toggle("sxe-mobile-open", mobile && mobilePanelOpen);
    if (!mobile) {
      document.documentElement.classList.remove("sxe-mobile-panel-open");
      document.getElementById("sxe-mobile-backdrop")?.classList.remove("active");
    }
    const collapse = panel.querySelector("[data-collapse]");
    if (collapse) {
      collapse.textContent = mobile ? "×" : (panel.classList.contains("sxe-filter-collapsed") ? "+" : "−");
      collapse.title = mobile ? "Fechar painel" : "Recolher painel";
    }
  }

  function nearestPanelZoom(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 100;
    return PANEL_ZOOM_STEPS.reduce((best, step) =>
      Math.abs(step - numeric) < Math.abs(best - numeric) ? step : best,
    PANEL_ZOOM_STEPS[0]);
  }

  function setPanelZoom(panel, value) {
    panelZoom = nearestPanelZoom(value);
    const mobile = isMobileViewport();
    const scale = mobile ? 1 : panelZoom / 100;
    panel.style.zoom = String(scale);
    // A altura passou a ser resolvida no CSS (sxe-theme.css) via --sxe-panel-zoom.
    // `zoom` escala o elemento DEPOIS de o navegador resolver 100dvh, então o CSS
    // divide a altura disponível por esta variável. Antes isso era calculado em px
    // aqui, e o valor ficava desatualizado a cada resize da janela — o painel
    // continuava com a altura da janela antiga e o final ficava cortado.
    panel.style.setProperty("--sxe-panel-zoom", String(scale));
    // Limpa resíduos de versões anteriores (e do modo celular) para o CSS mandar.
    panel.style.maxHeight = "";
    const body = panel.querySelector(".sxe-panel-body");
    if (body) { body.style.maxHeight = ""; body.style.overflowY = ""; }
    panel.dataset.zoom = String(panelZoom);
    const output = panel.querySelector("[data-zoom-value]");
    if (output) output.textContent = `${panelZoom}%`;
    const zoomOut = panel.querySelector("[data-zoom-out]");
    const zoomIn = panel.querySelector("[data-zoom-in]");
    if (zoomOut) zoomOut.disabled = panelZoom <= PANEL_ZOOM_STEPS[0];
    if (zoomIn) zoomIn.disabled = panelZoom >= PANEL_ZOOM_STEPS[PANEL_ZOOM_STEPS.length - 1];
  }

  let viewportResizeTimer = 0;
  // O painel precisa reagir a redimensionamento: ao cruzar o breakpoint ele troca
  // entre coluna lateral e folha inferior, e a escala do zoom volta a 1 no celular.
  function watchViewportResize(panel) {
    const refresh = () => {
      clearTimeout(viewportResizeTimer);
      viewportResizeTimer = setTimeout(() => {
        if (!panel.isConnected) return;
        setPanelZoom(panel, panelZoom);
        applyMobilePanelState(panel);
      }, 120);
    };
    window.addEventListener("resize", refresh, { passive: true });
    window.addEventListener("orientationchange", refresh, { passive: true });
  }

  function changePanelZoom(panel, direction) {
    const currentIndex = Math.max(0, PANEL_ZOOM_STEPS.indexOf(nearestPanelZoom(panelZoom)));
    const nextIndex = Math.max(0, Math.min(PANEL_ZOOM_STEPS.length - 1, currentIndex + direction));
    setPanelZoom(panel, PANEL_ZOOM_STEPS[nextIndex]);
    savePanelPrefs();
  }

  function savePanelPrefs() {
    chrome.storage.local.set({
      [PANEL_PREFS_KEY]: {
        safeOnlyFilter,
        panelDensity,
        panelDock,
        panelZoom,
        mobilePanelTab,
        rankingMode,
        rankingBudget,
        rankingCollapsed
      }
    }).catch(() => {});
  }

  function applyPanelPrefs(panel) {
    panel.dataset.density = panelDensity;
    panel.dataset.dock = panelDock;
    setPanelZoom(panel, panelZoom);
    panel.classList.toggle("sxe-ranking-collapsed", rankingCollapsed && !isMobileViewport());
    panel.querySelector("[data-density]").textContent = panelDensity === "compact" ? "Aa" : "A+";
    panel.querySelector("[data-dock]").textContent = panelDock === "left" ? "⇥" : "⇤";
    panel.querySelector("[data-ranking-toggle]").textContent = rankingCollapsed ? "+" : "−";
    const rankingModeSelect = panel.querySelector("[data-ranking-mode]");
    if (rankingModeSelect) rankingModeSelect.value = rankingMode;
    panel.querySelector("[data-safe-toggle]").classList.toggle("active", safeOnlyFilter);
    applyMobilePanelState(panel);
  }

  function ensureFilterPanel() {
    let panel = document.getElementById("sxe-filter-panel");
    if (panel) return panel;
    panel = document.createElement("aside");
    panel.id = "sxe-filter-panel";
    panel.innerHTML = `
      <div class="sxe-filter-header">
        <div class="sxe-brand">
          <span class="sxe-brand-mark">E</span>
          <span><strong>Steam × Eneba Pro 2.22.1</strong><small data-status>Ativo • <b data-progress>pronto</b></small></span>
        </div>
        <div class="sxe-header-buttons">
          <button type="button" data-density title="Alternar tamanho do painel">Aa</button>
          <button type="button" data-dock title="Mover painel para o outro lado">⇥</button>
          <button type="button" data-pause title="Pausar comparação">Ⅱ</button>
          <button type="button" data-collapse title="Recolher painel">−</button>
        </div>
      </div>
      <div class="sxe-panel-body">
        <div class="sxe-sr-only" aria-live="polite" data-live-status></div>
        <div class="sxe-detection-warning" data-detection-warning hidden>
          ⚠ Nenhum jogo foi identificado nesta página até agora. Se você esperava ver produtos aqui, o layout da Eneba pode ter mudado — considere atualizar a extensão.
        </div>
        <div class="sxe-compact-summary">
          <span><b data-stat="detected">0</b> detectados</span>
          <i></i><span><b data-stat="compared">0</b> consultados</span>
          <i></i><span><b data-stat="pending">0</b> fila</span>
          <i></i><span><b data-average-score>0</b> média</span>
          <i></i><span class="sxe-error-stat"><b data-session-errors>0</b> erros</span>
        </div>

        <div class="sxe-panel-zoom" aria-label="Zoom exclusivo do painel">
          <span><strong>Zoom do painel</strong><small>somente esta área</small></span>
          <div>
            <button type="button" data-zoom-out title="Diminuir painel" aria-label="Diminuir zoom do painel">−</button>
            <button type="button" data-zoom-value title="Restaurar zoom para 100%" aria-label="Restaurar zoom para 100%">100%</button>
            <button type="button" data-zoom-in title="Aumentar painel" aria-label="Aumentar zoom do painel">+</button>
          </div>
        </div>

        <label class="sxe-panel-search">
          <span>⌕</span><input type="search" data-search placeholder="Buscar jogo…">
        </label>

        <section class="sxe-tracked-preview" data-sxe-tracked-preview></section>

        <!-- v2.22.0 — A seção "Nota da promoção" foi removida a pedido do
             usuário. Saíram as faixas Excelente / Boa / Regular, o texto de
             ajuda que explicava os cortes de 85 e 70 pontos, e o slider
             "Nota mínima" que ficava em Ajustes rápidos.

             Ficaram só os três atalhos que dizem respeito à VISUALIZAÇÃO, e
             não à qualidade da oferta: Todos, Revisar e Acompanhados —
             agrupados num segmented control, igual ao painel da Steam. -->
        <section class="sxe-quality-section">
          <div class="sxe-section-title">
            <span><strong>Exibir jogos</strong><small>atalhos rápidos de visualização</small></span>
            <button type="button" data-reset-filters class="sxe-reset-filter">Limpar</button>
          </div>
          <div class="sxe-quality-filters">
            <button type="button" data-filter="all" class="all"><b>∞</b><span><strong>Todos</strong></span><em data-count="all">0</em></button>
            <button type="button" data-filter="review" class="review"><b>!</b><span><strong>Revisar</strong></span><em data-count="review">0</em></button>
            <button type="button" data-filter="favorites" class="favorite"><b>♡</b><span><strong>Acompanhados</strong></span><em data-count="favorites">0</em></button>
          </div>
          <div class="sxe-active-filter" data-active-filter>Mostrando todos os jogos</div>
        </section>

        <button type="button" class="sxe-more-filters-toggle" data-toggle-advanced aria-expanded="false">
          <span>☰ Ajustes rápidos</span><b>⌄</b>
        </button>

        <div class="sxe-advanced-filters">
          <button type="button" class="sxe-safe-toggle" data-safe-toggle>✓ Somente ofertas seguras</button>
          <div class="sxe-range-grid">
            <label>Preço mín.<input type="number" min="0" step="1" data-min-price value="${Number(settings.minPrice || 0)}"></label>
            <label>Preço máx.<input type="number" min="0" step="1" data-max-price value="${Number(settings.maxPrice || 0)}"></label>
            <label>Desconto na Steam<input type="number" min="0" max="100" step="1" data-min-discount value="${Number(settings.minSteamDiscount || 0)}"></label>
            <label>Economia<input type="number" min="0" step="1" data-min-saving value="${Number(settings.minSavings || 0)}"></label>
          </div>
          <div class="sxe-store-filters">
            <button type="button" data-filter="eneba">Menor na Eneba <span data-count="eneba">0</span></button>
            <button type="button" data-filter="steam">Menor na Steam <span data-count="steam">0</span></button>
          </div>
          <div class="sxe-session-line">Sessão: <b data-session-compared>0</b> encontrados</div>
        </div>

        <section class="sxe-actions-section">
          <div class="sxe-section-title"><strong>Ações</strong><small>comparação</small></div>
          <div class="sxe-panel-actions">
            <button type="button" data-compare-visible>⇄ Visíveis</button>
            <button type="button" data-compare-all>☷ Página</button>
            <button type="button" data-open-top>♛ Abrir top</button>
          </div>
        </section>

        <section class="sxe-ranking-section">
          <div class="sxe-top-title">
            <div><strong>Radar de oportunidades</strong><small>ranking inteligente e explicável</small></div>
            <span>
              <select data-ranking-mode title="Critério do ranking">
                <option value="smart">Inteligente</option>
                <option value="approval">Avaliação Steam</option>
                <option value="reviews">Mais avaliados</option>
                <option value="saving">Economia R$</option>
                <option value="percentage">Economia %</option>
                <option value="safe">Segurança</option>
                <option value="trend">Queda recente</option>
              </select>
              <button type="button" data-ranking-toggle title="Recolher ranking">−</button>
              <button type="button" data-refresh title="Atualizar">↻</button>
            </span>
          </div>
          <div class="sxe-top-deals"><small>Compare alguns jogos para formar o ranking.</small></div>
        </section>
      </div>
      <nav class="sxe-mobile-tabs" role="tablist" aria-label="Navegação do comparador">
        <button type="button" data-mobile-tab="overview" role="tab"><b>⌂</b><span>Resumo</span></button>
        <button type="button" data-mobile-tab="filters" role="tab"><b>◈</b><span>Filtros</span></button>
        <button type="button" data-mobile-tab="ranking" role="tab"><b>♛</b><span>Ranking</span></button>
      </nav>`
    document.body.appendChild(panel);
    ensureMobilePanelControls(panel);
    applyPanelPrefs(panel);
    watchViewportResize(panel);
    globalThis.SXETrackedUI?.render();

    for (const button of panel.querySelectorAll("[data-filter]")) {
      button.addEventListener("click", async () => {
        filterMode = button.dataset.filter;
        await chrome.storage.local.set({ [FILTER_KEY]: filterMode });
        applyCurrentFilter();
      });
    }
    for (const button of panel.querySelectorAll("[data-mobile-tab]")) {
      button.addEventListener("click", () => {
        setMobilePanelTab(panel, button.dataset.mobileTab);
        setMobilePanelOpen(panel, true);
      });
    }
    panel.querySelector("[data-zoom-out]").addEventListener("click", () => changePanelZoom(panel, -1));
    panel.querySelector("[data-zoom-in]").addEventListener("click", () => changePanelZoom(panel, 1));
    panel.querySelector("[data-zoom-value]").addEventListener("click", () => {
      setPanelZoom(panel, 100);
      savePanelPrefs();
    });
    panel.querySelector("[data-density]").addEventListener("click", () => {
      panelDensity = panelDensity === "compact" ? "comfortable" : "compact";
      applyPanelPrefs(panel);
      savePanelPrefs();
    });
    panel.querySelector("[data-dock]").addEventListener("click", () => {
      panelDock = panelDock === "left" ? "right" : "left";
      applyPanelPrefs(panel);
      savePanelPrefs();
    });
    panel.querySelector("[data-ranking-toggle]").addEventListener("click", () => {
      rankingCollapsed = !rankingCollapsed;
      applyPanelPrefs(panel);
      savePanelPrefs();
    });
    panel.querySelector("[data-ranking-mode]").addEventListener("change", (event) => {
      rankingMode = event.target.value;
      applyPanelPrefs(panel);
      savePanelPrefs();
      applyCurrentFilter();
    });
    panel.querySelector("[data-safe-toggle]").addEventListener("click", (event) => {
      safeOnlyFilter = !safeOnlyFilter;
      event.currentTarget.classList.toggle("active", safeOnlyFilter);
      savePanelPrefs();
      applyCurrentFilter();
    });
    panel.querySelector("[data-reset-filters]").addEventListener("click", async () => {
      filterMode = "all";
      filterSearch = "";
      safeOnlyFilter = false;
      settings.minPrice = 0;
      settings.maxPrice = 0;
      settings.minSteamDiscount = 0;
      settings.minSavings = 5;
      panel.querySelector("[data-search]").value = "";
      panel.querySelector("[data-min-price]").value = "0";
      panel.querySelector("[data-max-price]").value = "0";
      panel.querySelector("[data-min-discount]").value = "0";
      panel.querySelector("[data-min-saving]").value = "5";
      panel.querySelector("[data-safe-toggle]").classList.remove("active");
      await chrome.storage.local.set({ [FILTER_KEY]: filterMode });
      await chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings });
      savePanelPrefs();
      applyCurrentFilter();
    });
    panel.querySelector("[data-collapse]").addEventListener("click", () => {
      if (isMobileViewport()) {
        setMobilePanelOpen(panel, false);
        return;
      }
      panel.classList.toggle("sxe-filter-collapsed");
      panel.querySelector("[data-collapse]").textContent = panel.classList.contains("sxe-filter-collapsed") ? "+" : "−";
    });
    panel.querySelector("[data-toggle-advanced]").addEventListener("click", (event) => {
      const opened = panel.classList.toggle("sxe-advanced-open");
      event.currentTarget.setAttribute("aria-expanded", String(opened));
      event.currentTarget.querySelector("b").textContent = opened ? "⌃" : "⌄";
    });
    panel.querySelector("[data-pause]").addEventListener("click", () => togglePause());
    panel.querySelector("[data-refresh]").addEventListener("click", () => compareEntries(true, true));
    panel.querySelector("[data-compare-visible]").addEventListener("click", () => compareEntries(false, true));
    panel.querySelector("[data-compare-all]").addEventListener("click", () => compareEntries(true, true));
    panel.querySelector("[data-open-top]").addEventListener("click", () => {
      if (isMobileViewport()) {
        setMobilePanelTab(panel, "ranking");
        setMobilePanelOpen(panel, true);
      } else {
        openRankingDialog(rankingMode, "all", true);
      }
    });
    panel.querySelector("[data-search]").addEventListener("input", (event) => {
      filterSearch = normalizeTitle(event.target.value);
      applyCurrentFilter();
    });
    const bindSetting = (selector, key, min = 0, max = 100000) => {
      panel.querySelector(selector).addEventListener("change", async (event) => {
        settings[key] = Math.max(min, Math.min(max, Number(event.target.value || 0)));
        await chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings });
        applyCurrentFilter();
      });
    };
    bindSetting("[data-min-saving]", "minSavings");
    bindSetting("[data-min-price]", "minPrice");
    bindSetting("[data-max-price]", "maxPrice");
    bindSetting("[data-min-discount]", "minSteamDiscount", 0, 100);
    return panel;
  }

  function togglePause() {
    paused = !paused;
    const panel = ensureFilterPanel();
    panel.querySelector("[data-pause]").textContent = paused ? "▶" : "Ⅱ";
    panel.querySelector("[data-status]").childNodes[0].textContent = paused ? "Pausado • " : "Ativo • ";
    if (!paused) scheduleSteamBadgeScan(true);
  }

  async function compareEntries(all = false, force = false) {
    paused = false;
    const panel = ensureFilterPanel();
    panel.querySelector("[data-status]").childNodes[0].textContent = "Atualizando • ";
    const entries = findProductEntries({ steamOnly: true }).filter((entry) => all || isNearViewport(entry.card));
    for (const entry of entries) lookupState.delete(entry.productKey);
    await requestSteamPrices(entries, { force });
    panel.querySelector("[data-status]").childNodes[0].textContent = "Ativo • ";
  }

  function entryMetrics(entry) {
    const state = lookupState.get(entry.productKey);
    const category = entry.card.dataset.sxeCategory || "pending";
    const info = comparisonInfo(entry, state?.result);
    const tracked = Boolean(globalThis.SXETrackedUI?.isTracked(trackedGameFromEntry(entry, state?.result)));
    return { entry, state, category, info, favorite: tracked || Boolean(state?.favorite), tracked, risk: riskInfo(entry, state?.result), score: dealScore(entry, state?.result) };
  }

  function qualityCategory(metric) {
    const result = metric.state?.result;
    const confidence = Number(result?.score || 0);
    const warnings = compatibilityWarnings(metric.entry, result);
    if (metric.category === "pending") return "pending";
    if (["review", "unavailable", "ignored"].includes(metric.category)) return "review";
    if (!metric.info.available || metric.risk.risky || result?.requiresReview || warnings.length) return "review";
    const minimumSaving = Math.max(5, Number(settings.minSavings || 0));
    if (metric.score >= 85 && confidence >= 0.90 && metric.info.difference >= minimumSaving) return "excellent";
    if (metric.score >= 70 && confidence >= 0.80) return "good";
    return "regular";
  }

  // v2.21.0 — várias resoluções de preço podem chegar quase juntas; antes cada
  // uma disparava uma passagem completa por todos os cards da página. Agora
  // isso é agrupado numa janela curta (~120ms), sem nenhuma mudança visível e
  // sem precisar tocar em nenhum dos pontos que já chamavam applyCurrentFilter().
  let applyCurrentFilterTimer = null;
  function applyCurrentFilter() {
    clearTimeout(applyCurrentFilterTimer);
    applyCurrentFilterTimer = setTimeout(applyCurrentFilterNow, 120);
  }

  // v2.21.0 — anúncio de progresso para leitor de tela. Atualizar o texto a
  // cada passagem (a cada ~120ms durante uma carga pesada) seria ruído demais;
  // por isso o anúncio real é limitado a no máximo 1 a cada 4s, e só quando o
  // texto muda de fato.
  let lastAnnouncedStatus = "";
  let lastAnnouncedAt = 0;
  function announceStatus(panel, text) {
    const region = panel.querySelector("[data-live-status]");
    if (!region || text === lastAnnouncedStatus) return;
    const throttleMs = settings.fullNarrationMode ? 1200 : 4000;
    if (Date.now() - lastAnnouncedAt < throttleMs) return;
    lastAnnouncedStatus = text;
    lastAnnouncedAt = Date.now();
    region.textContent = text;
  }

  function applyCurrentFilterNow() {
    const panel = ensureFilterPanel();
    const counts = {
      all: 0, pending: 0, excellent: 0, good: 0, regular: 0, review: 0,
      eneba: 0, steam: 0, favorites: 0, safe: 0
    };
    const seenCards = new Set();
    const metrics = [];

    for (const entry of entriesByProduct.values()) {
      if (!entry.card?.isConnected || seenCards.has(entry.card)) continue;
      seenCards.add(entry.card);
      const metric = entryMetrics(entry);
      metric.quality = qualityCategory(metric);
      metrics.push(metric);
      counts.all += 1;
      counts[metric.quality] += 1;
      if (metric.category === "eneba") counts.eneba += 1;
      if (metric.category === "steam") counts.steam += 1;
      if (metric.favorite) counts.favorites += 1;
      if (!metric.risk.risky && !["review", "unavailable", "ignored"].includes(metric.category)) counts.safe += 1;

      const comparable = metric.info.winner === "eneba" ? metric.info.enebaPrice : metric.info.steamPrice;
      const passesPrice = (!Number(settings.minPrice || 0) || (Number.isFinite(comparable) && comparable >= Number(settings.minPrice)))
        && (!Number(settings.maxPrice || 0) || (Number.isFinite(comparable) && comparable <= Number(settings.maxPrice)));
      const passesDiscount = Number(metric.state?.result?.discountPercent || 0) >= Number(settings.minSteamDiscount || 0);
      const passesSearch = !filterSearch || normalizeTitle(`${entry.rawTitle} ${metric.state?.result?.title || ""}`).includes(filterSearch);
      const passesRisk = settings.scepticMode
        ? metric.risk.points === 0 && !metric.state?.result?.requiresReview
        : (!settings.hideRisky && !safeOnlyFilter) || !metric.risk.risky;
      const passesAvailability = !settings.hideUnavailable || !["unavailable", "pending"].includes(metric.category);
      const modeVisible = filterMode === "all"
        || metric.quality === filterMode
        || metric.category === filterMode
        || (filterMode === "favorites" && metric.favorite)
        || (filterMode === "safe" && !metric.risk.risky && !["review", "unavailable", "ignored"].includes(metric.category));
      entry.card.classList.toggle("sxe-filter-hidden", !(modeVisible && passesPrice && passesDiscount && passesSearch && passesRisk && passesAvailability));
    }

    for (const [name, value] of Object.entries(counts)) {
      for (const target of panel.querySelectorAll(`[data-count="${name}"]`)) target.textContent = String(value);
    }
    const comparedCount = metrics.filter((item) => item.state?.status === "done" && item.state?.result?.found).length;
    const pendingCount = metrics.filter((item) => item.category === "pending").length;
    panel.querySelector('[data-stat="detected"]').textContent = String(metrics.length);
    // v2.21.0 — só avisa quando a extensão já reconheceu jogos antes nesta
    // mesma sessão e de repente passa a não reconhecer nenhum (ex: a Eneba é
    // uma SPA e uma navegação interna pode mudar o layout sem recarregar a
    // página). Isso evita alarme falso em páginas que nunca tiveram cards,
    // como a de um único produto.
    if (metrics.length > 0) everDetectedEntries = true;
    const detectionWarning = panel.querySelector("[data-detection-warning]");
    if (detectionWarning) {
      const likelyBroken = everDetectedEntries && metrics.length === 0 && (Date.now() - lastEntriesSeenAt) > 8000;
      detectionWarning.hidden = !likelyBroken;
    }
    if (metrics.length > 0) lastEntriesSeenAt = Date.now();
    panel.querySelector('[data-stat="compared"]').textContent = String(comparedCount);
    panel.querySelector('[data-stat="pending"]').textContent = String(pendingCount);
    const scored = metrics.filter((item) => item.info.available && item.state?.result?.found);
    const averageScore = scored.length ? Math.round(scored.reduce((sum, item) => sum + item.score, 0) / scored.length) : 0;
    panel.querySelector("[data-average-score]").textContent = String(averageScore);
    let statusText = `${metrics.length} jogos detectados, ${comparedCount} comparados, nota média ${averageScore}.`;
    if (settings.fullNarrationMode) {
      const best = scored
        .filter((item) => item.category === "eneba" || item.category === "steam")
        .sort((a, b) => b.score - a.score)[0];
      if (best) {
        const bestPriceText = best.category === "eneba"
          ? formatBRL(best.info.enebaPrice)
          : formatBRL(best.info.steamPrice);
        statusText += ` Melhor oferta agora: ${best.entry.rawTitle} por ${bestPriceText} na ${best.category === "eneba" ? "Eneba" : "Steam"}.`;
      }
    }
    announceStatus(panel, statusText);
    const mobileCount = document.querySelector("[data-mobile-count]");
    if (mobileCount) mobileCount.textContent = String(scored.length);
    panel.querySelector("[data-session-compared]").textContent = String(sessionCompared);
    panel.querySelector("[data-session-errors]").textContent = String(sessionErrors);
    const sessionTime = panel.querySelector("[data-session-time]");
    if (sessionTime) sessionTime.textContent = `${Math.max(0, Math.floor((Date.now() - scanStartedAt) / 1000))}s`;
    for (const button of panel.querySelectorAll("[data-filter]")) {
      button.classList.toggle("active", button.dataset.filter === filterMode);
    }
    const activeLabels = {
      all: "Todos os jogos",
      review: "Revisar: correspondência ou risco pendente",
      favorites: "Somente acompanhados",
      eneba: "Menor preço na Eneba",
      steam: "Menor preço na Steam"
    };
    const extraFilters = [safeOnlyFilter ? "somente seguras" : "", settings.scepticMode ? "modo cético" : ""].filter(Boolean);
    panel.querySelector("[data-active-filter]").textContent = `${activeLabels[filterMode] || "Filtro ativo"}${extraFilters.length ? ` • ${extraFilters.join(" • ")}` : ""}`;

    renderRankingPanel(panel, metrics);
    applyTopHighlights(metrics);
  }

  function updatePanel() {
    applyCurrentFilter();
  }

  function isNearViewport(element) {
    const rect = element.getBoundingClientRect();
    return rect.bottom >= -500 && rect.top <= window.innerHeight + 500;
  }

  function ensureCardObserver() {
    if (cardObserver || !settings.visibleOnly) return;
    cardObserver = new IntersectionObserver((items) => {
      const newlyVisible = [];
      for (const item of items) {
        const entry = item.target.__sxeEntry;
        if (!entry) continue;
        if (item.isIntersecting) {
          visibleProducts.add(entry.productKey);
          newlyVisible.push(entry);
        }
      }
      if (newlyVisible.length && settings.autoCompare && !paused) requestSteamPrices(newlyVisible);
    }, { rootMargin: "500px 0px" });
  }

  function observeEntry(entry) {
    entry.card.__sxeEntry = entry;
    ensureCardObserver();
    cardObserver?.observe(entry.card);
    if (isNearViewport(entry.card)) visibleProducts.add(entry.productKey);
  }

  // v2.21.0 — evita gastar CPU/rede reconsultando preços enquanto a aba está
  // em segundo plano. Os alertas de queda de preço continuam funcionando
  // normalmente porque rodam por chrome.alarms no service worker, sem depender
  // desta aba estar visível.
  let pendingBadgeScanWhileHidden = false;
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && pendingBadgeScanWhileHidden) {
      pendingBadgeScanWhileHidden = false;
      scheduleSteamBadgeScan(true);
    }
  });

  function scheduleSteamBadgeScan(force = false) {
    clearTimeout(lookupTimer);
    lookupTimer = setTimeout(() => {
      if (document.hidden) {
        pendingBadgeScanWhileHidden = true;
        return;
      }
      const entries = findProductEntries({ steamOnly: true });
      ensureFilterPanel();
      for (const entry of entries) {
        ensureBadge(entry);
        observeEntry(entry);
      }
      const eligible = settings.visibleOnly
        ? entries.filter((entry) => visibleProducts.has(entry.productKey) || isNearViewport(entry.card))
        : entries;
      if ((settings.autoCompare || force) && !paused) requestSteamPrices(eligible, { force });
      else for (const entry of entries) if (!lookupState.has(entry.productKey)) renderWaiting(entry, settings.autoCompare ? "Role até o card para consultar" : "Use Atualizar para comparar");
      applyCurrentFilter();
    }, LOOKUP_DEBOUNCE_MS);
  }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver((mutations) => {
      const relevant = mutations.some((mutation) => [...mutation.addedNodes].some((node) => {
        if (!(node instanceof Element)) return false;
        return !node.matches(".sxe-steam-badge, .sxe-generic-overlay, #sxe-filter-panel, .sxe-toast")
          && !node.closest?.(".sxe-steam-badge, .sxe-generic-overlay, #sxe-filter-panel, .sxe-toast");
      }));
      if (relevant) scheduleSteamBadgeScan();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  // ============================================================================
  // v2.25.0 — PAINEL INDIVIDUAL NA PÁGINA DE PRODUTO DA ENEBA
  // Espelha o sxe-comparator-panel que já existe na página de um jogo na
  // Steam (Análise de Preço, Alertas e Recomendações, Análise Detalhada e
  // histórico), só que na direção contrária: aqui o preço da Eneba já é
  // conhecido (é a página que o usuário está vendo) e o preço da Steam é
  // buscado via LOOKUP_STEAM_BATCH + GET_STEAM_TIMELINE, os mesmos
  // endpoints que os selos de listagem já usam.
  //
  // Reaproveita o CSS de styles.css (adicionado ao content_script da Eneba
  // no manifest.json) para ficar visualmente idêntico ao painel da Steam.
  // ============================================================================

  function escapeAttribute(value) {
    return escapeHtml(value);
  }

  function formatBRLFromCents(value) {
    return value !== null && value !== "" && Number.isFinite(Number(value)) ? formatBRL(Number(value) / 100) : "—";
  }

  function formatTimelineDate(value) {
    if (!Number.isFinite(Number(value))) return "—";
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(Number(value)));
  }

  function formatTimelineMonth(value) {
    if (!Number.isFinite(Number(value))) return "—";
    const date = new Date(Number(value));
    const month = new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(date).replace(".", "");
    return `${month}/${String(date.getFullYear()).slice(-2)}`;
  }

  function formatTimelineAxisPrice(value) {
    if (!Number.isFinite(Number(value))) return "—";
    const amount = Number(value) / 100;
    return `R$ ${new Intl.NumberFormat("pt-BR", {
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2
    }).format(amount)}`;
  }

  function timelineVerdictText(summary) {
    const labels = {
      "new-low": "Novo menor preço registrado",
      "equal-low": "Está no menor preço histórico",
      lower: "O preço realmente baixou",
      higher: "Já esteve mais barato antes",
      same: "Preço sem mudança relevante",
      insufficient: "Ainda não há histórico suficiente"
    };
    return labels[summary?.verdict] || labels.insufficient;
  }

  function filterTimelinePoints(points, range) {
    const valid = (Array.isArray(points) ? points : [])
      .filter((point) =>
        Number.isFinite(Number(point?.at))
        && Number.isFinite(Number(point?.priceCents))
        && Number(point.priceCents) > MIN_VALID_HISTORY_PRICE_CENTS
      )
      .sort((a, b) => Number(a.at) - Number(b.at));
    const months = Number(range);
    if (!Number.isFinite(months) || months <= 0 || !valid.length) return valid;
    const maxAt = Number(valid[valid.length - 1].at);
    const cutoffDate = new Date(maxAt);
    cutoffDate.setMonth(cutoffDate.getMonth() - months);
    const cutoff = cutoffDate.getTime();
    const filtered = valid.filter((point) => Number(point.at) >= cutoff);
    const previous = [...valid].reverse().find((point) => Number(point.at) < cutoff);
    if (previous) filtered.unshift({ ...previous, observedAt: Number(previous.at), at: cutoff, carried: true });
    return filtered;
  }

  function timelineRangeSummary(points, fallbackCurrent) {
    const valid = (Array.isArray(points) ? points : []).filter((point) =>
      Number.isFinite(Number(point?.priceCents))
      && Number(point.priceCents) > MIN_VALID_HISTORY_PRICE_CENTS
    );
    const prices = valid.map((point) => Number(point.priceCents));
    const parsedCurrent = fallbackCurrent !== null && fallbackCurrent !== "" ? Number(fallbackCurrent) : null;
    const currentPriceCents = Number.isFinite(parsedCurrent) && parsedCurrent > MIN_VALID_HISTORY_PRICE_CENTS
      ? parsedCurrent
      : (prices.length ? prices[prices.length - 1] : null);
    const lowPriceCents = prices.length ? Math.min(...prices) : null;
    const highPriceCents = prices.length ? Math.max(...prices) : null;
    const economyCents = Number.isFinite(currentPriceCents) && Number.isFinite(highPriceCents)
      ? Math.max(0, highPriceCents - currentPriceCents)
      : null;
    const economyPercent = Number.isFinite(economyCents) && Number.isFinite(highPriceCents) && highPriceCents > 0
      ? Math.round((economyCents / highPriceCents) * 100)
      : null;
    return { currentPriceCents, lowPriceCents, highPriceCents, economyCents, economyPercent };
  }

  function niceTimelineStep(range, targetTicks = 4) {
    const safeRange = Math.max(100, Number(range) || 0);
    const rough = safeRange / Math.max(1, targetTicks);
    const magnitude = 10 ** Math.floor(Math.log10(rough));
    const normalized = rough / magnitude;
    const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10;
    return Math.max(1, factor * magnitude);
  }

  function selectTimelineLabels(points, x, limit = 6) {
    const changes = points.filter((point, index) => index === 0 || Number(point.priceCents) !== Number(points[index - 1].priceCents));
    if (changes.length <= limit) return changes;
    const first = changes[0];
    const last = changes[changes.length - 1];
    const lowest = changes.reduce((best, point) => Number(point.priceCents) < Number(best.priceCents) ? point : best, first);
    const highest = changes.reduce((best, point) => Number(point.priceCents) > Number(best.priceCents) ? point : best, first);
    const selected = [];
    const add = (point, force = false) => {
      if (!point || selected.includes(point)) return;
      if (!force && selected.some((item) => Math.abs(x(item.at) - x(point.at)) < 48)) return;
      selected.push(point);
    };
    add(first, true);
    add(highest);
    add(lowest);
    add(last, true);
    const byImpact = changes.slice(1, -1).sort((a, b) => {
      const aIndex = changes.indexOf(a);
      const bIndex = changes.indexOf(b);
      const aImpact = Math.abs(Number(a.priceCents) - Number(changes[aIndex - 1]?.priceCents));
      const bImpact = Math.abs(Number(b.priceCents) - Number(changes[bIndex - 1]?.priceCents));
      return bImpact - aImpact;
    });
    for (const point of byImpact) {
      if (selected.length >= limit) break;
      add(point);
    }
    return selected.sort((a, b) => Number(a.at) - Number(b.at)).slice(0, limit);
  }

  function buildTimelineSvg(points) {
    const valid = (Array.isArray(points) ? points : [])
      .filter((point) =>
        Number.isFinite(Number(point?.at))
        && Number.isFinite(Number(point?.priceCents))
        && Number(point.priceCents) > MIN_VALID_HISTORY_PRICE_CENTS
      )
      .sort((a, b) => Number(a.at) - Number(b.at));
    if (valid.length < 1) return '<div class="sxe-timeline-empty">Histórico não disponível. API de histórico pode estar desabilitada ou jogo não encontrado.</div>';
    if (valid.length < 2) {
      const point = valid[0];
      return `<div class="sxe-timeline-stats">
        <div style="padding: 15px; background: rgba(96, 165, 250, 0.1); border: 1px solid rgba(96, 165, 250, 0.3); border-radius: 8px; text-align: center;">
          <div style="font-size: 12px; color: #94a3b8; margin-bottom: 5px;">📊 Preço registrado</div>
          <div style="font-size: 20px; font-weight: bold; color: #86efac;">${escapeHtml(formatBRLFromCents(point.priceCents))}</div>
          <div style="font-size: 11px; color: #94a3b8; margin-top: 5px;">${escapeHtml(formatTimelineDate(point.at))}</div>
          <div style="font-size: 10px; color: #7f8dab; margin-top: 10px;">Volte mais tarde para ver o gráfico com histórico</div>
        </div>
      </div>`;
    }

    const width = 360;
    const height = 218;
    const plot = { left: 52, right: 12, top: 25, bottom: 30 };
    const minAt = Number(valid[0].at);
    const maxAt = Number(valid[valid.length - 1].at);
    const prices = valid.map((point) => Number(point.priceCents));
    const rawMin = Math.min(...prices);
    const rawMax = Math.max(...prices);
    const baseRange = rawMax - rawMin || Math.max(500, rawMax * .15);
    const tickStep = niceTimelineStep(baseRange, 4);
    let axisMin = Math.max(0, Math.floor((rawMin - tickStep * .08) / tickStep) * tickStep);
    let axisMax = Math.ceil((rawMax + tickStep * .08) / tickStep) * tickStep;
    if (axisMax <= axisMin) axisMax = axisMin + tickStep;
    const x = (at) => plot.left + ((Number(at) - minAt) / Math.max(1, maxAt - minAt)) * (width - plot.left - plot.right);
    const y = (price) => plot.top + (1 - ((Number(price) - axisMin) / Math.max(1, axisMax - axisMin))) * (height - plot.top - plot.bottom);
    let stepPath = `M ${x(valid[0].at).toFixed(1)} ${y(valid[0].priceCents).toFixed(1)}`;
    for (let index = 1; index < valid.length; index += 1) {
      stepPath += ` H ${x(valid[index].at).toFixed(1)} V ${y(valid[index].priceCents).toFixed(1)}`;
    }
    const firstX = x(valid[0].at).toFixed(1);
    const lastX = x(valid[valid.length - 1].at).toFixed(1);
    const chartBottom = height - plot.bottom;
    const areaPath = `${stepPath} L ${lastX} ${chartBottom} L ${firstX} ${chartBottom} Z`;
    const low = valid.reduce((best, point) => Number(point.priceCents) < Number(best.priceCents) ? point : best, valid[0]);
    const high = valid.reduce((best, point) => Number(point.priceCents) > Number(best.priceCents) ? point : best, valid[0]);
    const last = valid[valid.length - 1];

    const yTicks = [];
    for (let value = axisMin; value <= axisMax + tickStep / 2; value += tickStep) yTicks.push(value);
    const horizontalGrid = yTicks.map((value) => {
      const py = y(value).toFixed(1);
      return `<line x1="${plot.left}" y1="${py}" x2="${width - plot.right}" y2="${py}" class="sxe-chart-grid"/>
        <text x="${plot.left - 7}" y="${(Number(py) + 3).toFixed(1)}" text-anchor="end" class="sxe-chart-axis-label">${escapeHtml(formatTimelineAxisPrice(value))}</text>`;
    }).join("");
    const xTicks = [0, .33, .66, 1].map((ratio) => {
      const at = minAt + (maxAt - minAt) * ratio;
      const px = plot.left + (width - plot.left - plot.right) * ratio;
      const anchor = ratio === 0 ? "start" : ratio === 1 ? "end" : "middle";
      return `<line x1="${px.toFixed(1)}" y1="${chartBottom}" x2="${px.toFixed(1)}" y2="${chartBottom + 4}" class="sxe-chart-axis"/>
        <text x="${px.toFixed(1)}" y="${height - 8}" text-anchor="${anchor}" class="sxe-chart-axis-label">${escapeHtml(formatTimelineMonth(at))}</text>`;
    }).join("");

    const pointHints = valid.map((point) => {
      const observedAt = Number(point.observedAt || point.at);
      return `<circle cx="${x(point.at).toFixed(1)}" cy="${y(point.priceCents).toFixed(1)}" r="5" class="sxe-chart-hit"><title>${escapeHtml(`${formatTimelineDate(observedAt)} • ${formatBRLFromCents(point.priceCents)}`)}</title></circle>`;
    }).join("");
    const labels = selectTimelineLabels(valid, x).map((point) => {
      const label = formatBRLFromCents(point.priceCents);
      const labelWidth = Math.max(57, Math.min(70, label.length * 5.2 + 10));
      const px = x(point.at);
      const py = y(point.priceCents);
      const labelX = Math.max(plot.left + 1, Math.min(width - plot.right - labelWidth, px - labelWidth / 2));
      const placeBelow = py < plot.top + 26;
      const labelY = placeBelow ? py + 8 : py - 25;
      const kind = point === last ? "current" : point === high ? "high" : point === low ? "low" : "";
      return `<g class="sxe-chart-value ${kind}">
        <rect x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" width="${labelWidth.toFixed(1)}" height="18" rx="5"/>
        <text x="${(labelX + labelWidth / 2).toFixed(1)}" y="${(labelY + 12).toFixed(1)}" text-anchor="middle">${escapeHtml(label)}</text>
        <title>${escapeHtml(`${formatTimelineDate(Number(point.observedAt || point.at))} • ${label}`)}</title>
      </g>`;
    }).join("");

    return `<div class="sxe-timeline-chart-wrap">
      <svg class="sxe-timeline-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Histórico do preço Steam com valores em reais">
        <defs><linearGradient id="sxe-timeline-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#34d399" stop-opacity=".20"/><stop offset="1" stop-color="#34d399" stop-opacity="0"/></linearGradient></defs>
        ${horizontalGrid}
        <line x1="${plot.left}" y1="${plot.top}" x2="${plot.left}" y2="${chartBottom}" class="sxe-chart-axis"/>
        <line x1="${plot.left}" y1="${chartBottom}" x2="${width - plot.right}" y2="${chartBottom}" class="sxe-chart-axis"/>
        ${xTicks}
        <path d="${areaPath}" class="sxe-chart-area"/>
        <path d="${stepPath}" class="sxe-chart-line"/>
        ${pointHints}
        <circle cx="${x(low.at).toFixed(1)}" cy="${y(low.priceCents).toFixed(1)}" r="4.5" class="sxe-chart-low"><title>Menor: ${escapeHtml(formatBRLFromCents(low.priceCents))}</title></circle>
        <circle cx="${x(last.at).toFixed(1)}" cy="${y(last.priceCents).toFixed(1)}" r="4.5" class="sxe-chart-current"><title>Atual: ${escapeHtml(formatBRLFromCents(last.priceCents))}</title></circle>
        ${labels}
      </svg>
      <div class="sxe-chart-help">Passe o mouse nos pontos para ver preço e data exatos.</div>
    </div>`;
  }

  function buildSeasonalityHtml(seasonality) {
    if (!seasonality?.available) return "";
    return `<div class="sxe-timeline-seasonality">
      <span>Sazonalidade</span>
      <strong>Mais barato em ${escapeHtml(seasonality.cheapestMonth)}</strong>
      <small>Média de ${escapeHtml(formatBRLFromCents(seasonality.cheapestMonthAvgCents))}, contra ${escapeHtml(formatBRLFromCents(seasonality.priciestMonthAvgCents))} em ${escapeHtml(seasonality.priciestMonth)} • baseado em ${Number(seasonality.monthsWithData)} meses com dados</small>
    </div>`;
  }

  function buildPriceDropRadarHtml(radar) {
    if (!radar?.available) return "";
    if (radar.atHistoricalLow) {
      return `<div class="sxe-timeline-radar good">
        <span>Radar de queda</span>
        <strong>Já está no menor preço registrado</strong>
      </div>`;
    }
    const days = Number(radar.estimatedDaysUntilNextDrop || 0);
    const forecast = days <= 3
      ? "Uma nova queda pode estar próxima"
      : `Historicamente, uma nova queda costuma levar cerca de ${days} dia${days === 1 ? "" : "s"}`;
    return `<div class="sxe-timeline-radar">
      <span>Radar de queda</span>
      <strong>${escapeHtml(forecast)}</strong>
      <small>Intervalo típico entre quedas: ${Number(radar.medianDaysBetweenDrops)} dias • ${Number(radar.daysSinceLastDrop)} dias desde a última</small>
    </div>`;
  }

  function buildUrgencyHtml(urgency) {
    if (!urgency?.label) return "";
    const cls = urgency.verdict === "buy" ? "good" : urgency.verdict === "wait" ? "warning" : "";
    return `<div class="sxe-timeline-urgency ${cls}">
      <span>Índice de urgência</span>
      <strong>${escapeHtml(urgency.label)}</strong>
    </div>`;
  }

  function buildDlcInfoHtml(dlcInfo) {
    if (!dlcInfo?.available || !dlcInfo.totalDlc) return "";
    const recentNotice = dlcInfo.recentDlc?.length
      ? `<small class="sxe-timeline-dlc-alert">Lançamento recente pode indicar promoção do jogo base em breve: ${dlcInfo.recentDlc.map((item) => escapeHtml(item.title)).join(", ")}</small>`
      : "";
    const list = (dlcInfo.allDlc || []).slice(0, 5)
      .map((item) => `<li>${escapeHtml(item.title)} <b>${escapeHtml(item.priceText || "—")}</b></li>`)
      .join("");
    return `<div class="sxe-timeline-dlc">
      <span>Coleção deste jogo</span>
      <strong>${Number(dlcInfo.totalDlc)} DLC/expansão disponível${Number(dlcInfo.totalDlc) === 1 ? "" : "s"}</strong>
      ${recentNotice}
      <ul>${list}</ul>
    </div>`;
  }

  function buildBundleInfoHtml(bundleInfo) {
    if (!bundleInfo?.available || !bundleInfo.bundles?.length) return "";
    const list = bundleInfo.bundles
      .map((bundle) => `<li><a href="${escapeAttribute(bundle.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(bundle.title)}</a> <b>${escapeHtml(bundle.priceText || "—")}</b></li>`)
      .join("");
    return `<div class="sxe-timeline-bundle">
      <span>Caçador de pacote</span>
      <strong>Este jogo também está em ${bundleInfo.bundles.length === 1 ? "um pacote" : `${bundleInfo.bundles.length} pacotes`}</strong>
      <small>A Steam não expõe o preço de cada item dentro do pacote — confira se o conjunto compensa antes de comprar.</small>
      <ul>${list}</ul>
    </div>`;
  }

  function renderInsightsGrid(panel, timeline) {
    const grid = panel?.querySelector("#sxe-insights-grid");
    if (!grid) return;
    const cards = [];

    if (Number.isFinite(timeline?.lowestPriceCents) && timeline.lowestPriceCents > 0) {
      const dateText = timeline.lowestPriceDate ? new Date(timeline.lowestPriceDate).toLocaleDateString("pt-BR") : "";
      cards.push(`
        <div class="sxe-insight-card good">
          <div class="sxe-insight-label">Menor preço</div>
          <div class="sxe-insight-value">${escapeHtml(formatBRLFromCents(timeline.lowestPriceCents))}</div>
          ${dateText ? `<div class="sxe-insight-hint">${escapeHtml(dateText)}</div>` : ""}
        </div>`);
    }

    if (Number.isFinite(timeline?.faltaCairCents) && timeline.faltaCairCents > 0) {
      cards.push(`
        <div class="sxe-insight-card info">
          <div class="sxe-insight-label">Falta cair</div>
          <div class="sxe-insight-value">${escapeHtml(formatBRLFromCents(timeline.faltaCairCents))}</div>
          <div class="sxe-insight-hint">${escapeHtml(String(timeline.faltaCairPercent ?? 0))}% pra mínimo histórico</div>
        </div>`);
    }

    if (timeline?.deltaSinceYesterday) {
      const delta = timeline.deltaSinceYesterday;
      const isDown = Number(delta.deltaPercent) < 0;
      cards.push(`
        <div class="sxe-insight-card ${isDown ? "down" : "up"}">
          <div class="sxe-insight-label">Desde ontem</div>
          <div class="sxe-insight-value">${isDown ? "↓" : "↑"} ${escapeHtml(String(Math.abs(Number(delta.deltaPercent) || 0)))}%</div>
          <div class="sxe-insight-hint">Era ${escapeHtml(formatBRLFromCents(delta.previousPrice))}</div>
        </div>`);
    }

    grid.innerHTML = cards.join("");
    grid.style.display = cards.length ? "grid" : "none";
  }

  function renderAlerts(panel, timeline) {
    const section = panel?.querySelector("#sxe-alerts-section");
    const container = panel?.querySelector("#sxe-alerts-container");
    if (!section || !container) return;
    const alerts = [];

    const prediction = timeline?.dropPrediction;
    if (prediction?.available) {
      const urgency = prediction.daysUntilNext <= 3 ? "danger" : prediction.daysUntilNext <= 7 ? "warning" : "good";
      const icon = urgency === "danger" ? "⚡" : urgency === "warning" ? "⏱️" : "📅";
      alerts.push(`
        <div class="sxe-alert-card sxe-predictive-card ${urgency}">
          <div class="sxe-predictive-head">
            <span class="sxe-predictive-icon">${icon}</span>
            <div class="sxe-predictive-main">
              <strong>Queda em ${escapeHtml(String(prediction.daysUntilNext))}d</strong>
              <small>±${escapeHtml(String(prediction.uncertainty))}d de margem</small>
            </div>
            <span class="sxe-predictive-confidence">${escapeHtml(String(prediction.confidence))}%</span>
          </div>
          <div class="sxe-predictive-stats">
            <span><b>${escapeHtml(String(prediction.avgInterval))}d</b>intervalo</span>
            <span><b>${escapeHtml(String(prediction.avgDuration))}d</b>duração</span>
            <span><b>${escapeHtml(String(prediction.avgDropPercent))}%</b>queda média</span>
            <span><b>${escapeHtml(String(prediction.totalDropsDetected))}</b>quedas</span>
          </div>
        </div>`);
    }

    if (timeline?.isPriceAnomaly) {
      alerts.push(`
        <div class="sxe-alert-card danger">
          <strong>⚠️ Possível erro de preço</strong>
          Preço está ${escapeHtml(String(Math.abs(Number(timeline.priceDeviation) || 0)))}% abaixo da média histórica. Pode ser promoção real ou erro temporário — confira antes de comprar.
        </div>`);
    }

    if (timeline?.priceDropRadar?.available && timeline.priceDropRadar.atHistoricalLow) {
      alerts.push(`
        <div class="sxe-alert-card good">
          <strong>🏆 Já está no menor preço registrado</strong>
          Este é o melhor momento histórico para comprar, com base nos dados coletados.
        </div>`);
    }

    if (timeline?.urgencyIndex?.verdict === "buy" && timeline.urgencyIndex.label) {
      alerts.push(`
        <div class="sxe-alert-card good">
          <strong>✅ ${escapeHtml(timeline.urgencyIndex.label)}</strong>
          O índice de urgência indica que este é um bom momento para comprar.
        </div>`);
    }

    if (timeline?.dlcInfo?.available && timeline.dlcInfo.recentDlc?.length) {
      alerts.push(`
        <div class="sxe-alert-card info">
          <strong>🧩 DLC recente lançada</strong>
          Pode indicar promoção do jogo base em breve: ${timeline.dlcInfo.recentDlc.map((item) => escapeHtml(item.title)).join(", ")}.
        </div>`);
    }

    if (timeline?.externalError) {
      alerts.push(`
        <div class="sxe-alert-card warning">
          <strong>🌐 Histórico externo indisponível</strong>
          ${escapeHtml(timeline.externalError)} — mostrando apenas os registros salvos localmente.
        </div>`);
    }

    container.innerHTML = alerts.join("");
    section.style.display = alerts.length ? "block" : "none";
  }

  function renderDetailedAnalysis(panel, timeline) {
    const container = panel?.querySelector("#sxe-analysis-container");
    if (!container) return;
    const configuredMessage = timeline.externalConfigured
      ? `Histórico anterior: IsThereAnyDeal (${Number(timeline.months || 0)} meses) + registros locais.`
      : timeline.externalEnabled
        ? "Histórico externo ativado, mas falta configurar a chave da API."
        : "Histórico local. Ative a API nas configurações para carregar preços anteriores.";
    container.innerHTML = `
      ${buildSeasonalityHtml(timeline.seasonality)}
      ${buildPriceDropRadarHtml(timeline.priceDropRadar)}
      ${buildUrgencyHtml(timeline.urgencyIndex)}
      ${buildDlcInfoHtml(timeline.dlcInfo)}
      ${buildBundleInfoHtml(timeline.bundleInfo)}
      <div class="sxe-timeline-source">${escapeHtml(configuredMessage)}</div>
      ${timeline.externalError ? `<div class="sxe-timeline-error">API externa: ${escapeHtml(timeline.externalError)}</div>` : ""}
      <a class="sxe-steamdb-link" href="${escapeAttribute(timeline.steamdbUrl)}" target="_blank" rel="noopener noreferrer">Abrir histórico no SteamDB ↗</a>`;
  }

  function renderSteamTimelineChart(container, timeline) {
    const summary = timeline?.summary || {};
    const content = container.querySelector(".sxe-timeline-content");
    if (!content) return;
    container._sxeTimelineData = timeline;
    const activeRange = ["3", "6", "12", "all"].includes(container.dataset.timelineRange)
      ? container.dataset.timelineRange
      : "all";
    container.dataset.timelineRange = activeRange;
    const visiblePoints = filterTimelinePoints(timeline?.points, activeRange);
    const rangeSummary = timelineRangeSummary(visiblePoints, summary.currentPriceCents);
    const verdictClass = ["new-low", "equal-low", "lower"].includes(summary.verdict) ? "good" : summary.verdict === "higher" ? "warning" : "neutral";
    const opportunityText = verdictClass === "good"
      ? "Excelente momento para comprar"
      : verdictClass === "warning"
        ? "O preço atual está acima do menor histórico"
        : "Acompanhe as próximas mudanças";
    const previousPrice = summary.previousPriceCents !== null && summary.previousPriceCents !== "" ? Number(summary.previousPriceCents) : null;
    const currentPrice = rangeSummary.currentPriceCents !== null && rangeSummary.currentPriceCents !== "" ? Number(rangeSummary.currentPriceCents) : null;
    const hasChange = Number.isFinite(previousPrice) && Number.isFinite(currentPrice);
    const changeCents = hasChange ? previousPrice - currentPrice : null;
    const changePercent = hasChange && previousPrice > 0 ? Math.round((Math.abs(changeCents) / previousPrice) * 100) : null;
    const changeClass = Number(changeCents) > 0 ? "down" : Number(changeCents) < 0 ? "up" : "same";
    const changeDescription = Number(changeCents) > 0
      ? `Economia de ${formatBRLFromCents(changeCents)} • queda de ${changePercent}%`
      : Number(changeCents) < 0
        ? `Aumento de ${formatBRLFromCents(Math.abs(changeCents))} • alta de ${changePercent}%`
        : "Sem alteração de valor";
    const rangeButtons = [
      ["3", "3M", "Últimos 3 meses"],
      ["6", "6M", "Últimos 6 meses"],
      ["12", "1A", "Último ano"],
      ["all", "Tudo", "Todo o histórico carregado"]
    ].map(([value, label, title]) => `<button type="button" data-timeline-range="${value}" class="${activeRange === value ? "active" : ""}" aria-pressed="${activeRange === value}" title="${title}">${label}</button>`).join("");

    // v2.22.1 — mesmo aviso adicionado no lado da Steam: quando a API externa
    // falha, o motivo aparece acima do gráfico, e não escondido dentro da
    // "Análise Detalhada" colapsada.
    const sourceNotice = timeline?.externalError
      ? `<div class="sxe-timeline-notice warning">Histórico externo indisponível: ${escapeHtml(timeline.externalError)}<small>Mostrando apenas os preços registrados localmente.</small></div>`
      : !timeline?.externalConfigured
        ? `<div class="sxe-timeline-notice">Histórico externo desligado.<small>Ative o IsThereAnyDeal nas configurações para carregar os preços anteriores.</small></div>`
        : "";

    content.innerHTML = `
      ${sourceNotice}
      <div class="sxe-timeline-verdict ${verdictClass}">${escapeHtml(timelineVerdictText(summary))}</div>
      <div class="sxe-timeline-current">
        <strong>${escapeHtml(formatBRLFromCents(rangeSummary.currentPriceCents))}</strong>
        <span>${escapeHtml(opportunityText)}</span>
      </div>
      <div class="sxe-timeline-stats">
        <div class="low"><span>Menor</span><strong>${escapeHtml(formatBRLFromCents(rangeSummary.lowPriceCents))}</strong></div>
        <div class="high"><span>Maior</span><strong>${escapeHtml(formatBRLFromCents(rangeSummary.highPriceCents))}</strong></div>
        <div class="economy"><span>Economia</span><strong>${Number.isFinite(rangeSummary.economyPercent) ? `${rangeSummary.economyPercent}%` : "—"}</strong><small>${escapeHtml(formatBRLFromCents(rangeSummary.economyCents))}</small></div>
      </div>
      <div class="sxe-timeline-range" role="group" aria-label="Período do gráfico">${rangeButtons}</div>
      ${buildTimelineSvg(visiblePoints)}
      ${hasChange ? `<div class="sxe-timeline-change ${changeClass}">
        <strong>De <span>${escapeHtml(formatBRLFromCents(previousPrice))}</span> por <b>${escapeHtml(formatBRLFromCents(currentPrice))}</b></strong>
        <small>${escapeHtml(changeDescription)}</small>
      </div>
      <div class="sxe-timeline-last-change">
        <span>Última alteração</span>
        <strong>${escapeHtml(formatBRLFromCents(previousPrice))} <i>→</i> ${escapeHtml(formatBRLFromCents(currentPrice))}</strong>
        ${summary.previousAt ? `<small>${escapeHtml(formatTimelineDate(summary.previousAt))}</small>` : ""}
      </div>` : ""}`;
    content.querySelectorAll("[data-timeline-range]").forEach((button) => {
      button.addEventListener("click", () => {
        container.dataset.timelineRange = button.dataset.timelineRange;
        renderSteamTimelineChart(container, container._sxeTimelineData || timeline);
      });
    });
  }

  // ---- Detecção da página de produto individual + extração de dados ----

  function isEnebaProductDetailPage() {
    if (IS_LOOKUP_WORKER) return false;
    if (!isProductHref(location.href)) return false;
    if (new URLSearchParams(location.search).has("text")) return false; // busca usa ?text=
    if (/^\/br\/search(?:\/|$)/i.test(location.pathname)) return false;
    return true;
  }

  function isEnebaSteamProductPage() {
    if (/\/br\/steam(?:-|\/)/i.test(location.pathname)) return true;
    return [...document.querySelectorAll("img[alt]")]
      .some((image) => /^steam(?:\s+gift)?$/i.test(compactText(image.alt)));
  }

  function extractJsonLdProduct() {
    let title = "";
    let price = null;
    for (const node of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const data = JSON.parse(node.textContent);
        const roots = Array.isArray(data) ? data : [data];
        for (const root of roots) {
          const items = Array.isArray(root?.["@graph"]) ? root["@graph"] : [root];
          for (const item of items) {
            if (!item || typeof item !== "object") continue;
            if (String(item["@type"] || "").toLowerCase() !== "product") continue;
            if (!title && item.name) title = compactText(item.name);
            const offers = Array.isArray(item.offers) ? item.offers[0] : item.offers;
            const candidatePrice = Number(offers?.price ?? offers?.lowPrice);
            if (price === null && Number.isFinite(candidatePrice)) price = candidatePrice;
          }
        }
      } catch (_) { /* não é JSON-LD de Product, ignora */ }
    }
    return { title, price };
  }

  function extractEnebaProductPageInfo() {
    if (!isEnebaProductDetailPage() || !isEnebaSteamProductPage()) return null;

    const jsonLd = extractJsonLdProduct();
    const ogTitle = compactText(document.querySelector('meta[property="og:title"]')?.content);
    const metaPrice = Number(document.querySelector('meta[property="product:price:amount"]')?.content);
    const h1Title = compactText(document.querySelector("h1")?.textContent);
    const domPrice = extractNativePrice(document.body);

    const rawTitle = jsonLd.title || ogTitle || h1Title;
    const title = cleanEnebaTitle(rawTitle || document.title);
    const priceValue = Number.isFinite(jsonLd.price) ? jsonLd.price : (Number.isFinite(metaPrice) ? metaPrice : domPrice);

    if (!title || normalizeTitle(title).length < 2) return null;
    if (!Number.isFinite(priceValue) || priceValue <= 0) return null;

    return {
      title,
      rawTitle: rawTitle || title,
      priceValue,
      productKey: productKeyFromHref(location.href),
      href: canonicalProductUrl(location.href)
    };
  }

  // ---- Painel espelhado (Steam × Eneba, visto a partir da Eneba) ----

  function renderEnebaComparisonResult(panel, info, result) {
    const resultEl = panel.querySelector(".sxe-result");
    if (!resultEl) return;
    if (!result?.found) {
      resultEl.innerHTML = `<div class="sxe-status error">${escapeHtml(result?.reason || "Não foi possível localizar este jogo na Steam automaticamente.")}</div>`;
      return;
    }
    const steamCents = Number(result.priceCents);
    const steamText = result.priceText || (Number.isFinite(steamCents) ? formatBRL(steamCents / 100) : "—");
    const steamValue = Number.isFinite(steamCents) ? steamCents / 100 : null;
    const enebaValue = info.priceValue;
    const enebaEstimated = enebaValue * (1 + Number(settings.feePercent || 0) / 100);
    const compared = settings.compareMode === "advertised" ? enebaValue : enebaEstimated;

    let comparisonText = "Compare os detalhes antes de comprar.";
    let winnerClass = "";
    if (Number.isFinite(steamValue) && Number.isFinite(compared)) {
      const difference = Math.abs(steamValue - compared);
      const percentage = Math.max(steamValue, compared) > 0 ? difference / Math.max(steamValue, compared) * 100 : 0;
      if (difference < 0.01) comparisonText = "Os preços são praticamente iguais.";
      else if (compared < steamValue) {
        comparisonText = `Eneba ${escapeHtml(formatBRL(difference))} mais barata (${percentage.toFixed(0)}%).`;
        winnerClass = "eneba";
      } else {
        comparisonText = `Steam ${escapeHtml(formatBRL(difference))} mais barata (${percentage.toFixed(0)}%).`;
        winnerClass = "steam";
      }
    }

    resultEl.innerHTML = `
      <div class="sxe-price-row"><span>Steam</span><strong>${escapeHtml(steamText)}</strong></div>
      <div class="sxe-winner ${winnerClass}">${comparisonText}</div>
      <a class="sxe-offer" href="${escapeAttribute(result.url || "")}" target="_blank" rel="noopener noreferrer">${escapeHtml(result.title || "Ver na Steam")}</a>
      <div class="sxe-meta">Correspondência: ${Math.round(Number(result.score || 0) * 100)}% • o link só abre após seu clique</div>`;
  }

  async function loadSteamTimelineForEneba(panel, info, result, force = false) {
    const container = panel.querySelector("[data-steam-timeline]");
    if (!container || !result?.appId) return;
    const refresh = container.querySelector("[data-history-refresh]");
    if (refresh) { refresh.disabled = true; refresh.textContent = "…"; }
    const previousContent = container.querySelector(".sxe-timeline-content");
    if (!previousContent) container.insertAdjacentHTML("beforeend", '<div class="sxe-timeline-content"><div class="sxe-timeline-loading">Carregando histórico…</div></div>');
    try {
      const response = await chrome.runtime.sendMessage({
        type: "GET_STEAM_TIMELINE",
        appId: result.appId,
        currentPriceCents: Number(result.priceCents) || 0,
        regularPriceCents: Number(result.initialPriceCents) || Number(result.priceCents) || 0,
        discountPercent: Number(result.discountPercent || 0),
        force
      });
      if (!response?.ok) throw new Error(response?.error || "Não foi possível carregar o histórico.");
      const timeline = response.timeline;
      renderSteamTimelineChart(container, timeline);
      renderInsightsGrid(panel, timeline);
      renderAlerts(panel, timeline);
      renderDetailedAnalysis(panel, timeline);
    } catch (error) {
      const content = container.querySelector(".sxe-timeline-content");
      if (content) content.innerHTML = `<div class="sxe-status error">${escapeHtml(error?.message || "Histórico indisponível.")}</div>`;
    } finally {
      if (refresh) { refresh.disabled = false; refresh.textContent = "↻"; }
    }
  }

  async function loadEnebaSteamComparison(panel, info, force = false) {
    const button = panel.querySelector(".sxe-compare");
    const resultEl = panel.querySelector(".sxe-result");
    if (button) { button.disabled = true; button.textContent = force ? "Atualizando…" : "Buscando…"; }
    if (resultEl) resultEl.innerHTML = '<div class="sxe-status loading">Buscando o preço na Steam…</div>';
    try {
      const response = await chrome.runtime.sendMessage({
        type: "LOOKUP_STEAM_BATCH",
        items: [{ title: info.title, productKey: info.productKey, mapping: null }]
      });
      if (!response?.ok) throw new Error(response?.error || "Falha ao consultar a Steam.");
      const result = response.results?.[0]?.result;
      panel._sxeLastSteamResult = result || null;
      renderEnebaComparisonResult(panel, info, result);
      if (result?.found && result.appId) await loadSteamTimelineForEneba(panel, info, result, force);
      if (button) button.textContent = "Atualizar preço da Steam";
    } catch (error) {
      if (resultEl) resultEl.innerHTML = `<div class="sxe-status error">${escapeHtml(error?.message || "Não foi possível consultar a Steam.")}</div>`;
      if (button) button.textContent = "Tentar novamente";
    } finally {
      if (button) button.disabled = false;
    }
  }

  function createEnebaComparatorPanel(info) {
    document.getElementById("sxe-comparator-panel")?.remove();
    const panel = document.createElement("aside");
    panel.id = "sxe-comparator-panel";
    panel.innerHTML = `
      <div class="sxe-header">
        <div>
          <strong>Steam × Eneba</strong>
          <span>Análise de preço em tempo real</span>
        </div>
        <button class="sxe-close" type="button" title="Fechar">×</button>
      </div>
      <div class="sxe-body">
        <div class="sxe-game" title="${escapeAttribute(info.title)}">${escapeHtml(info.title)}</div>
        <div class="sxe-price-row"><span>Eneba</span><strong>${escapeHtml(formatBRL(info.priceValue))}</strong></div>

        <!-- RESULTADO STEAM (DESTAQUE) -->
        <div class="sxe-result" style="margin-top: 16px;"><div class="sxe-status loading">Buscando o preço na Steam…</div></div>

        <!-- ANÁLISE DE PREÇO -->
        <section class="sxe-panel-section" id="sxe-price-analysis-section">
          <h3 class="sxe-section-title">📊 Análise de Preço</h3>
          <div id="sxe-insights-grid" class="sxe-insights-grid"></div>
          <section class="sxe-steam-timeline" data-steam-timeline>
            <div class="sxe-timeline-head"><strong>Histórico Steam</strong><button type="button" data-history-refresh title="Atualizar histórico">↻</button></div>
            <div class="sxe-timeline-content"><div class="sxe-timeline-loading">Carregando histórico…</div></div>
          </section>
        </section>

        <!-- ALERTAS E RECOMENDAÇÕES -->
        <section class="sxe-panel-section" id="sxe-alerts-section" style="display: none;">
          <h3 class="sxe-section-title">⚠️ Alertas e Recomendações</h3>
          <div id="sxe-alerts-container"></div>
        </section>

        <!-- ANÁLISE DETALHADA (colapsável) -->
        <details class="sxe-section-collapsible" id="sxe-detailed-analysis">
          <summary>📈 Análise Detalhada</summary>
          <div class="sxe-analysis-body" id="sxe-analysis-container"></div>
        </details>

        <!-- AÇÕES -->
        <button class="sxe-compare" type="button" style="margin-top: 12px;">Atualizar preço da Steam</button>
        <a class="sxe-manual" href="${escapeAttribute(info.href)}" target="_blank" rel="noopener noreferrer">Ver esta oferta na Eneba</a>
        <p class="sxe-warning">Comparação estimada com base no preço anunciado. Confira o tipo de ativação e a região antes da compra.</p>
      </div>`;
    document.body.appendChild(panel);
    panel.querySelector(".sxe-close").addEventListener("click", () => panel.remove());
    panel.querySelector(".sxe-compare").addEventListener("click", () => loadEnebaSteamComparison(panel, info, true));
    panel.querySelector("[data-history-refresh]")?.addEventListener("click", () => {
      const result = panel._sxeLastSteamResult;
      if (result?.appId) loadSteamTimelineForEneba(panel, info, result, true);
    });
    loadEnebaSteamComparison(panel, info, false);
  }

  function maybeShowEnebaProductPanel(attempt = 0) {
    try {
      if (document.getElementById("sxe-comparator-panel")) return;
      const info = extractEnebaProductPageInfo();
      if (info) {
        createEnebaComparatorPanel(info);
        return;
      }
      // Muitas lojas (inclusive a Eneba) montam o conteúdo da página aos
      // poucos via JavaScript. Se ainda não achamos título/preço, tenta de
      // novo algumas vezes antes de desistir silenciosamente.
      if (attempt < 5 && isEnebaProductDetailPage()) {
        setTimeout(() => maybeShowEnebaProductPanel(attempt + 1), 800 * (attempt + 1));
      }
    } catch (error) {
      console.debug("[Steam × Eneba] Painel individual da Eneba não pôde ser montado:", error);
    }
  }

  async function initialize() {
    if (!extensionContextAvailable()) return;
    IS_LOOKUP_WORKER = await resolveLookupWorkerContext();
    purgeExistingBadges();
    if (IS_LOOKUP_WORKER) {
      // Nunca extrai preços de uma página ampla sem o filtro Steam. Caso a
      // Eneba remova o parâmetro em um redirecionamento, corrige antes da leitura.
      if (!repairLookupWorkerSteamFilter()) return;
      workerMutationObserver = new MutationObserver(() => {
        workerLastMutationAt = Date.now();
        scheduleLookupWorkerScan(80);
      });
      workerMutationObserver.observe(document.documentElement, { childList: true, subtree: true });
      scheduleLookupWorkerScan(0);
      return;
    }
    // v2.23.0 — página normal da Eneba não roda sozinha: espera o play do
    // usuário. Abas de consulta (bloco acima) já retornaram e nunca esperam.
    if (globalThis.SXEActivation && !(await globalThis.SXEActivation.ready())) return;
    if (!extensionContextAvailable()) return;
    let stored = {};
    try {
      const response = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
      if (response?.ok) settings = { ...DEFAULT_SETTINGS, ...response.settings };
      applyAccessibilityClasses();
      stored = await chrome.storage.local.get([FILTER_KEY, LEGACY_FILTER_KEY, "sxe_filter_mode_v2", PANEL_PREFS_KEY, LEGACY_PANEL_PREFS_KEY]);
      await globalThis.SXETrackedUI?.init();
    } catch (error) {
      if (isExtensionContextInvalidated(error)) return;
      console.warn("[Steam × Eneba] Falha ao inicializar:", error);
    }
    const previousMode = stored[LEGACY_FILTER_KEY] ?? stored.sxe_filter_mode_v2;
    const legacyMode = stored[FILTER_KEY] ?? (
      ["eneba", "steam"].includes(previousMode) ? "all" : previousMode
    );
    const migratedMode = legacyMode === "deals" ? "good" : legacyMode === "risk" || legacyMode === "safe" ? "review" : legacyMode;
    // v2.22.0 — as faixas por nota saíram do painel. Preferências antigas que
    // apontavam para "excellent"/"good"/"regular" caem em "all"; do contrário o
    // usuário abriria a Eneba com um filtro ativo sem botão correspondente na
    // interface e a lista pareceria vazia sem explicação.
    filterMode = ["all", "review", "eneba", "steam", "favorites"].includes(migratedMode)
      ? migratedMode
      : "all";
    if (stored[FILTER_KEY] === undefined) {
      try { await chrome.storage.local.set({ [FILTER_KEY]: filterMode }); } catch (_) {}
    }
    const prefs = stored[PANEL_PREFS_KEY] || stored[LEGACY_PANEL_PREFS_KEY] || {};
    safeOnlyFilter = Boolean(prefs.safeOnlyFilter);
    panelDensity = ["compact", "comfortable"].includes(prefs.panelDensity) ? prefs.panelDensity : "compact";
    panelDock = ["left", "right"].includes(prefs.panelDock) ? prefs.panelDock : "left";
    panelZoom = nearestPanelZoom(prefs.panelZoom ?? 100);
    mobilePanelTab = ["overview", "filters", "ranking"].includes(prefs.mobilePanelTab) ? prefs.mobilePanelTab : "ranking";
    const legacyRankingMode = prefs.rankingMode || prefs.rankingSort;
    // v2.22.0 — "score" (Nota) saiu das opções de ranking junto com os demais
    // filtros por nota. Preferências antigas caem no modo "smart".
    rankingMode = ["smart", "approval", "reviews", "saving", "percentage", "safe", "trend"].includes(legacyRankingMode) ? legacyRankingMode : "smart";
    rankingBudget = ["all", "20", "50", "100"].includes(String(prefs.rankingBudget || "all")) ? String(prefs.rankingBudget || "all") : "all";
    rankingCollapsed = Boolean(prefs.rankingCollapsed);
    if (stored[PANEL_PREFS_KEY] === undefined) savePanelPrefs();
    applyBadgeMode();
    startObserver();
    // v2.25.0 — se a página atual for de um jogo específico da Eneba (Steam
    // Key/Gift), monta o painel espelhado com Análise de Preço, Alertas e
    // Análise Detalhada, igual ao que já existe na página do jogo na Steam.
    maybeShowEnebaProductPanel();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
