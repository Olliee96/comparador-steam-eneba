/* =====================================================================
   activation.js — "Play" manual da extensão (v2.23.0)

   Antes desta versão a extensão começava a varrer a página assim que ela
   abria. Agora nada roda sozinho: steam.js e eneba.js só continuam depois
   que o usuário clica no botão de play (ou aciona pelo popup).

   Exceções deliberadas:
   - Abas de consulta abertas pela própria extensão na Eneba (sxe_lookup=1)
     nunca esperam clique — elas são invisíveis para o usuário e existem só
     para ler preços; travá-las quebraria a busca inteira.
   - Se o usuário desligar "Exigir play" nas configurações, volta ao
     comportamento automático de sempre.
   ===================================================================== */
(() => {
  "use strict";

  if (globalThis.SXEActivation) return;

  const SESSION_KEY = "sxe_activation_started_v1";
  const FAB_ID = "sxe-activation-fab";
  const SITE = location.hostname.includes("eneba") ? "Eneba" : "Steam";

  let resolveReady = null;
  const readyPromise = new Promise((resolve) => { resolveReady = resolve; });

  let started = false;
  let decided = false;      // já sabemos se esta página exige play ou não
  let requiresPlay = true;  // valor efetivo do setting manualStart
  let fab = null;
  let button = null;
  let pendingStartRequest = false; // popup pediu play antes de decidirmos

  /* ----------------------------------------------------------- helpers */

  function extensionAlive() {
    try { return Boolean(chrome?.runtime?.id); } catch (_) { return false; }
  }

  // Abas que a extensão abre sozinha para consultar preços na Eneba.
  function isLookupWorkerPage() {
    return location.search.includes("sxe_lookup=1") || location.hash.includes("sxe_lookup=1");
  }

  function readSessionFlag() {
    try { return sessionStorage.getItem(SESSION_KEY) === "1"; } catch (_) { return false; }
  }

  function writeSessionFlag(value) {
    try {
      if (value) sessionStorage.setItem(SESSION_KEY, "1");
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (_) { /* armazenamento bloqueado: só perde a memória por aba */ }
  }

  async function fetchSettings() {
    if (!extensionAlive()) return {};
    try {
      const response = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
      return response?.ok ? (response.settings || {}) : {};
    } catch (_) {
      return {};
    }
  }

  /* --------------------------------------------------------- interface */

  function buildFab() {
    if (fab?.isConnected) return fab;

    fab = document.createElement("div");
    fab.id = FAB_ID;
    fab.className = "sxe-activation-fab";
    fab.dataset.state = "idle";

    button = document.createElement("button");
    button.type = "button";
    button.className = "sxe-activation-btn";
    button.setAttribute("aria-live", "polite");

    button.addEventListener("click", () => {
      if (started) stop();
      else start("botao");
    });

    fab.appendChild(button);
    // O play pode ter vindo do popup antes de o botão existir; por isso o
    // estado inicial vem de `started`, não de um valor fixo.
    if (started) renderRunning();
    else renderIdle();
    (document.body || document.documentElement).appendChild(fab);
    return fab;
  }

  function renderIdle() {
    if (!button) return;
    if (fab) fab.dataset.state = "idle";
    button.title = "Iniciar a comparação Steam x Eneba nesta página da " + SITE;
    button.setAttribute("aria-label", "Iniciar comparação Steam x Eneba nesta página");
    button.textContent = "";

    const icon = document.createElement("span");
    icon.className = "sxe-activation-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "▶";

    const text = document.createElement("span");
    text.className = "sxe-activation-text";
    const title = document.createElement("strong");
    title.textContent = "Comparar preços";
    const hint = document.createElement("span");
    hint.className = "sxe-activation-hint";
    hint.textContent = "Steam × Eneba · clique para começar";
    text.append(title, hint);

    button.append(icon, text);
  }

  function renderRunning() {
    if (!button) return;
    if (fab) fab.dataset.state = "running";
    button.title = "Parar a comparação e recarregar a página";
    button.setAttribute("aria-label", "Parar a comparação e recarregar a página");
    button.textContent = "";

    const icon = document.createElement("span");
    icon.className = "sxe-activation-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "■";

    const text = document.createElement("span");
    text.className = "sxe-activation-text";
    const title = document.createElement("strong");
    title.textContent = "Comparador ativo";
    text.appendChild(title);

    button.append(icon, text);
  }

  function mountFab() {
    if (document.body) buildFab();
    else document.addEventListener("DOMContentLoaded", () => buildFab(), { once: true });
  }

  /* ----------------------------------------------------- ciclo de vida */

  function start(reason = "manual") {
    if (started) return false;
    started = true;
    writeSessionFlag(true);
    if (button) renderRunning();
    console.debug("[Steam x Eneba] Comparação iniciada (" + reason + ").");
    resolveReady(true);
    return true;
  }

  // Parar de verdade significa desmontar tudo o que já foi injetado na
  // página; recarregar é o caminho honesto e previsível para isso.
  function stop() {
    writeSessionFlag(false);
    try { location.reload(); } catch (_) { /* sem permissão: mantém como está */ }
  }

  async function decide() {
    if (decided) return;

    // Aba técnica de consulta: roda direto, sem botão e sem espera.
    if (isLookupWorkerPage()) {
      decided = true;
      requiresPlay = false;
      started = true;
      resolveReady(true);
      return;
    }

    const settings = await fetchSettings();
    // Padrão da v2.23.0: exigir play. Só volta ao automático se o usuário
    // desmarcar a opção no popup.
    requiresPlay = settings.manualStart !== false;
    const scope = settings.manualStartScope === "page" ? "page" : "tab";
    decided = true;

    if (!requiresPlay) {
      started = true;
      resolveReady(true);
      return;
    }

    // Escopo "tab": um play vale para toda a navegação daquela aba.
    // Escopo "page": pede play a cada página aberta.
    if (scope === "tab" && readSessionFlag()) {
      started = true;
      resolveReady(true);
      mountFab();
      return;
    }

    if (scope === "page") writeSessionFlag(false);

    mountFab();
    if (pendingStartRequest) {
      pendingStartRequest = false;
      start("popup");
    }
  }

  const decision = decide();

  /* --------------------------------------------------------- mensagens */

  try {
    chrome.runtime?.onMessage?.addListener((message, _sender, sendResponse) => {
      if (message?.type === "SXE_ACTIVATION_START") {
        if (decided) start("popup");
        else pendingStartRequest = true;
        sendResponse({ ok: true, started: true });
        return true;
      }
      if (message?.type === "SXE_ACTIVATION_STATUS") {
        sendResponse({ ok: true, started, requiresPlay, decided });
        return true;
      }
      return undefined;
    });
  } catch (_) { /* contexto invalidado durante recarga da extensão */ }

  /* ----------------------------------------------------------------- API */

  globalThis.SXEActivation = Object.freeze({
    // Usado por steam.js/eneba.js: só continua quando houver play.
    ready: async () => {
      await decision;
      return readyPromise;
    },
    isStarted: () => started,
    requiresPlay: () => requiresPlay,
    start,
    stop
  });
})();
