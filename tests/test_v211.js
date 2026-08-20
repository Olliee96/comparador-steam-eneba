const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");
const backgroundSource = fs.readFileSync(path.join(projectRoot, "background.js"), "utf8");
const storageData = { sxe_data_schema: 4 };
const changeListeners = [];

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
      onChanged: { addListener(listener) { changeListeners.push(listener); } }
    },
    runtime: { onMessage: noopEvent, onInstalled: noopEvent, onStartup: noopEvent },
    alarms: { clear: async () => true, create() {}, onAlarm: noopEvent },
    tabs: { create: async () => ({ id: 99 }), update: async () => ({}), remove: async () => {} },
    notifications: { create: async () => "", clear: async () => true, onClicked: noopEvent }
  }
});

vm.runInContext(`${backgroundSource}
globalThis.__sxeTest = {
  saveTrackedGame,
  listTrackedGames,
  removeTrackedGame,
  setTrackedGamePaused,
  refreshTrackedGames,
  getDashboardData,
  migrateData,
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

  assert.equal(
    api.strictProductCompatibility("ARK: Survival Ascended", "ARK Fantastic Tames DLC").compatible,
    false,
    "jogo base não pode usar preço de DLC"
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

  assert.equal(api.historyPriceCentsOrNull(0), null);
  assert.equal(api.historyPriceCentsOrNull(100), null);
  assert.equal(api.historyPriceCentsOrNull(101), 101);

  assert.equal(await api.removeTrackedGame("steam_app_123"), 1);
  assert.equal((await api.listTrackedGames()).length, 0);
  await api.saveTrackedGame({ trackingId: "title_jogo_novo", title: "Jogo Novo" });
  await api.saveTrackedGame({ appId: 456, title: "Jogo Novo" });
  assert.equal((await api.listTrackedGames()).length, 1, "um título resolvido depois para AppID deve ser migrado, não duplicado");
  await api.removeTrackedGame("steam_app_456");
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
  assert.equal(storageData.sxe_data_schema, 4);
  await api.removeTrackedGame("steam_app_789");
  delete storageData.sxe_favorite_v1_legacy;

  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));
  assert.equal(manifest.version, "2.11.0");
  assert.equal(manifest.content_scripts.every((item) => item.js[0] === "tracked-ui.js"), true);
  assert.equal(manifest.content_scripts.every((item) => item.css.includes("tracked-ui.css")), true);

  console.log("14 testes da v2.11.0 aprovados.");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
