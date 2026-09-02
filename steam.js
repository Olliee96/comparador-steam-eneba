(() => {
  const PANEL_ID = "sxe-comparator-panel";
  const FILTER_PANEL_ID = "sxe-steam-filter-panel";
  const STEAM_MANAGER_ID = "sxe-steam-manager-overlay";
  const BADGE_CLASS = "sxe-eneba-price-badge";
  const HOST_CLASS = "sxe-steam-card-host";
  const MAX_LOOKUP_CONCURRENCY = 2;
  const LOOKUP_DEBOUNCE_MS = 350;
  const SCAN_DEBOUNCE_MS = 450;
  const PAGE_BACKFILL_INTERVAL_MS = 1800;
  const MAX_CONNECTED_PRODUCTS = 400;
  const MAX_SECURITY_RESUME_ATTEMPTS = 2;
  const FILTER_KEY = "sxe_steam_filter_mode_v4";
  const LEGACY_FILTER_KEY = "sxe_filter_mode_v3";
  const SETTINGS_KEY = "sxe_settings_v2";
  // v2.23.0 — zoom independente para cada painel
  const STEAM_FILTER_ZOOM_KEY = "sxe_steam_filter_zoom_v1";
  const STEAM_PANEL_ZOOM_KEY = "sxe_steam_panel_zoom_v1";
  const STEAM_ZOOM_MIN = 0.70;
  const STEAM_ZOOM_MAX = 1.30;
  const STEAM_ZOOM_STEP = 0.05;
  const PANEL_PREFS_KEY = "sxe_steam_panel_ui_v5";
  const LEGACY_PANEL_PREFS_KEY = "sxe_panel_ui_v4";
  const FAVORITE_PREFIX = "sxe_favorite_v1_";
  const MIN_VALID_HISTORY_PRICE_CENTS = 100;
  // v2.22.0 — "score" saiu: os filtros e ordenações por nota da promoção foram
  // removidos do painel a pedido do usuário. A ordenação padrão passa a ser
  // economia percentual, que é o critério que de fato decide a compra.
  const STEAM_RANKING_SORTS = new Set(["percentage", "saving", "steamDiscount"]);
  const STEAM_MANAGER_SORTS = new Set(["score", "approval", "reviews", "percentage", "saving", "steamDiscount"]);

  let settings = {
    feePercent: 8, compareMode: "estimated", minSavings: 5, minPrice: 0, maxPrice: 0,
    minSteamDiscount: 0, autoCompare: true, visibleOnly: true, hideUnavailable: false, hideRisky: false, scepticMode: false,
    colorblindSafe: false, readableMode: false, fullNarrationMode: false,
    highContrastMode: false, largeTextMode: false, textOnlyMode: false, reduceMotion: false, minimalMode: false,
    shapeIndicators: false, hideUrgencyMode: false, dyslexiaFont: false, accentColor: "", keyboardOnlyMode: false, hapticFeedback: false,
    shortcuts: { jumpToBestDeal: "b" }
  };
  let filterMode = "all";
  let filterSearch = "";
  let safeOnlyFilter = false;
  let steamRankingSort = "percentage";
  let steamManagerSort = "score";
  let steamManagerSearch = "";
  let steamReviewsLoading = false;
  const topHighlightedCards = new Set();
  const hapticNotified = new Set();
  let steamEverDetectedEntries = false;
  let steamLastEntriesSeenAt = Date.now();
  let filterSaveTimer = null;
  let scanTimer = null;
  let lookupTimer = null;
  let pageBackfillTimer = null;
  let securityPauseUntil = 0;
  let activeLookupCount = 0;
  let mutationObserver = null;
  let intersectionObserver = null;
  const entriesByKey = new Map();
  const lookupQueue = new Map();
  const lookupInFlight = new Set();
  const deferredLookupRetries = new Map();
  let deferredLookupRetryTimer = null;
  const steamReviewSummaries = new Map();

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
  // v2.21.0 — mesmo canal do lado da Eneba: captura erros síncronos que antes
  // não chegavam a lugar nenhum, e reaproveita o LOG_DIAGNOSTIC já existente.
  globalThis.addEventListener?.("error", (event) => {
    reportRuntimeError(event.error || event.message, "sync_error");
  });
  function reportRuntimeError(error, source) {
    if (isExtensionContextInvalidated(error)) return;
    try {
      if (!chrome?.runtime?.id) return;
      chrome.runtime.sendMessage({
        type: "LOG_DIAGNOSTIC",
        level: "error",
        event: source,
        data: { url: location.href, message: compactText(String(error?.message || error || "")).slice(0, 300) }
      }).catch(() => {});
    } catch (_) {}
  }

  function compactText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function parseBRL(text) {
    const normalized = compactText(text);
    const match = normalized.match(/R\$\s*([\d.]+,\d{2})/i);
    if (!match) return null;
    const number = Number(match[1].replace(/\./g, "").replace(",", "."));
    return Number.isFinite(number) ? number : null;
  }

  function parseAllBRL(text) {
    return [...compactText(text).matchAll(/R\$\s*([\d.]+,\d{2})/gi)]
      .map((match) => Number(match[1].replace(/\./g, "").replace(",", ".")))
      .filter(Number.isFinite);
  }

  function finiteSteamPriceOrNull(value) {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }

  function isExplicitlyFreeSteamText(value) {
    return /\b(?:grátis|gratuito|gratuita|free to play|play for free|jogar gratuitamente)\b/i.test(compactText(value));
  }

  function formatBRL(value) {
    if (!Number.isFinite(value)) return "—";
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL"
    }).format(value);
  }

  function formatFreshness(value) {
    const at = Number(value || 0);
    if (!at) return "agora";
    const age = Math.max(0, Date.now() - at);
    if (age < 60_000) return "agora";
    if (age < 3_600_000) return `há ${Math.floor(age / 60_000)} min`;
    if (age < 86_400_000) return `há ${Math.floor(age / 3_600_000)} h`;
    return `há ${Math.floor(age / 86_400_000)} d`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function escapeAttribute(value) {
    return escapeHtml(value);
  }

  function normalizeTitle(value) {
    return compactText(value)
      .toLocaleLowerCase("pt-BR")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[™®©]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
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

  function productKeyFromEnebaUrl(url) {
    try {
      return new URL(url, "https://www.eneba.com").pathname.toLocaleLowerCase("pt-BR");
    } catch (_) {
      return String(url || "").toLocaleLowerCase("pt-BR");
    }
  }

  function favoriteStorageKeyFromResult(result) {
    if (!result?.url) return null;
    return `${FAVORITE_PREFIX}${hashText(productKeyFromEnebaUrl(result.url))}`;
  }

  function getSteamDiscountFromNode(root = document) {
    let best = 0;
    for (const block of [...root.querySelectorAll?.("[data-discount]") || []]) {
      const value = Number(block.getAttribute("data-discount"));
      if (Number.isFinite(value)) best = Math.max(best, value);
    }
    for (const element of [...root.querySelectorAll?.(".discount_pct") || []]) {
      const match = compactText(element.textContent).match(/-?(\d{1,3})%/);
      if (match) best = Math.max(best, Number(match[1]));
    }
    return Math.max(0, Math.min(100, best));
  }

  function enebaComparablePrice(result) {
    const advertised = Number(result?.price);
    if (!Number.isFinite(advertised)) return null;
    if (settings.compareMode === "advertised") return advertised;
    return advertised * (1 + Number(settings.feePercent || 0) / 100);
  }

  function isAllowedEnebaRegion(region) {
    return /^(?:global|latam)$/i.test(compactText(region));
  }

  function riskInfo(result) {
    if (!result?.found) return { points: 100, risky: true, level: "alto" };
    const activation = String(result.activationType || "").toLowerCase();
    const region = String(result.region || "");
    let points = 0;
    if (activation === "gift") points += 25;
    if (activation === "account") points += 100;
    if (!isAllowedEnebaRegion(region)) points += 100;
    if (Number(result.score || 0) < 0.80) points += 25;
    const level = points >= 60 ? "alto" : points >= 25 ? "médio" : "baixo";
    return { points: Math.min(100, points), risky: points >= 25, level };
  }

  function comparisonInfo(entry, result) {
    const steamPrice = finiteSteamPriceOrNull(entry?.steamPrice?.value);
    const enebaPrice = enebaComparablePrice(result);
    if (!result?.found || !Number.isFinite(steamPrice) || !Number.isFinite(enebaPrice)) {
      return { available: false, steamPrice, enebaPrice, winner: null, difference: 0, percentage: 0 };
    }
    const difference = Math.abs(steamPrice - enebaPrice);
    const percentage = Math.max(steamPrice, enebaPrice) > 0 ? difference / Math.max(steamPrice, enebaPrice) * 100 : 0;
    const winner = enebaPrice < steamPrice - 0.01 ? "eneba" : steamPrice < enebaPrice - 0.01 ? "steam" : "tie";
    return { available: true, steamPrice, enebaPrice, winner, difference, percentage };
  }

  function dealScore(entry, result) {
    const info = comparisonInfo(entry, result);
    if (!info.available) return 0;
    const positiveSaving = info.winner === "eneba" ? info.difference : 0;
    const positivePercentage = info.winner === "eneba" ? info.percentage : 0;
    const percentageSavings = Math.min(40, positivePercentage * 0.45);
    const absoluteSavings = Math.min(25, Math.log10(1 + Math.max(0, positiveSaving)) * 12);
    const discount = Math.min(10, Number(entry.steamDiscount || 0) * 0.12);
    const confidence = Math.min(20, Math.max(0, Number(result?.score || 0)) * 20);
    const riskPenalty = Math.min(30, riskInfo(result).points * 0.40);
    return Math.max(0, Math.min(100, Math.round(percentageSavings + absoluteSavings + discount + confidence - riskPenalty)));
  }

  function metricForEntry(entry) {
    const result = entry.result;
    const info = comparisonInfo(entry, result);
    const risk = riskInfo(result);
    let category = "pending";
    if (result && !result.found) category = "unavailable";
    else if (result?.found && risk.risky) category = "review";
    else if (info.winner === "eneba") category = "eneba";
    else if (["steam", "tie"].includes(info.winner)) category = "steam";
    const score = dealScore(entry, result);
    let quality = result ? "review" : "pending";
    if (result?.found && info.available && !risk.risky) {
      const confidence = Number(result.score || 0);
      const minimumSaving = Math.max(5, Number(settings.minSavings || 0));
      if (score >= 85 && confidence >= 0.90 && info.winner === "eneba" && info.difference >= minimumSaving) quality = "excellent";
      else if (score >= 70 && confidence >= 0.80) quality = "good";
      else quality = "regular";
    }
    const tracked = Boolean(globalThis.SXETrackedUI?.isTracked(entry));
    return { entry, result, info, risk, category, score, quality, favorite: tracked || Boolean(entry.favorite), tracked };
  }

  function getAppIdFromHref(href) {
    const match = String(href || "").match(/\/app\/(\d+)/i);
    return match ? match[1] : null;
  }

  function canonicalSteamUrl(href, appId) {
    if (appId) return `https://store.steampowered.com/app/${appId}/?cc=br&l=brazilian`;
    try {
      const url = new URL(href, location.href);
      url.search = "";
      url.hash = "";
      return url.toString();
    } catch (_) {
      return href || "";
    }
  }

  function getCurrentAppId() {
    return getAppIdFromHref(location.pathname);
  }

  function getCurrentGameTitle() {
    return compactText(
      document.querySelector("#appHubAppName")?.textContent ||
      document.querySelector('meta[property="og:title"]')?.content ||
      document.title.replace(/\s+(?:on Steam|no Steam).*$/i, "")
    );
  }

  function getSteamPriceFromNode(root = document) {
    const blocks = [...root.querySelectorAll?.(".discount_block[data-price-final]") || []];
    for (let index = blocks.length - 1; index >= 0; index -= 1) {
      const rawCents = blocks[index].getAttribute("data-price-final");
      const cents = finiteSteamPriceOrNull(rawCents);
      if (cents !== null) {
        const value = cents / 100;
        const text = compactText(blocks[index].querySelector(".discount_final_price")?.textContent) || formatBRL(value);
        return { value, text };
      }
    }

    const candidates = [
      ".discount_final_price",
      ".game_purchase_price",
      ".search_price",
      ".tab_item_price",
      "[class*='StoreSalePriceBox']",
      "[class*='StoreSalePrice']:not([class*='Original'])",
      "[class*='SalePrice']:not([class*='Original'])",
      "[class*='FinalPrice']",
      "[data-price-final]"
    ];
    for (const selector of candidates) {
      const elements = [...root.querySelectorAll?.(selector) || []];
      for (let index = elements.length - 1; index >= 0; index -= 1) {
        const element = elements[index];
        if (element.closest?.(`.${BADGE_CLASS}, #${PANEL_ID}, #${FILTER_PANEL_ID}, #${STEAM_MANAGER_ID}`)) continue;
        const rawCents = element.getAttribute?.("data-price-final");
        const cents = finiteSteamPriceOrNull(rawCents);
        if (cents !== null) {
          const value = cents / 100;
          return { value, text: formatBRL(value) };
        }
        const text = compactText(element.textContent);
        if (isExplicitlyFreeSteamText(text)) return { value: 0, text: "Gratuito" };
        const values = parseAllBRL(text);
        if (values.length) {
          const value = values[values.length - 1];
          return { value, text: formatBRL(value) };
        }
      }
    }

    // A loja nova da Steam usa classes React geradas. O preço pode chegar depois
    // do restante do card e não ter uma classe estável. Lemos o texto nativo do
    // card (sem os elementos da extensão) e usamos o último valor, que é o preço
    // final quando a Steam também exibe o preço original riscado.
    const nativeClone = root.cloneNode?.(true);
    nativeClone?.querySelectorAll?.(`.${BADGE_CLASS}, #${PANEL_ID}, #${FILTER_PANEL_ID}, #${STEAM_MANAGER_ID}`)
      .forEach((element) => element.remove());
    const allText = compactText(nativeClone?.textContent ?? root.textContent);
    if (isExplicitlyFreeSteamText(allText)) return { value: 0, text: "Gratuito" };
    const fallbackValues = parseAllBRL(allText);
    if (fallbackValues.length) {
      const value = fallbackValues[fallbackValues.length - 1];
      return { value, text: formatBRL(value) };
    }
    return { value: null, text: "Não identificado" };
  }

  function getCurrentSteamPrice() {
    const purchaseBlocks = [...document.querySelectorAll(".game_area_purchase_game")];
    for (const block of purchaseBlocks) {
      if (block.closest(".game_area_dlc_section")) continue;
      const price = getSteamPriceFromNode(block);
      if (finiteSteamPriceOrNull(price.value) !== null) return price;
    }
    return getSteamPriceFromNode(document);
  }

  function getCurrentSteamPriceDetails() {
    const purchaseBlocks = [...document.querySelectorAll(".game_area_purchase_game")];
    for (const block of purchaseBlocks) {
      if (block.closest(".game_area_dlc_section")) continue;
      const price = getSteamPriceFromNode(block);
      if (finiteSteamPriceOrNull(price.value) === null) continue;
      const originalText = compactText(block.querySelector(".discount_original_price")?.textContent);
      const originalValue = parseBRL(originalText);
      return {
        ...price,
        initialValue: Number.isFinite(originalValue) ? originalValue : price.value,
        initialText: Number.isFinite(originalValue) ? formatBRL(originalValue) : price.text,
        discountPercent: getSteamDiscountFromNode(block)
      };
    }
    const price = getCurrentSteamPrice();
    return { ...price, initialValue: price.value, initialText: price.text, discountPercent: 0 };
  }

  function toCents(value) {
    const parsed = finiteSteamPriceOrNull(value);
    return parsed === null ? null : Math.round(parsed * 100);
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

  function formatBRLFromCents(value) {
    return value !== null && value !== "" && Number.isFinite(Number(value)) ? formatBRL(Number(value) / 100) : "—";
  }

  function confidenceLabelInWords(scoreFraction) {
    const pct = Math.round(Number(scoreFraction || 0) * 100);
    if (pct >= 95) return "extremamente confiável";
    if (pct >= 85) return "muito confiável";
    if (pct >= 70) return "razoavelmente confiável";
    return "pouco confiável";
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
      // Se tem só 1 ponto, mostra um gráfico simplificado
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

  function steamAnchors() {
    return [...document.querySelectorAll('a[href*="store.steampowered.com/app/"], a[href^="/app/"]')]
      .filter((anchor) => !anchor.closest(`#${PANEL_ID}, #${FILTER_PANEL_ID}, #${STEAM_MANAGER_ID}, .${BADGE_CLASS}`))
      .filter((anchor) => Boolean(getAppIdFromHref(anchor.href)));
  }

  function findCardRoot(anchor) {
    const selectors = [
      ".tab_row_item",
      ".tab_item",
      ".sale_capsule",
      ".search_result_row",
      ".home_area_spotlight",
      ".cluster_capsule",
      ".discovery_queue_static",
      ".wishlist_row",
      ".store_capsule",
      ".store_main_capsule",
      ".recommendation_carousel_item",
      "[data-ds-appid]"
    ];
    const known = anchor.closest(selectors.join(","));
    const appId = getAppIdFromHref(anchor.href);
    let fallback = known && !known.matches("body,html,header,footer,nav") ? known : anchor;
    let node = fallback;
    for (let depth = 0; node && depth < 5; depth += 1, node = node.parentElement) {
      if (node.matches?.("body,html,header,footer,nav")) break;
      const otherAppIds = new Set(
        [...node.querySelectorAll?.('a[href*="/app/"]') || []]
          .map((item) => getAppIdFromHref(item.href))
          .filter(Boolean)
      );
      if (otherAppIds.size > 1 || (otherAppIds.size === 1 && !otherAppIds.has(appId))) break;
      const hasImage = Boolean(node.querySelector?.("img"));
      const hasPrice = finiteSteamPriceOrNull(getSteamPriceFromNode(node).value) !== null;
      if (hasImage && hasPrice) return node;
    }
    return fallback;
  }

  function titleFromCard(root, anchor) {
    const titleSelectors = [
      ".tab_item_title",
      ".search_name .title",
      ".game_name",
      ".app_name",
      ".store_capsule_name",
      "[data-testid='store-card-title']"
    ];
    for (const selector of titleSelectors) {
      const title = compactText(root.querySelector?.(selector)?.textContent);
      if (title && title.length >= 2 && title.length <= 220) return title;
    }

    const images = [...root.querySelectorAll?.("img[alt]") || []];
    const imageTitle = images.map((image) => compactText(image.alt))
      .find((title) => title.length >= 2 && title.length <= 220 && !/steam|logo|avatar/i.test(title));
    if (imageTitle) return imageTitle;

    const aria = compactText(anchor.getAttribute("aria-label") || anchor.getAttribute("title"));
    if (aria && aria.length <= 220) return aria;

    // A página nova da Steam usa classes React geradas. Nesses cards, o nome
    // costuma ser o primeiro texto curto que não é preço, desconto ou avaliação.
    const textLeaves = [...root.querySelectorAll?.("div,span") || []]
      .filter((element) => !element.children.length)
      .map((element) => compactText(element.textContent))
      .filter((text) => text.length >= 2 && text.length <= 220)
      .filter((text) => !/^[-+]?\d+%$/.test(text))
      .filter((text) => !/R\$\s*[\d.]+,\d{2}/i.test(text))
      .filter((text) => !/^(grátis|gratuito|free|best-seller|em breve|lançado|disponível|análises?)\b/i.test(text));
    if (textLeaves.length) return textLeaves[0];

    try {
      const slug = new URL(anchor.href, location.href).pathname.split("/").filter(Boolean)[2] || "";
      return compactText(decodeURIComponent(slug).replace(/_/g, " "));
    } catch (_) {
      return "";
    }
  }

  function isUsableSteamImageSource(source) {
    const value = String(source || "").trim();
    if (!value) return false;
    if (/^(?:data:|blob:)/i.test(value)) return false;
    if (/logo|avatar|icon|trans\.gif|placeholder|transparent|spacer|pixel/i.test(value)) return false;
    return /(?:^|\.)steamstatic\.com\//i.test(value) || /(?:^|\.)steampowered\.com\//i.test(value);
  }

  function imageSourceFromElement(image) {
    if (!image) return null;
    const srcsetCandidates = String(image.srcset || "")
      .split(",")
      .map((part) => part.trim().split(/\s+/)[0])
      .filter(Boolean);
    const candidates = [
      image.dataset?.imageUrl,
      image.dataset?.delayedImage,
      image.dataset?.src,
      image.currentSrc,
      image.src,
      ...srcsetCandidates
    ].filter(Boolean);
    return candidates.find(isUsableSteamImageSource) || null;
  }

  function imageFromCard(root, title, appId = null) {
    const images = [...root.querySelectorAll?.("img") || []];
    const normalizedTitle = normalizeTitle(title);
    const appPath = appId ? `/apps/${appId}/` : "";
    const exact = images.find((image) => normalizeTitle(image.alt) === normalizedTitle && imageSourceFromElement(image));
    const sameApp = appPath
      ? images.find((image) => String(imageSourceFromElement(image) || "").includes(appPath))
      : null;
    const image = exact || sameApp || images.find((candidate) => imageSourceFromElement(candidate));
    return imageSourceFromElement(image);
  }

  function steamCoverCandidates(entry) {
    if (!entry) return [];
    const appId = String(entry.appId || "").trim();
    const liveCardImage = imageFromCard(entry.card, entry.title, appId);
    if (liveCardImage) entry.image = liveCardImage;
    const candidates = [
      liveCardImage,
      entry.image,
      appId ? `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/capsule_231x87.jpg` : "",
      appId ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_231x87.jpg` : "",
      appId ? `https://cdn.fastly.steamstatic.com/steam/apps/${appId}/capsule_231x87.jpg` : "",
      appId ? `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg` : ""
    ].filter(isUsableSteamImageSource);
    return [...new Set(candidates)];
  }

  function steamFallbackImage(entry) {
    return steamCoverCandidates(entry)[0] || "";
  }

  function makeEntry(anchor) {
    const appId = getAppIdFromHref(anchor.href);
    if (!appId) return null;
    const root = findCardRoot(anchor);
    const title = titleFromCard(root, anchor);
    const key = `steam_app_${appId}`;
    return {
      key,
      appId,
      anchor,
      card: root,
      title,
      steamPrice: getSteamPriceFromNode(root),
      steamDiscount: getSteamDiscountFromNode(root),
      image: imageFromCard(root, title, appId),
      steamUrl: canonicalSteamUrl(anchor.href, appId),
      badge: null,
      result: null,
      favorite: null
    };
  }

  function trackedGameFromEntry(entry, result = entry?.result) {
    if (!entry) return null;
    const enebaPrice = Number(result?.price);
    return {
      trackingId: entry.key || `steam_app_${entry.appId}`,
      productKey: entry.key || `steam_app_${entry.appId}`,
      appId: Number(entry.appId),
      title: entry.title,
      steamTitle: entry.title,
      steamUrl: entry.steamUrl,
      coverUrl: steamFallbackImage(entry),
      steamPriceCents: toCents(entry.steamPrice?.value),
      steamInitialPriceCents: toCents(entry.steamPrice?.initialValue),
      steamDiscountPercent: Number(entry.steamDiscount || 0),
      enebaTitle: result?.title || "",
      enebaUrl: result?.url || "",
      enebaPriceCents: Number.isFinite(enebaPrice) ? Math.round(enebaPrice * 100) : null,
      enebaEstimatedCents: Number.isFinite(enebaPrice) ? Math.round(enebaPrice * (1 + Number(settings.feePercent || 0) / 100) * 100) : null,
      matchScore: Number(result?.score || 0),
      matchStatus: result?.found ? (Number(result.score || 0) >= 0.90 ? "verified" : "safe") : "pending",
      matchReason: result?.found ? "Jogo, tipo de conteúdo e edição passaram pela verificação rigorosa." : "Aguardando oferta compatível.",
      matchCheckedAt: Number(result?.fetchedAt || 0),
      matchReviewRequired: false,
      productType: result?.sourceProductType || "game"
    };
  }

  function trackedGameFromAppInfo(info, result = null) {
    const enebaPrice = Number(result?.price);
    return {
      trackingId: `steam_app_${info.appId}`,
      productKey: `steam_app_${info.appId}`,
      appId: Number(info.appId),
      title: info.title,
      steamTitle: info.title,
      steamUrl: canonicalSteamUrl(location.href, info.appId),
      coverUrl: `https://cdn.akamai.steamstatic.com/steam/apps/${info.appId}/header.jpg`,
      steamPriceCents: toCents(info.steamPrice?.value),
      steamInitialPriceCents: toCents(info.steamPrice?.initialValue),
      steamDiscountPercent: Number(info.steamPrice?.discountPercent || 0),
      enebaTitle: result?.title || "",
      enebaUrl: result?.url || "",
      enebaPriceCents: Number.isFinite(enebaPrice) ? Math.round(enebaPrice * 100) : null,
      enebaEstimatedCents: Number.isFinite(enebaPrice) ? Math.round(enebaPrice * (1 + Number(settings.feePercent || 0) / 100) * 100) : null,
      matchScore: Number(result?.score || 0),
      matchStatus: result?.found ? (Number(result.score || 0) >= 0.90 ? "verified" : "safe") : "pending",
      matchReason: result?.found ? "Jogo, tipo de conteúdo e edição passaram pela verificação rigorosa." : "Aguardando oferta compatível.",
      matchCheckedAt: Number(result?.fetchedAt || 0),
      matchReviewRequired: false,
      productType: result?.sourceProductType || "game"
    };
  }

  async function toggleTrackedEntry(entry, button = null) {
    if (!globalThis.SXETrackedUI || !entry) return;
    if (button) {
      button.disabled = true;
      button.textContent = "…";
    }
    try {
      await globalThis.SXETrackedUI.toggleGame(trackedGameFromEntry(entry));
    } finally {
      updateTrackedButtons();
    }
  }

  function updateTrackedButtons() {
    const trackedUI = globalThis.SXETrackedUI;
    if (!trackedUI) return;
    const trackedGames = trackedUI.getGames?.() || [];
    for (const button of document.querySelectorAll("[data-sxe-track-app]")) {
      const appId = Number(button.dataset.sxeTrackApp);
      const tracked = trackedUI.isTracked({ appId, trackingId: `steam_app_${appId}` });
      button.disabled = false;
      button.classList.toggle("active", tracked);
      const fullLabel = button.dataset.sxeTrackLabel === "full";
      button.textContent = fullLabel
        ? (tracked ? "★ Acompanhando" : "☆ Acompanhar")
        : (tracked ? "★" : "☆");
      button.title = tracked ? "Remover dos acompanhados" : "Acompanhar nas duas lojas";

      const badge = button.closest(`.${BADGE_CLASS}`);
      const opportunityEl = badge?.querySelector('[data-role="opportunity"]');
      if (opportunityEl) {
        const opportunity = tracked ? trackedGames.find((game) => Number(game.appId) === appId)?.opportunity : null;
        if (opportunity?.recommendationLabel) {
          opportunityEl.hidden = false;
          opportunityEl.textContent = opportunity.recommendationLabel;
          opportunityEl.dataset.recommendation = opportunity.recommendation || "watch";
        } else {
          opportunityEl.hidden = true;
          opportunityEl.textContent = "";
        }
        // v2.22.0 — feedback tátil: vibra uma vez por jogo quando a meta é
        // atingida enquanto você navega. Na maioria dos desktops isso é um
        // no-op silencioso (não existe hardware de vibração), mas em telas
        // sensíveis a toque ou touchpads com retorno háptico funciona de
        // verdade — e nunca falha, então é seguro chamar sempre.
        if (settings.hapticFeedback && opportunity?.targetReached && !hapticNotified.has(appId)) {
          hapticNotified.add(appId);
          try { navigator.vibrate?.(200); } catch (_) {}
        }
      }
    }
  }

  const pinnedEntries = new Map();

  function ensurePinTray() {
    let tray = document.getElementById("sxe-pin-tray");
    if (!tray) {
      tray = document.createElement("div");
      tray.id = "sxe-pin-tray";
      tray.className = "sxe-pin-tray";
      tray.hidden = true;
      document.body.appendChild(tray);
    }
    return tray;
  }

  function togglePinnedEntry(entry, button) {
    const key = entry.appId;
    if (pinnedEntries.has(key)) {
      pinnedEntries.delete(key);
      button.classList.remove("active");
    } else {
      if (pinnedEntries.size >= 4) pinnedEntries.delete(pinnedEntries.keys().next().value);
      pinnedEntries.set(key, entry);
      button.classList.add("active");
    }
    renderPinTray();
  }

  function renderPinTray() {
    const tray = ensurePinTray();
    if (!pinnedEntries.size) {
      tray.hidden = true;
      tray.innerHTML = "";
      return;
    }
    tray.hidden = false;
    tray.innerHTML = `<div class="sxe-pin-tray-head">Comparação fixada</div>${[...pinnedEntries.values()].map((entry) => {
      const result = entry.result;
      const priceText = result?.found ? (result.priceText || formatBRLFromCents(result.priceCents)) : "consultando…";
      return `
        <div class="sxe-pin-tray-item">
          <span title="${escapeAttribute(entry.title || "")}">${escapeHtml(String(entry.title || "Jogo").slice(0, 26))}</span>
          <strong>${escapeHtml(priceText)}</strong>
          <button type="button" data-unpin-app="${escapeAttribute(entry.appId)}" title="Desafixar">×</button>
        </div>`;
    }).join("")}`;
    tray.querySelectorAll("[data-unpin-app]").forEach((btn) => btn.addEventListener("click", () => {
      const appId = Number(btn.dataset.unpinApp);
      pinnedEntries.delete(appId);
      document.querySelector(`[data-sxe-pin-app="${appId}"]`)?.classList.remove("active");
      renderPinTray();
    }));
  }

  function manualEnebaUrl(title) {
    return `https://www.eneba.com/br/store/all?currency=BRL&drms[]=steam&page=1&text=${encodeURIComponent(title)}`;
  }

  async function loadEntryFavorite(entry) {
    const key = favoriteStorageKeyFromResult(entry.result);
    if (!key) {
      entry.favorite = null;
      return;
    }
    try {
      const stored = await chrome.storage.local.get(key);
      entry.favorite = stored[key] || null;
    } catch (_) {
      entry.favorite = null;
    }
  }

  function savePanelPrefs() {
    chrome.storage.local.get(PANEL_PREFS_KEY).then((stored) => {
      const current = stored[PANEL_PREFS_KEY] && typeof stored[PANEL_PREFS_KEY] === "object"
        ? stored[PANEL_PREFS_KEY]
        : {};
      return chrome.storage.local.set({
        [PANEL_PREFS_KEY]: { ...current, safeOnlyFilter, steamRankingSort }
      });
    }).catch(() => {});
  }

  function filterActiveLabel() {
    const labels = {
      all: "Mostrando todos os jogos",
      review: "Somente jogos que precisam de revisão",
      favorites: "Somente acompanhados",
      eneba: "Menor preço na Eneba",
      steam: "Menor preço na Steam"
    };
    const extras = [safeOnlyFilter ? "somente seguras" : "", settings.scepticMode ? "modo cético" : ""].filter(Boolean);
    return `${labels[filterMode] || labels.all}${extras.length ? ` • ${extras.join(" • ")}` : ""}`;
  }


  function metricPassesFilters(metric) {
    const entry = metric.entry;
    const comparable = metric.info.winner === "eneba" ? metric.info.enebaPrice : metric.info.steamPrice;
    const passesPrice = (!Number(settings.minPrice || 0) || (Number.isFinite(comparable) && comparable >= Number(settings.minPrice)))
      && (!Number(settings.maxPrice || 0) || (Number.isFinite(comparable) && comparable <= Number(settings.maxPrice)));
    const passesDiscount = Number(entry.steamDiscount || 0) >= Number(settings.minSteamDiscount || 0);
    const passesSavings = !Number(settings.minSavings || 0)
      || !metric.result
      || !metric.result.found
      || (metric.info.available && Number(metric.info.difference || 0) >= Number(settings.minSavings));
    const passesSearch = !filterSearch || normalizeTitle(`${entry.title} ${metric.result?.title || ""}`).includes(filterSearch);
    const passesRisk = settings.scepticMode
      ? metric.risk.points === 0 && !metric.result?.requiresReview
      : (!settings.hideRisky && !safeOnlyFilter) || !metric.risk.risky;
    const passesAvailability = !settings.hideUnavailable || !["unavailable", "pending"].includes(metric.category);
    const modeVisible = filterMode === "all"
      || metric.quality === filterMode
      || metric.category === filterMode
      || (filterMode === "favorites" && metric.favorite);
    return modeVisible && passesPrice && passesDiscount && passesSavings && passesSearch && passesRisk && passesAvailability;
  }

  function steamRankingSortValue(metric, mode = steamRankingSort) {
    if (mode === "saving") return Number(metric.info?.difference || 0);
    if (mode === "steamDiscount") return Number(metric.entry?.steamDiscount || 0);
    // v2.22.0 — o modo "score" foi removido; economia % é o padrão e o
    // fallback para preferências antigas salvas no storage.
    return Number(metric.info?.percentage || 0);
  }

  function sortedSteamRanking(metrics) {
    return metrics
      .filter((metric) => metric.result?.found)
      .sort((a, b) => {
        const primary = steamRankingSortValue(b) - steamRankingSortValue(a);
        if (primary) return primary;
        return Number(b.score || 0) - Number(a.score || 0)
          || Number(b.info?.percentage || 0) - Number(a.info?.percentage || 0)
          || Number(b.info?.difference || 0) - Number(a.info?.difference || 0);
      });
  }

  function rankingScoreBand(score) {
    if (score >= 85) return "excellent";
    if (score >= 70) return "good";
    if (score >= 50) return "regular";
    return "review";
  }

  function rankingWinner(metric) {
    if (metric.info.winner === "eneba") return { label: "Eneba", url: metric.result?.url || manualEnebaUrl(metric.entry.title) };
    if (metric.info.winner === "steam") return { label: "Steam", url: metric.entry.steamUrl };
    return { label: "Empate", url: metric.result?.url || metric.entry.steamUrl };
  }

  function collectSteamMetrics() {
    const metrics = [];
    const seenCards = new Set();
    for (const entry of entriesByKey.values()) {
      if (!entry.card?.isConnected || seenCards.has(entry.card)) continue;
      seenCards.add(entry.card);
      metrics.push(metricForEntry(entry));
    }
    return metrics;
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

  function reviewForMetric(metric) {
    return steamReviewSummaries.get(String(metric.entry.appId));
  }

  function steamManagerSortValue(metric, mode = steamManagerSort) {
    const review = reviewForMetric(metric);
    if (mode === "approval") return review?.positivePercent == null ? -1 : Number(review.positivePercent);
    if (mode === "reviews") return Number(review?.totalReviews || 0);
    return steamRankingSortValue(metric, mode);
  }

  function sortedSteamManagerMetrics() {
    return collectSteamMetrics()
      .filter((metric) => metric.result?.found)
      .filter((metric) => !steamManagerSearch || normalizeTitle(`${metric.entry.title} ${metric.result?.title || ""}`).includes(steamManagerSearch))
      .sort((a, b) => {
        const primary = steamManagerSortValue(b) - steamManagerSortValue(a);
        if (primary) return primary;
        return Number(b.score || 0) - Number(a.score || 0)
          || Number(reviewForMetric(b)?.totalReviews || 0) - Number(reviewForMetric(a)?.totalReviews || 0);
      });
  }

  function managerReviewMarkup(metric) {
    const review = reviewForMetric(metric);
    if (!review) {
      return `<div class="sxe-steam-manager-review loading"><strong>Carregando avaliações…</strong><span>A Steam está enviando a nota e a contagem.</span></div>`;
    }
    if (!review.available || review.positivePercent == null) {
      return `<div class="sxe-steam-manager-review unavailable"><strong>Sem nota disponível</strong><span>${escapeHtml(review.error || "Este jogo ainda não tem avaliações públicas.")}</span></div>`;
    }
    const approval = Number(review.positivePercent);
    const band = approval >= 85 ? "excellent" : approval >= 70 ? "good" : approval >= 50 ? "mixed" : "bad";
    return `<div class="sxe-steam-manager-review ${band}">
      <strong>${approval}% positivas</strong>
      <span>${escapeHtml(formatCompactCount(review.totalReviews))} avaliações • ${escapeHtml(translateReviewDescription(review.description))}</span>
    </div>`;
  }

  function bindManagerCoverFallbacks(root) {
    for (const image of root.querySelectorAll("[data-manager-cover]")) {
      image.addEventListener("error", () => {
        let fallbacks = [];
        try {
          fallbacks = JSON.parse(decodeURIComponent(image.dataset.coverFallbacks || "%5B%5D"));
        } catch (_) {
          fallbacks = [];
        }
        const next = fallbacks.shift();
        image.dataset.coverFallbacks = encodeURIComponent(JSON.stringify(fallbacks));
        if (next) image.src = next;
        else image.remove();
      });
    }
  }

  function renderSteamManagerContent(overlay) {
    const target = overlay?.querySelector("[data-manager-content]");
    if (!target) return;
    const ranked = sortedSteamManagerMetrics();
    const allFound = collectSteamMetrics().filter((metric) => metric.result?.found);
    const reviews = allFound.map(reviewForMetric).filter((review) => review?.available && review.positivePercent != null);
    const averageScore = allFound.length
      ? Math.round(allFound.reduce((sum, metric) => sum + Number(metric.score || 0), 0) / allFound.length)
      : 0;
    const averageApproval = reviews.length
      ? Math.round(reviews.reduce((sum, review) => sum + Number(review.positivePercent), 0) / reviews.length)
      : null;
    const totalReviews = reviews.reduce((sum, review) => sum + Number(review.totalReviews || 0), 0);

    for (const button of overlay.querySelectorAll("[data-manager-sort]")) {
      button.classList.toggle("active", button.dataset.managerSort === steamManagerSort);
    }

    target.innerHTML = `
      <div class="sxe-steam-manager-summary">
        <span><b>${allFound.length}</b> jogos comparados</span>
        <span><b>${averageScore}/100</b> nota média da oferta</span>
        <span><b>${averageApproval == null ? "—" : `${averageApproval}%`}</b> aprovação média Steam</span>
        <span><b>${escapeHtml(formatCompactCount(totalReviews))}</b> avaliações somadas</span>
      </div>
      ${ranked.length ? `<div class="sxe-steam-manager-list">
        ${ranked.map((metric, index) => {
          const entry = metric.entry;
          const winner = rankingWinner(metric);
          const candidates = steamCoverCandidates(entry);
          const image = candidates[0] || steamFallbackImage(entry);
          const fallbacks = encodeURIComponent(JSON.stringify(candidates.slice(1)));
          const steamDiscount = Number(entry.steamDiscount || 0);
          const imageMarkup = image
            ? `<img src="${escapeAttribute(image)}" alt="Capa de ${escapeAttribute(entry.title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-manager-cover data-cover-fallbacks="${escapeAttribute(fallbacks)}">`
            : `<span>🎮</span>`;
          return `<article class="sxe-steam-manager-card">
            <div class="sxe-steam-manager-rank">${index + 1}</div>
            <div class="sxe-steam-manager-cover">${imageMarkup}</div>
            <div class="sxe-steam-manager-main">
              <div class="sxe-steam-manager-title">
                <strong title="${escapeAttribute(entry.title)}">${escapeHtml(entry.title)}</strong>
                <em class="${rankingScoreBand(metric.score)}">${metric.score}/100 <small>oferta</small></em>
              </div>
              ${managerReviewMarkup(metric)}
              <div class="sxe-steam-manager-prices">
                <span>Steam <b>${Number.isFinite(metric.info.steamPrice) ? escapeHtml(formatBRL(metric.info.steamPrice)) : "—"}</b>${steamDiscount ? `<i>-${steamDiscount}%</i>` : ""}</span>
                <span>Eneba <b>${Number.isFinite(metric.info.enebaPrice) ? escapeHtml(formatBRL(metric.info.enebaPrice)) : "—"}</b></span>
                <span class="winner">${escapeHtml(winner.label)} vence <b>${escapeHtml(formatBRL(metric.info.difference))}</b> (${Number(metric.info.percentage || 0).toFixed(0)}%)</span>
              </div>
              <div class="sxe-steam-manager-actions">
                <button type="button" data-manager-locate="${escapeAttribute(entry.key)}">Localizar</button>
                <button type="button" data-manager-steam="${escapeAttribute(entry.key)}">Abrir Steam</button>
                <button type="button" data-manager-track="${escapeAttribute(entry.key)}" data-sxe-track-app="${escapeAttribute(entry.appId)}">☆ Acompanhar</button>
                <button type="button" class="primary" data-manager-best="${escapeAttribute(entry.key)}">Abrir melhor preço</button>
              </div>
            </div>
          </article>`;
        }).join("")}
      </div>` : `<div class="sxe-steam-manager-empty">Nenhum jogo corresponde à busca atual.</div>`}`;

    bindManagerCoverFallbacks(target);
    for (const button of target.querySelectorAll("[data-manager-locate]")) {
      button.addEventListener("click", () => {
        const entry = entriesByKey.get(button.dataset.managerLocate);
        if (!entry?.card) return;
        entry.card.scrollIntoView({ behavior: "smooth", block: "center" });
        entry.card.classList.add("sxe-steam-card-highlight");
        setTimeout(() => entry.card?.classList.remove("sxe-steam-card-highlight"), 1800);
      });
    }
    for (const button of target.querySelectorAll("[data-manager-steam]")) {
      button.addEventListener("click", () => {
        const entry = entriesByKey.get(button.dataset.managerSteam);
        if (entry?.steamUrl) window.open(entry.steamUrl, "_blank", "noopener,noreferrer");
      });
    }
    for (const button of target.querySelectorAll("[data-manager-best]")) {
      button.addEventListener("click", () => {
        const entry = entriesByKey.get(button.dataset.managerBest);
        if (!entry) return;
        const winner = rankingWinner(metricForEntry(entry));
        if (winner.url) window.open(winner.url, "_blank", "noopener,noreferrer");
      });
    }
    for (const button of target.querySelectorAll("[data-manager-track]")) {
      button.addEventListener("click", () => {
        const entry = entriesByKey.get(button.dataset.managerTrack);
        toggleTrackedEntry(entry, button);
      });
    }
    updateTrackedButtons();
  }

  async function loadSteamManagerReviews(overlay) {
    if (steamReviewsLoading) return;
    const appIds = collectSteamMetrics()
      .filter((metric) => metric.result?.found)
      .map((metric) => String(metric.entry.appId))
      .filter((appId) => appId && !steamReviewSummaries.has(appId));
    if (!appIds.length) return;
    steamReviewsLoading = true;
    renderSteamManagerContent(overlay);
    try {
      const response = await chrome.runtime.sendMessage({
        type: "GET_STEAM_REVIEW_SUMMARIES",
        appIds
      });
      if (response?.ok) {
        for (const review of response.reviews || []) {
          if (review?.appId) steamReviewSummaries.set(String(review.appId), review);
        }
      } else {
        for (const appId of appIds) {
          steamReviewSummaries.set(appId, { appId, available: false, error: response?.error || "Avaliações indisponíveis." });
        }
      }
    } catch (error) {
      for (const appId of appIds) {
        steamReviewSummaries.set(appId, { appId, available: false, error: error?.message || "Avaliações indisponíveis." });
      }
    } finally {
      steamReviewsLoading = false;
      if (overlay?.isConnected) renderSteamManagerContent(overlay);
    }
  }

  function closeSteamManager() {
    const overlay = document.getElementById(STEAM_MANAGER_ID);
    if (!overlay) return;
    if (overlay._sxeKeyHandler) document.removeEventListener("keydown", overlay._sxeKeyHandler);
    overlay.remove();
  }

  function openSteamManager() {
    closeSteamManager();
    // O gerenciador representa a página inteira. Ao abri-lo, completa também
    // as consultas dos cards distantes que ainda não chegaram à área visível.
    queueEntriesForLookup(true);
    steamManagerSearch = "";
    const overlay = document.createElement("div");
    overlay.id = STEAM_MANAGER_ID;
    overlay.className = "sxe-steam-manager-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Gerenciador de oportunidades Steam");
    overlay.innerHTML = `
      <section class="sxe-steam-manager-dialog">
        <header>
          <div><strong>Gerenciador de oportunidades Steam</strong><span>Capas, preços, avaliações e notas em uma visão legível</span></div>
          <button type="button" data-manager-close aria-label="Fechar">×</button>
        </header>
        <div class="sxe-steam-manager-toolbar">
          <label><span>⌕</span><input type="search" data-manager-search placeholder="Buscar jogo no gerenciador…"></label>
          <div class="sxe-steam-manager-sorts" aria-label="Ordenar jogos">
            <button type="button" data-manager-sort="score">Nota da oferta</button>
            <button type="button" data-manager-sort="approval">Avaliação Steam</button>
            <button type="button" data-manager-sort="reviews">Mais avaliados</button>
            <button type="button" data-manager-sort="percentage">Economia %</button>
            <button type="button" data-manager-sort="saving">Economia R$</button>
            <button type="button" data-manager-sort="steamDiscount">Desconto na Steam</button>
          </div>
        </div>
        <div class="sxe-steam-manager-content" data-manager-content></div>
      </section>`;
    document.body.appendChild(overlay);
    overlay.querySelector("[data-manager-close]").addEventListener("click", closeSteamManager);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) closeSteamManager();
    });
    overlay._sxeKeyHandler = (event) => {
      if (event.key === "Escape") closeSteamManager();
    };
    document.addEventListener("keydown", overlay._sxeKeyHandler);
    overlay.querySelector("[data-manager-search]").addEventListener("input", (event) => {
      steamManagerSearch = normalizeTitle(event.target.value);
      renderSteamManagerContent(overlay);
    });
    for (const button of overlay.querySelectorAll("[data-manager-sort]")) {
      button.addEventListener("click", () => {
        steamManagerSort = STEAM_MANAGER_SORTS.has(button.dataset.managerSort) ? button.dataset.managerSort : "score";
        renderSteamManagerContent(overlay);
      });
    }
    renderSteamManagerContent(overlay);
    loadSteamManagerReviews(overlay);
  }

  function renderSteamDealRanking(panel, visibleMetrics, allMetrics) {
    const target = panel.querySelector("[data-steam-ranking]");
    if (!target) return;

    const previousList = target.querySelector(".sxe-steam-deal-list");
    const previousScrollTop = previousList?.scrollTop || 0;
    const ranked = sortedSteamRanking(visibleMetrics);
    const pending = visibleMetrics.filter((metric) => !metric.result).length;
    const foundInPage = allMetrics.filter((metric) => metric.result?.found).length;

    panel.querySelector("[data-ranking-count]").textContent = String(ranked.length);
    panel.querySelector("[data-ranking-best]").textContent = ranked.length ? String(ranked[0].score) : "0";
    for (const button of panel.querySelectorAll("[data-rank-sort]")) {
      button.classList.toggle("active", button.dataset.rankSort === steamRankingSort);
    }

    if (!ranked.length) {
      const message = pending
        ? `${pending} jogo${pending === 1 ? "" : "s"} ainda ${pending === 1 ? "está" : "estão"} sendo consultado${pending === 1 ? "" : "s"}.`
        : foundInPage
          ? "Nenhum jogo consultado atende aos filtros atuais."
          : "Pesquise os jogos da página para montar o ranking com capas.";
      target.innerHTML = `<div class="sxe-steam-ranking-empty"><b>🎮</b><span>${escapeHtml(message)}</span></div>`;
      return;
    }

    const totalSaving = ranked.reduce((sum, metric) => sum + (Number(metric.info?.difference) || 0), 0);
    target.innerHTML = `
      <div class="sxe-steam-ranking-overview">
        <span><b>${ranked.length}</b> ofertas</span>
        <span><b>${ranked[0].score}/100</b> melhor nota</span>
        <span><b>${escapeHtml(formatBRL(totalSaving))}</b> diferença total</span>
      </div>
      <div class="sxe-steam-deal-list" tabindex="0" aria-label="Jogos ordenados pela melhor pontuação de desconto">
        ${ranked.map((metric, index) => {
          const entry = metric.entry;
          const winner = rankingWinner(metric);
          const coverCandidates = steamCoverCandidates(entry);
          const image = coverCandidates[0] || steamFallbackImage(entry);
          const coverFallbacks = encodeURIComponent(JSON.stringify(coverCandidates.slice(1)));
          const scoreBand = rankingScoreBand(metric.score);
          const savingPercentage = Number(metric.info?.percentage || 0);
          const savingWidth = Math.max(3, Math.min(100, savingPercentage));
          const steamDiscount = Number(entry.steamDiscount || 0);
          const imageMarkup = image
            ? `<img src="${escapeAttribute(image)}" alt="Capa oficial da Steam de ${escapeAttribute(entry.title)}" loading="eager" decoding="async" referrerpolicy="no-referrer" data-steam-cover data-cover-fallbacks="${escapeAttribute(coverFallbacks)}">`
            : "";
          return `<article class="sxe-steam-deal-item" data-rank-key="${escapeAttribute(entry.key)}">
            <span class="sxe-steam-deal-position">${index + 1}</span>
            <button type="button" class="sxe-steam-deal-main" data-rank-locate="${escapeAttribute(entry.key)}" title="Localizar ${escapeAttribute(entry.title)} na página">
              <span class="sxe-steam-deal-cover"><span>🎮</span>${imageMarkup}</span>
              <span class="sxe-steam-deal-info">
                <span class="sxe-steam-deal-name"><strong>${escapeHtml(entry.title)}</strong><em class="${scoreBand}">${metric.score}/100</em></span>
                <span class="sxe-steam-deal-prices">
                  <small>Steam <b>${Number.isFinite(metric.info.steamPrice) ? escapeHtml(formatBRL(metric.info.steamPrice)) : "—"}</b>${steamDiscount ? ` <i>-${steamDiscount}%</i>` : ""}</small>
                  <small>Eneba <b>${Number.isFinite(metric.info.enebaPrice) ? escapeHtml(formatBRL(metric.info.enebaPrice)) : "—"}</b></small>
                </span>
                <span class="sxe-steam-deal-saving"><b>${escapeHtml(winner.label)} vence</b><small>${escapeHtml(formatBRL(metric.info.difference))} • ${savingPercentage.toFixed(0)}%</small></span>
                <span class="sxe-steam-deal-progress"><i data-saving-width="${savingWidth}"></i></span>
              </span>
            </button>
            <button type="button" class="sxe-steam-deal-track" data-rank-track="${escapeAttribute(entry.key)}" data-sxe-track-app="${escapeAttribute(entry.appId)}" title="Acompanhar nas duas lojas">☆</button>
            <button type="button" class="sxe-steam-deal-open" data-rank-open="${escapeAttribute(entry.key)}" title="Abrir ${escapeAttribute(winner.label)}">↗</button>
          </article>`;
        }).join("")}
      </div>
      <div class="sxe-steam-ranking-footer">
        <span>↕ ${ranked.length} jogo${ranked.length === 1 ? "" : "s"} • maior pontuação primeiro</span>
        <button type="button" data-open-steam-manager>Ver mais</button>
      </div>`;

    const list = target.querySelector(".sxe-steam-deal-list");
    if (list) {
      list.scrollTop = Math.min(previousScrollTop, Math.max(0, list.scrollHeight - list.clientHeight));
      list.addEventListener("wheel", (event) => {
        if (list.scrollHeight <= list.clientHeight) return;
        event.stopPropagation();
      }, { passive: true });
    }

    for (const bar of target.querySelectorAll("[data-saving-width]")) {
      bar.style.width = `${Number(bar.dataset.savingWidth || 0)}%`;
    }
    for (const image of target.querySelectorAll("[data-steam-cover]")) {
      image.addEventListener("error", () => {
        let fallbacks = [];
        try {
          fallbacks = JSON.parse(decodeURIComponent(image.dataset.coverFallbacks || "%5B%5D"));
        } catch (_) {
          fallbacks = [];
        }
        const next = fallbacks.shift();
        image.dataset.coverFallbacks = encodeURIComponent(JSON.stringify(fallbacks));
        if (next) image.src = next;
        else image.remove();
      });
    }
    for (const button of target.querySelectorAll("[data-rank-locate]")) {
      button.addEventListener("click", () => {
        const entry = entriesByKey.get(button.dataset.rankLocate);
        if (!entry?.card) return;
        entry.card.scrollIntoView({ behavior: "smooth", block: "center" });
        entry.card.classList.add("sxe-steam-card-highlight");
        setTimeout(() => entry.card?.classList.remove("sxe-steam-card-highlight"), 1800);
      });
    }
    for (const button of target.querySelectorAll("[data-rank-open]")) {
      button.addEventListener("click", () => {
        const entry = entriesByKey.get(button.dataset.rankOpen);
        if (!entry) return;
        const metric = metricForEntry(entry);
        const winner = rankingWinner(metric);
        if (winner.url) window.open(winner.url, "_blank", "noopener,noreferrer");
      });
    }
    for (const button of target.querySelectorAll("[data-rank-track]")) {
      button.addEventListener("click", () => {
        const entry = entriesByKey.get(button.dataset.rankTrack);
        toggleTrackedEntry(entry, button);
      });
    }
    updateTrackedButtons();
    target.querySelector("[data-open-steam-manager]")?.addEventListener("click", openSteamManager);
  }

  // v2.21.0 — mesmo agrupamento aplicado no lado da Eneba: várias resoluções
  // de preço quase simultâneas passam a disparar uma única passagem completa
  // pelos cards, em vez de uma por resultado.
  let applySteamFiltersTimer = null;
  function applySteamFilters() {
    clearTimeout(applySteamFiltersTimer);
    applySteamFiltersTimer = setTimeout(applySteamFiltersNow, 120);
  }

  // v2.21.0 — mesmo anúncio com throttle do lado da Eneba (evita spam de
  // leitor de tela durante carregamento pesado).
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

  function applySteamFiltersNow() {
    const panel = document.getElementById(FILTER_PANEL_ID);
    if (!panel) return;
    const counts = { all: 0, pending: 0, excellent: 0, good: 0, regular: 0, review: 0, favorites: 0, eneba: 0, steam: 0, safe: 0 };
    const metrics = [];
    const visibleMetrics = [];
    const seenCards = new Set();

    for (const entry of entriesByKey.values()) {
      if (!entry.card?.isConnected || seenCards.has(entry.card)) continue;
      seenCards.add(entry.card);
      const metric = metricForEntry(entry);
      metrics.push(metric);
      counts.all += 1;
      counts[metric.quality] += 1;
      if (metric.category === "eneba") counts.eneba += 1;
      if (metric.category === "steam") counts.steam += 1;
      if (metric.favorite) counts.favorites += 1;
      if (metric.result?.found && !metric.risk.risky) counts.safe += 1;

      const visible = metricPassesFilters(metric);
      entry.card.classList.toggle("sxe-steam-filter-hidden", !visible);
      if (visible) visibleMetrics.push(metric);
    }

    for (const [name, value] of Object.entries(counts)) {
      for (const target of panel.querySelectorAll(`[data-count="${name}"]`)) target.textContent = String(value);
    }
    const found = metrics.filter((metric) => metric.result?.found).length;
    const pending = metrics.filter((metric) => !metric.result).length;
    const average = found ? Math.round(metrics.filter((metric) => metric.result?.found).reduce((sum, metric) => sum + metric.score, 0) / found) : 0;
    panel.querySelector('[data-stat="detected"]').textContent = String(metrics.length);
    if (metrics.length > 0) steamEverDetectedEntries = true;
    const detectionWarning = panel.querySelector("[data-detection-warning]");
    if (detectionWarning) {
      const likelyBroken = steamEverDetectedEntries && metrics.length === 0 && (Date.now() - steamLastEntriesSeenAt) > 8000;
      detectionWarning.hidden = !likelyBroken;
    }
    if (metrics.length > 0) steamLastEntriesSeenAt = Date.now();
    panel.querySelector('[data-stat="compared"]').textContent = String(found);
    panel.querySelector('[data-stat="pending"]').textContent = String(pending);
    // v2.22.0 — a estatística de "nota média" saiu do painel junto com os
    // filtros por nota. O querySelector aqui não é mais opcional por acaso:
    // sem o `?.`, o painel inteiro quebrava com "Cannot set properties of null".
    panel.querySelector("[data-average-score]")?.replaceChildren();
    let statusText = `${metrics.length} jogos detectados, ${found} comparados.`;
    if (settings.fullNarrationMode) {
      const best = visibleMetrics
        .filter((metric) => metric.category === "eneba" || metric.category === "steam")
        .sort((a, b) => b.score - a.score)[0];
      if (best?.result?.found) {
        statusText += ` Melhor oferta agora: ${best.entry.title} por ${best.result.priceText || formatBRLFromCents(best.result.priceCents)} na ${best.category === "eneba" ? "Eneba" : "Steam"}.`;
      }
    }
    announceStatus(panel, statusText);
    panel.querySelector("[data-active-filter]").textContent = filterActiveLabel();
    for (const button of panel.querySelectorAll("[data-filter]")) {
      button.classList.toggle("active", button.dataset.filter === filterMode);
    }
    renderSteamDealRanking(panel, visibleMetrics, metrics);
    applyTopHighlights(metrics);
    if (isWishlistPage()) renderWishlistPanel(metrics);
    const manager = document.getElementById(STEAM_MANAGER_ID);
    if (manager) {
      renderSteamManagerContent(manager);
      loadSteamManagerReviews(manager);
    }
  }

  // v2.22.0 — "Wishlist priorizada por orçamento" + "Faxina de wishlist".
  // A varredura de cards (scanSteamCards) já é genérica por âncora de app, então
  // funciona na página de wishlist sem nenhum código novo de detecção — só
  // precisávamos de um resumo agregado, reaproveitando as métricas que
  // applySteamFiltersNow já calcula pra cada jogo visível.
  function isWishlistPage() {
    return /\/wishlist\//.test(location.pathname);
  }

  function ensureWishlistPanel() {
    let panel = document.getElementById("sxe-wishlist-panel");
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "sxe-wishlist-panel";
      panel.className = "sxe-wishlist-panel";
      document.body.appendChild(panel);
    }
    return panel;
  }

  function renderWishlistPanel(metrics) {
    const panel = ensureWishlistPanel();
    if (panel.dataset.dismissed === "1") return;
    const comparable = metrics.filter((metric) => metric.result?.found && metric.info.available);
    if (!comparable.length) {
      panel.innerHTML = `
        <button type="button" class="sxe-wishlist-close" data-wishlist-close title="Fechar">×</button>
        <div class="sxe-wishlist-empty">Comparando os jogos da wishlist…</div>`;
      bindWishlistClose(panel);
      return;
    }

    // Faxina: nenhum sinal real de promoção (sem desconto Steam e diferença
    // pequena entre lojas) — candidato a remover ou continuar esperando.
    const staleItems = comparable.filter((metric) =>
      Number(metric.entry.steamDiscount || 0) === 0 && Number(metric.info.percentage || 0) < 5);

    // Priorizada por orçamento: ordena por % de economia e soma até estourar
    // o orçamento mensal já configurado em Ajustes (Compras).
    const budgetCents = Number(settings.monthlyBudgetCents || 0);
    const sorted = [...comparable].sort((a, b) => Number(b.info.percentage || 0) - Number(a.info.percentage || 0));
    let runningCents = 0;
    const prioritized = [];
    for (const metric of sorted) {
      const bestPrice = metric.info.winner === "eneba" ? metric.info.enebaPrice : metric.info.steamPrice;
      if (!Number.isFinite(bestPrice)) continue;
      const bestCents = Math.round(bestPrice * 100);
      if (budgetCents > 0 && runningCents + bestCents > budgetCents && prioritized.length > 0) continue;
      runningCents += bestCents;
      prioritized.push({ metric, bestCents });
      if (prioritized.length >= 5) break;
    }

    const budgetText = budgetCents > 0
      ? `Prioridade dentro de ${formatBRLFromCents(budgetCents)}: ${formatBRLFromCents(runningCents)} já somados.`
      : "Configure um orçamento mensal em Ajustes pra priorizar por valor.";

    panel.innerHTML = `
      <button type="button" class="sxe-wishlist-close" data-wishlist-close title="Fechar">×</button>
      <div class="sxe-wishlist-head">
        <strong>Wishlist priorizada</strong>
        <span>${comparable.length} jogo${comparable.length === 1 ? "" : "s"} comparado${comparable.length === 1 ? "" : "s"}</span>
      </div>
      <p class="sxe-wishlist-budget">${escapeHtml(budgetText)}</p>
      <ol class="sxe-wishlist-list">
        ${prioritized.map(({ metric, bestCents }) => `<li><span title="${escapeAttribute(metric.entry.title)}">${escapeHtml(metric.entry.title)}</span><b>${escapeHtml(formatBRLFromCents(bestCents))}</b></li>`).join("")}
      </ol>
      ${staleItems.length ? `
      <div class="sxe-wishlist-stale">
        <strong>Faxina de wishlist</strong>
        <span>${staleItems.length} jogo${staleItems.length === 1 ? "" : "s"} sem sinal de promoção — considere remover ou continuar esperando.</span>
      </div>` : ""}`;
    bindWishlistClose(panel);
  }

  function bindWishlistClose(panel) {
    panel.querySelector("[data-wishlist-close]")?.addEventListener("click", () => {
      panel.dataset.dismissed = "1";
      panel.hidden = true;
    });
  }

  // Mesmo destaque do lado da Eneba: marca visualmente as 3 melhores ofertas
  // encontradas na página da Steam, sem mover nenhum card, reaproveitando as
  // métricas já calculadas em applySteamFilters (sem passagem extra nem rede).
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
      card.classList.add(HOST_CLASS, "sxe-card-top");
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

  function queueEntriesForLookup(all = false, force = false) {
    for (const entry of entriesByKey.values()) {
      if (!entry.card?.isConnected) continue;
      if (!all && !isNearViewport(entry.card)) continue;
      if (force) entry.result = null;
      queueLookup(entry, { force });
    }
    applySteamFilters();
  }

  async function saveSharedSettings() {
    clearTimeout(filterSaveTimer);
    filterSaveTimer = setTimeout(async () => {
      try {
        const response = await chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings });
        if (response?.ok) settings = { ...settings, ...response.settings };
      } catch (_) {}
      applySteamFilters();
    }, 250);
  }

  // v2.23.0 — controles de zoom reutilizáveis para qualquer painel
  function bindZoomControls(panel, storageKey) {
    const controls = panel.querySelector(".sxe-zoom-controls");
    if (!controls) return;
    chrome.storage.local.get(storageKey).then((stored) => {
      const z = Number(stored[storageKey]) || 1.0;
      if (Math.abs(z - 1.0) > 0.001) panel.style.zoom = String(z);
      const resetBtn = controls.querySelector("[data-zoom='0']");
      if (resetBtn && Math.abs(z - 1.0) > 0.001) resetBtn.textContent = `${Math.round(z * 100)}%`;
    }).catch(() => {});
    controls.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-zoom]");
      if (!btn) return;
      const stored = await chrome.storage.local.get(storageKey).catch(() => ({}));
      let z = Number(stored[storageKey]) || 1.0;
      const delta = Number(btn.dataset.zoom);
      z = delta === 0 ? 1.0 : Math.max(STEAM_ZOOM_MIN, Math.min(STEAM_ZOOM_MAX, z + delta * STEAM_ZOOM_STEP));
      z = Math.round(z / STEAM_ZOOM_STEP) * STEAM_ZOOM_STEP;
      panel.style.zoom = String(z);
      chrome.storage.local.set({ [storageKey]: z }).catch(() => {});
      const resetBtn = controls.querySelector("[data-zoom='0']");
      if (resetBtn) resetBtn.textContent = Math.abs(z - 1.0) < 0.001 ? "A" : `${Math.round(z * 100)}%`;
    });
  }

  function ensureSteamFilterPanel() {
    let panel = document.getElementById(FILTER_PANEL_ID);
    if (panel) return panel;
    panel = document.createElement("aside");
    panel.id = FILTER_PANEL_ID;
    panel.innerHTML = `
      <div class="sxe-steam-filter-header">
        <div><span class="sxe-steam-filter-logo">E</span><span><strong>Steam × Eneba Pro 2.22.1</strong><small>Auditoria de preços e cobertura da página</small></span></div>
        <div class="sxe-filter-header-actions">
          <div class="sxe-zoom-controls" aria-label="Zoom do painel">
            <button type="button" data-zoom="-1" title="Diminuir zoom">−</button>
            <button type="button" data-zoom="0" title="Redefinir zoom">A</button>
            <button type="button" data-zoom="1" title="Aumentar zoom">+</button>
          </div>
          <button type="button" data-collapse title="Recolher painel">−</button>
        </div>
      </div>
      <div class="sxe-steam-filter-body">
        <div class="sxe-sr-only" aria-live="polite" data-live-status></div>
        <div class="sxe-detection-warning" data-detection-warning hidden>
          ⚠ Nenhum jogo foi identificado nesta página até agora. Se você esperava ver produtos aqui, o layout da Steam pode ter mudado — considere atualizar a extensão.
        </div>
        <div class="sxe-steam-filter-summary">
          <span><b data-stat="detected">0</b> detectados</span><i></i>
          <span><b data-stat="compared">0</b> consultados</span><i></i>
          <span><b data-stat="pending">0</b> aguardando</span>
        </div>
        <label class="sxe-steam-filter-search"><span>⌕</span><input type="search" data-search placeholder="Buscar jogo…"></label>
        <section class="sxe-tracked-preview" data-sxe-tracked-preview></section>
        <section class="sxe-steam-quick-section">
          <div class="sxe-steam-section-title"><span><strong>Exibir jogos</strong><small>atalhos rápidos de visualização</small></span><button type="button" data-reset>Limpar</button></div>
          <div class="sxe-steam-quick-filters">
            <button type="button" data-filter="all" class="all"><b>Todos</b><em data-count="all">0</em></button>
            <button type="button" data-filter="review" class="review"><b>Revisar</b><em data-count="review">0</em></button>
            <button type="button" data-filter="favorites" class="favorite"><b>Acompanhados</b><em data-count="favorites">0</em></button>
          </div>
          <div class="sxe-steam-active-filter" data-active-filter>Mostrando todos os jogos</div>
        </section>
        <section class="sxe-steam-ranking-section">
          <div class="sxe-steam-section-title sxe-steam-ranking-title">
            <span><strong>Melhores descontos</strong><small>lista ampliada com capas da Steam</small></span>
            <span class="sxe-steam-ranking-title-stats"><b data-ranking-count>0</b> jogos • <b data-ranking-best>0</b> melhor</span>
          </div>
          <div class="sxe-steam-ranking-sort" aria-label="Ordenar lista de jogos">
            <button type="button" data-rank-sort="percentage">Economia %</button>
            <button type="button" data-rank-sort="saving">Economia R$</button>
            <button type="button" data-rank-sort="steamDiscount">Desconto na Steam</button>
          </div>
          <div data-steam-ranking></div>
        </section>
        <details class="sxe-steam-advanced">
          <summary>☰ Ajustes rápidos</summary>
          <button type="button" class="sxe-steam-safe-toggle" data-safe-toggle>✓ Somente ofertas seguras</button>
          <div class="sxe-steam-range-grid">
            <label>Preço mín.<input type="number" min="0" step="1" data-setting="minPrice" value="${Number(settings.minPrice || 0)}"></label>
            <label>Preço máx.<input type="number" min="0" step="1" data-setting="maxPrice" value="${Number(settings.maxPrice || 0)}"></label>
            <label>Desconto na Steam<input type="number" min="0" max="100" step="1" data-setting="minSteamDiscount" value="${Number(settings.minSteamDiscount || 0)}"></label>
            <label>Economia<input type="number" min="0" step="1" data-setting="minSavings" value="${Number(settings.minSavings || 0)}"></label>
          </div>
          <div class="sxe-steam-store-filters">
            <button type="button" data-filter="eneba">Menor na Eneba <span data-count="eneba">0</span></button>
            <button type="button" data-filter="steam">Menor na Steam <span data-count="steam">0</span></button>
          </div>
        </details>
        <div class="sxe-steam-filter-actions">
          <button type="button" data-compare-visible>⇄ Visíveis</button>
          <button type="button" data-compare-all>☷ Página</button>
        </div>
      </div>`;
    document.body.appendChild(panel);

    panel.querySelector("[data-collapse]").addEventListener("click", (event) => {
      panel.classList.toggle("collapsed");
      event.currentTarget.textContent = panel.classList.contains("collapsed") ? "+" : "−";
    });
    for (const button of panel.querySelectorAll("[data-filter]")) {
      button.addEventListener("click", async () => {
        filterMode = button.dataset.filter;
        try { await chrome.storage.local.set({ [FILTER_KEY]: filterMode }); } catch (_) {}
        applySteamFilters();
      });
    }
    panel.querySelector("[data-search]").addEventListener("input", (event) => {
      filterSearch = normalizeTitle(event.target.value);
      applySteamFilters();
    });
    for (const button of panel.querySelectorAll("[data-rank-sort]")) {
      button.addEventListener("click", () => {
        steamRankingSort = STEAM_RANKING_SORTS.has(button.dataset.rankSort) ? button.dataset.rankSort : "percentage";
        savePanelPrefs();
        applySteamFilters();
      });
    }
    panel.querySelector("[data-safe-toggle]").addEventListener("click", (event) => {
      safeOnlyFilter = !safeOnlyFilter;
      event.currentTarget.classList.toggle("active", safeOnlyFilter);
      savePanelPrefs();
      applySteamFilters();
    });
    for (const input of panel.querySelectorAll("[data-setting]")) {
      input.addEventListener("input", () => {
        const key = input.dataset.setting;
        const value = Math.max(0, Number(input.value || 0));
        settings[key] = key === "minSteamDiscount" ? Math.min(100, value) : value;
        saveSharedSettings();
        applySteamFilters();
      });
    }
    panel.querySelector("[data-reset]").addEventListener("click", async () => {
      filterMode = "all";
      filterSearch = "";
      safeOnlyFilter = false;
      steamRankingSort = "percentage";
      settings.minPrice = 0;
      settings.maxPrice = 0;
      settings.minSteamDiscount = 0;
      settings.minSavings = 5;
      panel.querySelector("[data-search]").value = "";
      panel.querySelector("[data-safe-toggle]").classList.remove("active");
      for (const input of panel.querySelectorAll("[data-setting]")) input.value = String(settings[input.dataset.setting] || 0);
      try { await chrome.storage.local.set({ [FILTER_KEY]: filterMode }); } catch (_) {}
      savePanelPrefs();
      saveSharedSettings();
      applySteamFilters();
    });
    panel.querySelector("[data-compare-visible]").addEventListener("click", () => queueEntriesForLookup(false, true));
    panel.querySelector("[data-compare-all]").addEventListener("click", () => queueEntriesForLookup(true, true));
    panel.querySelector("[data-safe-toggle]").classList.toggle("active", safeOnlyFilter);
    bindZoomControls(panel, STEAM_FILTER_ZOOM_KEY);
    globalThis.SXETrackedUI?.render();
    applySteamFilters();
    return panel;
  }

  /**
   * Card de previsão de queda do painel do jogo.
   *
   * v2.22.0 — dois bugs corrigidos aqui:
   *  1. A função procurava #sxe-predictive-section com getElementById, mas essa
   *     seção NUNCA existiu no HTML do painel. Ou seja: era código morto, e o
   *     card só aparecia por acaso porque renderAlerts desenhava um igual.
   *     A seção agora existe e a busca é feita dentro do painel recebido.
   *  2. `avgDuration` pode vir null (nenhuma queda registrada recuperou ainda)
   *     e imprimia "nulld"/"NaNd". Agora o bloco é omitido nesse caso.
   */
  function renderPredictiveDetailPanel(prediction, panelRef = null) {
    const panel = panelRef || document.getElementById(PANEL_ID);
    const section = panel?.querySelector("#sxe-predictive-section");
    const container = panel?.querySelector("#sxe-predictive-detail-container");
    if (!section || !container) return;

    if (!prediction?.available) {
      section.style.display = "none";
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

    section.style.display = "block";
  }

  /**
   * v2.22.0 — Card compacto de previsão AO LADO do selo, no tile da listagem.
   *
   * O posicionamento depende da altura real do selo, que só é confiável depois
   * do layout. Por isso agendamos num rAF: montar direto no mesmo tick colocava
   * o card sobre o selo quando o tile ainda não tinha sido pintado.
   */
  function mountListingPrediction(entry, badge, prediction) {
    if (!globalThis.SXEPredictiveCard || !prediction?.available) return;
    requestAnimationFrame(() => {
      if (!entry.card?.isConnected || !badge?.isConnected) return;
      try {
        globalThis.SXEPredictiveCard.mountSteam(entry.card, badge, prediction);
      } catch (error) {
        console.debug("[SXE] Falha ao montar card de previsão:", error);
      }
    });
  }

  function ensureBadge(entry) {
    if (!entry.card?.isConnected) return null;
    let badge = entry.card.querySelector(`:scope > .${BADGE_CLASS}`) || entry.card.querySelector(`.${BADGE_CLASS}[data-sxe-app-id="${entry.appId}"]`);
    if (!badge) {
      entry.card.classList.add(HOST_CLASS);
      badge = document.createElement("div");
      badge.className = BADGE_CLASS;
      badge.dataset.sxeAppId = entry.appId;
      badge.dataset.state = "waiting";
      badge.setAttribute("role", "button");
      badge.setAttribute("tabindex", "0");
      badge.setAttribute("aria-label", `Consultar preço de ${entry.title || "jogo da Steam"} na Eneba`);
      badge.innerHTML = `
        <div class="sxe-eneba-clean-left">
          <span class="sxe-eneba-clean-label">ENEBA</span>
          <span class="sxe-eneba-confidence" data-role="confidence" hidden style="display: none !important;"></span>
        </div>
        <div class="sxe-eneba-clean-divider"></div>
        <div class="sxe-eneba-clean-right">
          <div class="sxe-eneba-clean-top">
            <span class="sxe-eneba-clean-price" data-role="price">consultar</span>
            <span class="sxe-price-alert-badge" data-role="price-alert" title="Alerta preditivo de queda" style="display: none; margin-left: 8px; padding: 4px 6px; background: rgba(34,197,94,.2); border: 1px solid rgba(34,197,94,.4); border-radius: 4px; font-size: 9px; font-weight: 700; color: #86efac; white-space: nowrap;"></span>
            <div class="sxe-eneba-clean-actions">
              <button type="button" class="sxe-steam-card-track" data-sxe-track-app="${escapeAttribute(entry.appId)}" title="Favoritar / Acompanhar">☆</button>
              <button type="button" class="sxe-steam-card-pin" data-sxe-pin-app="${escapeAttribute(entry.appId)}" title="Fixar para comparar">📌</button>
            </div>
          </div>
          <div class="sxe-eneba-clean-meta">
            <span class="sxe-eneba-discount" data-role="discount" hidden></span>
            <span class="sxe-eneba-review" data-role="review" hidden></span>
          </div>
        </div>
        <span data-role="detail" hidden style="display: none !important;"></span>
        <small class="sxe-eneba-opportunity" data-role="opportunity" hidden style="display: none !important;"></small>
      `;
      const activate = (event) => {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        const trackButton = event.target.closest("[data-sxe-track-app]");
        if (trackButton) {
          toggleTrackedEntry(entry, trackButton);
          return;
        }
        const pinButton = event.target.closest("[data-sxe-pin-app]");
        if (pinButton) {
          togglePinnedEntry(entry, pinButton);
          return;
        }
        if (entry.result?.temporaryError) {
          deferredLookupRetries.delete(entry.key);
          entry.temporaryRetryCount = 0;
          entry.securityRetryCount = 0;
          entry.result = null;
          queueLookup(entry, { force: true });
          return;
        }
        const url = entry.result?.url || manualEnebaUrl(entry.title || "");
        window.open(url, "_blank", "noopener,noreferrer");
      };
      badge.addEventListener("click", activate, true);
      badge.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") activate(event);
      });
      entry.card.appendChild(badge);
    }
    entry.badge = badge;
    updateTrackedButtons();
    return badge;
  }

  function setBadgeState(entry, state, priceText, detail, title = "", extra = {}) {
    const badge = ensureBadge(entry);
    if (!badge) return;
    badge.dataset.state = state;
    const fullText = title || `${entry.title || "Jogo da Steam"} — ${detail}`;
    badge.title = fullText;
    // O aria-label era definido uma única vez na criação do badge e nunca mais
    // atualizado — leitor de tela sempre anunciava "consultar", mesmo depois de
    // o preço já ter sido encontrado. Agora acompanha o estado atual.
    badge.setAttribute("aria-label", `${entry.title || "Jogo da Steam"}: ${priceText}, ${detail}`);
    const priceEl = badge.querySelector('[data-role="price"]');
    if (priceEl) priceEl.textContent = priceText;

    // v2.22.0 — o antigo pill "📊 Em 43d" colado no preço competia com o
    // próprio preço pela atenção e estourava a largura do selo em tiles
    // estreitos. Foi substituído pelo card compacto ao lado do selo.
    const alertEl = badge.querySelector('[data-role="price-alert"]');
    if (alertEl) alertEl.style.display = "none";

    const detailEl = badge.querySelector('[data-role="detail"]');
    if (detailEl) detailEl.textContent = detail;

    const discountEl = badge.querySelector('[data-role="discount"]');
    if (discountEl) {
      if (extra.discountText) {
        discountEl.textContent = extra.discountText;
        discountEl.hidden = false;
      } else {
        discountEl.hidden = true;
        discountEl.textContent = "";
      }
    }

    const reviewEl = badge.querySelector('[data-role="review"]');
    if (reviewEl) {
      if (extra.reviewText) {
        reviewEl.textContent = extra.reviewText;
        reviewEl.hidden = false;
      } else {
        reviewEl.hidden = true;
        reviewEl.textContent = "";
      }
    }

    const confidenceEl = badge.querySelector('[data-role="confidence"]');
    if (confidenceEl) {
      if (extra.confidence) {
        confidenceEl.textContent = extra.confidence.icon;
        confidenceEl.title = extra.confidence.label;
        confidenceEl.setAttribute("aria-label", extra.confidence.label);
        confidenceEl.dataset.level = extra.confidence.level;
        confidenceEl.hidden = false;
      } else {
        confidenceEl.hidden = true;
        confidenceEl.textContent = "";
      }
    }

    // v2.22.0 — a previsão saiu de dentro do selo e virou o card compacto que
    // fica AO LADO/abaixo dele, no próprio tile da Steam. Se já veio junto do
    // resultado, monta na hora; senão, busca via SXEPredictiveCard (que tem
    // cache e deduplicação, então cards repetidos não geram consultas novas).
    if (extra.prediction?.available) {
      mountListingPrediction(entry, badge, extra.prediction);
    } else if (entry.appId && entry.card?.isConnected) {
      globalThis.SXEPredictiveCard?.fetchPrediction(entry.appId, {
        currentPriceCents: toCents(entry.steamPrice?.value),
        regularPriceCents: toCents(entry.steamPrice?.initialValue),
        discountPercent: entry.steamPrice?.discountPercent || 0
      }).then((pred) => {
        if (pred?.available && entry.card?.isConnected) mountListingPrediction(entry, badge, pred);
      }).catch(() => {});
    }

    if (pinnedEntries.has(entry.appId)) renderPinTray();
  }

  function renderBadgeResult(entry, result, { retryReason = "" } = {}) {
    entry.result = result || null;
    loadEntryFavorite(entry).finally(() => applySteamFilters());
    if (!result?.found) {
      if (result?.securityCheck) {
        securityPauseUntil = Math.max(
          securityPauseUntil,
          Date.now() + Math.max(30000, Number(result.retryAfterMs || 0))
        );
        entry.securityRetryCount = Number(entry.securityRetryCount || 0) + 1;
        const canResume = entry.securityRetryCount <= MAX_SECURITY_RESUME_ATTEMPTS;
        setBadgeState(
          entry,
          canResume ? "loading" : "error",
          canResume ? "aguardando Eneba" : "verificação prolongada",
          canResume ? `retomada ${entry.securityRetryCount}/${MAX_SECURITY_RESUME_ATTEMPTS}` : "toque para tentar novamente",
          result?.error || (canResume
            ? "A consulta continuará assim que a verificação da Eneba terminar."
            : "A Eneba não concluiu a verificação após as retomadas automáticas.")
        );
        if (canResume) deferLookupRetry(entry, result, "security");
        else deferredLookupRetries.delete(entry.key);
        applySteamFilters();
        return;
      }
      if (result?.rateLimited) {
        const alreadyRetried = retryReason === "rate_limit";
        setBadgeState(
          entry,
          "loading",
          "limite 429",
          alreadyRetried ? "toque para tentar" : "repete ao final da fila",
          result?.error || "A Eneba limitou as consultas temporariamente."
        );
        if (!alreadyRetried && Number(entry.temporaryRetryCount || 0) < 1) {
          entry.temporaryRetryCount = 1;
          deferLookupRetry(entry, result, "rate_limit");
        }
        applySteamFilters();
        return;
      }
      if (result?.temporaryError) {
        const alreadyRetried = retryReason === "timeout";
        if (!alreadyRetried && Number(entry.temporaryRetryCount || 0) < 1) {
          // A Eneba costuma demorar mais do que o tempo limite da consulta.
          // Em vez de desistir na hora, repetimos uma única vez ao final da
          // fila (só depois que todo o resto já foi processado), para não
          // atrasar as demais buscas em andamento.
          entry.temporaryRetryCount = 1;
          setBadgeState(
            entry,
            "loading",
            "erro Eneba",
            "repete ao final da fila",
            result?.error || "A consulta não terminou a tempo. Será repetida automaticamente ao final da fila."
          );
          deferLookupRetry(entry, result, "timeout");
          applySteamFilters();
          return;
        }
        deferredLookupRetries.delete(entry.key);
        entry.temporaryRetryCount = 0;
        entry.securityRetryCount = 0;
        setBadgeState(
          entry,
          "error",
          result?.securityCheck ? "verificação" : "erro Eneba",
          "toque para tentar",
          result?.error || "A consulta falhou e não será repetida automaticamente."
        );
        applySteamFilters();
        return;
      }
      deferredLookupRetries.delete(entry.key);
      entry.temporaryRetryCount = 0;
      entry.securityRetryCount = 0;
      setBadgeState(
        entry,
        "unavailable",
        "jogo indisponível",
        "não encontrado na Eneba",
        result?.error || "Nenhuma oferta compatível foi encontrada."
      );
      applySteamFilters();
      return;
    }
    deferredLookupRetries.delete(entry.key);
    entry.temporaryRetryCount = 0;
    entry.securityRetryCount = 0;

    const enebaPrice = Number(result.price);
    const steamPrice = finiteSteamPriceOrNull(entry.steamPrice?.value);
    const score = Number(result.score || 0);
    const region = String(result.region || "");
    const safeRegion = isAllowedEnebaRegion(region);
    const risky = score < 0.72
      || ["gift", "account"].includes(String(result.activationType || "").toLowerCase())
      || !safeRegion;
    const confidencePct = Math.round(score * 100);
    const confidenceWords = confidenceLabelInWords(score);
    const confidenceText = settings.readableMode ? confidenceWords : `${confidencePct}% de compatibilidade`;
    const confidence = {
      level: risky ? "review" : "good",
      icon: risky ? "⚠" : "✓",
      label: `${confidenceText}${risky ? " — vale revisar o produto" : " — produto correto"}`
    };

    const enebaPriceText = result.priceText || formatBRL(enebaPrice);
    let discountText = "";
    // v2.22.0 — o destaque principal do card agora é a comparação
    // ("Eneba 9% menor"), não o preço isolado: é o que faz o usuário bater o
    // olho e já entender qual loja compensa, sem precisar fazer a conta.
    let headline = enebaPriceText;
    let priceLine = settings.readableMode ? confidenceWords : `${confidencePct}% compatível`;
    let state = risky ? "review" : "good";

    if (Number.isFinite(steamPrice) && Number.isFinite(enebaPrice) && steamPrice > 0) {
      const difference = steamPrice - enebaPrice;
      const percentage = Math.abs(difference) / steamPrice * 100;
      if (difference > 0.01) {
        discountText = `-${percentage.toFixed(0)}%`;
        headline = enebaPriceText;
        priceLine = `${enebaPriceText} • poupa ${formatBRL(difference)}`;
        state = risky ? "review" : "best";
      } else if (difference < -0.01) {
        discountText = `+${percentage.toFixed(0)}%`;
        headline = enebaPriceText;
        priceLine = `Eneba ${enebaPriceText}`;
        state = "steam";
      } else {
        discountText = "0%";
        headline = enebaPriceText;
        priceLine = enebaPriceText;
      }
    }

    const meta = [result.activationType, result.region].filter(Boolean).join(" • ");
    const detail = `${priceLine} • ${formatFreshness(result.fetchedAt)}`;
    let reviewData = steamReviewSummaries.get(String(entry.appId));
    if (!reviewData && entry.appId && extensionContextAvailable()) {
      chrome.runtime.sendMessage({
        type: "GET_STEAM_REVIEW_SUMMARIES",
        appIds: [String(entry.appId)]
      }).then((res) => {
        if (res?.ok && res.reviews?.[0]) {
          steamReviewSummaries.set(String(entry.appId), res.reviews[0]);
          if (entry.result?.found && entry.card?.isConnected) {
            renderBadgeResult(entry, entry.result);
          }
        }
      }).catch(() => {});
    }
    const reviewText = (reviewData && reviewData.available && reviewData.positivePercent != null)
      ? `★ ${reviewData.positivePercent}% ★`
      : "";

    setBadgeState(
      entry,
      state,
      headline,
      detail,
      `${result.title || entry.title || "Jogo da Steam"}\n${meta}\nCompatibilidade: ${confidencePct}%`,
      {
        discountText,
        confidence,
        reviewText,
        prediction: result.timeline?.dropPrediction // Adiciona alerta preditivo ao lado do preço
      }
    );

    // v2.22.2 — REMOVIDO: aqui havia
    //   renderPredictiveDetailPanel(result.timeline?.dropPrediction || null);
    // Esta função é por CARD de listagem. Ela procurava o painel do jogo pelo id
    // global e escrevia nele a previsão de um jogo qualquer da lista — ou, no
    // caso comum de `result.timeline` ser undefined, passava null e ESCONDIA a
    // seção "Previsão de queda" do jogo que o usuário estava vendo.
    // A previsão do card já é entregue via `extra.prediction` em setBadgeState.
    applySteamFilters();
  }

  function isNearViewport(element) {
    const rect = element.getBoundingClientRect();
    return rect.bottom >= -180 && rect.top <= window.innerHeight + 300;
  }

  function updateLookupQueueBadges() {
    let position = 0;
    const total = lookupQueue.size;
    for (const { entry } of lookupQueue.values()) {
      position += 1;
      setBadgeState(entry, "loading", "na fila", `${position} de ${total}`);
    }
  }

  function deferLookupRetry(entry, result, reason = "rate_limit") {
    const requestedDelay = Number(result?.retryAfterMs || 0);
    const securityAttempts = Math.max(1, Number(entry.securityRetryCount || 1));
    const securityBackoff = Math.min(120000, 30000 * (2 ** Math.min(2, securityAttempts - 1)));
    const retryDelay = reason === "security"
      ? Math.max(securityBackoff, Math.min(120000, requestedDelay))
      : Math.max(30000, Math.min(120000, requestedDelay));
    const retryJitter = Number.parseInt(hashText(entry.key).slice(-3), 16) % 1800;
    deferredLookupRetries.set(entry.key, {
      entry,
      result,
      reason,
      readyAt: Date.now() + retryDelay + retryJitter
    });
    scheduleDeferredLookupRetries();
  }

  function scheduleDeferredLookupRetries() {
    clearTimeout(deferredLookupRetryTimer);
    if (!deferredLookupRetries.size) return;
    if (lookupQueue.size || lookupInFlight.size || activeLookupCount) {
      deferredLookupRetryTimer = setTimeout(scheduleDeferredLookupRetries, 500);
      return;
    }
    const nextReadyAt = Math.min(...[...deferredLookupRetries.values()].map((item) => item.readyAt));
    const delay = Math.max(0, nextReadyAt - Date.now());
    deferredLookupRetryTimer = setTimeout(() => {
      if (lookupQueue.size || lookupInFlight.size || activeLookupCount) {
        scheduleDeferredLookupRetries();
        return;
      }
      const now = Date.now();
      for (const [key, item] of deferredLookupRetries) {
        if (item.readyAt > now) continue;
        deferredLookupRetries.delete(key);
        if (!item.entry.card?.isConnected || item.entry.result !== item.result) continue;
        item.entry.result = null;
        queueLookup(item.entry, { retry: true, retryReason: item.reason });
      }
      scheduleDeferredLookupRetries();
    }, delay);
  }

  function queueLookup(entry, { force = false, retry = false, retryReason = "" } = {}) {
    if (!extensionContextAvailable() || (!entry?.title && !entry?.appId)) return;
    if (!force && (entry.result || lookupInFlight.has(entry.key) || lookupQueue.has(entry.key))) return;
    if (force) {
      deferredLookupRetries.delete(entry.key);
      entry.temporaryRetryCount = 0;
      entry.securityRetryCount = 0;
    }
    lookupQueue.set(entry.key, { entry, force, retry, retryReason });
    updateLookupQueueBadges();
    clearTimeout(lookupTimer);
    lookupTimer = setTimeout(flushLookupQueue, LOOKUP_DEBOUNCE_MS);
  }

  async function runLookupItem(item) {
    const { entry, force, retryReason } = item;
    try {
      const response = await chrome.runtime.sendMessage({
        type: "LOOKUP_ENEBA_BATCH",
        items: [{
          productKey: entry.key,
          title: entry.title,
          appId: entry.appId,
          steamPrice: entry.steamPrice?.value ?? null,
          force
        }]
      });
      if (!response?.ok) throw new Error(response?.error || "Não foi possível consultar a Eneba.");
      const responseItem = (response.results || []).find((result) => result.productKey === entry.key);
      if (!entry.title && responseItem?.title) entry.title = responseItem.title;
      if (responseItem?.review?.appId) {
        steamReviewSummaries.set(String(responseItem.review.appId), responseItem.review);
      }
      renderBadgeResult(entry, responseItem?.result, { retryReason });
    } catch (error) {
      if (!isExtensionContextInvalidated(error)) {
        setBadgeState(entry, "error", "erro", "toque para tentar", error?.message || "Falha na consulta.");
      }
    } finally {
      lookupInFlight.delete(entry.key);
      activeLookupCount = Math.max(0, activeLookupCount - 1);
      updateLookupQueueBadges();
      clearTimeout(lookupTimer);
      lookupTimer = setTimeout(flushLookupQueue, 120);
      scheduleDeferredLookupRetries();
      schedulePageBackfill();
    }
  }

  function flushLookupQueue() {
    if (!extensionContextAvailable()) return;
    if (Date.now() < securityPauseUntil) {
      clearTimeout(lookupTimer);
      lookupTimer = setTimeout(flushLookupQueue, Math.max(250, securityPauseUntil - Date.now()));
      updateLookupQueueBadges();
      return;
    }

    while (lookupQueue.size && activeLookupCount < MAX_LOOKUP_CONCURRENCY) {
      const first = lookupQueue.entries().next().value;
      if (!first) break;
      const [key, item] = first;
      lookupQueue.delete(key);
      lookupInFlight.add(item.entry.key);
      activeLookupCount += 1;
      setBadgeState(
        item.entry,
        "loading",
        "buscando…",
        item.retryReason === "security"
          ? "retomando após verificação"
          : (item.retry ? "última tentativa 429" : "consultando Eneba")
      );
      runLookupItem(item);
    }

    updateLookupQueueBadges();
  }

  function observeEntry(entry) {
    if (!intersectionObserver) {
      if (isNearViewport(entry.card)) queueLookup(entry);
      return;
    }
    intersectionObserver.observe(entry.card);
  }

  function pruneDisconnectedEntries() {
    for (const [key, entry] of entriesByKey) {
      if (entry.card?.isConnected) continue;
      intersectionObserver?.unobserve?.(entry.card);
      lookupQueue.delete(key);
      deferredLookupRetries.delete(key);
      entriesByKey.delete(key);
    }
  }

  function schedulePageBackfill(delay = null) {
    clearTimeout(pageBackfillTimer);
    if (!settings.autoCompare) return;
    const effectiveDelay = delay === null
      ? (settings.visibleOnly ? PAGE_BACKFILL_INTERVAL_MS : 700)
      : Number(delay);
    pageBackfillTimer = setTimeout(() => {
      // v2.21.0 — evita gastar rede/CPU completando a página enquanto a aba
      // não está visível; os alertas de queda de preço continuam via
      // chrome.alarms no service worker, independente disso.
      if (document.hidden) {
        schedulePageBackfill(1000);
        return;
      }
      if (Date.now() < securityPauseUntil) {
        schedulePageBackfill(Math.max(250, securityPauseUntil - Date.now()));
        return;
      }
      if (lookupQueue.size || lookupInFlight.size || activeLookupCount) {
        schedulePageBackfill(600);
        return;
      }
      const pending = [...entriesByKey.values()]
        .filter((entry) => entry.card?.isConnected && !entry.result && !lookupQueue.has(entry.key) && !lookupInFlight.has(entry.key));
      const next = pending.find((entry) => isNearViewport(entry.card)) || pending[0];
      if (!next) return;
      // Completa a página sem repetir o disparo em massa que causava Cloudflare:
      // cards visíveis têm prioridade e somente um card distante entra por vez.
      queueLookup(next);
      schedulePageBackfill();
    }, Math.max(250, effectiveDelay || PAGE_BACKFILL_INTERVAL_MS));
  }

  function scanSteamCards() {
    if (location.pathname.startsWith("/app/")) return;
    pruneDisconnectedEntries();
    let added = 0;
    for (const anchor of steamAnchors()) {
      const candidate = makeEntry(anchor);
      if (!candidate) continue;
      const existing = entriesByKey.get(candidate.key);
      if (existing?.card?.isConnected) {
        const currentPrice = finiteSteamPriceOrNull(existing.steamPrice?.value);
        const nextPrice = finiteSteamPriceOrNull(candidate.steamPrice?.value);
        const priceChanged = nextPrice !== null
          && (currentPrice === null || Math.abs(currentPrice - nextPrice) >= 0.001);
        if (priceChanged) {
          if (candidate.card !== existing.card && candidate.card?.isConnected) {
            intersectionObserver?.unobserve?.(existing.card);
            existing.card.classList.remove(HOST_CLASS);
            existing.card = candidate.card;
            existing.card.classList.add(HOST_CLASS);
            if (existing.badge) existing.card.appendChild(existing.badge);
            intersectionObserver?.observe?.(existing.card);
          }
          existing.steamPrice = candidate.steamPrice;
          existing.steamDiscount = candidate.steamDiscount;
          if (existing.result?.found) renderBadgeResult(existing, existing.result);
          else applySteamFilters();
        }
        continue;
      }
      if (entriesByKey.size >= MAX_CONNECTED_PRODUCTS) continue;
      entriesByKey.set(candidate.key, candidate);
      ensureBadge(candidate);
      observeEntry(candidate);
      added += 1;
    }
    if (added && !intersectionObserver) {
      for (const entry of entriesByKey.values()) if (isNearViewport(entry.card)) queueLookup(entry);
    }
    if (added) applySteamFilters();
    schedulePageBackfill(added ? PAGE_BACKFILL_INTERVAL_MS : 600);
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scanSteamCards, SCAN_DEBOUNCE_MS);
  }

  function startCardObservers() {
    if ("IntersectionObserver" in globalThis) {
      intersectionObserver = new IntersectionObserver((records) => {
        for (const record of records) {
          const entry = [...entriesByKey.values()].find((item) => item.card === record.target);
          if (!entry) continue;
          if (record.isIntersecting) {
            queueLookup(entry);
          }
        }
      }, { rootMargin: "500px 0px" });
    }

    const extensionSelector = `.${BADGE_CLASS}, #${PANEL_ID}, #${FILTER_PANEL_ID}, #${STEAM_MANAGER_ID}`;
    mutationObserver = new MutationObserver((mutations) => {
      const relevant = mutations.some((mutation) => {
        const target = mutation.target?.nodeType === Node.TEXT_NODE
          ? mutation.target.parentElement
          : mutation.target;
        if (target?.closest?.(extensionSelector)) return false;
        if (mutation.type === "characterData" || mutation.type === "attributes") return true;
        return [...mutation.addedNodes].some((node) => {
          const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
          return Boolean(element && !element.matches?.(extensionSelector) && !element.closest?.(extensionSelector));
        });
      });
      if (relevant) scheduleScan();
    });
    mutationObserver.observe(document.documentElement, {
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["data-price-final", "href"],
      subtree: true
    });
  }

  function createAppPanel(info) {
    document.getElementById(PANEL_ID)?.remove();
    const panel = document.createElement("aside");
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <div class="sxe-header">
        <div>
          <strong>Steam × Eneba</strong>
          <span>Análise de preço em tempo real</span>
        </div>
        <div class="sxe-header-actions">
          <div class="sxe-zoom-controls" aria-label="Zoom do painel">
            <button type="button" data-zoom="-1" title="Diminuir zoom">−</button>
            <button type="button" data-zoom="0" title="Redefinir zoom">A</button>
            <button type="button" data-zoom="1" title="Aumentar zoom">+</button>
          </div>
          <button class="sxe-close" type="button" title="Fechar">×</button>
        </div>
      </div>
      <div class="sxe-body">
        <!-- ====================================================================
             v2.22.0 — HIERARQUIA DA PÁGINA DO JOGO
             A ordem antiga era: título → preço Steam → botão acompanhar →
             resultado Eneba → análise de preço → alertas → detalhes.
             Ou seja: o usuário via primeiro o preço que ele JÁ estava vendo na
             página da Steam, e só depois de rolar chegava na resposta que ele
             abriu a extensão para ter ("compro agora ou espero?").

             A ordem nova coloca a decisão em primeiro lugar:
               1. Veredito + os dois preços lado a lado
               2. Alertas (inclui a previsão de queda)
               3. Oferta da Eneba em detalhe
               4. Análise de preço + histórico
               5. Análise detalhada (colapsada)
               6. Ações
             ==================================================================== -->

        <!-- 1. DECISÃO ------------------------------------------------------ -->
        <section class="sxe-verdict-block" id="sxe-verdict-block">
          <span class="sxe-verdict-kicker">${escapeHtml(info.title)}</span>
          <strong class="sxe-verdict-headline" data-verdict-headline>Analisando a oferta…</strong>
          <span class="sxe-verdict-sub" data-verdict-sub>Comparando com a Eneba e com o histórico da Steam.</span>
          <div class="sxe-price-duo">
            <div data-price-steam>
              <small>Steam</small>
              <strong>${escapeHtml(info.steamPrice.text || "—")}</strong>
            </div>
            <div data-price-eneba>
              <small>Eneba</small>
              <strong>…</strong>
            </div>
          </div>
        </section>

        <!-- 2. ALERTAS E PREVISÃO (o que muda a decisão) --------------------- -->
        <section class="sxe-panel-section" id="sxe-alerts-section" style="display: none;">
          <h3 class="sxe-section-title">⚠️ Alertas e Recomendações</h3>
          <div id="sxe-alerts-container"></div>
        </section>

        <section class="sxe-panel-section" id="sxe-predictive-section" style="display: none;">
          <h3 class="sxe-section-title">📉 Previsão de queda</h3>
          <div id="sxe-predictive-detail-container"></div>
        </section>

        <!-- 3. OFERTA DA ENEBA ---------------------------------------------- -->
        <div class="sxe-result"><div class="sxe-status loading">Buscando o preço na Eneba…</div></div>

        <!-- 4. ANÁLISE DE PREÇO + HISTÓRICO --------------------------------- -->
        <!-- v2.22.2 — #sxe-signals-container é novo. Sazonalidade, radar de
             queda e índice de urgência ficavam SÓ dentro de "Análise Detalhada",
             que nasce colapsada — na prática o usuário nunca via esses três
             blocos na Steam, embora o painel da Eneba os mostre sempre. Agora
             eles ficam visíveis aqui e saem da seção colapsada, sem duplicar. -->
        <section class="sxe-panel-section" id="sxe-price-analysis-section">
          <h3 class="sxe-section-title">📊 Análise de Preço</h3>
          <div id="sxe-insights-grid" class="sxe-insights-grid"></div>
          <div id="sxe-signals-container"></div>
          <section class="sxe-steam-timeline" data-steam-timeline>
            <div class="sxe-timeline-head"><strong>Histórico Steam</strong><button type="button" data-history-refresh title="Atualizar histórico">↻</button></div>
            <div class="sxe-timeline-content"><div class="sxe-timeline-loading">Carregando histórico…</div></div>
          </section>
        </section>

        <!-- 5. ANÁLISE DETALHADA (secundária, colapsada) --------------------- -->
        <details class="sxe-section-collapsible" id="sxe-detailed-analysis">
          <summary>📈 Análise Detalhada</summary>
          <div class="sxe-analysis-body" id="sxe-analysis-container"></div>
        </details>

        <!-- 6. AÇÕES -------------------------------------------------------- -->
        <button type="button" class="sxe-track-current" data-sxe-track-app="${escapeAttribute(info.appId)}" data-sxe-track-label="full">☆ Acompanhar</button>
        <section class="sxe-tracked-preview" data-sxe-tracked-preview></section>
        <button class="sxe-compare" type="button">Atualizar preço da Eneba</button>
        <a class="sxe-manual" href="${escapeAttribute(manualEnebaUrl(info.title))}" target="_blank" rel="noopener noreferrer">Abrir pesquisa na Eneba</a>
        <p class="sxe-warning">Somente ofertas Global e LATAM. Confira o tipo de ativação e as taxas antes da compra.</p>
      </div>`;
    document.body.appendChild(panel);
    panel.querySelector(".sxe-close").addEventListener("click", () => panel.remove());
    bindZoomControls(panel, STEAM_PANEL_ZOOM_KEY);
    panel.querySelector(".sxe-track-current").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = "…";
      await globalThis.SXETrackedUI?.toggleGame(trackedGameFromAppInfo(info));
      updateTrackedButtons();
    });
    panel.querySelector(".sxe-compare").addEventListener("click", () => lookupCurrentApp(panel, info, true));
    panel.querySelector("[data-history-refresh]").addEventListener("click", () => loadSteamTimeline(panel, info, true));
    // Salve primeiro e consulte depois. Assim, até a primeira visita já pode
    // ser usada como referência pelo histórico mostrado no próprio painel.
    recordCurrentSteamObservation(info).finally(() => loadSteamTimeline(panel, info, false));
    lookupCurrentApp(panel, info, false);
    globalThis.SXETrackedUI?.render();
    updateTrackedButtons();
  }

  async function recordCurrentSteamObservation(info, enebaResult = null) {
    if (!extensionContextAvailable()) return;
    try {
      await chrome.runtime.sendMessage({
        type: "RECORD_OBSERVATION",
        observation: {
          productKey: `steam_app_${info.appId}`,
          title: info.title,
          steamTitle: info.title,
          steamUrl: location.href,
          appId: info.appId,
          steamPriceCents: toCents(info.steamPrice.value),
          steamInitialPriceCents: toCents(info.steamPrice.initialValue),
          steamDiscountPercent: Number(info.steamPrice.discountPercent || 0),
          enebaTitle: enebaResult?.title || "",
          enebaUrl: enebaResult?.url || "",
          enebaPriceCents: toCents(enebaResult?.price),
          enebaEstimatedCents: Number.isFinite(Number(enebaResult?.price)) ? toCents(Number(enebaResult.price) * (1 + Number(settings.feePercent || 0) / 100)) : null
        }
      });
    } catch (error) {
      if (!isExtensionContextInvalidated(error)) console.debug("Histórico local não salvo:", error);
    }
  }

  async function loadSteamTimeline(panel, info, force = false) {
    const container = panel.querySelector("[data-steam-timeline]");
    if (!container) return;
    const refresh = container.querySelector("[data-history-refresh]");
    if (refresh) { refresh.disabled = true; refresh.textContent = "…"; }
    const previousContent = container.querySelector(".sxe-timeline-content");
    if (!previousContent) container.insertAdjacentHTML("beforeend", '<div class="sxe-timeline-content"><div class="sxe-timeline-loading">Carregando histórico…</div></div>');
    try {
      console.log("📊 loadSteamTimeline iniciado para appId:", info.appId, "force:", force);
      const response = await chrome.runtime.sendMessage({
        type: "GET_STEAM_TIMELINE",
        appId: info.appId,
        currentPriceCents: toCents(info.steamPrice.value),
        regularPriceCents: toCents(info.steamPrice.initialValue),
        discountPercent: Number(info.steamPrice.discountPercent || 0),
        force
      });
      if (!response?.ok || !response.timeline) throw new Error(response?.error || "Não foi possível carregar o histórico.");
      console.log("📊 Timeline recebida:", {
        ok: response.ok,
        pontos: response.timeline?.points?.length || 0,
        apiConfigured: response.timeline?.externalConfigured,
        apiEnabled: response.timeline?.externalEnabled,
        erro: response.timeline?.externalError
      });
      const timeline = response.timeline;
      renderSteamTimeline(container, timeline);
      renderTimelineSections(panel, timeline);
    } catch (error) {
      console.error("❌ Erro ao carregar timeline:", error);
      const message = error?.message || "Histórico indisponível.";
      const content = container.querySelector(".sxe-timeline-content");
      if (content) content.innerHTML = `<div class="sxe-status error">${escapeHtml(message)}</div>`;
      // v2.22.2 — antes, quando a timeline falhava, insights/alertas/sinais/análise
      // detalhada nunca eram renderizados: ficavam como caixas VAZIAS abaixo de
      // títulos ("📊 Análise de Preço", "📈 Análise Detalhada") sem dizer nada.
      // Agora renderizamos com timeline nula, o que recolhe cada seção, e a
      // "Análise Detalhada" explica o motivo da falha.
      renderTimelineSections(panel, null, message);
    } finally {
      if (refresh) { refresh.disabled = false; refresh.textContent = "↻"; }
    }
  }

  /**
   * v2.22.2 — Ponto único de renderização das seções alimentadas pela timeline.
   * Ficavam espalhadas dentro do `try` de loadSteamTimeline (e por isso não
   * rodavam no caminho de erro) e ainda redeclaravam `panel`, sombreando o
   * parâmetro da função — qualquer uso de `panel` acima daquela linha viraria
   * um ReferenceError de TDZ.
   */
  function renderTimelineSections(panel, timeline, errorMessage = "") {
    if (!panel) return;
    renderInsightsGrid(panel, timeline);
    renderAlerts(panel, timeline);
    renderSignalBlocks(panel, timeline);
    renderDetailedAnalysis(panel, timeline, errorMessage);
  }

  // ============================================================================
  // ANÁLISE DE PREÇO — cards rápidos (menor preço, falta cair, desde ontem)
  // ============================================================================
  function renderInsightsGrid(panel, timeline) {
    const grid = panel?.querySelector("#sxe-insights-grid");
    if (!grid) return;
    const cards = [];

    // v2.22.2 — "Atual" e "Maior" existiam no painel da Eneba e não aqui. Sem o
    // maior preço registrado, o "Menor preço" sozinho não diz se a promoção atual
    // é boa — falta a régua de comparação.
    const validPrices = (Array.isArray(timeline?.points) ? timeline.points : [])
      .map((point) => Number(point?.priceCents))
      .filter((cents) => Number.isFinite(cents) && cents > 0);
    const currentCents = Number(timeline?.summary?.currentPriceCents);
    const highestCents = validPrices.length ? Math.max(...validPrices) : NaN;

    if (Number.isFinite(currentCents) && currentCents > 0) {
      cards.push(`
        <div class="sxe-insight-card info">
          <div class="sxe-insight-label">Atual</div>
          <div class="sxe-insight-value">${escapeHtml(formatBRLFromCents(currentCents))}</div>
        </div>`);
    }

    if (Number.isFinite(timeline?.lowestPriceCents) && timeline.lowestPriceCents > 0) {
      const dateText = timeline.lowestPriceDate ? new Date(timeline.lowestPriceDate).toLocaleDateString("pt-BR") : "";
      cards.push(`
        <div class="sxe-insight-card good">
          <div class="sxe-insight-label">Menor preço</div>
          <div class="sxe-insight-value">${escapeHtml(formatBRLFromCents(timeline.lowestPriceCents))}</div>
          ${dateText ? `<div class="sxe-insight-hint">${escapeHtml(dateText)}</div>` : ""}
        </div>`);
    }

    if (Number.isFinite(highestCents) && highestCents > 0) {
      cards.push(`
        <div class="sxe-insight-card up">
          <div class="sxe-insight-label">Maior</div>
          <div class="sxe-insight-value">${escapeHtml(formatBRLFromCents(highestCents))}</div>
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
    // sxe-theme.css declara `.sxe-insights-grid { display: grid !important }`.
    // Um `style.display = "none"` comum perdia para o !important e a grade vazia
    // continuava ocupando espaço. Por isso o setProperty com prioridade.
    grid.style.setProperty("display", cards.length ? "grid" : "none", "important");
  }

  // ============================================================================
  // SINAIS DE MERCADO — sazonalidade, radar de queda e índice de urgência
  // v2.22.2 — Estes três blocos existem desde sempre, mas só eram desenhados
  // dentro do <details> "Análise Detalhada", que nasce fechado. Como o painel da
  // Eneba mostra os três direto, na Steam parecia que eles não existiam.
  // ============================================================================
  function renderSignalBlocks(panel, timeline) {
    const container = panel?.querySelector("#sxe-signals-container");
    if (!container) return;
    const html = [
      buildSeasonalityHtml(timeline?.seasonality),
      buildPriceDropRadarHtml(timeline?.priceDropRadar),
      buildUrgencyHtml(timeline?.urgencyIndex)
    ].filter(Boolean).join("");
    container.innerHTML = html;
    container.style.display = html ? "block" : "none";
  }

  // ============================================================================
  // ALERTAS E RECOMENDAÇÕES — reúne tudo que merece atenção imediata
  // ============================================================================
  function renderAlerts(panel, timeline) {
    const section = panel?.querySelector("#sxe-alerts-section");
    const container = panel?.querySelector("#sxe-alerts-container");
    if (!section || !container) return;
    const alerts = [];

    // v2.22.0 — o card de previsão saiu daqui e passou a ter seção própria
    // (#sxe-predictive-section), logo abaixo dos alertas. Antes ele era
    // renderizado nos dois lugares e o usuário via o mesmo bloco duplicado.
    renderPredictiveDetailPanel(timeline?.dropPrediction, panel);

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

  // ============================================================================
  // ANÁLISE DETALHADA (colapsável) — sazonalidade, radar, urgência, DLC, pacotes
  // ============================================================================
  function renderDetailedAnalysis(panel, timeline, errorMessage = "") {
    const container = panel?.querySelector("#sxe-analysis-container");
    const details = panel?.querySelector("#sxe-detailed-analysis");
    if (!container) return;

    // Caminho de falha: em vez de deixar a seção vazia, dizemos o que houve.
    if (!timeline) {
      container.innerHTML = `<div class="sxe-timeline-error">${escapeHtml(errorMessage || "Não foi possível carregar a análise de histórico.")}</div>`;
      if (details) details.style.display = "block";
      return;
    }

    const configuredMessage = timeline.externalConfigured
      ? `Histórico anterior: IsThereAnyDeal (${Number(timeline.months || 0)} meses) + registros locais.`
      : timeline.externalEnabled
        ? "Histórico externo ativado, mas falta configurar a chave da API."
        : "Histórico local. Ative a API nas configurações para carregar preços anteriores.";
    // v2.22.2 — sazonalidade/radar/urgência saíram daqui: agora ficam sempre
    // visíveis em #sxe-signals-container. Mantê-los nos dois lugares mostrava o
    // mesmo bloco duas vezes para quem abrisse a seção.
    container.innerHTML = `
      ${buildDlcInfoHtml(timeline.dlcInfo)}
      ${buildBundleInfoHtml(timeline.bundleInfo)}
      <div class="sxe-timeline-source">${escapeHtml(configuredMessage)}</div>
      ${timeline.externalError ? `<div class="sxe-timeline-error">API externa: ${escapeHtml(timeline.externalError)}</div>` : ""}
      <a class="sxe-steamdb-link" href="${escapeAttribute(timeline.steamdbUrl)}" target="_blank" rel="noopener noreferrer">Abrir histórico no SteamDB ↗</a>`;
    if (details) details.style.display = "block";
  }

  function renderSteamTimeline(container, timeline) {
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

    // v2.22.1 — o erro da API externa era guardado em `timeline.externalError` e
    // só aparecia lá embaixo, dentro de "Análise Detalhada" (colapsada). Do
    // ponto de vista do usuário, o gráfico simplesmente sumia sem explicação.
    // Agora o aviso fica em cima do próprio gráfico, onde o problema aparece.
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
        renderSteamTimeline(container, container._sxeTimelineData || timeline);
      });
    });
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
      <strong>${Number(dlcInfo.totalDlc)} ${Number(dlcInfo.totalDlc) === 1 ? "DLC/expansão disponível" : "DLCs/expansões disponíveis"}</strong>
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

  function setPanelStatus(panel, message, type = "") {
    const result = panel.querySelector(".sxe-result");
    if (result) result.innerHTML = `<div class="sxe-status ${escapeAttribute(type)}">${escapeHtml(message)}</div>`;
  }

  async function lookupCurrentApp(panel, info, force) {
    const button = panel.querySelector(".sxe-compare");
    button.disabled = true;
    button.textContent = force ? "Atualizando…" : "Buscando…";
    setPanelStatus(panel, "Consultando ofertas compatíveis na Eneba…", "loading");
    try {
      const response = await chrome.runtime.sendMessage({
        type: "LOOKUP_ENEBA_BATCH",
        items: [{
          productKey: `steam_app_${info.appId || normalizeTitle(info.title)}`,
          title: info.title,
          appId: info.appId,
          steamPrice: info.steamPrice.value,
          force
        }]
      });
      if (!response?.ok) throw new Error(response?.error || "Falha ao consultar a Eneba.");
      const enebaResult = response.results?.[0]?.result;
      renderAppComparison(panel, info, enebaResult);
      if (enebaResult?.found) recordCurrentSteamObservation(info, enebaResult);
      if (globalThis.SXETrackedUI?.isTracked({ appId: Number(info.appId) })) {
        globalThis.SXETrackedUI.saveGame(trackedGameFromAppInfo(info, enebaResult)).catch(() => {});
      }
      button.textContent = "Atualizar preço da Eneba";
    } catch (error) {
      setPanelStatus(panel, error?.message || "Não foi possível consultar a Eneba.", "error");
      button.textContent = "Tentar novamente";
    } finally {
      button.disabled = false;
    }
  }

  /**
   * v2.22.0 — Preenche o bloco de decisão no topo do painel do jogo.
   * Ele responde, em uma frase e dois números, a pergunta que fez o usuário
   * abrir a extensão: onde compro e vale comprar agora?
   */
  function renderVerdictBlock(panel, { headline, sub, enebaText = null, winner = "" } = {}) {
    const block = panel.querySelector("#sxe-verdict-block");
    if (!block) return;
    const headlineEl = block.querySelector("[data-verdict-headline]");
    const subEl = block.querySelector("[data-verdict-sub]");
    if (headlineEl && headline) headlineEl.textContent = headline;
    if (subEl && sub) subEl.textContent = sub;
    if (enebaText != null) {
      const enebaStrong = block.querySelector("[data-price-eneba] strong");
      if (enebaStrong) enebaStrong.textContent = enebaText;
    }
    block.querySelector("[data-price-steam]")?.classList.toggle("win", winner === "steam");
    block.querySelector("[data-price-eneba]")?.classList.toggle("win", winner === "eneba");
  }

  function renderAppComparison(panel, info, result) {
    if (!result?.found) {
      setPanelStatus(panel, result?.error || "Nenhuma oferta compatível encontrada automaticamente.", "error");
      renderVerdictBlock(panel, {
        headline: "Sem oferta compatível na Eneba",
        sub: result?.error || "Nenhuma chave Global ou LATAM confiável foi encontrada para este jogo.",
        enebaText: "—"
      });
      return;
    }
    const steamValue = finiteSteamPriceOrNull(info.steamPrice.value);
    const enebaValue = Number(result.price);
    const estimated = Number.isFinite(enebaValue)
      ? enebaValue * (1 + Number(settings.feePercent || 0) / 100)
      : null;
    const compared = settings.compareMode === "advertised" ? enebaValue : estimated;
    let comparisonText = "Compare os detalhes antes de comprar.";
    let winnerClass = "";
    if (Number.isFinite(steamValue) && Number.isFinite(compared)) {
      const difference = Math.abs(steamValue - compared);
      const percentage = Math.max(steamValue, compared) > 0 ? difference / Math.max(steamValue, compared) * 100 : 0;
      if (difference < 0.01) comparisonText = "Os preços são praticamente iguais.";
      else if (compared < steamValue) {
        comparisonText = `Eneba ${formatBRL(difference)} mais barata (${percentage.toFixed(0)}%).`;
        winnerClass = "eneba";
      } else {
        comparisonText = `Steam ${formatBRL(difference)} mais barata (${percentage.toFixed(0)}%).`;
        winnerClass = "steam";
      }
    }
    const region = String(result.region || "");
    const safeRegion = isAllowedEnebaRegion(region);
    const risk = ["gift", "account"].includes(String(result.activationType || "").toLowerCase())
      || Number(result.score || 0) < 0.72
      || !safeRegion;
    // v2.22.0 — "Comparação de taxas por forma de pagamento": a Eneba não
    // expõe a taxa real de cada método por API, então usamos as taxas que o
    // próprio usuário configurou em Ajustes (o mesmo tipo de estimativa que
    // já fazíamos com a taxa única, só que agora por método).
    const paymentLabels = { pix: "Pix", cartao: "Cartão", boleto: "Boleto" };
    const paymentFees = settings.paymentMethodFees || {};
    const paymentRows = Object.entries(paymentLabels)
      .filter(([method]) => Number(paymentFees[method] || 0) !== 0)
      .map(([method, label]) => {
        const fee = Number(paymentFees[method]);
        const adjusted = enebaValue * (1 + fee / 100);
        return `<div class="sxe-price-row sxe-payment-row"><span>${escapeHtml(label)} (${fee > 0 ? "+" : ""}${fee}%)</span><strong>${escapeHtml(formatBRL(adjusted))}</strong></div>`;
      })
      .join("");
    panel.querySelector(".sxe-result").innerHTML = `
      <div class="sxe-price-row sxe-eneba-row"><span>Eneba anunciada</span><strong>${escapeHtml(result.priceText || formatBRL(enebaValue))}</strong></div>
      ${settings.compareMode === "estimated" ? `<div class="sxe-price-row sxe-eneba-row"><span>Eneba estimada (+${Number(settings.feePercent || 0)}%)</span><strong>${escapeHtml(formatBRL(estimated))}</strong></div>` : ""}
      ${paymentRows}
      <div class="sxe-winner ${winnerClass}">${escapeHtml(comparisonText)}</div>
      ${risk ? `<div class="sxe-status review">⚠ Revise: ${escapeHtml([result.activationType, result.region].filter(Boolean).join(" • "))}</div>` : ""}
      <div class="sxe-trust-check ${risk ? "review" : "verified"}">
        <strong>${risk ? "⚠ Verifique ativação e região" : "✓ Jogo e edição confirmados"}</strong>
        <span>${escapeHtml(result.sourceProductType === "dlc" ? "DLC" : result.sourceProductType === "game" ? "Jogo-base" : result.sourceProductType || "Produto")} • preço atualizado ${escapeHtml(formatFreshness(result.fetchedAt))}</span>
      </div>
      <a class="sxe-offer" href="${escapeAttribute(result.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(result.title || "Ver oferta na Eneba")}</a>
      <div class="sxe-meta">Correspondência rigorosa: ${settings.readableMode ? confidenceLabelInWords(Number(result.score || 0)) : `${Math.round(Number(result.score || 0) * 100)}%`} • o link só abre após seu clique</div>`;

    renderVerdictBlock(panel, {
      headline: risk
        ? "Mais barato na Eneba, mas revise antes"
        : winnerClass === "eneba"
          ? "Compensa comprar na Eneba"
          : winnerClass === "steam"
            ? "A Steam está mais barata"
            : "Preços equivalentes nas duas lojas",
      sub: risk
        ? `${comparisonText} Confira ativação e região antes de fechar.`
        : comparisonText,
      enebaText: result.priceText || (Number.isFinite(enebaValue) ? formatBRL(enebaValue) : "—"),
      winner: risk ? "" : winnerClass
    });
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
    root.toggle("sxe-wishlist-page", isWishlistPage());
    applyAccentColor(settings);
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

  async function initialize() {
    if (!extensionContextAvailable()) return;
    // v2.23.0 — nada roda ao abrir a página: espera o play do usuário.
    // Se a opção "Exigir play" estiver desligada, ready() resolve na hora.
    if (globalThis.SXEActivation && !(await globalThis.SXEActivation.ready())) return;
    if (!extensionContextAvailable()) return;
    globalThis.SXETrackedUI?.subscribe(() => {
      updateTrackedButtons();
      applySteamFilters();
    });
    try {
      const [response, stored] = await Promise.all([
        chrome.runtime.sendMessage({ type: "GET_SETTINGS" }),
        chrome.storage.local.get([FILTER_KEY, LEGACY_FILTER_KEY, PANEL_PREFS_KEY, LEGACY_PANEL_PREFS_KEY])
      ]);
      if (response?.ok) settings = { ...settings, ...response.settings };
      applyAccessibilityClasses();
      const legacyMode = stored[LEGACY_FILTER_KEY];
      const storedMode = stored[FILTER_KEY] ?? (
        ["all", "review", "favorites"].includes(legacyMode) ? legacyMode : "all"
      );
      if (["all", "review", "favorites", "eneba", "steam"].includes(storedMode)) {
        filterMode = storedMode;
        if (stored[FILTER_KEY] === undefined) await chrome.storage.local.set({ [FILTER_KEY]: filterMode });
      }
      const prefs = stored[PANEL_PREFS_KEY] || stored[LEGACY_PANEL_PREFS_KEY] || {};
      safeOnlyFilter = Boolean(prefs.safeOnlyFilter);
      steamRankingSort = STEAM_RANKING_SORTS.has(prefs.steamRankingSort) ? prefs.steamRankingSort : "percentage";
      if (stored[PANEL_PREFS_KEY] === undefined) {
        await chrome.storage.local.set({
          [PANEL_PREFS_KEY]: { safeOnlyFilter, steamRankingSort }
        });
      }
      await globalThis.SXETrackedUI?.init();
    } catch (error) {
      if (isExtensionContextInvalidated(error)) return;
    }

    const currentAppId = getCurrentAppId();
    if (currentAppId) {
      const title = getCurrentGameTitle();
      if (title) createAppPanel({ title, appId: currentAppId, steamPrice: getCurrentSteamPriceDetails() });
      return;
    }

    ensureSteamFilterPanel();
    startCardObservers();
    scanSteamCards();
    setTimeout(scanSteamCards, 1200);
    schedulePageBackfill(2500);
  }

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[SETTINGS_KEY]?.newValue) {
      settings = { ...settings, ...changes[SETTINGS_KEY].newValue };
      applyAccessibilityClasses();
      const panel = document.getElementById(FILTER_PANEL_ID);
      if (panel) {
        for (const input of panel.querySelectorAll("[data-setting]")) input.value = String(settings[input.dataset.setting] || 0);
      }
      applySteamFilters();
      if (settings.autoCompare) schedulePageBackfill();
      else clearTimeout(pageBackfillTimer);
    }
    if (changes[FILTER_KEY]?.newValue) {
      const incomingMode = changes[FILTER_KEY].newValue;
      const nextMode = ["all", "review", "favorites", "eneba", "steam"].includes(incomingMode) ? incomingMode : "all";
      if (nextMode !== filterMode) {
        filterMode = nextMode;
        applySteamFilters();
      }
    }
    if (changes[PANEL_PREFS_KEY]?.newValue) {
      const prefs = changes[PANEL_PREFS_KEY].newValue;
      safeOnlyFilter = Boolean(prefs.safeOnlyFilter);
      steamRankingSort = STEAM_RANKING_SORTS.has(prefs.steamRankingSort) ? prefs.steamRankingSort : "percentage";
      const panel = document.getElementById(FILTER_PANEL_ID);
      if (panel) {
        panel.querySelector("[data-safe-toggle]").classList.toggle("active", safeOnlyFilter);
      }
      applySteamFilters();
    }
    if (Object.keys(changes).some((key) => key.startsWith(FAVORITE_PREFIX))) {
      Promise.all([...entriesByKey.values()].map((entry) => loadEntryFavorite(entry)))
        .finally(() => applySteamFilters());
    }
  });

  // v2.22.0 — Modo somente teclado: setas movem o foco entre os badges da
  // extensão, sem tocar na ordem de tabulação nativa da página da Steam.
  // Só age quando o foco já está em um dos nossos badges, então nunca
  // interfere na navegação normal do resto da página.
  document.addEventListener("keydown", (event) => {
    if (!settings.keyboardOnlyMode) return;
    if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(event.key)) return;
    const active = document.activeElement;
    if (!active?.classList?.contains(BADGE_CLASS)) return;
    const badges = [...document.querySelectorAll(`.${BADGE_CLASS}`)]
      .filter((badge) => badge.isConnected && badge.offsetParent !== null);
    const index = badges.indexOf(active);
    if (index === -1 || badges.length < 2) return;
    event.preventDefault();
    const direction = (event.key === "ArrowDown" || event.key === "ArrowRight") ? 1 : -1;
    const next = badges[(index + direction + badges.length) % badges.length];
    next.focus();
    next.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize);
  } else {
    initialize();
  }
})();
