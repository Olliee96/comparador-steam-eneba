const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
let dashboard = null;

// v2.23.0 — zoom do popup
const POPUP_ZOOM_KEY = "sxe_popup_zoom_v1";
const POPUP_ZOOM_MIN = 0.70;
const POPUP_ZOOM_MAX = 1.30;
const POPUP_ZOOM_STEP = 0.05;
let popupZoom = 1.0;

function applyPopupZoom(z) {
  popupZoom = Math.round(Math.max(POPUP_ZOOM_MIN, Math.min(POPUP_ZOOM_MAX, z)) / POPUP_ZOOM_STEP) * POPUP_ZOOM_STEP;
  document.documentElement.style.zoom = String(popupZoom);
  chrome.storage.local.set({ [POPUP_ZOOM_KEY]: popupZoom }).catch(() => {});
  const resetBtn = $("#zoomReset");
  if (resetBtn) resetBtn.textContent = Math.abs(popupZoom - 1.0) < 0.001 ? "A" : `${Math.round(popupZoom * 100)}%`;
  const outBtn = $("#zoomOut");
  const inBtn = $("#zoomIn");
  if (outBtn) outBtn.disabled = popupZoom <= POPUP_ZOOM_MIN;
  if (inBtn) inBtn.disabled = popupZoom >= POPUP_ZOOM_MAX;
}

async function loadPopupZoom() {
  try {
    const stored = await chrome.storage.local.get(POPUP_ZOOM_KEY);
    const saved = Number(stored[POPUP_ZOOM_KEY]);
    if (Number.isFinite(saved) && saved >= POPUP_ZOOM_MIN && saved <= POPUP_ZOOM_MAX) {
      applyPopupZoom(saved);
    }
  } catch (_) {}
}
let opportunityFilter = "all";
let viewedTrackingIds = new Set();
const VIEWED_STORAGE_KEY = "sxe_viewed_v1";

async function loadViewedIds() {
  try {
    const stored = await chrome.storage.local.get(VIEWED_STORAGE_KEY);
    viewedTrackingIds = new Set(Array.isArray(stored[VIEWED_STORAGE_KEY]) ? stored[VIEWED_STORAGE_KEY] : []);
  } catch (_) {
    viewedTrackingIds = new Set();
  }
}

async function markViewed(trackingId) {
  if (!trackingId || viewedTrackingIds.has(trackingId)) return;
  viewedTrackingIds.add(trackingId);
  try { await chrome.storage.local.set({ [VIEWED_STORAGE_KEY]: [...viewedTrackingIds].slice(-500) }); } catch (_) {}
}

const ONBOARDING_SEEN_KEY = "sxe_onboarding_seen_v1";

async function maybeShowOnboarding() {
  try {
    const stored = await chrome.storage.local.get(ONBOARDING_SEEN_KEY);
    if (!stored[ONBOARDING_SEEN_KEY]) $("#onboardingBanner").hidden = false;
  } catch (_) {}
}

function setStatus(message, error = false) {
  const element = $("#status");
  element.textContent = message || "";
  element.classList.toggle("error", error);
}

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

function normalize(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function formatBRLFromCents(cents) {
  if (cents === null || cents === undefined || cents === "" || !Number.isFinite(Number(cents))) return "—";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(cents) / 100);
}

function formatBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function formatDate(value) {
  if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(Number(value)));
}

async function send(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error || "A operação falhou.");
  return response;
}

const TAB_TIPS = {
  summary: "Aqui fica o essencial: quantos jogos você acompanha, próxima promoção e um botão pra ouvir tudo em áudio.",
  opportunities: "A extensão cruza preço, meta, histórico e segurança pra dizer o que vale comprar agora — não é só o mais barato.",
  favorites: "Ajuste alvos de preço, agrupe em coleções, marque como comprado e compare dois jogos no modo confronto.",
  purchases: "Sua retrospectiva: quanto economizou, termômetro de gasto do mês e a árvore que cresce com sua economia.",
  mappings: "Vínculos são correspondências confirmadas entre um produto da Eneba e o produto certo na Steam.",
  ignored: "Produtos que você marcou pra não serem consultados automaticamente.",
  reviews: "Comparações denunciadas ficam bloqueadas aqui até você revisar manualmente.",
  plan: "Acompanhe o valor que a extensão já está gerando pra você, mesmo no modo gratuito.",
  help: "Glossário, central de disputas e histórico de decisões — tudo o que não é preço, mas ajuda a comprar melhor.",
  settings: "Todo o comportamento da extensão é configurável aqui, incluindo acessibilidade e atalhos.",
  data: "Backup, exportação e limpeza seletiva dos seus dados — tudo fica só neste navegador.",
  diagnostics: "Registro técnico usado pra depurar problemas de detecção na Eneba."
};
const TAB_TIPS_SEEN_KEY = "sxe_tab_tips_seen_v1";
let tabTipsSeen = new Set();

async function loadTabTipsSeen() {
  try {
    const stored = await chrome.storage.local.get(TAB_TIPS_SEEN_KEY);
    tabTipsSeen = new Set(Array.isArray(stored[TAB_TIPS_SEEN_KEY]) ? stored[TAB_TIPS_SEEN_KEY] : []);
  } catch (_) {
    tabTipsSeen = new Set();
  }
}

function showTabTip(name) {
  const tip = $("#tabTip");
  if (!tip || tabTipsSeen.has(name) || !TAB_TIPS[name]) {
    if (tip) tip.hidden = true;
    return;
  }
  $("#tabTipText").textContent = TAB_TIPS[name];
  tip.hidden = false;
  tabTipsSeen.add(name);
  chrome.storage.local.set({ [TAB_TIPS_SEEN_KEY]: [...tabTipsSeen] }).catch(() => {});
}

function activateTab(name) {
  $$('[data-tab]').forEach((button) => button.classList.toggle("active", button.dataset.tab === name));
  $$('[data-panel]').forEach((panel) => panel.classList.toggle("active", panel.dataset.panel === name));
  showTabTip(name);
}

const FAVORITE_ORDER_KEY = "sxe_favorite_order_v1";
let favoriteOrder = [];

async function loadFavoriteOrder() {
  try {
    const stored = await chrome.storage.local.get(FAVORITE_ORDER_KEY);
    favoriteOrder = Array.isArray(stored[FAVORITE_ORDER_KEY]) ? stored[FAVORITE_ORDER_KEY] : [];
  } catch (_) {
    favoriteOrder = [];
  }
}

function sortByFavoriteOrder(favorites) {
  const rank = new Map(favoriteOrder.map((id, index) => [id, index]));
  return [...favorites].sort((a, b) => {
    const rankA = rank.has(a.trackingId) ? rank.get(a.trackingId) : Number.MAX_SAFE_INTEGER;
    const rankB = rank.has(b.trackingId) ? rank.get(b.trackingId) : Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    return Number(a.savedAt || 0) - Number(b.savedAt || 0);
  });
}

async function moveFavoritePriority(trackingId, direction) {
  const favorites = Array.isArray(dashboard?.trackedGames) ? dashboard.trackedGames : [];
  const ordered = sortByFavoriteOrder(favorites).map((item) => item.trackingId);
  const index = ordered.indexOf(trackingId);
  const swapWith = index + direction;
  if (index < 0 || swapWith < 0 || swapWith >= ordered.length) return;
  [ordered[index], ordered[swapWith]] = [ordered[swapWith], ordered[index]];
  favoriteOrder = ordered;
  try { await chrome.storage.local.set({ [FAVORITE_ORDER_KEY]: favoriteOrder }); } catch (_) {}
  renderFavorites();
}

function renderFavorites() {
  const favorites = sortByFavoriteOrder(Array.isArray(dashboard?.trackedGames) ? dashboard.trackedGames : []);
  const query = normalize($("#favoriteSearch").value);
  const group = $("#favoriteGroup").value;
  const groups = [...new Set(favorites.map((item) => item.group || "Geral"))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const current = $("#favoriteGroup").value;
  $("#favoriteGroup").innerHTML = '<option value="">Todos os grupos</option>' + groups.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join("");
  $("#favoriteGroup").value = groups.includes(current) ? current : group;

  const filtered = favorites.filter((favorite) => {
    const text = normalize(`${favorite.title} ${favorite.enebaTitle} ${favorite.group} ${(favorite.tags || []).join(" ")} ${favorite.note}`);
    return (!query || text.includes(query)) && (!group || (favorite.group || "Geral") === group);
  });
  const list = $("#favoriteList");
  if (!filtered.length) {
    list.innerHTML = '<div class="empty">Nenhum jogo acompanhado corresponde ao filtro.</div>';
    return;
  }
  const reviewText = (item) => item.review?.positivePercent == null
    ? "Sem avaliações"
    : `${Number(item.review.positivePercent)}% positivas • ${new Intl.NumberFormat("pt-BR").format(Number(item.review.totalReviews || 0))} avaliações`;
  const priceChange = (item) => {
    const cents = Number(item.priceChangeCents);
    if (!Number.isFinite(cents) || cents === 0) return "sem alteração";
    return cents < 0 ? `baixou ${formatBRLFromCents(Math.abs(cents))}` : `subiu ${formatBRLFromCents(cents)}`;
  };
  const matchLabel = (item) => {
    if (item.matchReviewRequired || item.matchStatus === "blocked") return ["blocked", "⚠ Comparação bloqueada"];
    if (item.matchStatus === "verified") return ["verified", "✓ Produto confirmado"];
    if (item.matchStatus === "safe") return ["safe", "✓ Correspondência segura"];
    if (item.matchStatus === "review") return ["review", "⚠ Revisar correspondência"];
    return ["pending", "Correspondência pendente"];
  };
  list.innerHTML = filtered.map((item, index) => `
    <article class="list-item tracked-item ${item.paused ? "paused" : ""}">
      <div class="tracked-cover">${item.coverUrl ? `<img src="${escapeHtml(item.coverUrl)}" alt="">` : "<span>🎮</span>"}</div>
      <div>
        <strong title="${escapeHtml(item.title || item.enebaTitle)}">${escapeHtml(item.title || item.enebaTitle || "Jogo")}</strong>
        <span>Steam <b>${formatBRLFromCents(item.steamPriceCents)}</b> • Eneba <b>${formatBRLFromCents(item.enebaEstimatedCents ?? item.enebaPriceCents)}</b></span>
        <small>${escapeHtml(reviewText(item))} • ${escapeHtml(priceChange(item))}${item.paused ? " • pausado" : ""}</small>
        <small class="match-status ${matchLabel(item)[0]}" title="${escapeHtml(item.matchReason || "")}">${escapeHtml(matchLabel(item)[1])}</small>
        ${item.note ? `<small>${escapeHtml(item.note)}</small>` : ""}
        <div class="chip-row">${(item.tags || []).map((tag) => `<span class="chip">${escapeHtml(tag)}</span>`).join("")}</div>
      </div>
      <div class="item-actions">
        <button type="button" data-move-favorite-up="${index}" title="Priorizar mais">↑</button>
        <button type="button" data-move-favorite-down="${index}" title="Priorizar menos">↓</button>
        <button type="button" data-open-favorite="${index}" title="Abrir melhor loja">↗</button>
        <button type="button" data-pause-favorite="${index}" title="${item.paused ? "Retomar" : "Pausar"}">${item.paused ? "▶" : "Ⅱ"}</button>
        <button type="button" data-report-favorite="${index}" class="review" title="Informar jogo, DLC ou edição incorreta">!</button>
        <button type="button" data-mark-purchased="${index}" title="Marcar como comprado">$</button>
        <button type="button" data-snapshot-favorite="${index}" title="Copiar snapshot do preço atual">📋</button>
        <button type="button" data-remove-favorite="${index}" class="danger" title="Remover">×</button>
      </div>
    </article>`).join("");
  for (const button of $$('[data-move-favorite-up]')) {
    button.addEventListener("click", () => {
      const item = filtered[Number(button.dataset.moveFavoriteUp)];
      if (item) moveFavoritePriority(item.trackingId, -1);
    });
  }
  for (const button of $$('[data-move-favorite-down]')) {
    button.addEventListener("click", () => {
      const item = filtered[Number(button.dataset.moveFavoriteDown)];
      if (item) moveFavoritePriority(item.trackingId, 1);
    });
  }
  for (const button of $$('[data-open-favorite]')) {
    button.addEventListener("click", () => {
      const item = filtered[Number(button.dataset.openFavorite)];
      const steam = Number(item?.steamPriceCents);
      const eneba = Number(item?.enebaEstimatedCents);
      const url = Number.isFinite(steam) && (!Number.isFinite(eneba) || steam <= eneba) ? item?.steamUrl : item?.enebaUrl;
      if (url) chrome.tabs.create({ url, active: true });
    });
  }
  for (const button of $$('[data-pause-favorite]')) {
    button.addEventListener("click", async () => {
      const item = filtered[Number(button.dataset.pauseFavorite)];
      await runAction(
        item.paused ? "Retomando acompanhamento…" : "Pausando acompanhamento…",
        () => send({ type: "SET_TRACKED_PAUSED", trackingId: item.trackingId, paused: !item.paused }),
        item.paused ? "Acompanhamento retomado." : "Acompanhamento pausado."
      );
    });
  }
  for (const button of $$('[data-remove-favorite]')) {
    button.addEventListener("click", async () => {
      const item = filtered[Number(button.dataset.removeFavorite)];
      await runAction("Removendo acompanhamento…", async () => send({ type: "REMOVE_TRACKED_GAME", trackingId: item.trackingId }), "Acompanhamento removido.");
    });
  }
  for (const button of $$('[data-report-favorite]')) {
    button.addEventListener("click", async () => {
      const item = filtered[Number(button.dataset.reportFavorite)];
      if (!item?.enebaUrl || item.matchReviewRequired) {
        setStatus("Este acompanhamento já está bloqueado ou ainda não possui oferta da Eneba.", true);
        return;
      }
      await runAction(
        "Bloqueando comparação suspeita…",
        () => send({
          type: "REPORT_MATCH_ISSUE",
          trackingId: item.trackingId,
          reason: "O usuário informou que pode ser outro jogo, DLC, pacote ou edição."
        }),
        "Comparação bloqueada e enviada para a seção Revisões."
      );
    });
  }
  for (const button of $$('[data-mark-purchased]')) {
    button.addEventListener("click", async () => {
      const item = filtered[Number(button.dataset.markPurchased)];
      const steam = Number(item?.steamPriceCents);
      const eneba = Number(item?.enebaEstimatedCents ?? item?.enebaPriceCents);
      const bestIsSteam = Number.isFinite(steam) && (!Number.isFinite(eneba) || steam <= eneba);
      const suggestedStore = bestIsSteam ? "Steam" : "Eneba";
      const suggestedPriceCents = bestIsSteam ? steam : eneba;
      const otherPriceCents = bestIsSteam ? eneba : steam;
      const input = window.prompt(
        `Preço pago em ${item.title || "este jogo"} (R$), na loja ${suggestedStore}:`,
        Number.isFinite(suggestedPriceCents) ? (suggestedPriceCents / 100).toFixed(2) : ""
      );
      if (input === null) return;
      const priceCents = Math.round(Number(String(input).replace(",", ".")) * 100);
      if (!Number.isFinite(priceCents) || priceCents <= 0) {
        setStatus("Preço inválido — a compra não foi registrada.", true);
        return;
      }
      await runAction(
        "Registrando compra…",
        () => send({
          type: "MARK_PURCHASED",
          purchase: {
            trackingId: item.trackingId,
            title: item.title || item.enebaTitle,
            coverUrl: item.coverUrl,
            store: suggestedStore,
            priceCents,
            otherStorePriceCents: Number.isFinite(otherPriceCents) ? otherPriceCents : null,
            appId: item.appId || null,
            purchasedAt: Date.now()
          }
        }),
        `Compra de ${item.title || "jogo"} registrada.`
      );
    });
  }
  for (const button of $$('[data-snapshot-favorite]')) {
    button.addEventListener("click", async () => {
      const item = filtered[Number(button.dataset.snapshotFavorite)];
      if (!item) return;
      const lines = [
        `${item.title || item.enebaTitle || "Jogo"}`,
        `Steam: ${formatBRLFromCents(item.steamPriceCents)}`,
        `Eneba: ${formatBRLFromCents(item.enebaEstimatedCents ?? item.enebaPriceCents)}`,
        `Registrado em: ${formatDate(Date.now())}`,
        item.steamUrl || item.enebaUrl || ""
      ].filter(Boolean);
      try {
        await navigator.clipboard.writeText(lines.join("\n"));
        setStatus("Snapshot do preço copiado — cole onde precisar como prova.");
      } catch (error) {
        setStatus(error?.message || "Não foi possível copiar o snapshot.", true);
      }
    });
  }
  renderConfrontPickers(favorites);
}

function renderConfrontPickers(favorites) {
  const selectA = $("#confrontA");
  const selectB = $("#confrontB");
  if (!selectA || !selectB) return;
  const previousA = selectA.value;
  const previousB = selectB.value;
  const options = ['<option value="">Escolha o jogo…</option>']
    .concat(favorites.map((item) => `<option value="${escapeHtml(item.trackingId)}">${escapeHtml(item.title || item.enebaTitle || "Jogo")}</option>`))
    .join("");
  selectA.innerHTML = options;
  selectB.innerHTML = options;
  if (favorites.some((item) => item.trackingId === previousA)) selectA.value = previousA;
  if (favorites.some((item) => item.trackingId === previousB)) selectB.value = previousB;
  renderConfrontResult(favorites);
}

let confrontPair = null;

function renderConfrontResult(favorites) {
  const container = $("#confrontResult");
  const exportButton = $("#exportConfrontImage");
  if (!container) return;
  const idA = $("#confrontA")?.value;
  const idB = $("#confrontB")?.value;
  if (!idA || !idB) {
    container.innerHTML = "";
    confrontPair = null;
    if (exportButton) exportButton.hidden = true;
    return;
  }
  const itemA = favorites.find((item) => item.trackingId === idA);
  const itemB = favorites.find((item) => item.trackingId === idB);
  if (!itemA || !itemB) {
    container.innerHTML = "";
    confrontPair = null;
    if (exportButton) exportButton.hidden = true;
    return;
  }
  confrontPair = [itemA, itemB];
  if (exportButton) exportButton.hidden = false;
  const row = (label, valueA, valueB) => `<tr><th>${escapeHtml(label)}</th><td>${valueA}</td><td>${valueB}</td></tr>`;
  container.innerHTML = `
    <table class="confront-table">
      <thead><tr><th></th><th>${escapeHtml(itemA.title || "Jogo A")}</th><th>${escapeHtml(itemB.title || "Jogo B")}</th></tr></thead>
      <tbody>
        ${row("Steam", formatBRLFromCents(itemA.steamPriceCents), formatBRLFromCents(itemB.steamPriceCents))}
        ${row("Eneba", formatBRLFromCents(itemA.enebaEstimatedCents ?? itemA.enebaPriceCents), formatBRLFromCents(itemB.enebaEstimatedCents ?? itemB.enebaPriceCents))}
        ${row("Desconto Steam", `${Number(itemA.steamDiscountPercent || 0)}%`, `${Number(itemB.steamDiscountPercent || 0)}%`)}
        ${row("Score", `${Number(itemA.opportunity?.opportunityScore || 0)}/100`, `${Number(itemB.opportunity?.opportunityScore || 0)}/100`)}
        ${row("Recomendação", escapeHtml(itemA.opportunity?.recommendationLabel || "—"), escapeHtml(itemB.opportunity?.recommendationLabel || "—"))}
        ${row("Avaliações", itemA.review?.positivePercent != null ? `${Number(itemA.review.positivePercent)}%` : "—", itemB.review?.positivePercent != null ? `${Number(itemB.review.positivePercent)}%` : "—")}
      </tbody>
    </table>`;
}

function exportConfrontImage() {
  if (!confrontPair) return;
  const [itemA, itemB] = confrontPair;
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0b1120";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 20px Arial";
  ctx.fillText("Steam × Eneba Pro — Confronto", 24, 40);
  ctx.font = "13px Arial";
  ctx.fillStyle = "#94a3b8";
  ctx.fillText(formatDate(Date.now()), 24, 62);

  const columns = [[itemA, 24], [itemB, 336]];
  for (const [item, x] of columns) {
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 16px Arial";
    ctx.fillText(String(item.title || "Jogo").slice(0, 28), x, 110);
    ctx.font = "14px Arial";
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText(`Steam: ${formatBRLFromCents(item.steamPriceCents)}`, x, 140);
    ctx.fillStyle = "#fde68a";
    ctx.fillText(`Eneba: ${formatBRLFromCents(item.enebaEstimatedCents ?? item.enebaPriceCents)}`, x, 164);
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`Desconto Steam: ${Number(item.steamDiscountPercent || 0)}%`, x, 188);
    ctx.fillText(`Score: ${Number(item.opportunity?.opportunityScore || 0)}/100`, x, 212);
    ctx.fillStyle = "#86efac";
    ctx.fillText(String(item.opportunity?.recommendationLabel || "—").slice(0, 30), x, 236);
  }

  const link = document.createElement("a");
  link.download = "confronto-steam-eneba.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}

const SAVINGS_TREE_STAGES = [
  [0, "🌱", "Marque compras para começar a crescer sua árvore."],
  [2000, "🌿", "Primeiros brotos de economia."],
  [10000, "🌳", "Sua árvore de economia está crescendo bem."],
  [50000, "🌲", "Uma árvore robusta — economia consistente."],
  [150000, "🌳🌲🌳", "Um pequeno bosque de economia!"]
];

function renderPurchases() {
  const stats = dashboard?.purchaseStats || {};
  const purchases = Array.isArray(stats.purchases) ? stats.purchases : [];

  $("#retroTotalSaved").textContent = formatBRLFromCents(stats.totalSavedCents || 0);
  $("#retroTotalSpent").textContent = formatBRLFromCents(stats.totalSpentCents || 0);
  $("#retroBestFind").textContent = stats.bestFind?.savedCents > 0
    ? `${stats.bestFind.title} (−${formatBRLFromCents(stats.bestFind.savedCents)})`
    : "—";
  $("#retroMonths").textContent = String(stats.monthsWithPurchase || 0);

  const thisMonth = Number(stats.thisMonthSpentCents || 0);
  const average = Number(stats.averageMonthlySpentCents || 0);
  const ratio = average > 0 ? thisMonth / average : (thisMonth > 0 ? 1.5 : 0);
  const fillPercent = Math.max(4, Math.min(100, Math.round(ratio * 100)));
  const fill = $("#thermometerFill");
  fill.style.width = `${fillPercent}%`;
  fill.classList.toggle("over", ratio > 1.15);
  $("#thermometerText").textContent = average > 0
    ? `${formatBRLFromCents(thisMonth)} este mês, contra média de ${formatBRLFromCents(average)}.`
    : `${formatBRLFromCents(thisMonth)} gastos este mês.`;

  const totalSaved = Number(stats.totalSavedCents || 0);
  let stage = SAVINGS_TREE_STAGES[0];
  for (const candidate of SAVINGS_TREE_STAGES) if (totalSaved >= candidate[0]) stage = candidate;
  $("#savingsTreeIcon").textContent = stage[1];
  $("#savingsTreeText").textContent = `${stage[2]} Total economizado: ${formatBRLFromCents(totalSaved)}.`;

  const list = $("#purchaseList");
  if (!purchases.length) {
    list.innerHTML = '<div class="empty">Nenhuma compra registrada ainda.</div>';
    return;
  }
  list.innerHTML = purchases.map((item) => {
    const deltaText = Number.isFinite(item.priceDeltaSincePurchase)
      ? (item.priceDeltaSincePurchase < 0
        ? `Hoje custaria ${formatBRLFromCents(Math.abs(item.priceDeltaSincePurchase))} a menos`
        : item.priceDeltaSincePurchase > 0
          ? `Hoje custaria ${formatBRLFromCents(item.priceDeltaSincePurchase)} a mais`
          : "Preço estável desde a compra")
      : "Sem preço atual disponível";
    return `
    <article class="list-item" data-purchase-id="${escapeHtml(item.id)}">
      <div>
        <strong title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</strong>
        <span>${escapeHtml(item.store)} • ${formatBRLFromCents(item.priceCents)} • ${formatDate(item.purchasedAt)}</span>
        <small>${escapeHtml(deltaText)}</small>
      </div>
      <div class="item-actions">
        <button type="button" data-remove-purchase="${escapeHtml(item.id)}" class="danger" title="Remover">×</button>
      </div>
    </article>`;
  }).join("");
  for (const button of $$('[data-remove-purchase]')) {
    button.addEventListener("click", async () => {
      const id = button.dataset.removePurchase;
      await runAction("Removendo compra…", () => send({ type: "REMOVE_PURCHASE", id }), "Compra removida.");
    });
  }
}

function renderMappings() {
  const items = Array.isArray(dashboard?.mappings) ? dashboard.mappings : [];
  const query = normalize($("#mappingSearch").value);
  const filtered = items.filter((item) => !query || normalize(`${item.enebaTitle} ${item.selected?.title}`).includes(query));
  $("#mappingList").innerHTML = filtered.length ? filtered.map((item, index) => `
    <article class="list-item"><div><strong>${escapeHtml(item.enebaTitle || item.productKey)}</strong><span>→ ${escapeHtml(item.selected?.title || "Steam")}</span><small>Salvo em ${formatDate(item.savedAt)}</small></div><div class="item-actions"><button type="button" data-open-map="${index}">↗</button><button type="button" class="danger" data-remove-map="${index}">×</button></div></article>`).join("") : '<div class="empty">Nenhum vínculo salvo.</div>';
  $$('[data-open-map]').forEach((button) => button.addEventListener("click", () => {
    const url = filtered[Number(button.dataset.openMap)]?.selected?.url;
    if (url) chrome.tabs.create({ url, active: true });
  }));
  $$('[data-remove-map]').forEach((button) => button.addEventListener("click", async () => {
    const item = filtered[Number(button.dataset.removeMap)];
    await runAction("Removendo vínculo…", () => send({ type: "REMOVE_MAPPING_BY_KEY", storageKey: item.storageKey }), "Vínculo removido.");
  }));
}

function renderIgnored() {
  const items = Array.isArray(dashboard?.ignored) ? dashboard.ignored : [];
  const query = normalize($("#ignoredSearch").value);
  const filtered = items.filter((item) => !query || normalize(`${item.enebaTitle} ${item.productKey}`).includes(query));
  $("#ignoredList").innerHTML = filtered.length ? filtered.map((item, index) => `
    <article class="list-item"><div><strong>${escapeHtml(item.enebaTitle || item.productKey)}</strong><small>Ignorado em ${formatDate(item.savedAt)}</small></div><div class="item-actions"><button type="button" data-restore-ignore="${index}">Reativar</button></div></article>`).join("") : '<div class="empty">Nenhum produto ignorado.</div>';
  $$('[data-restore-ignore]').forEach((button) => button.addEventListener("click", async () => {
    const item = filtered[Number(button.dataset.restoreIgnore)];
    await runAction("Reativando produto…", () => send({ type: "REMOVE_IGNORED_BY_KEY", storageKey: item.storageKey }), "Produto reativado.");
  }));
}

function renderReports() {
  const reports = Array.isArray(dashboard?.matchReports) ? dashboard.matchReports : [];
  const list = $("#reportList");
  if (!list) return;
  list.innerHTML = reports.length ? reports.map((item, index) => `
    <article class="list-item report-item">
      <div>
        <strong>${escapeHtml(item.title || item.steamTitle || "Jogo")}</strong>
        <span>Steam: ${escapeHtml(item.steamTitle || "—")}</span>
        <span>Eneba denunciada: ${escapeHtml(item.enebaTitle || "—")}</span>
        <small class="report-warning">${escapeHtml(item.reason || "Comparação marcada como incorreta.")}</small>
        <small>Registrado em ${formatDate(item.reportedAt)}</small>
      </div>
      <div class="item-actions report-actions">
        <button type="button" data-report-steam="${index}" title="Abrir Steam">S</button>
        <button type="button" data-report-eneba="${index}" title="Abrir oferta denunciada">E</button>
        <button type="button" data-report-resolve="${index}" class="secondary" title="Pesquisar novamente">↻</button>
      </div>
    </article>`).join("") : '<div class="empty">Nenhuma comparação aguardando revisão.</div>';
  $$('[data-report-steam]').forEach((button) => button.addEventListener("click", () => {
    const url = reports[Number(button.dataset.reportSteam)]?.steamUrl;
    if (url) chrome.tabs.create({ url, active: true });
  }));
  $$('[data-report-eneba]').forEach((button) => button.addEventListener("click", () => {
    const url = reports[Number(button.dataset.reportEneba)]?.enebaUrl;
    if (url) chrome.tabs.create({ url, active: true });
  }));
  $$('[data-report-resolve]').forEach((button) => button.addEventListener("click", async () => {
    const report = reports[Number(button.dataset.reportResolve)];
    await runAction(
      "Reavaliando produto e edição…",
      () => send({ type: "RESOLVE_MATCH_REPORT", storageKey: report.storageKey }),
      "Revisão encerrada. A correspondência foi pesquisada novamente."
    );
  }));
}

const READABLE_LABELS = {
  "Boa hora para comprar": "Compre agora",
  "Continue acompanhando": "Espere um pouco",
  "Aguarde um preço válido": "Ainda sem preço",
  "Melhor esperar": "Não compre ainda",
  "Oferta forte agora": "Boa oferta agora",
  "Revise antes de comprar": "Confira antes"
};

const READABLE_REASON_RULES = [
  [/^O preço caiu (.+?) desde a última atualização\.$/, "Caiu $1."],
  [/^O preço baixou (.+?)\.$/, "Caiu $1."],
  [/^(.+?) oferece (\d+)% de economia\.$/, "$1 está $2% mais barato."],
  [/^O preço atual está (\d+)% acima do menor registrado\.$/, "Está $1% mais caro que o menor preço já visto."],
  [/^Este é o menor preço registrado localmente\.$/, "É o menor preço já visto."],
  [/^O preço está no menor valor registrado\.$/, "É o menor preço já visto."],
  [/^A Steam está com (\d+)% de desconto\.$/, "A Steam está $1% mais barata."],
  [/^A melhor loja está (\d+)% mais barata\.$/, "É $1% mais barato na outra loja."],
  [/^Ainda faltam queda, meta ou histórico suficiente para recomendar a compra\.$/, "Ainda não há motivo forte para comprar."]
];

function readableLabel(label) {
  if (!dashboard?.settings?.readableMode) return label;
  return READABLE_LABELS[label] || label;
}

function readableReason(text) {
  if (!dashboard?.settings?.readableMode) return text;
  for (const [pattern, replacement] of READABLE_REASON_RULES) {
    if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  return text;
}

const DEMO_OPPORTUNITIES = [
  {
    trackingId: "demo-1", title: "Jogo de Exemplo: Aventura Épica", opportunityScore: 88,
    recommendation: "buy", recommendationLabel: "Boa hora para comprar", safeMatch: true,
    bestStore: "Eneba", bestPriceCents: 3990, bestUrl: "",
    targetReached: true, historicalLow: true, priceDropCents: 1000, savingsPercent: 22,
    reasons: ["Este é o menor preço registrado localmente.", "Eneba oferece 22% de economia."],
    historyRecords: 12, historicalLowCents: 3990
  },
  {
    trackingId: "demo-2", title: "Jogo de Exemplo: Estratégia Cósmica", opportunityScore: 54,
    recommendation: "watch", recommendationLabel: "Continue acompanhando", safeMatch: true,
    bestStore: "Steam", bestPriceCents: 8990, bestUrl: "",
    targetReached: false, historicalLow: false, priceDropCents: 0, savingsPercent: 0,
    reasons: ["Ainda faltam queda, meta ou histórico suficiente para recomendar a compra."],
    historyRecords: 4
  },
  {
    trackingId: "demo-3", title: "Jogo de Exemplo: Corrida Neon", opportunityScore: 20,
    recommendation: "review", recommendationLabel: "Revise antes de comprar", safeMatch: false,
    bestStore: "Eneba", bestPriceCents: 1990, bestUrl: "",
    targetReached: false, historicalLow: false, priceDropCents: 0, savingsPercent: 0,
    reasons: ["A correspondência ainda não está segura."],
    historyRecords: 0
  }
];

function renderOpportunities() {
  const realItems = Array.isArray(dashboard?.opportunities) ? dashboard.opportunities : [];
  const isDemo = dashboard?.settings?.demoMode === true && realItems.length === 0;
  const items = isDemo ? DEMO_OPPORTUNITIES : realItems;
  const demoBanner = $("#demoModeBanner");
  if (demoBanner) demoBanner.hidden = !isDemo;
  const summary = dashboard?.opportunitySummary || {};
  const potentialSavings = Math.max(0, Number(summary.potentialSavingsCents || 0));
  const planReturn = Math.max(0, Number(summary.planReturnMultiple || 0));
  $("#valuePotentialSavings").textContent = formatBRLFromCents(potentialSavings);
  $("#valuePlanReturn").textContent = `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(planReturn)}×`;
  $("#valueSmartTargets").textContent = String(summary.smartTargetsAvailable || 0);
  $("#oppBuyCount").textContent = String(summary.buy || 0);
  $("#oppDropCount").textContent = String(summary.dropped || 0);
  $("#oppTargetCount").textContent = String(summary.targetReached || 0);
  $("#oppLowCount").textContent = String(summary.historicalLow || 0);
  $$("[data-opportunity-filter]").forEach((button) => {
    button.classList.toggle("active", button.dataset.opportunityFilter === opportunityFilter);
  });

  const filtered = items.filter((item) => {
    if (opportunityFilter === "buy") return item.recommendation === "buy";
    if (opportunityFilter === "dropped") return Number(item.priceDropCents || 0) > 0;
    if (opportunityFilter === "target") return item.targetReached === true;
    if (opportunityFilter === "low") return item.historicalLow === true;
    if (opportunityFilter === "review") return item.recommendation === "review";
    return true;
  });
  const list = $("#opportunityList");
  if (!filtered.length) {
    list.innerHTML = items.length
      ? '<div class="empty">Nenhuma oportunidade corresponde a este filtro.</div>'
      : '<div class="empty">Acompanhe jogos para receber recomendações de compra.</div>';
    return;
  }

  const decisionIcon = (item) => ({
    buy: "✓",
    wait: "⌛",
    watch: "○",
    review: "⚠"
  })[item.recommendation] || "○";
  list.innerHTML = filtered.map((item, index) => {
    const discount = item.discountReality || {};
    const suspicious = item.suspiciousPattern || {};
    const signals = [
      item.targetReached ? '<span class="target">Meta atingida</span>' : "",
      item.historicalLow ? '<span class="low">Menor histórico</span>' : "",
      Number(item.priceDropCents || 0) > 0 ? `<span class="drop">Caiu ${formatBRLFromCents(item.priceDropCents)}</span>` : "",
      Number(item.savingsPercent || 0) > 0 ? `<span>${Number(item.savingsPercent)}% de economia</span>` : "",
      discount.inflated ? `<span class="inflated" title="Desconto anunciado de ${discount.advertisedDiscountPercent}%, mas ${discount.realDiscountPercent}% frente à média real dos últimos 90 dias">Desconto inflado</span>` : "",
      suspicious.flagged ? `<span class="inflated" title="Preço atual ${formatBRLFromCents(suspicious.currentCents)} foge do padrão histórico (média ${formatBRLFromCents(suspicious.averageCents)})">Padrão suspeito</span>` : ""
    ].filter(Boolean).join("");
    const history = Number(item.historyRecords || 0) > 0
      ? `Menor registrado: ${formatBRLFromCents(item.historicalLowCents)} • ${Number(item.historyRecords)} registros`
      : "Histórico ainda insuficiente";
    const discountRealityLine = discount.available
      ? `Desconto real (90d): ${discount.realDiscountPercent}% • anunciado: ${discount.advertisedDiscountPercent}% • média: ${formatBRLFromCents(discount.avgPriceCents90d)}`
      : "";
    const smart = item.smartTarget || {};
    const smartTarget = smart.available
      ? `<div class="smart-target ${smart.applied ? "applied" : ""}">
          <div>
            <span>META INTELIGENTE <em>PRO</em></span>
            <strong>${formatBRLFromCents(smart.suggestedCents)}</strong>
            <small>Confiança ${escapeHtml(smart.confidence || "inicial")} • ${escapeHtml(smart.basis || "")}</small>
          </div>
          <button type="button"
            ${smart.applied ? "disabled" : ""}
            ${dashboard?.plan?.proAccess
              ? `data-apply-smart-target="${index}"`
              : `data-open-smart-plan="${index}"`}>
            ${smart.applied ? "Meta ativa" : (dashboard?.plan?.proAccess ? "Aplicar meta" : "Conhecer Pro")}
          </button>
        </div>`
      : "";
    const viewed = dashboard?.settings?.viewedDimming !== false && viewedTrackingIds.has(item.trackingId);
    return `
      <article class="opportunity-card ${escapeHtml(item.recommendation || "watch")} ${viewed ? "viewed" : ""}">
        ${viewed ? '<span class="viewed-badge">já visto</span>' : ""}
        <div class="opportunity-cover">${item.coverUrl ? `<img src="${escapeHtml(item.coverUrl)}" alt="">` : "<span>🎮</span>"}</div>
        <div class="opportunity-main">
          <div class="opportunity-title">
            <strong title="${escapeHtml(item.title)}">${escapeHtml(item.title || "Jogo")}</strong>
            <em>${Number(item.opportunityScore || 0)}/100</em>
          </div>
          <div class="opportunity-decision ${escapeHtml(item.recommendation || "watch")}">
            <b>${decisionIcon(item)}</b>
            <span><strong>${escapeHtml(readableLabel(item.recommendationLabel || "Continue acompanhando"))}</strong><small>${escapeHtml(item.safeMatch ? "Correspondência segura" : "Preço bloqueado até revisão")}</small></span>
          </div>
          <div class="opportunity-price">
            <span>${escapeHtml(item.bestStore || "Sem preço")}</span>
            <strong>${formatBRLFromCents(item.bestPriceCents)}</strong>
          </div>
          <div class="opportunity-signals">${signals}</div>
          <ul>${(item.reasons || []).map((reason) => `<li>${escapeHtml(readableReason(reason))}</li>`).join("")}</ul>
          <small class="opportunity-history">${escapeHtml(history)}</small>
          ${discountRealityLine ? `<small class="opportunity-discount-reality ${discount.inflated ? "inflated" : ""}">${escapeHtml(discountRealityLine)}</small>` : ""}
          ${smartTarget}
        </div>
        <button type="button" data-open-opportunity="${index}" ${item.bestUrl ? "" : "disabled"}>Abrir melhor preço</button>
      </article>`;
  }).join("");
  $$("[data-open-opportunity]").forEach((button) => button.addEventListener("click", () => {
    const item = filtered[Number(button.dataset.openOpportunity)];
    if (item?.bestUrl) chrome.tabs.create({ url: item.bestUrl, active: true });
    markViewed(item?.trackingId);
  }));
  $$("[data-apply-smart-target]").forEach((button) => button.addEventListener("click", async () => {
    const item = filtered[Number(button.dataset.applySmartTarget)];
    await runAction(
      "Calculando e aplicando a Meta Inteligente…",
      () => send({ type: "APPLY_SMART_TARGET", trackingId: item.trackingId }),
      (response) => `Meta de ${formatBRLFromCents(response.target?.suggestedCents)} aplicada a ${item.title}.`
    );
  }));
  $$("[data-open-smart-plan]").forEach((button) => button.addEventListener("click", () => {
    activateTab("plan");
    setStatus("A Meta Inteligente faz parte do Plano Pro.");
  }));
}

function renderGenreHeatmap() {
  const genres = Array.isArray(dashboard?.genreHeatmap) ? dashboard.genreHeatmap : [];
  const list = $("#genreHeatmapList");
  if (!list) return;
  if (!genres.length) {
    list.innerHTML = '<div class="empty">Ainda não há histórico local suficiente para cruzar gênero e sazonalidade.</div>';
    return;
  }
  list.innerHTML = genres.map((item) => `
    <div class="genre-heatmap-item">
      <span>${escapeHtml(item.genre)}</span>
      <strong>${escapeHtml(item.cheapestMonth)}</strong>
      <small>${formatBRLFromCents(item.cheapestMonthAvgCents)} em média • ${Number(item.monthsWithData)} meses com dados</small>
    </div>`).join("");
}

function renderDecisionLog() {
  const list = $("#decisionLogList");
  if (!list) return;
  const entries = Array.isArray(dashboard?.decisionLog) ? dashboard.decisionLog : [];
  if (!entries.length) {
    list.innerHTML = '<div class="empty">Nenhuma decisão registrada ainda.</div>';
    return;
  }
  list.innerHTML = entries.map((entry) => {
    const text = entry.kind === "purchase"
      ? `Comprou ${entry.data?.title || "um jogo"} por ${formatBRLFromCents(entry.data?.priceCents)}.`
      : `Decidiu esperar ${entry.data?.title || "um jogo"} (estava ${formatBRLFromCents(entry.data?.priceCents)}).`;
    return `<div class="decision-log-item"><span>${formatDate(entry.at)}</span><p>${escapeHtml(text)}</p></div>`;
  }).join("");
}

function renderDiagnostics() {
  const logs = Array.isArray(dashboard?.diagnostics) ? dashboard.diagnostics : [];
  const selector = logs.find((item) => item.event === "eneba_selector_health");
  const healthy = Number(selector?.data?.steamEntries || 0) > 0;
  $("#headerHealth").textContent = selector ? (healthy ? `Eneba OK: ${selector.data.steamEntries} cards` : "Seletores precisam revisão") : "Sem teste recente";
  $("#diagnosticSummary").textContent = logs.length ? `${logs.length} logs recentes. Último: ${formatDate(logs[0].at)}.` : "Nenhum diagnóstico registrado.";
  $("#diagnosticList").innerHTML = logs.length ? logs.map((item) => `<article class="diag ${escapeHtml(item.level || "info")}"><strong>${escapeHtml(item.event || "evento")}</strong><span>${escapeHtml(item.level || "info")} • ${formatDate(item.at)}</span><code>${escapeHtml(JSON.stringify(item.data || {}, null, 2))}</code></article>`).join("") : '<div class="empty">O diagnóstico aparecerá após abrir a Eneba.</div>';
}

const SHORTCUT_FIELDS = {
  shortcutFilterAll: "filterAll",
  shortcutFilterExcellent: "filterExcellent",
  shortcutFilterGood: "filterGood",
  shortcutFilterRegular: "filterRegular",
  shortcutFilterReview: "filterReview",
  shortcutFocusSearch: "focusSearch",
  shortcutTogglePause: "togglePause",
  shortcutJumpToBestDeal: "jumpToBestDeal"
};

function setForm(settings) {
  const values = ["feePercent", "compareMode", "minSavings", "minPrice", "maxPrice", "minSteamDiscount", "badgeMode", "alertIntervalHours", "maxHistory", "quietStart", "quietEnd", "notificationCooldownHours", "popupDensity", "cardLayout", "colorScheme", "manualStartScope"];
  values.forEach((key) => { const element = $(`#${key}`); if (element) element.value = String(settings[key] ?? ""); });
  $("#monthlyBudget").value = Number(settings.monthlyBudgetCents || 0) > 0 ? String(Number(settings.monthlyBudgetCents) / 100) : "";
  $("#accentColor").value = /^#[0-9a-fA-F]{6}$/.test(settings.accentColor || "") ? settings.accentColor : "#22c55e";
  $("#paymentFeePix").value = String(Number(settings.paymentMethodFees?.pix || 0));
  $("#paymentFeeCartao").value = String(Number(settings.paymentMethodFees?.cartao || 0));
  $("#paymentFeeBoleto").value = String(Number(settings.paymentMethodFees?.boleto || 0));
  ["manualStart", "autoCompare", "visibleOnly", "historyEnabled", "alertsEnabled", "quietHoursEnabled", "hideUnavailable", "hideRisky", "scepticMode", "colorblindSafe", "readableMode", "fullNarrationMode", "saleCalendarRemindersEnabled", "highContrastMode", "largeTextMode", "textOnlyMode", "reduceMotion", "minimalMode", "shapeIndicators", "hideUrgencyMode", "beginnerMode", "viewedDimming", "iconBadgeEnabled", "dyslexiaFont", "demoMode", "keyboardOnlyMode", "hapticFeedback", "diagnosticsEnabled"].forEach((key) => { const element = $(`#${key}`); if (element) element.checked = settings[key] === true; });
  Object.entries(SHORTCUT_FIELDS).forEach(([fieldId, shortcutKey]) => {
    const element = $(`#${fieldId}`);
    if (element) element.value = String(settings.shortcuts?.[shortcutKey] ?? "");
  });
}

function renderPlan(plan = {}, trackedCount = 0) {
  const count = Number(plan.trackedCount ?? trackedCount ?? 0);
  const limit = plan.trackedLimit === null || plan.trackedLimit === undefined || plan.trackedLimit === ""
    ? null
    : (Number.isFinite(Number(plan.trackedLimit)) ? Number(plan.trackedLimit) : null);
  const statusLabels = {
    active: "ATIVO",
    trial: "TESTE ATIVO",
    grace: "PAGAMENTO PENDENTE",
    expired: "EXPIRADO"
  };
  $("#planName").textContent = plan.displayName || "Modo Fundador";
  $("#planStatus").textContent = statusLabels[plan.status] || "ATIVO";
  $("#planUsage").textContent = String(count);
  $("#planLimit").textContent = limit === null ? " / ilimitado" : ` / ${limit}`;
  $("#planProgress").style.width = limit === null
    ? "100%"
    : `${Math.min(100, Math.round((count / Math.max(1, limit)) * 100))}%`;

  if (plan.plan === "free" || plan.proAccess === false) {
    $("#planEyebrow").textContent = "PLANO ATUAL";
    $("#planDescription").textContent = "Comparação segura com os recursos essenciais para começar.";
    $("#planUsageHelp").textContent = plan.canAddTrackedGame
      ? `Você ainda pode acompanhar ${Number(plan.remainingTracked || 0)} jogo(s).`
      : "O limite foi atingido. Os jogos atuais permanecem salvos.";
  } else {
    $("#planEyebrow").textContent = plan.plan === "founder" ? "ACESSO ATUAL" : "PLANO ATUAL";
    $("#planDescription").textContent = plan.plan === "founder"
      ? "Todos os recursos atuais permanecem liberados durante a preparação comercial."
      : "Recursos avançados e acompanhamentos ilimitados estão liberados.";
    $("#planUsageHelp").textContent = plan.plan === "founder"
      ? "Seu acesso de fundador não limita a lista."
      : "Seu plano permite acompanhamentos ilimitados.";
  }
}

function renderCommercialValue(summary = {}) {
  const tracked = Number(summary.tracked || 0);
  const savings = Math.max(0, Number(summary.potentialSavingsCents || 0));
  const planPrice = Math.max(1, Number(summary.monthlyPlanPriceCents || 990));
  const multiple = Math.round((savings / planPrice) * 10) / 10;
  $("#planPotentialSavings").textContent = formatBRLFromCents(savings);
  $("#planReturnBadge").textContent = `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(multiple)}× o plano`;
  if (!tracked) {
    $("#planValueMessage").textContent = "Acompanhe jogos para medir quanto a comparação pode evitar de gasto.";
  } else if (savings >= planPrice) {
    $("#planValueMessage").textContent = `A diferença atual entre as lojas equivale a ${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(multiple)} mensalidade(s) planejada(s) do Pro.`;
  } else if (savings > 0) {
    $("#planValueMessage").textContent = `A comparação já identificou ${formatBRLFromCents(savings)} de diferença entre lojas nos seus jogos.`;
  } else {
    $("#planValueMessage").textContent = "Continue acompanhando: o painel mostrará o retorno quando surgir diferença entre as lojas.";
  }
}

function renderDashboard(data) {
  dashboard = data;
  const summary = data.summary || {};
  $("#statFavorites").textContent = String(summary.tracked || 0);
  $("#statMappings").textContent = String(summary.mappings || 0);
  $("#statHistory").textContent = String(summary.histories || 0);
  $("#statRecords").textContent = String(summary.historyRecords || 0);
  $("#statIgnored").textContent = String(summary.ignored || 0);
  $("#statReports").textContent = String(summary.matchReports || 0);
  $("#statSafeMatches").textContent = String(summary.safeMatches || 0);
  $("#statBuyOpportunities").textContent = String(summary.buyOpportunities || 0);
  $("#statStorage").textContent = formatBytes(summary.storageBytes);
  $("#statSchema").textContent = `v${data.schemaVersion || 1}`;
  const nextSale = data.nextSale;
  $("#nextSaleSummary").textContent = nextSale
    ? (nextSale.daysUntil <= 0
      ? `${nextSale.name} deve estar rolando agora, com base no padrão histórico.`
      : `${nextSale.name} em cerca de ${nextSale.daysUntil} dia${nextSale.daysUntil === 1 ? "" : "s"} (data aproximada, baseada em anos anteriores).`)
    : "Sem dados de calendário disponíveis.";
  const settings = data.settings || {};
  const budgetCents = Number(settings.monthlyBudgetCents || 0);
  const budgetCard = $("#budgetCard");
  if (budgetCard) {
    if (budgetCents > 0) {
      budgetCard.hidden = false;
      const spentCents = Number(data.purchaseStats?.thisMonthSpentCents || 0);
      const ratio = spentCents / budgetCents;
      const fill = $("#budgetFill");
      fill.style.width = `${Math.max(4, Math.min(100, Math.round(ratio * 100)))}%`;
      fill.classList.toggle("over", ratio > 1);
      $("#budgetText").textContent = `${formatBRLFromCents(spentCents)} de ${formatBRLFromCents(budgetCents)} usados este mês.`;
    } else {
      budgetCard.hidden = true;
    }
  }
  $("#modeSummary").textContent = settings.compareMode === "estimated"
    ? `Preço Eneba com taxa estimada de ${Number(settings.feePercent || 0)}%, economia mínima de ${formatBRLFromCents(Number(settings.minSavings || 0) * 100)} e desconto Steam mínimo de ${Number(settings.minSteamDiscount || 0)}%.`
    : `Preço anunciado da Eneba, economia mínima de ${formatBRLFromCents(Number(settings.minSavings || 0) * 100)} e desconto Steam mínimo de ${Number(settings.minSteamDiscount || 0)}%.`;
  renderPlan(data.plan || {}, summary.tracked || 0);
  renderCommercialValue({
    ...data.opportunitySummary,
    tracked: summary.tracked
  });
  setForm(settings);
  document.body.classList.toggle("sxe-colorblind-safe", settings.colorblindSafe === true);
  document.body.classList.toggle("sxe-readable-mode", settings.readableMode === true);
  document.body.classList.toggle("sxe-high-contrast", settings.highContrastMode === true);
  document.body.classList.toggle("sxe-large-text", settings.largeTextMode === true);
  document.body.classList.toggle("sxe-text-only", settings.textOnlyMode === true);
  document.body.classList.toggle("sxe-reduce-motion", settings.reduceMotion === true);
  document.body.classList.toggle("sxe-minimal-mode", settings.minimalMode === true);
  document.body.classList.toggle("sxe-shape-indicators", settings.shapeIndicators === true);
  document.body.classList.toggle("sxe-hide-urgency", settings.hideUrgencyMode === true);
  document.body.classList.toggle("sxe-beginner-mode", settings.beginnerMode === true);
  document.body.classList.toggle("sxe-density-compact", settings.popupDensity === "compact");
  document.body.classList.toggle("sxe-layout-list", settings.cardLayout === "list");
  document.body.classList.remove("sxe-theme-light", "sxe-theme-auto");
  if (settings.colorScheme === "light") document.body.classList.add("sxe-theme-light");
  else if (settings.colorScheme === "auto") document.body.classList.add("sxe-theme-auto");
  document.body.classList.toggle("sxe-dyslexia-font", settings.dyslexiaFont === true);
  if (settings.accentColor && !settings.colorblindSafe) {
    document.documentElement.style.setProperty("--sxe-accent-override", settings.accentColor);
    document.body.classList.add("sxe-custom-accent");
  } else {
    document.documentElement.style.removeProperty("--sxe-accent-override");
    document.body.classList.remove("sxe-custom-accent");
  }
  renderFavorites();
  renderPurchases();
  renderGenreHeatmap();
  renderDecisionLog();
  renderMappings();
  renderIgnored();
  renderReports();
  renderOpportunities();
  renderDiagnostics();
}

function setItadForm(config = {}) {
  const enabled = $("#itadEnabled");
  const months = $("#itadMonths");
  const apiKey = $("#itadApiKey");
  if (enabled) enabled.value = config.enabled === true ? "true" : "false";
  if (months) months.value = String(config.months || 24);
  if (apiKey) apiKey.value = config.apiKey || "";
}

function getItadConfigFromForm() {
  return {
    enabled: $("#itadEnabled")?.value === "true",
    months: Number($("#itadMonths")?.value || 24),
    apiKey: $("#itadApiKey")?.value || ""
  };
}

async function loadDashboard() {
  const [response, itadResponse] = await Promise.all([
    send({ type: "GET_DASHBOARD_DATA" }),
    send({ type: "GET_ITAD_CONFIG" })
  ]);
  renderDashboard(response);
  setItadForm(itadResponse.config || {});
}

async function runAction(pending, operation, success) {
  try {
    setStatus(pending);
    const result = await operation();
    await loadDashboard();
    setStatus(typeof success === "function" ? success(result) : success);
    return result;
  } catch (error) {
    setStatus(error.message, true);
    return null;
  }
}

function getSettingsFromForm() {
  const number = (id) => Number($(`#${id}`).value || 0);
  return {
    feePercent: number("feePercent"), compareMode: $("#compareMode").value, minSavings: number("minSavings"),
    minPrice: number("minPrice"), maxPrice: number("maxPrice"), minSteamDiscount: number("minSteamDiscount"),
    badgeMode: $("#badgeMode").value, alertIntervalHours: number("alertIntervalHours"), maxHistory: number("maxHistory"),
    popupDensity: $("#popupDensity").value, cardLayout: $("#cardLayout").value, colorScheme: $("#colorScheme").value,
    quietStart: number("quietStart"), quietEnd: number("quietEnd"), notificationCooldownHours: number("notificationCooldownHours"),
    manualStart: $("#manualStart").checked, manualStartScope: $("#manualStartScope").value,
    autoCompare: $("#autoCompare").checked, visibleOnly: $("#visibleOnly").checked, historyEnabled: $("#historyEnabled").checked,
    alertsEnabled: $("#alertsEnabled").checked, quietHoursEnabled: $("#quietHoursEnabled").checked,
    hideUnavailable: $("#hideUnavailable").checked, hideRisky: $("#hideRisky").checked, scepticMode: $("#scepticMode").checked,
    colorblindSafe: $("#colorblindSafe").checked, readableMode: $("#readableMode").checked,
    fullNarrationMode: $("#fullNarrationMode").checked,
    saleCalendarRemindersEnabled: $("#saleCalendarRemindersEnabled").checked,
    highContrastMode: $("#highContrastMode").checked, largeTextMode: $("#largeTextMode").checked,
    textOnlyMode: $("#textOnlyMode").checked, reduceMotion: $("#reduceMotion").checked,
    minimalMode: $("#minimalMode").checked, shapeIndicators: $("#shapeIndicators").checked,
    hideUrgencyMode: $("#hideUrgencyMode").checked, beginnerMode: $("#beginnerMode").checked,
    viewedDimming: $("#viewedDimming").checked, iconBadgeEnabled: $("#iconBadgeEnabled").checked,
    monthlyBudgetCents: Math.round(Number($("#monthlyBudget").value || 0) * 100),
    accentColor: $("#accentColor").value === "#22c55e" ? "" : $("#accentColor").value,
    dyslexiaFont: $("#dyslexiaFont").checked, demoMode: $("#demoMode").checked,
    keyboardOnlyMode: $("#keyboardOnlyMode").checked,
    hapticFeedback: $("#hapticFeedback").checked,
    paymentMethodFees: {
      pix: Number($("#paymentFeePix").value || 0),
      cartao: Number($("#paymentFeeCartao").value || 0),
      boleto: Number($("#paymentFeeBoleto").value || 0)
    },
    diagnosticsEnabled: $("#diagnosticsEnabled").checked,
    shortcuts: Object.fromEntries(Object.entries(SHORTCUT_FIELDS).map(([fieldId, shortcutKey]) => [shortcutKey, $(`#${fieldId}`).value]))
  };
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function getExportData() {
  return (await send({ type: "EXPORT_DATA" })).exportData;
}

function favoritesFromExport(data) {
  return Object.entries(data.data || {}).filter(([key]) => key.startsWith("sxe_tracked_v1_")).map(([, value]) => value);
}

function csvFromFavorites(favorites) {
  const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const rows = [["Jogo", "Grupo", "Tags", "Alvo", "Steam", "Eneba", "Avaliação positiva", "Total de avaliações", "Desconto Steam", "URL Steam", "URL Eneba"], ...favorites.map((item) => [item.title || item.enebaTitle, item.group, (item.tags || []).join(", "), Number.isFinite(item.targetCents) ? (item.targetCents / 100).toFixed(2) : "", Number.isFinite(item.steamPriceCents) ? (item.steamPriceCents / 100).toFixed(2) : "", Number.isFinite(item.enebaEstimatedCents) ? (item.enebaEstimatedCents / 100).toFixed(2) : "", item.review?.positivePercent ?? "", item.review?.totalReviews ?? "", item.steamDiscountPercent || 0, item.steamUrl || "", item.enebaUrl || ""] )];
  return "\uFEFF" + rows.map((row) => row.map(quote).join(";")).join("\r\n");
}

function htmlReport(favorites) {
  const rows = favorites.map((item) => `<tr><td>${escapeHtml(item.title || item.enebaTitle)}</td><td>${escapeHtml(item.group || "Geral")}</td><td>${formatBRLFromCents(item.steamPriceCents)}</td><td>${formatBRLFromCents(item.enebaEstimatedCents)}</td><td>${formatBRLFromCents(item.targetCents)}</td></tr>`).join("");
  return `<!doctype html><meta charset="utf-8"><title>Relatório Steam × Eneba</title><style>body{font-family:Arial;margin:30px;color:#182033}table{border-collapse:collapse;width:100%}th,td{padding:9px;border:1px solid #ccd3df;text-align:left}th{background:#ece9ff}</style><h1>Steam × Eneba — Acompanhados</h1><p>Gerado em ${new Date().toLocaleString("pt-BR")}</p><table><thead><tr><th>Jogo</th><th>Grupo</th><th>Steam</th><th>Eneba estimada</th><th>Alvo</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function initializeHourOptions() {
  const options = Array.from({ length: 24 }, (_, hour) => `<option value="${hour}">${String(hour).padStart(2, "0")}:00</option>`).join("");
  $("#quietStart").innerHTML = options;
  $("#quietEnd").innerHTML = options;
}

const COMMAND_PALETTE_ACTIONS = [
  { label: "Ir para Resumo", run: () => activateTab("summary") },
  { label: "Ir para Oportunidades", run: () => activateTab("opportunities") },
  { label: "Ir para Acompanhados", run: () => activateTab("favorites") },
  { label: "Ir para Compras", run: () => activateTab("purchases") },
  { label: "Ir para Vínculos", run: () => activateTab("mappings") },
  { label: "Ir para Ignorados", run: () => activateTab("ignored") },
  { label: "Ir para Revisões", run: () => activateTab("reviews") },
  { label: "Ir para Ajuda", run: () => activateTab("help") },
  { label: "Ir para Ajustes", run: () => activateTab("settings") },
  { label: "Ir para Dados", run: () => activateTab("data") },
  { label: "Atualizar acompanhados agora", run: () => $("#checkFavorites").click() },
  { label: "Atualizar buscas da Steam", run: () => $("#refreshCache").click() },
  { label: "Exportar Backup JSON", run: () => $("#exportJson").click() },
  { label: "Exportar Relatório HTML", run: () => $("#exportHtml").click() },
  { label: "Ouvir resumo em áudio", run: () => $("#listenSummary").click() }
];

function closeCommandPalette() {
  $("#commandPalette").hidden = true;
}

function openCommandPalette() {
  const overlay = $("#commandPalette");
  overlay.hidden = false;
  const input = $("#commandPaletteInput");
  input.value = "";
  renderCommandPaletteList("");
  input.focus();
}

function renderCommandPaletteList(query) {
  const normalized = normalize(query);
  const matches = COMMAND_PALETTE_ACTIONS.filter((action) => !normalized || normalize(action.label).includes(normalized));
  const list = $("#commandPaletteList");
  list.innerHTML = matches.length
    ? matches.map((action, index) => `<button type="button" class="command-palette-item" data-command-index="${index}">${escapeHtml(action.label)}</button>`).join("")
    : '<div class="empty">Nenhuma ação encontrada.</div>';
  list.querySelectorAll("[data-command-index]").forEach((button) => button.addEventListener("click", () => {
    matches[Number(button.dataset.commandIndex)]?.run();
    closeCommandPalette();
  }));
}

function bindEvents() {
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      $("#commandPalette").hidden ? openCommandPalette() : closeCommandPalette();
    } else if (event.key === "Escape" && !$("#commandPalette").hidden) {
      closeCommandPalette();
    }
  });
  $("#commandPaletteInput").addEventListener("input", (event) => renderCommandPaletteList(event.target.value));
  $("#commandPalette").addEventListener("click", (event) => {
    if (event.target.id === "commandPalette") closeCommandPalette();
  });
  $$('[data-tab]').forEach((button) => button.addEventListener("click", () => activateTab(button.dataset.tab)));
  $("#openOpportunities").addEventListener("click", () => activateTab("opportunities"));
  $$("[data-opportunity-filter]").forEach((button) => button.addEventListener("click", () => {
    opportunityFilter = button.dataset.opportunityFilter || "all";
    renderOpportunities();
  }));
  $("#favoriteSearch").addEventListener("input", renderFavorites);
  $("#favoriteGroup").addEventListener("change", renderFavorites);
  $("#confrontA").addEventListener("change", () => renderConfrontResult(Array.isArray(dashboard?.trackedGames) ? dashboard.trackedGames : []));
  $("#confrontB").addEventListener("change", () => renderConfrontResult(Array.isArray(dashboard?.trackedGames) ? dashboard.trackedGames : []));
  $("#exportConfrontImage").addEventListener("click", exportConfrontImage);
  $("#addPurchase").addEventListener("click", async () => {
    const title = $("#purchaseTitle").value.trim();
    const priceCents = Math.round(Number($("#purchasePrice").value || 0) * 100);
    if (!title || !Number.isFinite(priceCents) || priceCents <= 0) {
      setStatus("Informe o jogo e um preço pago válido.", true);
      return;
    }
    const otherRaw = $("#purchaseOtherPrice").value;
    const otherStorePriceCents = otherRaw ? Math.round(Number(otherRaw) * 100) : null;
    await runAction(
      "Registrando compra…",
      () => send({
        type: "MARK_PURCHASED",
        purchase: {
          title,
          store: $("#purchaseStore").value,
          priceCents,
          otherStorePriceCents: Number.isFinite(otherStorePriceCents) ? otherStorePriceCents : null,
          purchasedAt: Date.now()
        }
      }),
      `Compra de ${title} registrada.`
    );
    $("#purchaseTitle").value = "";
    $("#purchasePrice").value = "";
    $("#purchaseOtherPrice").value = "";
  });
  $$('[data-copy-template]').forEach((button) => button.addEventListener("click", async () => {
    const text = $(`#${button.dataset.copyTemplate}`)?.textContent || "";
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Modelo de mensagem copiado.");
    } catch (error) {
      setStatus(error?.message || "Não foi possível copiar o modelo.", true);
    }
  }));
  $("#mappingSearch").addEventListener("input", renderMappings);
  $("#ignoredSearch").addEventListener("input", renderIgnored);
  $("#saveSettings").addEventListener("click", () => runAction("Salvando configurações…", async () => {
    const [settingsResponse, itadResponse] = await Promise.all([
      send({ type: "SAVE_SETTINGS", settings: getSettingsFromForm() }),
      send({ type: "SAVE_ITAD_CONFIG", config: getItadConfigFromForm() })
    ]);
    return { settingsResponse, itadResponse };
  }, "Configurações e histórico salvos."));
  // v2.23.0 — dispara o "play" na aba aberta sem precisar procurar o botão
  // flutuante na página (útil em telas cheias da Steam).
  $("#startOnActiveTab")?.addEventListener("click", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id || !/^https:\/\/(store\.steampowered\.com|www\.eneba\.com)\//.test(tab.url || "")) {
        setStatus("Abra uma página da Steam ou da Eneba nesta aba primeiro.", true);
        return;
      }
      await chrome.tabs.sendMessage(tab.id, { type: "SXE_ACTIVATION_START" });
      setStatus("Comparação iniciada na aba atual.");
    } catch (_) {
      setStatus("Não foi possível iniciar. Recarregue a página e tente de novo.", true);
    }
  });
  $("#checkFavorites").addEventListener("click", () => runAction("Atualizando acompanhados…", () => send({ type: "REFRESH_TRACKED_GAMES", force: true }), (response) => `${response.checked || 0} jogos atualizados.`));
  $("#dismissOnboarding").addEventListener("click", async () => {
    $("#onboardingBanner").hidden = true;
    try { await chrome.storage.local.set({ [ONBOARDING_SEEN_KEY]: true }); } catch (_) {}
  });
  $("#dismissTabTip").addEventListener("click", () => { $("#tabTip").hidden = true; });
  $("#listenSummary").addEventListener("click", () => {
    if (!("speechSynthesis" in window)) {
      setStatus("Este navegador não tem leitura em voz disponível.", true);
      return;
    }
    const summary = dashboard?.summary || {};
    const opp = dashboard?.opportunitySummary || {};
    const nextSale = dashboard?.nextSale;
    const parts = [
      `Você tem ${summary.tracked || 0} jogos acompanhados.`,
      `${opp.buy || 0} oportunidades boas para comprar agora.`,
      Number(opp.potentialSavingsCents || 0) > 0 ? `Economia potencial de ${formatBRLFromCents(opp.potentialSavingsCents)}.` : "",
      nextSale ? `${nextSale.name} em cerca de ${Math.max(0, nextSale.daysUntil)} dias.` : ""
    ].filter(Boolean);
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(parts.join(" "));
    utterance.lang = "pt-BR";
    window.speechSynthesis.speak(utterance);
  });
  $("#refreshCache").addEventListener("click", () => runAction("Limpando cache…", () => send({ type: "CLEAR_STEAM_CACHE" }), (response) => `${response.removed || 0} buscas removidas. Atualize a Eneba.`));
  $("#exportJson").addEventListener("click", async () => { try { const data = await getExportData(); downloadFile(`steam-eneba-backup-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify(data, null, 2), "application/json"); setStatus("Backup JSON exportado."); } catch (error) { setStatus(error.message, true); } });
  $("#exportCsv").addEventListener("click", async () => { try { const data = await getExportData(); downloadFile("steam-eneba-acompanhados.csv", csvFromFavorites(favoritesFromExport(data)), "text/csv;charset=utf-8"); setStatus("CSV exportado."); } catch (error) { setStatus(error.message, true); } });
  $("#exportHtml").addEventListener("click", async () => { try { const data = await getExportData(); downloadFile("steam-eneba-relatorio.html", htmlReport(favoritesFromExport(data)), "text/html;charset=utf-8"); setStatus("Relatório HTML exportado."); } catch (error) { setStatus(error.message, true); } });
  $("#exportDiagnostics").addEventListener("click", () => { const logs = dashboard?.diagnostics || []; downloadFile("steam-eneba-diagnostico.json", JSON.stringify(logs, null, 2), "application/json"); setStatus("Diagnóstico exportado."); });
  $("#importJson").addEventListener("click", async () => {
    const file = $("#importFile").files?.[0];
    if (!file) return setStatus("Selecione um arquivo JSON.", true);
    try { const payload = JSON.parse(await file.text()); await runAction("Importando backup…", () => send({ type: "IMPORT_DATA", payload, replaceExisting: $("#replaceExisting").checked }), (response) => `${response.imported || 0} itens importados.`); } catch (error) { setStatus(`Arquivo inválido: ${error.message}`, true); }
  });
  [["clearHistory","CLEAR_HISTORY"],["clearFavorites","CLEAR_TRACKED_GAMES"],["clearMappings","CLEAR_STEAM_MAPPINGS"],["clearDiagnostics","CLEAR_DIAGNOSTICS"],["clearEnebaCache","CLEAR_ENEBA_CACHE"]].forEach(([id,type]) => $("#"+id).addEventListener("click", () => runAction("Limpando dados…", () => send({ type }), (response) => `${response.removed || 0} itens removidos.`)));
  // v2.23.0 — controles de zoom do popup
  $("#zoomOut").addEventListener("click", () => applyPopupZoom(popupZoom - POPUP_ZOOM_STEP));
  $("#zoomReset").addEventListener("click", () => applyPopupZoom(1.0));
  $("#zoomIn").addEventListener("click", () => applyPopupZoom(popupZoom + POPUP_ZOOM_STEP));
}

initializeHourOptions();
bindEvents();
loadPopupZoom();
maybeShowOnboarding();
Promise.all([loadViewedIds(), loadFavoriteOrder(), loadTabTipsSeen()]).finally(() => {
  loadDashboard().catch((error) => setStatus(error.message, true));
  showTabTip("summary");
});
