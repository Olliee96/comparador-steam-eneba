/**
 * CARD COMPACTO DE PREVISÃO DE QUEDA — listagens Steam e Eneba
 * ============================================================================
 * v2.22.0 — reescrito.
 *
 * O que mudou e por quê:
 *
 * 1. Este arquivo NÃO varre mais a página sozinho. A versão anterior fazia
 *    `document.querySelectorAll('a[href*="app/"]')` (centenas de nós numa
 *    página de busca da Steam) e, num `for` com `await` dentro, disparava uma
 *    mensagem `GET_PREDICTION_FOR_APP` por nó. Cada mensagem dessas chama
 *    getSteamTimeline no background, que por sua vez faz fetch de DLC, de
 *    bundles e da API do IsThereAnyDeal. Resultado: fila serializada de
 *    centenas de requisições, rate limit e a listagem travando.
 *
 *    Agora o arquivo expõe apenas um componente (`SXEPredictiveCard`) que o
 *    steam.js e o eneba.js chamam quando JÁ têm o appId e a previsão em mãos —
 *    ou seja, aproveitando a consulta que eles já faziam de qualquer jeito.
 *
 * 2. Cache em memória por appId com TTL, para o caso de o mesmo jogo aparecer
 *    em mais de um carrossel da mesma página.
 *
 * 3. Um único popover reaproveitado no documento inteiro, em vez de criar e
 *    destruir um nó a cada hover.
 *
 * Layout do card (escolha do usuário: "essencial + stats em hover"):
 *   [ícone] Queda em 43d            95%
 *   e, no hover/foco, um popover com intervalo, duração, queda média e nº de
 *   quedas detectadas.
 */

const SXEPredictiveCard = (() => {
  const CACHE_TTL_MS = 10 * 60 * 1000;
  const predictionCache = new Map(); // appId -> { at, prediction }
  const inFlight = new Map();        // appId -> Promise

  let popover = null;
  let popoverOwner = null;
  let hideTimer = 0;

  /* --------------------------------------------------------------- utils */

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function extensionAlive() {
    try { return Boolean(chrome?.runtime?.id); } catch (_) { return false; }
  }

  /**
   * Classifica a urgência da previsão. `overdue` vem do background quando a
   * queda já passou do intervalo médio — antes isso virava "Queda em 0d", que
   * era enganoso (parecia que ia cair hoje).
   */
  function toneOf(prediction) {
    if (prediction.overdue) return "late";
    const days = Number(prediction.daysUntilNext);
    if (days <= 3) return "soon";
    if (days <= 10) return "near";
    return "ok";
  }

  function iconOf(tone) {
    return tone === "soon" ? "⚡" : tone === "near" ? "⏱" : tone === "late" ? "⌛" : "📉";
  }

  function labelOf(prediction, tone) {
    if (tone === "late") return "Queda atrasada";
    const days = Number(prediction.daysUntilNext);
    if (days <= 0) return "Queda hoje";
    if (days === 1) return "Queda amanhã";
    return `Queda em ${days}d`;
  }

  /* ------------------------------------------------------------ popover */

  function ensurePopover() {
    if (popover?.isConnected) return popover;
    popover = document.createElement("div");
    popover.className = "sxe-predict-pop";
    popover.setAttribute("role", "tooltip");
    popover.id = "sxe-predict-pop";
    document.body.appendChild(popover);
    return popover;
  }

  function showPopover(card, prediction) {
    clearTimeout(hideTimer);
    const pop = ensurePopover();
    popoverOwner = card;

    const savings = prediction.savingsAmount
      ? `Economia estimada: R$ ${escapeHtml(prediction.savingsAmount)}`
      : `Baseado em ${Number(prediction.totalDropsDetected) || 0} quedas registradas`;

    pop.innerHTML = `
      <div class="sxe-predict-pop-head">
        <strong>${escapeHtml(labelOf(prediction, toneOf(prediction)))}</strong>
        <small>±${escapeHtml(String(prediction.uncertainty ?? 0))}d de margem</small>
      </div>
      <div class="sxe-predict-grid">
        <div class="sxe-predict-stat"><b>${escapeHtml(String(prediction.avgInterval ?? "—"))}d</b><span>intervalo entre quedas</span></div>
        <div class="sxe-predict-stat"><b>${escapeHtml(String(prediction.avgDuration ?? "—"))}d</b><span>duração da promoção</span></div>
        <div class="sxe-predict-stat"><b>-${escapeHtml(String(prediction.avgDropPercent ?? "—"))}%</b><span>queda média</span></div>
        <div class="sxe-predict-stat"><b>${escapeHtml(String(prediction.totalDropsDetected ?? 0))}</b><span>quedas detectadas</span></div>
      </div>
      <div class="sxe-predict-pop-foot">${escapeHtml(String(prediction.confidence ?? 0))}% de confiança • ${savings}</div>`;

    pop.classList.add("visible");
    positionPopover(card, pop);
  }

  function positionPopover(card, pop) {
    const rect = card.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const margin = 8;

    let top = rect.top - popRect.height - margin;
    if (top < margin) top = rect.bottom + margin;

    let left = rect.left + rect.width / 2 - popRect.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - popRect.width - margin));

    pop.style.top = `${Math.round(top)}px`;
    pop.style.left = `${Math.round(left)}px`;
  }

  function hidePopover(card) {
    if (card && popoverOwner && card !== popoverOwner) return;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      popover?.classList.remove("visible");
      popoverOwner = null;
    }, 90);
  }

  /* --------------------------------------------------------------- card */

  /**
   * Cria (ou atualiza) o card compacto.
   * @param {Object} prediction previsão vinda do background
   * @param {Object} options    { compact: boolean }
   * @returns {HTMLElement|null}
   */
  function buildCard(prediction, options = {}) {
    if (!prediction?.available) return null;

    const tone = toneOf(prediction);
    const card = document.createElement("div");
    card.className = `sxe-predict-card tone-${tone}`;
    card.setAttribute("data-sxe-predict", "1");
    card.setAttribute("tabindex", "0");
    card.setAttribute("role", "button");
    card.setAttribute("aria-describedby", "sxe-predict-pop");

    const label = labelOf(prediction, tone);
    card.setAttribute("aria-label",
      `${label}, ±${prediction.uncertainty ?? 0} dias de margem, ${prediction.confidence ?? 0}% de confiança`);
    // O title nativo é o fallback quando o popover não couber na tela.
    card.title = `${label} (±${prediction.uncertainty ?? 0}d) • ${prediction.confidence ?? 0}% de confiança`;

    card.innerHTML = `
      <span class="sxe-predict-icon" aria-hidden="true">${iconOf(tone)}</span>
      <span class="sxe-predict-label">${escapeHtml(label)}</span>
      ${options.compact ? "" : `<span class="sxe-predict-conf">${escapeHtml(String(prediction.confidence ?? 0))}%</span>`}`;

    card.addEventListener("mouseenter", () => showPopover(card, prediction));
    card.addEventListener("focus", () => showPopover(card, prediction));
    card.addEventListener("mouseleave", () => hidePopover(card));
    card.addEventListener("blur", () => hidePopover(card));
    // O card fica dentro de tiles clicáveis da Steam/Eneba; sem isso, focar ou
    // clicar no card navegava para a página do jogo.
    card.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      showPopover(card, prediction);
    });

    return card;
  }

  /**
   * Monta o card na Steam: coluna à direita do selo da Eneba, sem alterar a
   * altura do tile nativo (por isso o slot é posicionado em absolute).
   */
  function mountSteam(hostCard, badge, prediction) {
    if (!hostCard?.isConnected || !badge) return null;

    hostCard.querySelector(":scope > .sxe-predict-slot-steam")?.remove();

    const card = buildCard(prediction);
    if (!card) return null;

    const slot = document.createElement("div");
    slot.className = "sxe-predict-slot-steam";

    if (getComputedStyle(hostCard).position === "static") hostCard.style.position = "relative";

    // Alinha logo abaixo do selo, encostado na mesma borda direita.
    const badgeTop = badge.offsetTop;
    const badgeHeight = badge.offsetHeight || 0;
    slot.style.top = `${badgeTop + badgeHeight + 6}px`;
    slot.style.right = `${parseFloat(getComputedStyle(badge).right) || 8}px`;
    slot.style.maxWidth = "calc(100% - 12px)";

    slot.appendChild(card);
    hostCard.appendChild(slot);
    return card;
  }

  /**
   * Monta o card na Eneba: bloco logo ABAIXO do .sxe-steam-badge, como pedido.
   * Fica fora do selo para não empurrar o conteúdo interno dele.
   */
  function mountEneba(hostCard, badge, prediction) {
    if (!hostCard?.isConnected || !badge?.isConnected) return null;

    hostCard.querySelector(":scope > .sxe-predict-slot-eneba")?.remove();
    badge.parentElement?.querySelector(":scope > .sxe-predict-slot-eneba")?.remove();

    const card = buildCard(prediction);
    if (!card) return null;

    const slot = document.createElement("div");
    slot.className = "sxe-predict-slot-eneba";
    slot.appendChild(card);

    // Espelha a largura e o alinhamento do selo para os dois blocos ficarem
    // como um componente só.
    const badgeStyle = getComputedStyle(badge);
    if (badgeStyle.position === "absolute") {
      slot.style.position = "absolute";
      slot.style.top = `${badge.offsetTop + badge.offsetHeight + 5}px`;
      slot.style.right = badgeStyle.right;
      slot.style.width = `${badge.offsetWidth}px`;
      slot.style.marginTop = "0";
      if (getComputedStyle(hostCard).position === "static") hostCard.style.position = "relative";
      hostCard.appendChild(slot);
    } else {
      badge.insertAdjacentElement("afterend", slot);
    }

    return card;
  }

  function remove(hostCard) {
    hostCard?.querySelectorAll(".sxe-predict-slot-steam, .sxe-predict-slot-eneba").forEach((node) => node.remove());
  }

  /* ------------------------------------------------------------- dados */

  /**
   * Busca a previsão com cache e deduplicação de chamadas em voo.
   * Sem isso, 3 carrosséis com o mesmo jogo = 3 timelines completas.
   */
  async function fetchPrediction(appId, extra = {}) {
    const key = Number(appId);
    if (!Number.isFinite(key) || key <= 0 || !extensionAlive()) return null;

    const cached = predictionCache.get(key);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.prediction;
    if (inFlight.has(key)) return inFlight.get(key);

    const promise = (async () => {
      try {
        const response = await chrome.runtime.sendMessage({
          type: "GET_PREDICTION_FOR_APP",
          appId: key,
          currentPriceCents: Number(extra.currentPriceCents || 0),
          regularPriceCents: Number(extra.regularPriceCents || 0),
          discountPercent: Number(extra.discountPercent || 0)
        });
        const prediction = response?.prediction || null;
        predictionCache.set(key, { at: Date.now(), prediction });
        return prediction;
      } catch (_) {
        // Contexto da extensão invalidado (recarregou a extensão com a aba
        // aberta) ou service worker dormindo. Não é erro do usuário.
        return null;
      } finally {
        inFlight.delete(key);
      }
    })();

    inFlight.set(key, promise);
    return promise;
  }

  function primeCache(appId, prediction) {
    const key = Number(appId);
    if (Number.isFinite(key) && key > 0) predictionCache.set(key, { at: Date.now(), prediction: prediction || null });
  }

  /* ------------------------------------------------------- ciclo de vida */

  // Reposiciona o popover em scroll/resize, senão ele "descola" do card.
  const reposition = () => {
    if (popoverOwner?.isConnected && popover?.classList.contains("visible")) {
      positionPopover(popoverOwner, popover);
    } else if (popover) {
      popover.classList.remove("visible");
      popoverOwner = null;
    }
  };
  window.addEventListener("scroll", reposition, { passive: true, capture: true });
  window.addEventListener("resize", reposition, { passive: true });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hidePopover(popoverOwner);
  });

  return {
    buildCard,
    mountSteam,
    mountEneba,
    remove,
    fetchPrediction,
    primeCache,
    toneOf,
    labelOf
  };
})();

globalThis.SXEPredictiveCard = SXEPredictiveCard;
