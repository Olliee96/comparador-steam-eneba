const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");
const backgroundSource = fs.readFileSync(path.join(projectRoot, "background.js"), "utf8");
const storageData = { sxe_data_schema: 6 };
const changeListeners = [];
let nextTabId = 98;

function extractNamedFunction(source, name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `função ${name} não encontrada`);
  const bodyStart = source.indexOf("{", start);
  let depth = 0;
  for (let index = bodyStart; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`função ${name} incompleta`);
}

const storage = {
  async get(keys) {
    if (keys == null) return { ...storageData };
    if (typeof keys === "string") return { [keys]: storageData[keys] };
    if (Array.isArray(keys)) return Object.fromEntries(keys.map((key) => [key, storageData[key]]));
    return Object.fromEntries(Object.keys(keys || {}).map((key) => [key, storageData[key] ?? keys[key]]));
  },
  async set(values) {
    const changes = {};
    for (const [key, value] of Object.entries(values || {})) {
      changes[key] = { oldValue: storageData[key], newValue: value };
      storageData[key] = value;
    }
    for (const listener of changeListeners) listener(changes, "local");
  },
  async remove(keys) {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete storageData[key];
  }
};

const noopEvent = { addListener() {} };
const context = vm.createContext({
  console,
  setTimeout,
  clearTimeout,
  Blob,
  URL,
  Intl,
  Date,
  Math,
  JSON,
  Map,
  Set,
  Promise,
  AbortController,
  crypto: globalThis.crypto,
  fetch: async () => {
    throw new Error("A rede não deve ser usada nos testes unitários.");
  },
  chrome: {
    storage: {
      local: storage,
      session: storage,
      onChanged: { addListener(listener) { changeListeners.push(listener); } }
    },
    runtime: { onMessage: noopEvent, onInstalled: noopEvent, onStartup: noopEvent },
    alarms: { clear: async () => true, create() {}, onAlarm: noopEvent },
    tabs: { create: async () => ({ id: ++nextTabId }), update: async () => ({}), remove: async () => {} },
    notifications: { create: async () => "", clear: async () => true, onClicked: noopEvent }
  }
});

vm.runInContext(`${backgroundSource}
globalThis.__sxeTest = {
  saveTrackedGame,
  saveTrackedGameWithPlan,
  listTrackedGames,
  removeTrackedGame,
  setTrackedGamePaused,
  refreshTrackedGames,
  getDashboardData,
  getPlanStatus,
  exportData,
  importData,
  getItadConfig,
  migrateData,
  reportMatchIssue,
  resolveMatchReport,
  applyBlockedEnebaMatches,
  applySmartTarget,
  buildOpportunity,
  buildOpportunityData,
  buildSmartTarget,
  selectTrackedGamesForRefresh,
  writeEnebaCache,
  readEnebaCache,
  buildEnebaSearchUrls,
  ensureEnebaSteamFilteredUrl,
  isEnebaSteamFilteredSearchUrl,
  insertEnebaBackgroundQueueJob,
  enqueueEnebaBackgroundLookup,
  pumpEnebaBackgroundLookupQueue,
  completeEnebaLookupTab,
  getEnebaQueueDebugState,
  insertEnebaLookupPipelineJob,
  enqueueEnebaLookupPipeline,
  getEnebaPipelineDebugState,
  enebaWorkerUrl,
  makeEnebaLookupResult,
  getPersistedEnebaRenderedModeUntil,
  rememberEnebaRenderedMode,
  clearEnebaRenderedMode,
  getPersistedEnebaSecurityChallengeUntil,
  markEnebaSecurityChallenge,
  clearEnebaSecurityChallenge,
  makeEnebaSecurityWaitResult,
  isTemporaryEnebaError,
  isEnebaRateLimitError,
  strictProductCompatibility,
  normalizeEnebaCandidates,
  historyPriceCentsOrNull,
  setRefreshMocks() {
    getSteamAppDescriptor = async (appId) => ({
      appId: Number(appId),
      title: "Jogo Correto",
      productType: "game",
      coverUrl: "https://cdn.example/header.jpg",
      priceCents: 5500,
      initialPriceCents: 10000,
      discountPercent: 45
    });
    fetchEnebaLookup = async () => ({
      found: true,
      title: "Jogo Correto PC Steam Key GLOBAL",
      url: "https://www.eneba.com/br/jogo-correto-steam-key-global",
      price: 40,
      score: 0.98
    });
    getSteamReviewSummary = async (appId) => ({
      appId: String(appId),
      available: true,
      positivePercent: 91,
      totalReviews: 12345,
      description: "Very Positive"
    });
  }
};`, context);

async function run() {
  const api = context.__sxeTest;

  const first = await api.saveTrackedGame({
    appId: 123,
    title: "Jogo Correto",
    steamPriceCents: 6000,
    coverUrl: "https://cdn.example/old.jpg"
  });
  assert.equal(first.trackingId, "steam_app_123");

  await api.saveTrackedGame({
    trackingId: "/br/jogo-correto",
    productKey: "/br/jogo-correto",
    appId: 123,
    title: "Jogo Correto",
    enebaPriceCents: 4500
  });
  assert.equal((await api.listTrackedGames()).length, 1, "o mesmo AppID não pode duplicar");

  await api.setTrackedGamePaused("steam_app_123", true);
  assert.equal((await api.listTrackedGames())[0].paused, true);
  await api.setTrackedGamePaused("steam_app_123", false);

  api.setRefreshMocks();
  const refreshed = await api.refreshTrackedGames(true);
  assert.equal(refreshed.games[0].steamPriceCents, 5500);
  assert.equal(refreshed.games[0].enebaEstimatedCents, 4320);
  assert.equal(refreshed.games[0].review.positivePercent, 91);
  assert.equal(refreshed.games[0].coverUrl, "https://cdn.example/header.jpg");

  const dashboard = await api.getDashboardData();
  assert.equal(dashboard.summary.tracked, 1);
  assert.equal(dashboard.trackedGames[0].review.totalReviews, 12345);
  assert.equal(dashboard.trackedGames[0].matchStatus, "verified");
  assert.equal(dashboard.summary.safeMatches, 1);
  assert.equal(dashboard.opportunities.length, 1);
  assert.equal(dashboard.opportunities[0].recommendation, "buy");
  assert.equal(dashboard.summary.buyOpportunities, 1);
  assert.equal(dashboard.plan.plan, "founder");
  assert.equal(dashboard.plan.proAccess, true);
  assert.equal(dashboard.plan.features.smartTargets, true);
  assert.equal(dashboard.plan.trackedLimit, null);
  assert.equal(dashboard.plan.billingEnabled, false);
  const appliedSmartTarget = await api.applySmartTarget("steam_app_123");
  assert.equal(appliedSmartTarget.target.available, true);
  assert.equal(
    (await api.listTrackedGames())[0].targetCents,
    appliedSmartTarget.target.suggestedCents,
    "o fundador deve conseguir aplicar a Meta Inteligente"
  );

  const reported = await api.reportMatchIssue({
    trackingId: "steam_app_123",
    reason: "A oferta encontrada é uma DLC."
  });
  const blocked = (await api.listTrackedGames())[0];
  assert.equal(blocked.matchStatus, "blocked");
  assert.equal(blocked.matchReviewRequired, true);
  assert.equal(blocked.enebaPriceCents, null);
  assert.equal(blocked.enebaUrl, "");
  assert.equal((await api.getDashboardData()).summary.matchReports, 1);
  const blockedLookup = await api.applyBlockedEnebaMatches({
    found: true,
    title: "Jogo Correto PC Steam Key GLOBAL",
    url: "https://www.eneba.com/br/jogo-correto-steam-key-global",
    price: 40,
    priceText: "R$ 40,00",
    candidates: []
  });
  assert.equal(blockedLookup.found, false, "a mesma oferta denunciada não pode reaparecer");
  await api.resolveMatchReport(reported.report.storageKey);
  const rechecked = (await api.listTrackedGames())[0];
  assert.equal(rechecked.matchStatus, "verified");
  assert.equal(rechecked.matchReviewRequired, false);
  assert.equal((await api.getDashboardData()).summary.matchReports, 0);

  assert.equal(
    api.strictProductCompatibility("ARK: Survival Ascended", "ARK Fantastic Tames DLC").compatible,
    false,
    "jogo base não pode usar preço de DLC"
  );
  assert.equal(
    api.strictProductCompatibility("Control", "Control Ultimate Edition").compatible,
    false,
    "edição padrão não pode usar preço da Ultimate"
  );
  assert.equal(
    api.strictProductCompatibility("Death Stranding Director's Cut", "Death Stranding").compatible,
    false,
    "Director's Cut não pode usar preço da edição padrão"
  );
  assert.equal(
    api.strictProductCompatibility("Extra Chapter Name", "Extra Chapter Name", { sourceProductType: "dlc" }).compatible,
    false,
    "tipo oficial DLC deve impedir candidato marcado como jogo"
  );
  const dlcCandidates = api.normalizeEnebaCandidates([{
    title: "Extra Chapter Name",
    price: 9.9,
    url: "https://www.eneba.com/br/extra-chapter-name-steam-key-global",
    region: "GLOBAL",
    activationType: "key",
    steamCompatible: true,
    score: 1
  }], "Extra Chapter Name", "dlc");
  assert.equal(dlcCandidates.length, 0, "o tipo oficial também deve proteger a busca na Eneba");
  const hiddenDlcCandidate = api.normalizeEnebaCandidates([{
    title: "Jogo Correto",
    details: "Este produto é um DLC e requer o jogo base.",
    price: 9.9,
    url: "https://www.eneba.com/br/jogo-correto-steam-key-global",
    region: "GLOBAL",
    activationType: "key",
    steamCompatible: true,
    score: 1
  }], "Jogo Correto", "game");
  assert.equal(hiddenDlcCandidate.length, 0, "DLC informada nos detalhes não pode parecer jogo-base");
  const exactCommercialCandidate = api.normalizeEnebaCandidates([{
    title: "Jogo Correto PC Steam Key GLOBAL",
    price: 40,
    url: "https://www.eneba.com/br/jogo-correto-steam-key-global",
    region: "GLOBAL",
    activationType: "key",
    steamCompatible: true,
    score: 0.50
  }], "Jogo Correto", "game");
  assert.equal(exactCommercialCandidate.length, 1);
  assert.equal(exactCommercialCandidate[0].score >= 0.92, true, "ruído comercial não reduz uma correspondência exata");

  assert.equal(api.historyPriceCentsOrNull(0), null);
  assert.equal(api.historyPriceCentsOrNull(100), null);
  assert.equal(api.historyPriceCentsOrNull(101), 101);
  const historySmartTarget = api.buildSmartTarget({
    currentPriceCents: 10000,
    historicalPrices: [9000, 6000, 8000, 7000, 6500, 7500],
    safeMatch: true
  });
  assert.equal(historySmartTarget.available, true);
  assert.equal(historySmartTarget.method, "history_percentile");
  assert.equal(historySmartTarget.suggestedCents, 6500);
  assert.equal(historySmartTarget.confidenceScore >= 80, true);
  const initialSmartTarget = api.buildSmartTarget({
    currentPriceCents: 10000,
    historicalPrices: [],
    safeMatch: true
  });
  assert.equal(initialSmartTarget.suggestedCents, 8500);
  assert.equal(initialSmartTarget.method, "current_discount");
  assert.equal(api.buildSmartTarget({
    currentPriceCents: 10000,
    historicalPrices: [8000],
    safeMatch: false
  }).available, false);

  const opportunityGame = {
    trackingId: "steam_app_9001",
    appId: 9001,
    productKey: "/br/jogo-oportunidade",
    title: "Jogo Oportunidade",
    coverUrl: "https://cdn.example/opportunity.jpg",
    steamUrl: "https://store.steampowered.com/app/9001",
    enebaUrl: "https://www.eneba.com/br/jogo-oportunidade-steam-key-global",
    steamPriceCents: 5000,
    enebaEstimatedCents: 4000,
    previousBestPriceCents: 5000,
    priceChangeCents: -1000,
    targetCents: 4500,
    steamDiscountPercent: 25,
    matchStatus: "verified",
    matchScore: 0.96,
    matchReviewRequired: false,
    review: { available: true, positivePercent: 90, totalReviews: 5000 }
  };
  const opportunityHistory = [{
    productKey: "/br/jogo-oportunidade",
    appId: 9001,
    title: "Jogo Oportunidade",
    records: [
      { at: Date.now() - 10_000, steamPriceCents: 7000, enebaEstimatedCents: 6500 },
      { at: Date.now() - 5_000, steamPriceCents: 6000, enebaEstimatedCents: 5500 }
    ]
  }];
  const buyOpportunity = api.buildOpportunity(opportunityGame, opportunityHistory, { compareMode: "estimated" });
  assert.equal(buyOpportunity.recommendation, "buy");
  assert.equal(buyOpportunity.targetReached, true);
  assert.equal(buyOpportunity.historicalLow, true);
  assert.equal(buyOpportunity.bestStore, "Eneba");
  assert.equal(buyOpportunity.bestPriceCents, 4000);
  assert.equal(buyOpportunity.priceDropCents, 1000);
  assert.equal(buyOpportunity.safeMatch, true);

  const waitOpportunity = api.buildOpportunity({
    ...opportunityGame,
    trackingId: "steam_app_9002",
    appId: 9002,
    productKey: "/br/jogo-esperar",
    title: "Jogo Esperar",
    steamPriceCents: 6000,
    enebaEstimatedCents: 8000,
    priceChangeCents: 0,
    targetCents: null,
    steamDiscountPercent: 0
  }, [{
    productKey: "/br/jogo-esperar",
    records: [
      { at: Date.now() - 10_000, steamPriceCents: 3000 },
      { at: Date.now() - 5_000, steamPriceCents: 3500 }
    ]
  }], { compareMode: "estimated" });
  assert.equal(waitOpportunity.recommendation, "wait");
  assert.equal(waitOpportunity.aboveHistoricalLowPercent, 100);
  assert.equal(waitOpportunity.savingsPercent, 25, "economia entre lojas não deve esconder um preço muito acima do histórico");

  const reviewOpportunity = api.buildOpportunity({
    ...opportunityGame,
    trackingId: "steam_app_9003",
    matchStatus: "blocked",
    matchReviewRequired: true,
    matchReason: "A oferta é uma DLC."
  }, opportunityHistory, { compareMode: "estimated" });
  assert.equal(reviewOpportunity.recommendation, "review");
  assert.equal(reviewOpportunity.opportunityScore, 0);
  assert.equal(reviewOpportunity.safeMatch, false);

  const invalidHistoryOpportunity = api.buildOpportunity({
    ...opportunityGame,
    trackingId: "steam_app_9004",
    productKey: "/br/historico-invalido",
    targetCents: null,
    priceChangeCents: 0
  }, [{
    productKey: "/br/historico-invalido",
    records: [
      { at: Date.now() - 10_000, steamPriceCents: 0 },
      { at: Date.now() - 5_000, steamPriceCents: 100 }
    ]
  }], { compareMode: "estimated" });
  assert.equal(invalidHistoryOpportunity.historyRecords, 0);
  assert.equal(invalidHistoryOpportunity.historicalLow, false);

  const recentDropOpportunity = api.buildOpportunity({
    ...opportunityGame,
    trackingId: "steam_app_9005",
    targetCents: null,
    priceChangeCents: 0,
    lastPriceDropCents: 500,
    lastPriceDropPercent: 10,
    lastPriceDropAt: Date.now()
  }, [], { compareMode: "estimated" });
  assert.equal(recentDropOpportunity.priceDropCents, 500);
  assert.equal(recentDropOpportunity.priceDropPercent, 10);

  const opportunityData = api.buildOpportunityData(
    [opportunityGame, {
      ...opportunityGame,
      trackingId: "steam_app_9003",
      matchStatus: "blocked",
      matchReviewRequired: true
    }],
    opportunityHistory,
    { compareMode: "estimated" }
  );
  assert.equal(opportunityData.summary.total, 2);
  assert.equal(opportunityData.summary.buy, 1);
  assert.equal(opportunityData.summary.review, 1);
  assert.equal(opportunityData.opportunities[0].recommendation, "buy");
  assert.equal(opportunityData.summary.potentialSavingsCents, 1000);
  assert.equal(opportunityData.summary.planReturnMultiple, 1);
  assert.equal(opportunityData.summary.smartTargetsAvailable >= 1, true);

  const refreshNow = Date.now();
  const refreshCandidates = [
    { trackingId: "oldest", title: "Mais antigo", lastCheckedAt: 0, paused: false },
    { trackingId: "older", title: "Antigo", lastCheckedAt: refreshNow - 4 * 60 * 60 * 1000, paused: false },
    { trackingId: "old", title: "Velho", lastCheckedAt: refreshNow - 2 * 60 * 60 * 1000, paused: false },
    { trackingId: "fresh", title: "Atual", lastCheckedAt: refreshNow - 10 * 60 * 1000, paused: false },
    { trackingId: "paused", title: "Pausado", lastCheckedAt: 0, paused: true }
  ];
  const automaticSelection = api.selectTrackedGamesForRefresh(refreshCandidates, false, refreshNow);
  assert.equal(automaticSelection.length, 2);
  assert.deepEqual(
    Array.from(automaticSelection, (item) => item.trackingId),
    ["oldest", "older"],
    "a atualização automática deve escolher somente os dois mais antigos"
  );
  const manualSelection = api.selectTrackedGamesForRefresh(refreshCandidates, true, refreshNow);
  assert.equal(manualSelection.length, 4);
  assert.equal(manualSelection.some((item) => item.trackingId === "fresh"), true);
  assert.equal(manualSelection.some((item) => item.trackingId === "paused"), false);

  const cacheKeysBefore = Object.keys(storageData).filter((key) => key.startsWith("eneba_price_")).length;
  await api.writeEnebaCache("Falha temporária", {
    found: false,
    temporaryError: true,
    error: "Eneba respondeu HTTP 429."
  }, "game");
  assert.equal(
    Object.keys(storageData).filter((key) => key.startsWith("eneba_price_")).length,
    cacheKeysBefore,
    "HTTP 429 não pode virar cache de ausência"
  );
  await api.writeEnebaCache("Sem oferta real", {
    found: false,
    temporaryError: false,
    searchUrl: "https://www.eneba.com/br/store/all?currency=BRL&drms[]=steam&page=1&text=Sem%20oferta%20real",
    error: "Nenhuma oferta Global ou LATAM."
  }, "game");
  assert.equal((await api.readEnebaCache("Sem oferta real", "game")).found, false);
  await api.writeEnebaCache("Cache negativo antigo", {
    found: false,
    temporaryError: false,
    searchUrl: "https://www.eneba.com/br/store/all?currency=BRL&text=Cache%20negativo%20antigo",
    error: "Nenhuma oferta encontrada."
  }, "game");
  assert.equal(
    await api.readEnebaCache("Cache negativo antigo", "game"),
    null,
    "resultados negativos antigos sem o filtro Steam devem ser descartados"
  );
  for (const key of Object.keys(storageData).filter((item) => item.startsWith("eneba_price_"))) delete storageData[key];
  const filteredSearchUrl = api.buildEnebaSearchUrls("EA SPORTS FC™ 26")[0];
  assert.equal(
    filteredSearchUrl,
    "https://www.eneba.com/br/store/all?currency=BRL&drms[]=steam&page=1&text=EA%20SPORTS%20FC%E2%84%A2%2026"
  );
  assert.equal(api.isEnebaSteamFilteredSearchUrl(filteredSearchUrl), true);
  const workerUrl = new URL(api.enebaWorkerUrl(filteredSearchUrl));
  assert.equal(workerUrl.pathname, "/br/store/all");
  assert.equal(workerUrl.searchParams.get("currency"), "BRL");
  assert.deepEqual(workerUrl.searchParams.getAll("drms[]"), ["steam"]);
  assert.equal(workerUrl.searchParams.get("page"), "1");
  assert.equal(workerUrl.searchParams.get("sxe_lookup"), "1");
  assert.equal(Boolean(workerUrl.searchParams.get("sxe_nonce")), true);
  assert.equal(workerUrl.hash, "#sxe_lookup=1");
  const repairedWorkerUrl = new URL(api.enebaWorkerUrl(
    "https://www.eneba.com/br/store/all?currency=BRL&text=YAPYAP"
  ));
  assert.equal(repairedWorkerUrl.pathname, "/br/store/all");
  assert.deepEqual(repairedWorkerUrl.searchParams.getAll("drms[]"), ["steam"]);
  assert.equal(repairedWorkerUrl.hash, "#sxe_lookup=1");
  assert.equal(repairedWorkerUrl.searchParams.get("page"), "1");
  const fairQueue = [];
  api.insertEnebaBackgroundQueueJob({ title: "Acompanhado antigo", priority: "background" }, fairQueue);
  api.insertEnebaBackgroundQueueJob({ title: "Jogo visível 1", priority: "foreground" }, fairQueue);
  api.insertEnebaBackgroundQueueJob({ title: "Jogo visível 2", priority: "foreground" }, fairQueue);
  api.insertEnebaBackgroundQueueJob({ title: "Acompanhado novo", priority: "background" }, fairQueue);
  assert.deepEqual(
    Array.from(fairQueue, (item) => item.title),
    ["Jogo visível 1", "Jogo visível 2", "Acompanhado antigo", "Acompanhado novo"],
    "jogos visíveis têm prioridade, mas preservam FIFO dentro do mesmo grupo"
  );
  const queueUrl = "https://www.eneba.com/br/store/all?currency=BRL&drms[]=steam&page=1&text=";
  const queuePromises = [
    api.enqueueEnebaBackgroundLookup("Fila 1", `${queueUrl}Fila%201`),
    api.enqueueEnebaBackgroundLookup("Fila 2", `${queueUrl}Fila%202`),
    api.enqueueEnebaBackgroundLookup("Fila 3", `${queueUrl}Fila%203`)
  ];
  await new Promise((resolve) => setTimeout(resolve, 0));
  let queueState = api.getEnebaQueueDebugState();
  assert.equal(queueState.active, 2, "somente duas abas podem pesquisar simultaneamente");
  assert.equal(queueState.queued, 1, "o terceiro jogo deve permanecer na fila");
  assert.equal(queueState.pendingTabIds.length, 2);
  await Promise.all(queueState.pendingTabIds.map((tabId) =>
    api.completeEnebaLookupTab(tabId, [], "Nenhuma oferta compatível.")
  ));
  await new Promise((resolve) => setTimeout(resolve, 0));
  queueState = api.getEnebaQueueDebugState();
  assert.equal(queueState.active, 1, "a terceira consulta deve avançar após as duas primeiras");
  assert.equal(queueState.queued, 0);
  assert.equal(queueState.pendingTabIds.length, 1);
  await api.completeEnebaLookupTab(queueState.pendingTabIds[0], [], "Nenhuma oferta compatível.");
  await Promise.all(queuePromises);
  await new Promise((resolve) => setTimeout(resolve, 0));
  queueState = api.getEnebaQueueDebugState();
  assert.equal(queueState.active, 0);
  assert.equal(queueState.queued, 0);
  const pipelineReleases = [];
  const pipelineJobs = [1, 2, 3].map((value) => api.enqueueEnebaLookupPipeline(
    () => new Promise((resolve) => pipelineReleases.push(() => resolve(value))),
    "foreground"
  ));
  await new Promise((resolve) => setTimeout(resolve, 0));
  let pipelineState = api.getEnebaPipelineDebugState();
  assert.equal(pipelineState.active, 2, "todo o aplicativo deve compartilhar no máximo duas consultas da Eneba");
  assert.equal(pipelineState.queued, 1, "a terceira consulta global deve aguardar em FIFO");
  pipelineReleases.shift()();
  await new Promise((resolve) => setTimeout(resolve, 0));
  pipelineState = api.getEnebaPipelineDebugState();
  assert.equal(pipelineState.active, 2);
  assert.equal(pipelineState.queued, 0);
  while (pipelineReleases.length) pipelineReleases.shift()();
  assert.deepEqual(Array.from(await Promise.all(pipelineJobs)), [1, 2, 3]);
  assert.equal(api.getEnebaPipelineDebugState().active, 0);
  const challengePromises = [
    api.enqueueEnebaBackgroundLookup("Desafio 1", `${queueUrl}Desafio%201`),
    api.enqueueEnebaBackgroundLookup("Desafio 2", `${queueUrl}Desafio%202`),
    api.enqueueEnebaBackgroundLookup("Desafio 3", `${queueUrl}Desafio%203`)
  ];
  await new Promise((resolve) => setTimeout(resolve, 0));
  queueState = api.getEnebaQueueDebugState();
  assert.equal(queueState.active, 2);
  assert.equal(queueState.queued, 1);
  api.markEnebaSecurityChallenge("Just a moment... Cloudflare");
  api.pumpEnebaBackgroundLookupQueue();
  const releasedDuringChallenge = await challengePromises[2];
  assert.equal(releasedDuringChallenge.lookupMode, "security_wait");
  queueState = api.getEnebaQueueDebugState();
  assert.equal(queueState.queued, 0, "a Cloudflare deve liberar os trabalhos que ainda não abriram aba");
  await Promise.all(queueState.pendingTabIds.map((tabId) =>
    api.completeEnebaLookupTab(tabId, [], "Verificação de segurança.", {
      securityCheck: true,
      retryAfterMs: 30000
    })
  ));
  await Promise.all(challengePromises);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(api.getEnebaQueueDebugState().active, 0);
  api.clearEnebaSecurityChallenge();
  api.clearEnebaRenderedMode();
  assert.equal(await api.getPersistedEnebaRenderedModeUntil(), 0);
  api.rememberEnebaRenderedMode();
  const renderedModeUntil = await api.getPersistedEnebaRenderedModeUntil();
  assert.equal(
    renderedModeUntil > Date.now() + 14 * 60 * 1000
      && renderedModeUntil <= Date.now() + 16 * 60 * 1000,
    true,
    "o modo renderizado deve evitar novas leituras diretas durante a fila sem permanecer por horas"
  );
  const temporaryLookup = api.makeEnebaLookupResult(
    "Teste",
    "https://www.eneba.com/br/store/all?text=Teste",
    [],
    "Eneba respondeu HTTP 429.",
    { temporaryError: true, rateLimited: true }
  );
  assert.equal(temporaryLookup.temporaryError, true);
  assert.equal(temporaryLookup.rateLimited, true);
  assert.equal(temporaryLookup.retryAfterMs >= 30000, true);
  const timeoutLookup = api.makeEnebaLookupResult(
    "Teste",
    "https://www.eneba.com/br/store/all?text=Teste",
    [],
    "A Eneba não carregou os cards dentro do tempo limite.",
    { temporaryError: true }
  );
  assert.equal(timeoutLookup.temporaryError, true);
  assert.equal(timeoutLookup.rateLimited, false);
  assert.equal(timeoutLookup.retryAfterMs, 0);
  const unavailableLookup = api.makeEnebaLookupResult(
    "Teste",
    "https://www.eneba.com/br/store/all?text=Teste",
    [],
    "Nenhuma oferta compatível foi identificada automaticamente."
  );
  assert.equal(unavailableLookup.temporaryError, false);
  assert.equal(unavailableLookup.rateLimited, false);
  assert.equal(api.isTemporaryEnebaError("A Eneba não carregou os cards dentro do tempo limite."), true);
  assert.equal(api.isEnebaRateLimitError("Eneba respondeu HTTP 429."), true);
  assert.equal(api.isEnebaRateLimitError("Executando verificação de segurança da Cloudflare"), false);
  api.clearEnebaSecurityChallenge();
  assert.equal(await api.getPersistedEnebaSecurityChallengeUntil(), 0);
  const securityUntil = api.markEnebaSecurityChallenge("Executando verificação de segurança da Cloudflare");
  assert.equal(securityUntil >= Date.now() + 29000, true);
  assert.equal(await api.getPersistedEnebaSecurityChallengeUntil(), securityUntil);
  const securityWait = api.makeEnebaSecurityWaitResult(
    "Teste",
    "https://www.eneba.com/br/store/all?text=Teste",
    securityUntil,
    "game"
  );
  assert.equal(securityWait.temporaryError, true);
  assert.equal(securityWait.securityCheck, true);
  assert.equal(securityWait.rateLimited, false);
  assert.equal(securityWait.lookupMode, "security_wait");
  assert.equal(securityWait.retryAfterMs >= 30000, true);
  assert.equal(api.isTemporaryEnebaError("Executando verificação de segurança da Cloudflare"), true);
  api.clearEnebaSecurityChallenge();
  assert.equal(await api.getPersistedEnebaSecurityChallengeUntil(), 0);
  api.clearEnebaRenderedMode();

  const itad = await api.getItadConfig();
  assert.equal(itad.enabled, false);
  assert.equal(itad.apiKey, "", "uma credencial externa não pode vir embutida na extensão");

  assert.equal(await api.removeTrackedGame("steam_app_123"), 1);
  assert.equal((await api.listTrackedGames()).length, 0);
  await api.saveTrackedGame({ trackingId: "title_jogo_novo", title: "Jogo Novo" });
  await api.saveTrackedGame({ appId: 456, title: "Jogo Novo" });
  assert.equal((await api.listTrackedGames()).length, 1, "um título resolvido depois para AppID deve ser migrado, não duplicado");
  await api.removeTrackedGame("steam_app_456");
  storageData.sxe_plan_access_v1 = {
    plan: "free",
    status: "active",
    source: "server-test",
    updatedAt: Date.now()
  };
  for (let appId = 1001; appId <= 1005; appId += 1) {
    await api.saveTrackedGameWithPlan({ appId, title: `Jogo Gratuito ${appId}` });
  }
  const freePlan = await api.getPlanStatus();
  assert.equal(freePlan.trackedLimit, 5);
  assert.equal(freePlan.canAddTrackedGame, false);
  assert.equal(freePlan.features.smartTargets, false);
  await assert.rejects(
    () => api.saveTrackedGameWithPlan({ appId: 1006, title: "Sexto Jogo" }),
    (error) => error.code === "PLAN_LIMIT_REACHED"
  );
  await api.saveTrackedGameWithPlan({ appId: 1001, title: "Jogo Gratuito 1001", steamPriceCents: 2990 });
  assert.equal((await api.listTrackedGames()).length, 5, "atualizar um acompanhado não consome outra vaga");
  await assert.rejects(
    () => api.applySmartTarget("steam_app_1001"),
    (error) => error.code === "PRO_FEATURE_REQUIRED"
  );
  for (let appId = 1001; appId <= 1005; appId += 1) await api.removeTrackedGame(`steam_app_${appId}`);
  storageData.sxe_plan_access_v1 = {
    plan: "founder",
    status: "active",
    source: "founder-preview",
    updatedAt: Date.now()
  };

  storageData.sxe_data_schema = 3;
  storageData.sxe_favorite_v1_legacy = {
    productKey: "/br/jogo-legado",
    appId: 789,
    title: "Jogo Legado",
    targetCents: 2990,
    group: "RPG",
    tags: ["prioridade"]
  };
  await api.migrateData();
  const migrated = await api.listTrackedGames();
  assert.equal(migrated.length, 1);
  assert.equal(migrated[0].targetCents, 2990);
  assert.equal(storageData.sxe_data_schema, 6);
  await api.removeTrackedGame("steam_app_789");
  delete storageData.sxe_favorite_v1_legacy;

  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));
  assert.equal(manifest.version, "2.16.2");
  assert.equal(manifest.content_scripts.every((item) => item.js[0] === "tracked-ui.js"), true);
  assert.equal(manifest.content_scripts.every((item) => item.css.includes("tracked-ui.css")), true);
  assert.equal(manifest.content_scripts.every((item) => item.css.at(-1) === "readability.css"), true);
  assert.equal(backgroundSource.includes("15f6b05b17666829bbc9f8a67d88fa07b9abdf2c"), false);
  const exported = await api.exportData();
  assert.equal(exported.version, "2.16.2");
  assert.equal(Object.hasOwn(exported.data, "sxe_plan_access_v1"), false, "o plano não pode entrar no backup");
  await api.importData({
    data: {
      sxe_data_schema: 6,
      sxe_plan_access_v1: { plan: "pro", status: "active", source: "backup-forjado" }
    }
  });
  assert.equal((await api.getPlanStatus()).plan, "founder", "um backup não pode ativar o plano Pro");
  const popupHtml = fs.readFileSync(path.join(projectRoot, "popup.html"), "utf8");
  assert.match(popupHtml, /data-tab="plan"/);
  assert.match(popupHtml, /data-tab="opportunities"/);
  assert.match(popupHtml, /data-opportunity-filter="low"/);
  assert.match(popupHtml, /O que vale a pena agora/);
  assert.match(popupHtml, /R\$ 9,90/);
  assert.match(popupHtml, /Nenhuma cobrança está ativa/);
  assert.match(popupHtml, /Priorizar cards próximos; na Steam, completar o restante gradualmente/);
  assert.match(popupHtml, /valuePotentialSavings/);
  assert.match(popupHtml, /planReturnBadge/);
  assert.match(popupHtml, /META INTELIGENTE|Meta Inteligente/);
  const trackedUiSource = fs.readFileSync(path.join(projectRoot, "tracked-ui.js"), "utf8");
  assert.match(trackedUiSource, /Melhor hora de comprar/);
  assert.match(trackedUiSource, /sxe-tracked-opportunity/);
  assert.match(trackedUiSource, /sxe-smart-target/);
  assert.match(trackedUiSource, /APPLY_SMART_TARGET/);
  assert.equal(trackedUiSource.includes("setTimeout(() => refresh(false).catch(() => {}), 20000)"), true);
  assert.match(trackedUiSource, /IS_LOOKUP_WORKER/);
  const enebaSource = fs.readFileSync(path.join(projectRoot, "eneba.js"), "utf8");
  assert.match(enebaSource, /MAX_WAIT_MS = 5200/);
  assert.match(enebaSource, /SECURITY_CHECK_MAX_WAIT_MS = 45000/);
  assert.match(enebaSource, /SCAN_INTERVAL_MS = 200/);
  assert.match(enebaSource, /WORKER_MIN_SETTLED_MS = 1600/);
  assert.match(enebaSource, /WORKER_DOM_QUIET_MS = 500/);
  assert.match(enebaSource, /repairLookupWorkerSteamFilter/);
  assert.match(enebaSource, /filterMissing: true/);
  assert.match(enebaSource, /Nunca extrai preços de uma página ampla sem o filtro Steam/);
  assert.match(enebaSource, /isEnebaSecurityCheckPage/);
  assert.match(enebaSource, /ENEBA_WORKER_STATUS/);
  assert.match(enebaSource, /executando verificação de segurança/);
  assert.match(enebaSource, /pageHasProductCards/);
  assert.match(enebaSource, /worker:/);
  assert.equal(enebaSource.includes("if (IS_LOOKUP_WORKER) {"), true);
  assert.match(enebaSource, /resolveLookupWorkerContext/);
  assert.match(enebaSource, /CHECK_ENEBA_LOOKUP_WORKER/);
  assert.match(enebaSource, /sxe_lookup=1/);
  assert.match(enebaSource, /sxe_eneba_filter_mode_v4/);
  assert.match(enebaSource, /sxe_eneba_panel_ui_v5/);
  assert.match(enebaSource, /if \(metric\.category === "pending"\) return "pending"/);
  assert.match(enebaSource, /class="sxe-essential-summary"/);
  assert.match(enebaSource, /const detailTags = \[/);
  assert.match(enebaSource, /class="sxe-more-actions"/);
  assert.match(enebaSource, /data-sxe-action="history">Histórico/);
  assert.match(enebaSource, /data-sxe-action="copy">Copiar oferta/);
  assert.match(enebaSource, /data-sxe-action="ignore">Ignorar produto/);
  assert.match(enebaSource, /Localizar jogo/);
  assert.match(enebaSource, /Copiar oferta/);
  assert.match(enebaSource, /Acompanhando/);
  assert.match(enebaSource, /GET_STEAM_REVIEW_SUMMARIES/);
  assert.match(enebaSource, /rankingReviewMarkup/);
  assert.match(enebaSource, /Avaliação Steam/);
  assert.match(enebaSource, /Mais avaliados/);
  assert.match(enebaSource, /data-rank-search/);
  assert.match(enebaSource, /avaliações somadas/);
  const enebaCss = fs.readFileSync(path.join(projectRoot, "eneba.css"), "utf8");
  assert.match(enebaCss, /grid-template-columns:42px 94px minmax\(0,1fr\) minmax\(136px,150px\)/);
  assert.match(enebaCss, /\.sxe-ranking-dialog \.sxe-ranking-actions button/);
  assert.match(enebaCss, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(enebaCss, /\.sxe-ranking-search/);
  assert.match(enebaCss, /\.sxe-ranking-review/);
  assert.match(enebaCss, /grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(backgroundSource, /ENEBA_BACKGROUND_TAB_CONCURRENCY = 2/);
  assert.match(backgroundSource, /ENEBA_LOOKUP_PIPELINE_CONCURRENCY = 2/);
  assert.match(backgroundSource, /ENEBA_LOOKUP_TIMEOUT_MS = 7500/);
  assert.match(backgroundSource, /ENEBA_SECURITY_LOOKUP_TIMEOUT_MS = 12000/);
  assert.match(backgroundSource, /ENEBA_SILENT_FETCH_TIMEOUT_MS = 2500/);
  assert.match(backgroundSource, /ENEBA_MIN_FETCH_GAP_MS = 650/);
  assert.match(backgroundSource, /ENEBA_RENDERED_MODE_TTL_MS = 15 \* 60 \* 1000/);
  assert.match(backgroundSource, /sxe_eneba_rendered_mode_v2/);
  assert.match(backgroundSource, /directConclusiveNoMatch/);
  assert.match(backgroundSource, /ensureEnebaSteamFilteredUrl/);
  assert.match(backgroundSource, /url\.pathname = "\/br\/store\/all"/);
  assert.match(backgroundSource, /url\.searchParams\.append\("drms\[\]", "steam"\)/);
  assert.match(backgroundSource, /CHECK_ENEBA_LOOKUP_WORKER/);
  assert.match(backgroundSource, /url\.hash = "sxe_lookup=1"/);
  assert.match(backgroundSource, /removeu o filtro Steam/);
  assert.match(backgroundSource, /isEnebaSteamFilteredSearchUrl\(response\.url\)/);
  assert.match(backgroundSource, /directNeedsRenderedMode/);
  assert.match(backgroundSource, /isEnebaRateLimitError/);
  assert.match(backgroundSource, /function buildSmartTarget/);
  assert.match(backgroundSource, /function applySmartTarget/);
  assert.match(backgroundSource, /potentialSavingsCents/);
  assert.match(backgroundSource, /planReturnMultiple/);
  assert.equal(
    backgroundSource.includes("renderedResult?.temporaryError || directResult?.temporaryError"),
    false,
    "uma ausência definitiva na aba não deve repetir o jogo por causa da leitura direta"
  );
  assert.match(backgroundSource, /firstBackground/);
  assert.match(backgroundSource, /enqueueEnebaLookupPipeline/);
  assert.match(backgroundSource, /enebaSecurityProbeTabId/);
  assert.match(backgroundSource, /released: true/);
  assert.match(backgroundSource, /temporaryEmpty/);
  assert.match(backgroundSource, /enebaRenderedModeLoadPromise/);
  assert.match(backgroundSource, /makeEnebaSecurityWaitResult/);
  assert.match(backgroundSource, /ENEBA_SECURITY_CHALLENGE_TTL_MS = 30 \* 1000/);
  assert.match(backgroundSource, /TRACKED_AUTO_REFRESH_LIMIT = 2/);
  assert.equal(backgroundSource.includes("TRACKED_REFRESH_TTL_MS = 90 * 60 * 1000"), true);
  assert.equal(backgroundSource.includes("enebaBackgroundLookupQueue.unshift(job)"), false);
  assert.match(backgroundSource, /chrome\.tabs\.create\(\{ url: "about:blank", active: false \}\)/);
  assert.match(backgroundSource, /try \{ await chrome\.tabs\.remove\(tabId\); \} catch \(_\) \{\}/);
  assert.equal(backgroundSource.includes("if (result?.temporaryError) return false"), true);
  const steamSource = fs.readFileSync(path.join(projectRoot, "steam.js"), "utf8");
  const strictPriceParser = vm.runInNewContext(`(${extractNamedFunction(steamSource, "finiteSteamPriceOrNull")})`);
  assert.equal(strictPriceParser(null), null, "preço ausente não pode virar zero");
  assert.equal(strictPriceParser(undefined), null, "preço indefinido não pode virar zero");
  assert.equal(strictPriceParser(""), null, "preço vazio não pode virar zero");
  assert.equal(strictPriceParser(0), 0, "zero explícito deve continuar válido para jogo gratuito");
  assert.equal(strictPriceParser("49.59"), 49.59);
  assert.match(steamSource, /MAX_LOOKUP_CONCURRENCY = 2/);
  assert.match(steamSource, /MAX_CONNECTED_PRODUCTS = 400/);
  assert.equal(steamSource.includes("MAX_TRACKED_PRODUCTS"), false);
  assert.match(steamSource, /function pruneDisconnectedEntries/);
  assert.match(steamSource, /function schedulePageBackfill/);
  assert.match(steamSource, /securityPauseUntil/);
  assert.match(steamSource, /Date\.now\(\) < securityPauseUntil/);
  assert.match(steamSource, /characterData: true/);
  assert.match(steamSource, /attributeFilter: \["data-price-final", "href"\]/);
  assert.match(steamSource, /sxe_steam_filter_mode_v4/);
  assert.match(steamSource, /sxe_steam_panel_ui_v5/);
  assert.match(steamSource, /result \? "review" : "pending"/);
  assert.match(steamSource, /if \(result\?\.securityCheck\)/);
  assert.match(steamSource, /MAX_SECURITY_RESUME_ATTEMPTS = 2/);
  assert.match(steamSource, /retryReason: item\.reason/);
  assert.match(steamSource, /if \(result\?\.rateLimited\)/);
  assert.match(steamSource, /deferredLookupRetries/);
  assert.match(steamSource, /scheduleDeferredLookupRetries/);
  assert.match(steamSource, /última tentativa 429/);
  assert.match(steamSource, /jogo indisponível/);
  assert.match(steamSource, /não será repetida automaticamente/);
  assert.equal(steamSource.includes("const maxRetries = securityCheck ? 3 : 1"), false);
  assert.equal(steamSource.includes("setTimeout(() => {\n            if (!entry.card?.isConnected || entry.result !== result) return;"), false);
  assert.equal(steamSource.includes("FULL_PAGE_LOOKUP_DELAY_MS"), false);
  assert.equal(steamSource.includes("scheduleFullPageLookup"), false);
  assert.match(steamSource, /rootMargin: "500px 0px"/);
  assert.equal(steamSource.includes("lookupQueue.delete(entry.key)"), false);
  assert.match(steamSource, /\[class\*='StoreSalePriceBox'\]/);
  assert.match(steamSource, /parseAllBRL\(allText\)/);
  assert.match(steamSource, /const priceChanged = nextPrice !== null/);
  assert.equal(steamSource.includes("const steamPrice = Number(entry?.steamPrice?.value)"), false);
  assert.equal(steamSource.includes("const steamPrice = Number(entry.steamPrice?.value)"), false);
  assert.equal(steamSource.includes("Number.isFinite(Number(entry.steamPrice?.value))"), false);
  const readabilityCss = fs.readFileSync(path.join(projectRoot, "readability.css"), "utf8");
  assert.match(readabilityCss, /v2\.16\.1 — card Eneba legível/);
  assert.match(readabilityCss, /\.sxe-steam-badge \.sxe-essential-summary/);
  assert.match(readabilityCss, /\.sxe-steam-badge \.sxe-more-actions/);
  assert.match(readabilityCss, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\) !important/);
  assert.match(readabilityCss, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/);
  assert.match(readabilityCss, /white-space: normal !important/);

  console.log("Testes da v2.16.2 aprovados.");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
