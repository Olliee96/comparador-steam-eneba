const pendingByTab = new Map();
const steamLookupInFlight = new Map();
const enebaLookupInFlight = new Map();
const REQUEST_TIMEOUT_MS = 35000;
const STEAM_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
const STEAM_NEGATIVE_CACHE_TTL_MS = 15 * 60 * 1000;
const STEAM_CACHE_VERSION = "v8";
const STEAM_BATCH_LIMIT = 16;
const ENEBA_CACHE_TTL_MS = 60 * 60 * 1000;
const ENEBA_NEGATIVE_CACHE_TTL_MS = 15 * 60 * 1000;
const ENEBA_CACHE_VERSION = "v10";
const ENEBA_BATCH_LIMIT = 8;
const ENEBA_LOOKUP_TIMEOUT_MS = 7500;
const ENEBA_SECURITY_LOOKUP_TIMEOUT_MS = 12000;
const ENEBA_SILENT_FETCH_TIMEOUT_MS = 2500;
const ENEBA_MIN_FETCH_GAP_MS = 650;
const ENEBA_BACKGROUND_TAB_CONCURRENCY = 2;
const ENEBA_LOOKUP_PIPELINE_CONCURRENCY = 2;
const ENEBA_RENDERED_MODE_TTL_MS = 15 * 60 * 1000;
const ENEBA_RENDERED_MODE_KEY = "sxe_eneba_rendered_mode_v2";
const ENEBA_TEMPORARY_RETRY_MS = 30 * 1000;
const ENEBA_SECURITY_CHALLENGE_KEY = "sxe_eneba_security_challenge_v1";
const ENEBA_SECURITY_CHALLENGE_TTL_MS = 30 * 1000;
let nextEnebaFetchAt = 0;
let enebaRenderedModeUntil = 0;
let enebaRenderedModeLoaded = false;
let enebaRenderedModeLoadPromise = null;
let enebaSecurityChallengeUntil = 0;
let enebaSecurityChallengeLoaded = false;
let enebaSecurityChallengeLoadPromise = null;
let activeEnebaBackgroundLookups = 0;
const enebaBackgroundLookupQueue = [];
let activeEnebaLookupPipelineJobs = 0;
const enebaLookupPipelineQueue = [];
let enebaSecurityProbeTabId = null;
const SETTINGS_KEY = "sxe_settings_v2";
const FAVORITE_PREFIX = "sxe_favorite_v1_";
const TRACKED_PREFIX = "sxe_tracked_v1_";
const TRACKED_REFRESH_TTL_MS = 90 * 60 * 1000;
const TRACKED_AUTO_REFRESH_LIMIT = 2;
const PLAN_ACCESS_KEY = "sxe_plan_access_v1";
const FREE_TRACKED_LIMIT = 5;
const HISTORY_PREFIX = "sxe_history_v1_";
const PURCHASE_PREFIX = "sxe_purchase_v1_";
const ITAD_CONFIG_KEY = "sxe_itad_config_v1";
const ITAD_TIMELINE_PREFIX = "sxe_itad_timeline_v1_";
const ITAD_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const STEAM_APP_DETAILS_PREFIX = "sxe_steam_app_details_v1_";
const STEAM_APP_DETAILS_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const STEAM_REVIEW_PREFIX = "sxe_steam_review_v1_";
const STEAM_REVIEW_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const STEAM_SHOP_ID_ITAD = 61;
const MIN_VALID_HISTORY_PRICE_CENTS = 100;
const NOTIFICATION_PREFIX = "sxe_notification_v1_";
const PRICE_WATCH_ALARM = "sxe_price_watch";
const SALE_CALENDAR_ALARM = "sxe_sale_calendar";
const SALE_CALENDAR_NOTIFIED_KEY = "sxe_sale_calendar_notified_v1";
const SALE_CALENDAR_REMINDER_DAYS = 3;
// Datas aproximadas, baseadas no padrão histórico da Valve — cada sazonal
// costuma variar em alguns dias de ano para ano.
const STEAM_SALE_CALENDAR = [
  { name: "Lunar New Year Sale", month: 0, day: 29 },
  { name: "Spring Sale", month: 2, day: 14 },
  { name: "Summer Sale", month: 5, day: 26 },
  { name: "Autumn Sale", month: 10, day: 26 },
  { name: "Winter Sale", month: 11, day: 19 }
];
const DATA_SCHEMA_KEY = "sxe_data_schema";
const MATCH_REPORT_PREFIX = "sxe_match_report_v1_";
const MATCH_BLOCK_PREFIX = "sxe_match_block_v1_";
const DATA_SCHEMA_VERSION = 6;
const DIAGNOSTIC_PREFIX = "sxe_diag_v1_";
const DIAGNOSTIC_INDEX_KEY = "sxe_diag_index_v1";
const MAX_DIAGNOSTIC_LOGS = 200;
const REQUEST_FAILURE_WINDOW_MS = 2 * 60 * 1000;
const CIRCUIT_BREAKER_MS = 60 * 1000;
const requestHealth = { failures: [], blockedUntil: 0 };
let trackedRefreshInFlight = null;
const DEFAULT_SETTINGS = Object.freeze({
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
  saleCalendarRemindersEnabled: true,
  quietHoursEnabled: false,
  quietStart: 22,
  quietEnd: 8,
  notificationCooldownHours: 20,
  diagnosticsEnabled: true,
  highContrastMode: false,
  largeTextMode: false,
  textOnlyMode: false,
  reduceMotion: false,
  minimalMode: false,
  shapeIndicators: false,
  hideUrgencyMode: false,
  beginnerMode: false,
  cardLayout: "grid",
  colorScheme: "dark",
  monthlyBudgetCents: 0,
  iconBadgeEnabled: true,
  popupDensity: "comfortable",
  viewedDimming: true,
  dyslexiaFont: false,
  accentColor: "",
  demoMode: false,
  keyboardOnlyMode: false,
  paymentMethodFees: { pix: 0, cartao: 0, boleto: 0 },
  hapticFeedback: false,
  // v2.23.0 — a extensão não age sozinha ao abrir a página; o usuário dá play.
  // manualStartScope: "tab" = um play vale para a aba inteira;
  //                   "page" = pede play a cada página aberta.
  manualStart: true,
  manualStartScope: "tab"
});
const DEFAULT_PLAN_ACCESS = Object.freeze({
  plan: "founder",
  status: "active",
  source: "founder-preview",
  updatedAt: 0
});

function sanitizePlanAccess(value = {}) {
  const plan = ["free", "pro", "founder"].includes(value.plan) ? value.plan : DEFAULT_PLAN_ACCESS.plan;
  const status = ["active", "trial", "grace", "expired"].includes(value.status)
    ? value.status
    : DEFAULT_PLAN_ACCESS.status;
  return {
    plan,
    status,
    source: compactText(value.source || DEFAULT_PLAN_ACCESS.source).slice(0, 80),
    updatedAt: Number(value.updatedAt || 0),
    expiresAt: Number(value.expiresAt || 0)
  };
}

function buildPlanStatus(accessValue = {}, trackedCount = 0) {
  const access = sanitizePlanAccess(accessValue);
  const accessActive = ["active", "trial", "grace"].includes(access.status);
  const proAccess = accessActive && ["pro", "founder"].includes(access.plan);
  const trackedLimit = proAccess ? null : FREE_TRACKED_LIMIT;
  const count = Math.max(0, Number(trackedCount || 0));
  const displayName = access.plan === "founder"
    ? "Modo Fundador"
    : (proAccess ? "Plano Pro" : "Plano Gratuito");
  return {
    ...access,
    displayName,
    commercialMode: "preview",
    billingEnabled: false,
    proAccess,
    trackedCount: count,
    trackedLimit,
    remainingTracked: trackedLimit === null ? null : Math.max(0, trackedLimit - count),
    canAddTrackedGame: trackedLimit === null || count < trackedLimit,
    pricing: {
      currency: "BRL",
      monthlyCents: 990,
      yearlyCents: 8990
    },
    features: {
      unlimitedTracked: proAccess,
      advancedAlerts: proAccess,
      fullHistory: proAccess,
      smartTargets: proAccess,
      purchaseIntelligence: proAccess,
      deviceSync: false
    }
  };
}

async function getPlanStatus(trackedCount = null) {
  const stored = await chrome.storage.local.get(PLAN_ACCESS_KEY);
  const count = trackedCount === null ? (await listTrackedGames()).length : trackedCount;
  return buildPlanStatus(stored[PLAN_ACCESS_KEY] || DEFAULT_PLAN_ACCESS, count);
}

function comparisonKey(requestId) {
  return `comparison_${requestId}`;
}

function compactText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeTitle(value) {
  return compactText(value)
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[™®©]/g, "")
    .replace(/&/g, " and ")
    .replace(/\bgame of the year\b/g, " goty ")
    .replace(/\bdefinitive edition\b/g, " definitive ")
    .replace(/\bcomplete edition\b/g, " complete ")
    .replace(/\bultimate edition\b/g, " ultimate ")
    .replace(/\bdeluxe edition\b/g, " deluxe ")
    .replace(/\bgold edition\b/g, " gold ")
    .replace(/\bx\b/g, " 10 ")
    .replace(/\bix\b/g, " 9 ")
    .replace(/\bviii\b/g, " 8 ")
    .replace(/\bvii\b/g, " 7 ")
    .replace(/\bvi\b/g, " 6 ")
    .replace(/\bv\b/g, " 5 ")
    .replace(/\biv\b/g, " 4 ")
    .replace(/\biii\b/g, " 3 ")
    .replace(/\bii\b/g, " 2 ")
    .replace(/\b(the)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenSet(value) {
  return new Set(normalizeTitle(value).split(" ").filter((token) => token.length > 1));
}

const EDITION_TERMS = new Set([
  "deluxe", "ultimate", "complete", "gold", "premium", "definitive",
  "goty", "collection", "anthology", "supporter", "special", "standard",
  "anniversary", "enhanced", "royal", "founders", "collector", "collectors",
  "starter", "legacy"
]);
const CONTENT_TERMS = new Set([
  "dlc", "soundtrack", "season", "pass", "upgrade", "cosmetic", "pack",
  "bundle", "collection", "expansion", "add-on", "addon", "artbook",
  "skin", "currency", "coins", "points", "credits"
]);

const COMMERCE_NOISE_TERMS = new Set([
  "steam", "key", "gift", "account", "conta", "pc", "global", "latam",
  "worldwide", "row", "brazil", "brasil", "europe", "eu", "emea", "usa",
  "us", "turkey", "argentina", "digital", "download", "code", "codigo",
  "chave", "activation", "ativacao"
]);

function titleSimilarity(sourceTitle, candidateTitle) {
  const source = normalizeTitle(sourceTitle);
  const candidate = normalizeTitle(candidateTitle);
  if (!source || !candidate) return 0;
  if (source === candidate) return 1;

  const sourceTokens = tokenSet(source);
  const candidateTokens = tokenSet(candidate);
  const intersection = [...sourceTokens].filter((token) => candidateTokens.has(token)).length;
  const precision = candidateTokens.size ? intersection / candidateTokens.size : 0;
  const recall = sourceTokens.size ? intersection / sourceTokens.size : 0;
  let score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  if (source.includes(candidate) || candidate.includes(source)) {
    score = Math.max(score, 0.88);
  }

  const sourceNumbers = source.match(/\b\d+\b/g) || [];
  const candidateNumbers = candidate.match(/\b\d+\b/g) || [];
  if (sourceNumbers.join(",") !== candidateNumbers.join(",")) score -= 0.30;

  const compareQualifierGroup = (terms, penalty) => {
    const sourceFound = [...terms].filter((term) => sourceTokens.has(term));
    const candidateFound = [...terms].filter((term) => candidateTokens.has(term));
    if (sourceFound.join(",") !== candidateFound.join(",")) score -= penalty;
  };

  compareQualifierGroup(EDITION_TERMS, 0.20);
  compareQualifierGroup(CONTENT_TERMS, 0.30);

  if (sourceTokens.has("remastered") !== candidateTokens.has("remastered")) score -= 0.20;
  if (sourceTokens.has("remake") !== candidateTokens.has("remake")) score -= 0.20;

  return Math.max(0, Math.min(1, score));
}

function contentKindFromProduct(title, metadata = {}) {
  const productType = compactText(metadata.productType || metadata.type).toLowerCase();
  const entityType = compactText(metadata.entityType).toLowerCase();
  if (entityType === "bundle" || entityType === "sub" || entityType === "package") return "bundle";
  if (productType === "game") return "game";
  if (["dlc", "downloadablecontent", "music", "soundtrack", "demo", "video", "mod"].includes(productType)) {
    if (productType === "downloadablecontent") return "dlc";
    return productType === "music" ? "soundtrack" : productType;
  }

  const normalized = normalizeTitle(title);
  if (/\b(soundtrack|trilha sonora|music album)\b/.test(normalized)) return "soundtrack";
  if (/\b(season pass|passe de temporada)\b/.test(normalized)) return "season-pass";
  if (/\b(dlc|expansion|expansao|add on|addon|artbook|digital art book|story expansion)\b/.test(normalized)) return "dlc";
  if (/\b(cosmetic|skin|currency|coins|points|credits)\b/.test(normalized)) return "addon";
  if (/\b(bundle|collection|anthology)\b/.test(normalized)) return "bundle";
  return "game";
}

function canonicalProductTokens(value) {
  const normalized = normalizeTitle(value);
  const tokens = normalized.split(" ").filter(Boolean);
  const hasStandard = tokens.includes("standard");
  return tokens.filter((token) =>
    !COMMERCE_NOISE_TERMS.has(token)
    && token !== "edition"
    && !(hasStandard && token === "standard")
  );
}

function strictProductCompatibility(sourceTitle, candidateTitle, metadata = {}) {
  const sourceKind = contentKindFromProduct(sourceTitle, {
    productType: metadata.sourceProductType,
    entityType: metadata.sourceEntityType
  });
  const candidateKind = contentKindFromProduct(candidateTitle, {
    productType: metadata.candidateProductType,
    entityType: metadata.candidateEntityType
  });
  const genericContentMarkers = new Set([
    "dlc", "expansion", "expansao", "soundtrack", "season", "pass",
    "addon", "add", "on"
  ]);
  const stripGenericMarkers = (tokens, kind) => kind === "game"
    ? tokens
    : tokens.filter((token) => !genericContentMarkers.has(token));
  const sourceTokens = stripGenericMarkers(canonicalProductTokens(sourceTitle), sourceKind);
  const candidateTokens = stripGenericMarkers(canonicalProductTokens(candidateTitle), candidateKind);
  const reject = (code, reason) => ({
    compatible: false,
    code,
    reason,
    sourceKind,
    candidateKind
  });

  if (!sourceTokens.length || !candidateTokens.length) {
    return reject("invalid-title", "O título não contém informações suficientes para confirmar o produto.");
  }
  if (sourceKind !== candidateKind && (sourceKind !== "game" || candidateKind !== "game")) {
    return reject(
      "content-type-mismatch",
      `Conteúdo incompatível: ${sourceKind} não pode usar preço de ${candidateKind}.`
    );
  }

  const sourceProfile = extractQualifierProfile(sourceTitle);
  const candidateProfile = extractQualifierProfile(candidateTitle);
  const normalizedEditions = (profile) => profile.editions.filter((term) => term !== "standard").sort();
  if (normalizedEditions(sourceProfile).join(",") !== normalizedEditions(candidateProfile).join(",")) {
    return reject("edition-mismatch", "A edição do produto não coincide exatamente.");
  }
  if (sourceProfile.remastered !== candidateProfile.remastered || sourceProfile.remake !== candidateProfile.remake) {
    return reject("remake-mismatch", "Remake e remaster precisam coincidir exatamente.");
  }
  if (sourceProfile.numbers.slice().sort().join(",") !== candidateProfile.numbers.slice().sort().join(",")) {
    return reject("number-mismatch", "A numeração do título não coincide.");
  }

  const sourceSet = new Set(sourceTokens);
  const candidateSet = new Set(candidateTokens);
  const sameTokens = sourceSet.size === candidateSet.size
    && [...sourceSet].every((token) => candidateSet.has(token));
  if (sameTokens) {
    return { compatible: true, code: "exact-product", reason: "", sourceKind, candidateKind };
  }

  const sourceInsideCandidate = [...sourceSet].every((token) => candidateSet.has(token));
  const candidateInsideSource = [...candidateSet].every((token) => sourceSet.has(token));
  if (sourceInsideCandidate || candidateInsideSource) {
    return reject(
      "extra-content",
      "Um dos títulos contém conteúdo adicional; pode ser DLC, expansão, pacote ou outra versão."
    );
  }

  return reject(
    "different-product",
    "Os títulos não identificam exatamente o mesmo produto."
  );
}

function isValidHistoryPriceCents(value) {
  const cents = finiteNumberOrNull(value);
  return Number.isFinite(cents) && cents > MIN_VALID_HISTORY_PRICE_CENTS;
}

function historyPriceCentsOrNull(value) {
  return isValidHistoryPriceCents(value) ? Number(value) : null;
}

function finiteNumberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatBRLFromCents(cents) {
  if (!Number.isFinite(cents)) return null;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  }).format(cents / 100);
}

function parseBRLToCents(text) {
  const match = compactText(text).match(/R\$\s*([\d.]+,\d{2})/i);
  if (!match) return null;
  const value = Number(match[1].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(value) ? Math.round(value * 100) : null;
}

function decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

function stripHtml(value) {
  return compactText(decodeHtmlEntities(String(value || "").replace(/<[^>]+>/g, " ")));
}

function cacheKeyForTitle(title) {
  const normalized = normalizeTitle(title);
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `steam_price_${STEAM_CACHE_VERSION}_${(hash >>> 0).toString(16)}`;
}

async function readSteamCache(title) {
  const key = cacheKeyForTitle(title);
  const stored = await chrome.storage.local.get(key);
  const entry = stored[key];
  if (!entry) return null;
  const ttl = entry.result?.found ? STEAM_CACHE_TTL_MS : STEAM_NEGATIVE_CACHE_TTL_MS;
  if (Date.now() - Number(entry.cachedAt || 0) > ttl) {
    await chrome.storage.local.remove(key);
    return null;
  }
  return entry.result || null;
}

async function writeSteamCache(title, result) {
  const key = cacheKeyForTitle(title);
  await chrome.storage.local.set({
    [key]: { title: compactText(title), cachedAt: Date.now(), result }
  });
}

function apiItemsToCandidates(items) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item?.id && item?.name)
    .filter((item) => !["sub", "package"].includes(String(item.type || "").toLowerCase()))
    .map((item) => {
      const price = item.price || null;
      const finalCents = finiteNumberOrNull(price?.final);
      const initialCents = finiteNumberOrNull(price?.initial);
      const formatted = compactText(price?.final_formatted);
      const isFree = /free|gratuito/i.test(formatted) || finalCents === 0;
      return {
        entityType: "app",
        entityId: Number(item.id),
        appId: Number(item.id),
        title: compactText(item.name),
        priceCents: isFree ? 0 : finalCents,
        initialPriceCents: isFree ? 0 : initialCents,
        priceText: isFree ? "Gratuito" : formatted || formatBRLFromCents(finalCents),
        initialPriceText: compactText(price?.initial_formatted) || formatBRLFromCents(initialCents),
        discountPercent: Number(price?.discount_percent || 0),
        image: item.tiny_image || null,
        url: `https://store.steampowered.com/app/${Number(item.id)}/?cc=br&l=brazilian`,
        source: "storesearch"
      };
    });
}

function parseSteamSearchHtml(html) {
  const candidates = [];
  const blocks = String(html || "").match(/<a\b[^>]*class=["'][^"']*\bsearch_result_row\b[^"']*["'][^>]*>[\s\S]*?<\/a>/gi) || [];

  for (const block of blocks) {
    const hrefMatch = block.match(/href=["']([^"']+)["']/i);
    const titleMatch = block.match(/<span\b[^>]*class=["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    if (!hrefMatch || !titleMatch) continue;

    const url = decodeHtmlEntities(hrefMatch[1]);
    const title = stripHtml(titleMatch[1]);
    if (!title) continue;

    const entityMatch = url.match(/store\.steampowered\.com\/(app|sub|bundle)\/(\d+)/i);
    if (!entityMatch) continue;

    const plainText = stripHtml(block);
    const priceMatches = plainText.match(/R\$\s*[\d.]+,\d{2}/gi) || [];
    const finalPriceText = priceMatches.length ? priceMatches[priceMatches.length - 1] : "";
    const initialPriceText = priceMatches.length > 1 ? priceMatches[0] : finalPriceText;
    const discountMatch = plainText.match(/-(\d{1,3})%/);
    const free = /gratuito|free to play|jogar gratuitamente/i.test(plainText);
    const entityType = entityMatch[1].toLowerCase();
    const entityId = Number(entityMatch[2]);

    candidates.push({
      entityType,
      entityId,
      appId: entityType === "app" ? entityId : null,
      title,
      priceCents: free ? 0 : parseBRLToCents(finalPriceText),
      initialPriceCents: free ? 0 : parseBRLToCents(initialPriceText),
      priceText: free ? "Gratuito" : finalPriceText || "Preço indisponível",
      initialPriceText: free ? "Gratuito" : initialPriceText || "",
      discountPercent: Number(discountMatch?.[1] || 0),
      image: null,
      url: url.includes("?") ? `${url}&cc=br&l=brazilian` : `${url}?cc=br&l=brazilian`,
      source: "search-results"
    });
  }
  return candidates;
}

function serializeError(error) {
  return {
    name: compactText(error?.name),
    message: compactText(error?.message || error),
    stack: compactText(error?.stack).slice(0, 1200)
  };
}

async function logDiagnostic(level, event, data = {}) {
  try {
    const settings = await getSettings().catch(() => DEFAULT_SETTINGS);
    if (!settings.diagnosticsEnabled && level !== "error") return;
    const id = `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
    const key = `${DIAGNOSTIC_PREFIX}${id}`;
    const stored = await chrome.storage.local.get(DIAGNOSTIC_INDEX_KEY);
    const index = Array.isArray(stored[DIAGNOSTIC_INDEX_KEY]) ? stored[DIAGNOSTIC_INDEX_KEY] : [];
    const next = [...index, key].slice(-MAX_DIAGNOSTIC_LOGS);
    const remove = index.filter((item) => !next.includes(item));
    if (remove.length) await chrome.storage.local.remove(remove);
    await chrome.storage.local.set({
      [key]: { at: Date.now(), level, event: compactText(event), data },
      [DIAGNOSTIC_INDEX_KEY]: next
    });
  } catch (_) {
    // Diagnóstico nunca deve interromper a extensão.
  }
}

const DECISION_LOG_KEY = "sxe_decision_log_v1";
const MAX_DECISION_LOG = 100;

async function logDecision(kind, data = {}) {
  try {
    const stored = await chrome.storage.local.get(DECISION_LOG_KEY);
    const log = Array.isArray(stored[DECISION_LOG_KEY]) ? stored[DECISION_LOG_KEY] : [];
    const next = [...log, { at: Date.now(), kind: compactText(kind), data }].slice(-MAX_DECISION_LOG);
    await chrome.storage.local.set({ [DECISION_LOG_KEY]: next });
  } catch (_) {
    // O histórico de decisões nunca deve interromper a extensão.
  }
}

function registerRequestFailure() {
  const now = Date.now();
  requestHealth.failures = requestHealth.failures.filter((at) => now - at < REQUEST_FAILURE_WINDOW_MS);
  requestHealth.failures.push(now);
  if (requestHealth.failures.length >= 5) requestHealth.blockedUntil = now + CIRCUIT_BREAKER_MS;
}

function registerRequestSuccess() {
  requestHealth.failures = [];
  requestHealth.blockedUntil = 0;
}

async function fetchWithRetry(url, options = {}, context = "request") {
  if (Date.now() < requestHealth.blockedUntil) {
    throw new Error("Consultas temporariamente pausadas após várias falhas. Tente novamente em um minuto.");
  }
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (response.ok) {
        registerRequestSuccess();
        return response;
      }
      const retryable = response.status === 429 || response.status >= 500;
      let responseReason = "";
      try {
        const errorPayload = await response.clone().json();
        responseReason = compactText(errorPayload?.reason_phrase || errorPayload?.message || errorPayload?.error);
      } catch (_) {}
      const error = new Error(responseReason
        ? `${context}: ${responseReason}`
        : `${context}: status ${response.status}.`);
      if (!retryable || attempt === 2) throw error;
      lastError = error;
    } catch (error) {
      lastError = error;
      if (attempt === 2) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1) ** 2));
  }
  registerRequestFailure();
  await logDiagnostic("error", "steam_request_failed", { context, url: String(url), error: serializeError(lastError) });
  throw lastError || new Error(`${context}: falha desconhecida.`);
}

async function fetchStoreSearchCandidates(term) {
  const endpoint = new URL("https://store.steampowered.com/api/storesearch/");
  endpoint.searchParams.set("term", term);
  endpoint.searchParams.set("l", "brazilian");
  endpoint.searchParams.set("cc", "BR");

  const response = await fetchWithRetry(endpoint.toString(), {
    method: "GET",
    credentials: "omit",
    headers: { Accept: "application/json" }
  }, "Busca rápida da Steam");
  const payload = await response.json();
  return apiItemsToCandidates(payload?.items);
}

async function fetchSearchPageCandidates(term) {
  const endpoint = new URL("https://store.steampowered.com/search/results/");
  endpoint.searchParams.set("query", "");
  endpoint.searchParams.set("start", "0");
  endpoint.searchParams.set("count", "25");
  endpoint.searchParams.set("dynamic_data", "");
  endpoint.searchParams.set("sort_by", "_ASC");
  endpoint.searchParams.set("term", term);
  endpoint.searchParams.set("infinite", "1");
  endpoint.searchParams.set("cc", "BR");
  endpoint.searchParams.set("l", "brazilian");

  const response = await fetchWithRetry(endpoint.toString(), {
    method: "GET",
    credentials: "omit",
    headers: {
      Accept: "application/json,text/html;q=0.9,*/*;q=0.8",
      "X-Requested-With": "XMLHttpRequest"
    }
  }, "Busca detalhada da Steam");

  const text = await response.text();
  let html = text;
  try {
    const payload = JSON.parse(text);
    html = payload?.results_html || payload?.html || "";
  } catch (_) {
    // Algumas respostas podem vir como HTML direto.
  }
  return parseSteamSearchHtml(html);
}

function buildQueryVariants(title) {
  const variants = [compactText(title)];
  const withoutEdition = compactText(title)
    .replace(/\s*[\[(](definitive|deluxe|ultimate|complete|gold|premium|goty|special|supporter)\s+edition[\])]/ig, "")
    .replace(/\s+(definitive|deluxe|ultimate|complete|gold|premium|goty|special|supporter)\s+edition\b/ig, "")
    .trim();
  if (withoutEdition && normalizeTitle(withoutEdition) !== normalizeTitle(title)) variants.push(withoutEdition);

  const beforeColon = compactText(title).split(/\s*:\s*/)[0];
  if (beforeColon.length >= 4 && normalizeTitle(beforeColon) !== normalizeTitle(title)) variants.push(beforeColon);

  return [...new Set(variants)].slice(0, 3);
}

function rankCandidates(searchTitle, candidates) {
  return candidates
    .filter((candidate) => candidate?.title && candidate?.url)
    .map((candidate) => {
      const strictCompatibility = strictProductCompatibility(searchTitle, candidate.title, {
        candidateProductType: candidate.productType,
        candidateEntityType: candidate.entityType
      });
      return {
        ...candidate,
        strictCompatibility,
        score: strictCompatibility.compatible ? titleSimilarity(searchTitle, candidate.title) : 0
      };
    })
    .sort((a, b) => {
      if (a.strictCompatibility?.compatible !== b.strictCompatibility?.compatible) {
        return a.strictCompatibility?.compatible ? -1 : 1;
      }
      if (Math.abs(b.score - a.score) > 0.03) return b.score - a.score;
      const aHasPrice = Number.isFinite(a.priceCents) ? 1 : 0;
      const bHasPrice = Number.isFinite(b.priceCents) ? 1 : 0;
      return bHasPrice - aHasPrice;
    });
}

function steamAppDetailsStorageKey(appId) {
  return `${STEAM_APP_DETAILS_PREFIX}${Number(appId)}`;
}

const PT_MONTH_ABBR = {
  jan: 0, fev: 1, mar: 2, abr: 3, mai: 4, jun: 5,
  jul: 6, ago: 7, set: 8, out: 9, nov: 10, dez: 11
};

function parseSteamReleaseDate(text) {
  const match = compactText(text).toLowerCase().match(/(\d{1,2})\s+de\s+([a-zçã]{3,4})\.?\s+de\s+(\d{4})/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = PT_MONTH_ABBR[match[2].slice(0, 3)];
  const year = Number(match[3]);
  if (!Number.isInteger(month) || !Number.isFinite(day) || !Number.isFinite(year)) return null;
  const timestamp = Date.UTC(year, month, day);
  return Number.isFinite(timestamp) ? timestamp : null;
}

async function getSteamAppDescriptor(appId) {
  const numericId = Number(appId);
  if (!Number.isInteger(numericId) || numericId <= 0) return null;
  const key = steamAppDetailsStorageKey(numericId);
  try {
    const stored = await chrome.storage.local.get(key);
    const cached = stored[key];
    if (cached && Date.now() - Number(cached.cachedAt || 0) < STEAM_APP_DETAILS_TTL_MS) return cached;
  } catch (_) {}

  const endpoint = new URL("https://store.steampowered.com/api/appdetails/");
  endpoint.searchParams.set("appids", String(numericId));
  endpoint.searchParams.set("l", "brazilian");
  endpoint.searchParams.set("cc", "BR");
  const response = await fetchWithRetry(endpoint.toString(), {
    method: "GET",
    credentials: "omit",
    headers: { Accept: "application/json" }
  }, "Validação do tipo de produto Steam");
  const payload = await response.json();
  const app = payload?.[String(numericId)];
  if (!app?.success || !app.data) return null;
  const overview = app.data.price_overview || null;
  const descriptor = {
    appId: numericId,
    title: compactText(app.data.name),
    productType: compactText(app.data.type || "game").toLowerCase(),
    coverUrl: compactText(app.data.header_image || app.data.capsule_image || ""),
    isFree: Boolean(app.data.is_free),
    fullGameAppId: finiteNumberOrNull(app.data.fullgame?.appid),
    fullGameTitle: compactText(app.data.fullgame?.name),
    priceCents: app.data.is_free ? 0 : finiteNumberOrNull(overview?.final),
    initialPriceCents: app.data.is_free ? 0 : finiteNumberOrNull(overview?.initial),
    priceText: app.data.is_free
      ? "Gratuito"
      : compactText(overview?.final_formatted) || formatBRLFromCents(finiteNumberOrNull(overview?.final)),
    initialPriceText: app.data.is_free
      ? "Gratuito"
      : compactText(overview?.initial_formatted) || formatBRLFromCents(finiteNumberOrNull(overview?.initial)),
    discountPercent: Number(overview?.discount_percent || 0),
    genres: Array.isArray(app.data.genres) ? app.data.genres.map((genre) => compactText(genre?.description)).filter(Boolean).slice(0, 5) : [],
    dlcAppIds: Array.isArray(app.data.dlc) ? app.data.dlc.map((id) => Number(id)).filter((id) => Number.isFinite(id)).slice(0, 20) : [],
    releaseDateText: compactText(app.data.release_date?.date),
    releaseAt: parseSteamReleaseDate(app.data.release_date?.date),
    cachedAt: Date.now()
  };
  try { await chrome.storage.local.set({ [key]: descriptor }); } catch (_) {}
  return descriptor;
}

async function getDlcInfo(appId) {
  const base = await getSteamAppDescriptor(appId);
  if (!base?.dlcAppIds?.length) return { available: false, totalDlc: 0, recentDlc: [], allDlc: [] };
  const details = await Promise.all(base.dlcAppIds.slice(0, 8).map((dlcAppId) =>
    getSteamAppDescriptor(dlcAppId).catch(() => null)
  ));
  const allDlc = details
    .filter(Boolean)
    .map((item) => ({
      appId: item.appId,
      title: item.title,
      priceCents: item.priceCents,
      priceText: item.priceText,
      releaseAt: item.releaseAt
    }));
  const recentCutoff = Date.now() - (60 * 24 * 60 * 60 * 1000);
  const recentDlc = allDlc.filter((item) => Number.isFinite(item.releaseAt) && item.releaseAt >= recentCutoff);
  return {
    available: true,
    totalDlc: base.dlcAppIds.length,
    allDlc,
    recentDlc
  };
}

async function findBundlesContaining(title) {
  // v2.22.0 — "Caçador de bundle": storesearch já retorna pacotes/subs, mas
  // apiItemsToCandidates() os filtra fora de propósito (não são o "mesmo
  // produto" pra fins de match Steam×Eneba). Aqui buscamos separado, só pra
  // avisar que existe um pacote contendo o jogo — não calculamos se comprar
  // o pacote compensa, porque a Steam não expõe o preço individual de cada
  // item dentro dele por essa API.
  try {
    const endpoint = new URL("https://store.steampowered.com/api/storesearch/");
    endpoint.searchParams.set("term", title);
    endpoint.searchParams.set("l", "brazilian");
    endpoint.searchParams.set("cc", "BR");
    const response = await fetchWithRetry(endpoint.toString(), {
      method: "GET",
      credentials: "omit",
      headers: { Accept: "application/json" }
    }, "Busca de pacotes na Steam");
    const payload = await response.json();
    // A busca da Steam já filtra por relevância ao termo; não precisamos
    // reaplicar similaridade de título aqui — só separar pacotes de jogos.
    const bundles = (Array.isArray(payload?.items) ? payload.items : [])
      .filter((item) => ["sub", "package", "bundle"].includes(String(item.type || "").toLowerCase()))
      .map((item) => ({
        id: Number(item.id),
        type: String(item.type || "").toLowerCase(),
        title: compactText(item.name),
        priceCents: finiteNumberOrNull(item.price?.final),
        priceText: compactText(item.price?.final_formatted) || formatBRLFromCents(finiteNumberOrNull(item.price?.final)),
        url: `https://store.steampowered.com/${String(item.type).toLowerCase() === "bundle" ? "bundle" : "sub"}/${Number(item.id)}/?cc=br&l=brazilian`
      }))
      .filter((bundle) => Number.isFinite(bundle.id))
      .sort((a, b) => (a.priceCents ?? Infinity) - (b.priceCents ?? Infinity))
      .slice(0, 3);
    return { available: bundles.length > 0, bundles };
  } catch (error) {
    return { available: false, bundles: [] };
  }
}

async function enrichAppPrice(candidate) {
  if (!candidate?.appId) return candidate;
  try {
    const descriptor = await getSteamAppDescriptor(candidate.appId);
    if (!descriptor) return candidate;
    return {
      ...candidate,
      productType: descriptor.productType,
      fullGameAppId: descriptor.fullGameAppId,
      fullGameTitle: descriptor.fullGameTitle,
      priceCents: Number.isFinite(descriptor.priceCents) ? descriptor.priceCents : candidate.priceCents,
      initialPriceCents: Number.isFinite(descriptor.initialPriceCents) ? descriptor.initialPriceCents : candidate.initialPriceCents,
      priceText: descriptor.priceText || candidate.priceText || "Preço indisponível",
      initialPriceText: descriptor.initialPriceText || candidate.initialPriceText || "",
      discountPercent: Number(descriptor.discountPercent || candidate.discountPercent || 0)
    };
  } catch (_) {
    return candidate;
  }
}


function confidenceInfo(score, confirmed = false) {
  if (confirmed) return { level: "confirmed", label: "Confirmado", requiresReview: false };
  if (score >= 0.97) return { level: "exact", label: "Exata", requiresReview: false };
  if (score >= 0.90) return { level: "high", label: "Alta", requiresReview: false };
  if (score >= 0.80) return { level: "probable", label: "Provável", requiresReview: true };
  return { level: "low", label: "Baixa", requiresReview: true };
}

function publicCandidate(candidate) {
  if (!candidate) return null;
  return {
    entityType: candidate.entityType,
    entityId: candidate.entityId,
    appId: candidate.appId || null,
    title: candidate.title,
    score: Number(candidate.score || 0),
    priceCents: Number.isFinite(candidate.priceCents) ? candidate.priceCents : null,
    initialPriceCents: Number.isFinite(candidate.initialPriceCents) ? candidate.initialPriceCents : null,
    priceText: candidate.priceText || "Preço indisponível",
    initialPriceText: candidate.initialPriceText || "",
    discountPercent: Number(candidate.discountPercent || 0),
    image: candidate.image || null,
    url: candidate.url,
    productType: compactText(candidate.productType || ""),
    fullGameAppId: finiteNumberOrNull(candidate.fullGameAppId),
    fullGameTitle: compactText(candidate.fullGameTitle),
    strictCompatible: candidate.strictCompatibility?.compatible !== false,
    compatibilityReason: compactText(candidate.strictCompatibility?.reason),
    source: candidate.source || "unknown",
    fetchedAt: Number(candidate.fetchedAt || Date.now()),
    priceQuality: candidate.priceQuality || null
  };
}

async function fetchMappedCandidate(mapping) {
  const selected = mapping?.selected || mapping;
  const entityType = compactText(selected?.entityType).toLowerCase();
  const entityId = Number(selected?.entityId || selected?.appId);
  if (!entityType || !Number.isFinite(entityId)) return null;

  const base = {
    entityType,
    entityId,
    appId: entityType === "app" ? entityId : null,
    title: compactText(selected.title || mapping?.steamTitle || "Jogo selecionado"),
    priceCents: finiteNumberOrNull(selected.priceCents),
    initialPriceCents: finiteNumberOrNull(selected.initialPriceCents),
    priceText: compactText(selected.priceText) || "Preço indisponível",
    initialPriceText: compactText(selected.initialPriceText),
    discountPercent: Number(selected.discountPercent || 0),
    image: selected.image || null,
    url: selected.url || `https://store.steampowered.com/${entityType}/${entityId}/?cc=br&l=brazilian`,
    source: "saved-mapping",
    score: 1
  };

  if (entityType === "app") return enrichAppPrice(base);

  try {
    const term = base.title;
    const candidates = [
      ...(await fetchStoreSearchCandidates(term)),
      ...(await fetchSearchPageCandidates(term))
    ];
    const exact = candidates.find((item) => item.entityType === entityType && Number(item.entityId) === entityId);
    return exact ? { ...exact, score: 1, source: "saved-mapping-refresh" } : base;
  } catch (_) {
    return base;
  }
}

function buildLookupResult(query, selected, candidates, options = {}) {
  const publicCandidates = candidates.map(publicCandidate).filter(Boolean).slice(0, 3);
  const selectedStrictCompatibility = selected
    ? selected.strictCompatibility || strictProductCompatibility(query, selected.title, {
      candidateProductType: selected.productType,
      candidateEntityType: selected.entityType
    })
    : null;
  const publicSelected = selectedStrictCompatibility?.compatible === false ? null : publicCandidate(selected);
  const score = Number(publicSelected?.score || 0);
  const confidence = confidenceInfo(score, Boolean(options.confirmed));
  const second = publicCandidates.find((candidate) =>
    !publicSelected || candidate.entityType !== publicSelected.entityType || candidate.entityId !== publicSelected.entityId
  );
  const closeAlternative = Boolean(publicSelected && second && Math.abs(score - Number(second.score || 0)) <= 0.06);
  const compatibility = publicSelected ? compatibilityAnalysis(query, publicSelected.title) : { severity: "none", warnings: [] };
  const requiresReview = options.confirmed ? false : confidence.requiresReview || closeAlternative || compatibility.severity === "high";

  if (!publicSelected) {
    return {
      found: false,
      query,
      fetchedAt: Date.now(),
      reason: options.reason
        || selectedStrictCompatibility?.reason
        || "Não existe correspondência suficientemente exata na Steam.",
      temporaryError: Boolean(options.temporaryError),
      candidates: publicCandidates,
      confidence,
      requiresReview: true,
      confirmed: false,
      compatibility: { severity: "none", warnings: [] }
    };
  }

  return {
    found: true,
    query,
    fetchedAt: Date.now(),
    ...publicSelected,
    selected: publicSelected,
    candidates: publicCandidates,
    confidence: options.confirmed ? confidenceInfo(1, true) : confidence,
    requiresReview,
    confirmed: Boolean(options.confirmed),
    closeAlternative,
    compatibility
  };
}

async function fetchSteamLookup(title, mapping = null) {
  const cleanTitle = compactText(title);
  const normalized = normalizeTitle(cleanTitle);
  if (!normalized) return { found: false, query: cleanTitle, reason: "Título inválido.", candidates: [] };

  if (mapping?.selected || mapping?.entityId) {
    try {
      const mapped = await fetchMappedCandidate(mapping);
      if (mapped) return buildLookupResult(cleanTitle, mapped, [mapped], { confirmed: true });
    } catch (_) {
      // Se o vínculo salvo falhar, a busca normal continua abaixo.
    }
  }

  const cached = await readSteamCache(cleanTitle);
  if (cached) return { ...cached, cached: true };
  if (steamLookupInFlight.has(normalized)) return steamLookupInFlight.get(normalized);

  const lookupPromise = (async () => {
    let allCandidates = [];
    const errors = [];
    try {
      for (const query of buildQueryVariants(cleanTitle)) {
        try {
          allCandidates.push(...await fetchStoreSearchCandidates(query));
        } catch (error) {
          errors.push(error?.message || "Falha na busca rápida.");
        }

        const fastBest = rankCandidates(cleanTitle, allCandidates)[0];
        if (fastBest?.score >= 0.94 && Number.isFinite(fastBest.priceCents)) break;

        try {
          allCandidates.push(...await fetchSearchPageCandidates(query));
        } catch (error) {
          errors.push(error?.message || "Falha na busca detalhada.");
        }

        const detailedBest = rankCandidates(cleanTitle, allCandidates)[0];
        if (detailedBest?.score >= 0.94) break;
      }

      const unique = new Map();
      for (const candidate of allCandidates) {
        const key = `${candidate.entityType}:${candidate.entityId}`;
        const previous = unique.get(key);
        if (!previous || (!Number.isFinite(previous.priceCents) && Number.isFinite(candidate.priceCents))) {
          unique.set(key, candidate);
        }
      }

      let ranked = rankCandidates(cleanTitle, [...unique.values()]);
      const top = await Promise.all(ranked.slice(0, 5).map(enrichAppPrice));
      ranked = rankCandidates(cleanTitle, [
        ...top,
        ...ranked.slice(5)
      ]);

      const minimumScore = normalizeTitle(cleanTitle).split(" ").length <= 1 ? 0.88 : 0.62;
      const best = ranked[0];
      let result;

      if (!best || best.score < minimumScore) {
        result = buildLookupResult(cleanTitle, null, ranked.slice(0, 3), {
          reason: errors.length && !ranked.length
            ? "A Steam não respondeu à pesquisa. Tente recarregar."
            : "Nenhum resultado seguro foi escolhido automaticamente.",
          temporaryError: Boolean(errors.length && !ranked.length)
        });
      } else {
        result = buildLookupResult(cleanTitle, best, ranked.slice(0, 3));
      }

      await writeSteamCache(cleanTitle, result);
      return result;
    } catch (error) {
      return buildLookupResult(cleanTitle, null, [], {
        temporaryError: true,
        reason: error?.message || "Não foi possível consultar a Steam."
      });
    } finally {
      steamLookupInFlight.delete(normalized);
    }
  })();

  steamLookupInFlight.set(normalized, lookupPromise);
  return lookupPromise;
}


function stableHash(value) {
  const text = String(value || "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function sanitizeShortcuts(value = {}) {
  const defaults = DEFAULT_SETTINGS.shortcuts;
  const result = {};
  for (const key of Object.keys(defaults)) {
    const raw = compactText(value?.[key]).toLowerCase();
    result[key] = /^[a-z0-9]$/.test(raw) ? raw : defaults[key];
  }
  return result;
}

function sanitizeSettings(value = {}) {
  const numberInRange = (raw, fallback, min, max) => {
    const parsed = Number(raw ?? fallback);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
  };
  const feePercent = numberInRange(value.feePercent, DEFAULT_SETTINGS.feePercent, 0, 40);
  const minSavings = numberInRange(value.minSavings, DEFAULT_SETTINGS.minSavings, 0, 10000);
  const minPrice = numberInRange(value.minPrice, DEFAULT_SETTINGS.minPrice, 0, 100000);
  const maxPrice = numberInRange(value.maxPrice, DEFAULT_SETTINGS.maxPrice, 0, 100000);
  const minSteamDiscount = numberInRange(value.minSteamDiscount, DEFAULT_SETTINGS.minSteamDiscount, 0, 100);
  const alertIntervalHours = numberInRange(value.alertIntervalHours, DEFAULT_SETTINGS.alertIntervalHours, 1, 168);
  const maxHistory = Math.round(numberInRange(value.maxHistory, DEFAULT_SETTINGS.maxHistory, 10, 365));
  const quietStart = Math.round(numberInRange(value.quietStart, DEFAULT_SETTINGS.quietStart, 0, 23));
  const quietEnd = Math.round(numberInRange(value.quietEnd, DEFAULT_SETTINGS.quietEnd, 0, 23));
  const notificationCooldownHours = numberInRange(value.notificationCooldownHours, DEFAULT_SETTINGS.notificationCooldownHours, 1, 168);
  return {
    feePercent,
    compareMode: value.compareMode === "advertised" ? "advertised" : "estimated",
    minSavings,
    minPrice,
    maxPrice,
    minSteamDiscount,
    autoCompare: value.autoCompare !== false,
    visibleOnly: value.visibleOnly !== false,
    historyEnabled: value.historyEnabled !== false,
    alertsEnabled: value.alertsEnabled !== false,
    alertIntervalHours,
    maxHistory,
    hideUnavailable: value.hideUnavailable === true,
    hideRisky: value.hideRisky === true,
    scepticMode: value.scepticMode === true,
    colorblindSafe: value.colorblindSafe === true,
    readableMode: value.readableMode === true,
    fullNarrationMode: value.fullNarrationMode === true,
    shortcuts: sanitizeShortcuts(value.shortcuts),
    badgeMode: ["compact", "normal", "detailed"].includes(value.badgeMode) ? value.badgeMode : DEFAULT_SETTINGS.badgeMode,
    saleCalendarRemindersEnabled: value.saleCalendarRemindersEnabled !== false,
    quietHoursEnabled: value.quietHoursEnabled === true,
    quietStart,
    quietEnd,
    notificationCooldownHours,
    diagnosticsEnabled: value.diagnosticsEnabled !== false,
    highContrastMode: value.highContrastMode === true,
    largeTextMode: value.largeTextMode === true,
    textOnlyMode: value.textOnlyMode === true,
    reduceMotion: value.reduceMotion === true,
    minimalMode: value.minimalMode === true,
    shapeIndicators: value.shapeIndicators === true,
    hideUrgencyMode: value.hideUrgencyMode === true,
    beginnerMode: value.beginnerMode === true,
    cardLayout: value.cardLayout === "list" ? "list" : "grid",
    colorScheme: ["light", "auto"].includes(value.colorScheme) ? value.colorScheme : "dark",
    monthlyBudgetCents: Math.max(0, Math.round(numberInRange(value.monthlyBudgetCents, DEFAULT_SETTINGS.monthlyBudgetCents, 0, 10000000))),
    iconBadgeEnabled: value.iconBadgeEnabled !== false,
    popupDensity: value.popupDensity === "compact" ? "compact" : "comfortable",
    viewedDimming: value.viewedDimming !== false,
    dyslexiaFont: value.dyslexiaFont === true,
    accentColor: /^#[0-9a-fA-F]{6}$/.test(compactText(value.accentColor)) ? compactText(value.accentColor) : "",
    demoMode: value.demoMode === true,
    keyboardOnlyMode: value.keyboardOnlyMode === true,
    paymentMethodFees: {
      pix: numberInRange(value.paymentMethodFees?.pix, DEFAULT_SETTINGS.paymentMethodFees.pix, -50, 50),
      cartao: numberInRange(value.paymentMethodFees?.cartao, DEFAULT_SETTINGS.paymentMethodFees.cartao, -50, 50),
      boleto: numberInRange(value.paymentMethodFees?.boleto, DEFAULT_SETTINGS.paymentMethodFees.boleto, -50, 50)
    },
    hapticFeedback: value.hapticFeedback === true,
    manualStart: value.manualStart !== false,
    manualStartScope: value.manualStartScope === "page" ? "page" : "tab"
  };
}

async function getSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return sanitizeSettings(stored[SETTINGS_KEY] || {});
}

async function saveSettings(next) {
  const settings = sanitizeSettings(next);
  await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  await schedulePriceWatch(settings);
  return settings;
}

// Chave da API do IsThereAnyDeal fornecida pelo dono desta instalação.
// v2.22.1 — o usuário pediu explicitamente que ela já venha salva e ativa,
// sem precisar colar nada no popup a cada instalação/perfil novo.
const DEFAULT_ITAD_API_KEY = "15f6b05b17666829bbc9f8a67d88fa07b9abdf2c";
const DEFAULT_ITAD_MONTHS = 24;

function sanitizeItadConfig(value = {}) {
  const monthsRaw = Number(value.months ?? DEFAULT_ITAD_MONTHS);
  const months = Number.isFinite(monthsRaw) ? Math.max(3, Math.min(120, Math.round(monthsRaw))) : DEFAULT_ITAD_MONTHS;
  return {
    enabled: value.enabled === true,
    apiKey: compactText(value.apiKey).slice(0, 240),
    months,
    // Marca se o usuário DESLIGOU a API de propósito pelo popup. Sem esse
    // marcador não dava para distinguir "desligado por escolha" de "nunca foi
    // configurado" — e era exatamente aí que a extensão ficava sem histórico
    // para sempre, em silêncio.
    userDisabled: value.userDisabled === true
  };
}

async function getItadConfig() {
  const stored = await chrome.storage.local.get(ITAD_CONFIG_KEY);
  const saved = stored[ITAD_CONFIG_KEY];

  const defaultConfig = {
    enabled: true,
    apiKey: DEFAULT_ITAD_API_KEY,
    months: DEFAULT_ITAD_MONTHS,
    userDisabled: false
  };

  // Primeira visita (ou storage limpo): grava a configuração completa.
  if (!saved || typeof saved !== "object") {
    const configured = sanitizeItadConfig(defaultConfig);
    await chrome.storage.local.set({ [ITAD_CONFIG_KEY]: configured });
    console.log("[SXE] Histórico externo configurado com a chave padrão (primeira visita).");
    return configured;
  }

  const current = sanitizeItadConfig(saved);
  const patch = {};

  // Sem chave salva → repõe a padrão. Antes isso só acontecia se `enabled` já
  // fosse true, então uma config salva desligada ficava sem chave para sempre.
  if (!current.apiKey) patch.apiKey = DEFAULT_ITAD_API_KEY;

  // Desligada sem o usuário ter desligado (config antiga, gravada antes de
  // existir o marcador, ou estado parcial) → religa.
  if (!current.enabled && !current.userDisabled) patch.enabled = true;

  if (Object.keys(patch).length) {
    const configured = sanitizeItadConfig({ ...current, ...patch });
    await chrome.storage.local.set({ [ITAD_CONFIG_KEY]: configured });
    console.log("[SXE] Histórico externo reparado:", Object.keys(patch).join(", "));
    return configured;
  }

  return current;
}

async function saveItadConfig(value) {
  const previous = await getItadConfig();
  const incoming = value && typeof value === "object" ? value : {};

  // Se o usuário limpar o campo da chave no popup, voltamos para a padrão em
  // vez de deixar a extensão sem histórico.
  const apiKey = Object.prototype.hasOwnProperty.call(incoming, "apiKey")
    ? (compactText(incoming.apiKey).slice(0, 240) || DEFAULT_ITAD_API_KEY)
    : previous.apiKey;

  // Desligar pelo popup passa a ser uma escolha registrada, que o
  // auto-reparo do getItadConfig respeita.
  const userDisabled = Object.prototype.hasOwnProperty.call(incoming, "enabled")
    ? incoming.enabled !== true
    : previous.userDisabled;

  const config = sanitizeItadConfig({ ...previous, ...incoming, apiKey, userDisabled });
  await chrome.storage.local.set({ [ITAD_CONFIG_KEY]: config });
  return config;
}

function favoriteStorageKey(productKey) {
  return `${FAVORITE_PREFIX}${stableHash(productKey)}`;
}

function historyStorageKey(productKey) {
  return `${HISTORY_PREFIX}${stableHash(productKey)}`;
}

function extractQualifierProfile(value) {
  const normalized = normalizeTitle(value);
  const tokens = tokenSet(normalized);
  const editions = [...EDITION_TERMS].filter((term) => tokens.has(term));
  const content = [...CONTENT_TERMS].filter((term) => tokens.has(term));
  if (/\bgame of the year\b/i.test(String(value || "")) && !editions.includes("goty")) editions.push("goty");
  if (/\bdirectors?\s+cut\b/.test(normalized) && !editions.includes("directors-cut")) editions.push("directors-cut");
  if (/\bgame\s+of\s+the\s+year\b/.test(normalized) && !editions.includes("goty")) editions.push("goty");
  if (/\bseason\s+pass\b/.test(normalized) && !content.includes("season-pass")) content.push("season-pass");
  return {
    editions,
    content,
    remastered: tokens.has("remastered") || tokens.has("remaster"),
    remake: tokens.has("remake"),
    numbers: normalized.match(/\b\d+\b/g) || []
  };
}

function compatibilityAnalysis(sourceTitle, candidateTitle) {
  const source = extractQualifierProfile(sourceTitle);
  const candidate = extractQualifierProfile(candidateTitle);
  const warnings = [];
  let severity = "none";
  const strict = strictProductCompatibility(sourceTitle, candidateTitle);
  if (!strict.compatible) {
    warnings.push(strict.reason);
    severity = "high";
  }

  const sameList = (a, b) => a.slice().sort().join(",") === b.slice().sort().join(",");
  if (source.editions.length && !sameList(source.editions, candidate.editions)) {
    warnings.push("A edição da Eneba pode ser diferente da edição encontrada na Steam.");
    severity = "high";
  }
  if (source.content.length && !sameList(source.content, candidate.content)) {
    warnings.push("Jogo, DLC, pacote ou coleção podem não ser equivalentes.");
    severity = "high";
  }
  if (source.remastered !== candidate.remastered || source.remake !== candidate.remake) {
    warnings.push("Remake/remaster não coincide exatamente.");
    severity = "high";
  }
  if (!sameList(source.numbers, candidate.numbers)) {
    warnings.push("A numeração do título não coincide.");
    severity = "high";
  }
  return { severity, warnings, source, candidate };
}

function sanitizeHistoryRecord(record = {}) {
  return {
    ...record,
    at: Number(record.at),
    enebaPriceCents: historyPriceCentsOrNull(record.enebaPriceCents),
    enebaEstimatedCents: historyPriceCentsOrNull(record.enebaEstimatedCents),
    steamPriceCents: historyPriceCentsOrNull(record.steamPriceCents),
    steamInitialPriceCents: historyPriceCentsOrNull(record.steamInitialPriceCents)
  };
}

function historyInsights(records = []) {
  const valid = records.map(sanitizeHistoryRecord).filter((item) => Number.isFinite(item?.at));
  const latest = valid[valid.length - 1] || null;
  const lowest = (field) => {
    const values = valid.map((item) => historyPriceCentsOrNull(item?.[field])).filter(Number.isFinite);
    return values.length ? Math.min(...values) : null;
  };
  const previousAtLeast = (milliseconds) => {
    if (!latest) return null;
    const cutoff = Number(latest.at) - milliseconds;
    return [...valid].reverse().find((item) => Number(item.at) <= cutoff) || null;
  };
  const change = (field, previous) => {
    const current = historyPriceCentsOrNull(latest?.[field]);
    const before = historyPriceCentsOrNull(previous?.[field]);
    return Number.isFinite(current) && Number.isFinite(before) ? current - before : null;
  };

  // v2.24.0 — "padrão histórico": só usa os pontos reais já registrados
  // (sem inventar dado nem depender de IA). Um "drop" é qualquer ponto em
  // que o preço (Steam ou Eneba) caiu em relação ao ponto anterior.
  const sortedByTime = [...valid].sort((a, b) => Number(a.at) - Number(b.at));
  const dropTimestamps = (field) => {
    const out = [];
    for (let i = 1; i < sortedByTime.length; i++) {
      const prev = historyPriceCentsOrNull(sortedByTime[i - 1]?.[field]);
      const current = historyPriceCentsOrNull(sortedByTime[i]?.[field]);
      if (Number.isFinite(prev) && Number.isFinite(current) && current < prev) out.push(Number(sortedByTime[i].at));
    }
    return out;
  };
  const allDrops = [...dropTimestamps("steamPriceCents"), ...dropTimestamps("enebaEstimatedCents")].sort((a, b) => a - b);
  let avgDropIntervalDays = null;
  if (allDrops.length >= 2) {
    const gapsDays = [];
    for (let i = 1; i < allDrops.length; i++) gapsDays.push((allDrops[i] - allDrops[i - 1]) / (24 * 60 * 60 * 1000));
    avgDropIntervalDays = gapsDays.length ? Math.round(gapsDays.reduce((sum, g) => sum + g, 0) / gapsDays.length) : null;
  }

  // Desconto médio histórico do PRÓPRIO jogo (não existe dado de gênero
  // disponível em nenhum lugar do projeto, então comparamos com o padrão
  // real do próprio título, que é o dado que realmente temos).
  const discountsWhenOnSale = valid.map((item) => Number(item.steamDiscountPercent || 0)).filter((value) => value > 0);
  const avgDiscountPercent = discountsWhenOnSale.length
    ? Math.round(discountsWhenOnSale.reduce((sum, value) => sum + value, 0) / discountsWhenOnSale.length)
    : null;

  return {
    count: valid.length,
    lowestSteamCents: lowest("steamPriceCents"),
    lowestEnebaCents: lowest("enebaEstimatedCents"),
    steamChange24hCents: change("steamPriceCents", previousAtLeast(24 * 60 * 60 * 1000)),
    steamChange7dCents: change("steamPriceCents", previousAtLeast(7 * 24 * 60 * 60 * 1000)),
    enebaChange24hCents: change("enebaEstimatedCents", previousAtLeast(24 * 60 * 60 * 1000)),
    enebaChange7dCents: change("enebaEstimatedCents", previousAtLeast(7 * 24 * 60 * 60 * 1000)),
    latestAt: Number(latest?.at || 0),
    avgDropIntervalDays,
    dropEventsSeen: allDrops.length,
    avgDiscountPercent,
    latestDiscountPercent: Number(latest?.steamDiscountPercent || 0)
  };
}

function trackedPriceForOpportunity(game = {}, settings = {}) {
  const steam = historyPriceCentsOrNull(game.steamPriceCents);
  const enebaAllowed = !game.matchReviewRequired && !["blocked", "review"].includes(game.matchStatus);
  const enebaRaw = settings.compareMode === "advertised"
    ? game.enebaPriceCents
    : (game.enebaEstimatedCents ?? game.enebaPriceCents);
  const eneba = enebaAllowed ? historyPriceCentsOrNull(enebaRaw) : null;
  if (Number.isFinite(steam) && (!Number.isFinite(eneba) || steam <= eneba)) {
    return { store: "Steam", cents: steam, url: compactText(game.steamUrl), steam, eneba };
  }
  if (Number.isFinite(eneba)) {
    return { store: "Eneba", cents: eneba, url: compactText(game.enebaUrl), steam, eneba };
  }
  return { store: "Sem preço", cents: null, url: compactText(game.steamUrl || game.enebaUrl), steam, eneba };
}

function historyMatchesTrackedGame(history = {}, game = {}) {
  if (game.productKey && history.productKey === game.productKey) return true;
  if (Number(game.appId) > 0 && Number(history.appId) === Number(game.appId)) return true;
  const gameTitle = normalizeTitle(game.title || game.steamTitle || game.enebaTitle);
  const historyTitle = normalizeTitle(history.title || history.steamTitle || history.enebaTitle);
  return Boolean(gameTitle && historyTitle && gameTitle === historyTitle);
}

function buildSmartTarget({
  currentPriceCents = null,
  historicalPrices = [],
  currentTargetCents = null,
  safeMatch = true
} = {}) {
  const current = historyPriceCentsOrNull(currentPriceCents);
  const history = historicalPrices
    .map(historyPriceCentsOrNull)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  if (!safeMatch) {
    return {
      available: false,
      reason: "A meta inteligente fica disponível depois que a correspondência do produto for confirmada."
    };
  }
  if (!Number.isFinite(current)) {
    return {
      available: false,
      reason: "Ainda não existe um preço válido para calcular a meta."
    };
  }

  let suggestedCents;
  let confidence;
  let confidenceScore;
  let basis;
  let method;
  if (history.length >= 4) {
    const percentileIndex = Math.floor((history.length - 1) * 0.25);
    suggestedCents = history[percentileIndex];
    confidenceScore = Math.min(95, 68 + history.length * 3);
    confidence = confidenceScore >= 85 ? "alta" : "boa";
    basis = `Baseada nos 25% melhores preços de ${history.length} registros.`;
    method = "history_percentile";
  } else if (history.length >= 2) {
    suggestedCents = history[0];
    confidenceScore = 62 + history.length * 4;
    confidence = "boa";
    basis = `Usa o menor preço encontrado em ${history.length} registros locais.`;
    method = "history_low";
  } else {
    suggestedCents = current * 0.85;
    confidenceScore = 40;
    confidence = "inicial";
    basis = "Sugestão inicial de 15% abaixo do preço atual enquanto o histórico é formado.";
    method = "current_discount";
  }

  suggestedCents = Math.max(
    MIN_VALID_HISTORY_PRICE_CENTS + 1,
    Math.round(Math.min(current, suggestedCents) / 10) * 10
  );
  const configured = historyPriceCentsOrNull(currentTargetCents);
  return {
    available: true,
    suggestedCents,
    currentPriceCents: current,
    potentialDropCents: Math.max(0, current - suggestedCents),
    potentialDropPercent: current > 0
      ? Math.max(0, Math.round(((current - suggestedCents) / current) * 100))
      : 0,
    confidence,
    confidenceScore,
    basis,
    method,
    historyRecords: history.length,
    reachedNow: current <= suggestedCents,
    applied: Number.isFinite(configured) && Math.abs(configured - suggestedCents) <= 10
  };
}

function buildSuspiciousPatternFlag(records = [], currentEnebaCents) {
  const enebaPrices = records
    .map((record) => historyPriceCentsOrNull(record.enebaEstimatedCents ?? record.enebaPriceCents))
    .filter(Number.isFinite);
  if (enebaPrices.length < 5) return { flagged: false };
  const mean = enebaPrices.reduce((sum, value) => sum + value, 0) / enebaPrices.length;
  const variance = enebaPrices.reduce((sum, value) => sum + (value - mean) ** 2, 0) / enebaPrices.length;
  const stdDev = Math.sqrt(variance);
  const current = historyPriceCentsOrNull(currentEnebaCents);
  if (!Number.isFinite(current) || stdDev <= 0) return { flagged: false };
  const deviation = Math.abs(current - mean) / stdDev;
  if (deviation < 3) return { flagged: false };
  return {
    flagged: true,
    direction: current > mean ? "up" : "down",
    deviation: Math.round(deviation * 10) / 10,
    averageCents: Math.round(mean),
    currentCents: current
  };
}

function buildOpportunity(game = {}, histories = [], settings = DEFAULT_SETTINGS) {
  const best = trackedPriceForOpportunity(game, settings);
  const matchingHistory = histories.find((item) => historyMatchesTrackedGame(item, game)) || {};
  const records = Array.isArray(matchingHistory.records)
    ? matchingHistory.records.map(sanitizeHistoryRecord)
    : [];
  const historicalBestPrices = records.map((record) => {
    const steam = historyPriceCentsOrNull(record.steamPriceCents);
    const enebaField = settings.compareMode === "advertised"
      ? record.enebaPriceCents
      : (record.enebaEstimatedCents ?? record.enebaPriceCents);
    const eneba = historyPriceCentsOrNull(enebaField);
    const prices = [steam, eneba].filter(Number.isFinite);
    return prices.length ? Math.min(...prices) : null;
  }).filter(Number.isFinite);
  const historicalLowCents = historicalBestPrices.length ? Math.min(...historicalBestPrices) : null;
  const ninetyDaysAgo = Date.now() - (90 * 24 * 60 * 60 * 1000);
  const steamPrices90d = records
    .filter((record) => Number(record.at) >= ninetyDaysAgo)
    .map((record) => historyPriceCentsOrNull(record.steamPriceCents))
    .filter(Number.isFinite);
  const avgSteamCents90d = steamPrices90d.length
    ? Math.round(steamPrices90d.reduce((sum, value) => sum + value, 0) / steamPrices90d.length)
    : null;
  const currentSteamCents = historyPriceCentsOrNull(best.steam ?? game.steamPriceCents);
  const advertisedDiscountPercent = Math.max(0, Math.round(Number(game.steamDiscountPercent || 0)));
  const realDiscountPercent = Number.isFinite(avgSteamCents90d) && avgSteamCents90d > 0 && Number.isFinite(currentSteamCents)
    ? Math.max(0, Math.round(((avgSteamCents90d - currentSteamCents) / avgSteamCents90d) * 100))
    : null;
  const discountReality = {
    available: steamPrices90d.length >= 2 && Number.isFinite(realDiscountPercent),
    avgPriceCents90d: avgSteamCents90d,
    sampleSize: steamPrices90d.length,
    advertisedDiscountPercent,
    realDiscountPercent,
    inflated: advertisedDiscountPercent >= 20
      && Number.isFinite(realDiscountPercent)
      && (advertisedDiscountPercent - realDiscountPercent) >= 15
  };
  const suspiciousPattern = buildSuspiciousPatternFlag(records, best.eneba);
  const hasUsefulHistory = historicalBestPrices.length >= 2;
  const isHistoricalLow = hasUsefulHistory
    && Number.isFinite(best.cents)
    && Number.isFinite(historicalLowCents)
    && best.cents <= historicalLowCents;
  const aboveHistoricalLowPercent = Number.isFinite(best.cents) && Number.isFinite(historicalLowCents) && historicalLowCents > 0
    ? Math.max(0, Math.round(((best.cents - historicalLowCents) / historicalLowCents) * 100))
    : null;

  const priceChange = finiteNumberOrNull(game.priceChangeCents);
  const previousBest = finiteNumberOrNull(game.previousBestPriceCents)
    ?? (Number.isFinite(best.cents) && Number.isFinite(priceChange) ? best.cents - priceChange : null);
  const recentSavedDrop = Number(game.lastPriceDropAt || 0) > 0
    && Date.now() - Number(game.lastPriceDropAt) <= 7 * 24 * 60 * 60 * 1000;
  const dropCents = Number.isFinite(priceChange) && priceChange < 0
    ? Math.abs(priceChange)
    : (recentSavedDrop ? Math.max(0, Number(game.lastPriceDropCents || 0)) : 0);
  const dropPercent = Number.isFinite(priceChange) && priceChange < 0 && dropCents > 0 && Number.isFinite(previousBest) && previousBest > 0
    ? Math.round((dropCents / previousBest) * 100)
    : (recentSavedDrop ? Math.max(0, Math.round(Number(game.lastPriceDropPercent || 0))) : 0);

  const bothPrices = [best.steam, best.eneba].filter(Number.isFinite);
  const savingsCents = bothPrices.length === 2 ? Math.abs(best.steam - best.eneba) : 0;
  const savingsPercent = bothPrices.length === 2 && Math.max(...bothPrices) > 0
    ? Math.round((savingsCents / Math.max(...bothPrices)) * 100)
    : 0;

  const targetReasons = [];
  const targetCents = finiteNumberOrNull(game.targetCents);
  const targetMinCents = finiteNumberOrNull(game.targetMinCents);
  const targetMaxCents = finiteNumberOrNull(game.targetMaxCents);
  const targetSteamCents = finiteNumberOrNull(game.targetSteamCents);
  const targetEnebaCents = finiteNumberOrNull(game.targetEnebaCents);
  const targetSavingsCents = finiteNumberOrNull(game.targetSavingsCents);
  const targetDiscountPercent = finiteNumberOrNull(game.targetDiscountPercent);
  if (Number.isFinite(targetCents) && Number.isFinite(best.cents) && best.cents <= targetCents) {
    targetReasons.push("O melhor preço atingiu sua meta.");
  }
  if (Number.isFinite(targetMinCents) && Number.isFinite(targetMaxCents) && Number.isFinite(best.cents)
    && best.cents >= targetMinCents && best.cents <= targetMaxCents) {
    targetReasons.push(`O preço entrou na faixa de ${formatBRLFromCents(targetMinCents)} a ${formatBRLFromCents(targetMaxCents)}.`);
  }
  if (Number.isFinite(targetSteamCents) && Number.isFinite(best.steam) && best.steam <= targetSteamCents) {
    targetReasons.push("A Steam atingiu sua meta.");
  }
  if (Number.isFinite(targetEnebaCents) && Number.isFinite(best.eneba) && best.eneba <= targetEnebaCents) {
    targetReasons.push("A Eneba atingiu sua meta.");
  }
  if (Number.isFinite(targetSavingsCents) && savingsCents >= targetSavingsCents) {
    targetReasons.push("A economia atingiu sua meta.");
  }
  if (Number.isFinite(targetDiscountPercent) && Number(game.steamDiscountPercent || 0) >= targetDiscountPercent) {
    targetReasons.push("O desconto Steam atingiu sua meta.");
  }
  const targetReached = targetReasons.length > 0;
  const safeMatch = ["verified", "safe"].includes(game.matchStatus) && !game.matchReviewRequired;
  const smartTarget = buildSmartTarget({
    currentPriceCents: best.cents,
    historicalPrices: historicalBestPrices,
    currentTargetCents: targetCents,
    safeMatch
  });
  const reasons = [];
  let recommendation = "watch";
  let recommendationLabel = "Continue acompanhando";
  let score = 25;

  if (!safeMatch) {
    recommendation = "review";
    recommendationLabel = "Revise antes de comprar";
    score = 0;
    reasons.push(game.matchReason || "A correspondência ainda não está segura.");
  } else if (!Number.isFinite(best.cents)) {
    recommendation = "wait";
    recommendationLabel = "Aguarde um preço válido";
    score = 10;
    reasons.push("Nenhuma das lojas possui preço válido acima de R$ 1,00.");
  } else {
    score += 10;
    if (targetReached) score += 35;
    if (isHistoricalLow) score += 25;
    score += Math.min(15, dropPercent);
    score += Math.min(15, savingsPercent);
    score += Math.min(10, Math.round(Number(game.steamDiscountPercent || 0) / 5));
    if (Number(game.review?.positivePercent || 0) >= 80) score += 5;

    if (targetReached) {
      recommendation = "buy";
      recommendationLabel = "Boa hora para comprar";
      reasons.push(...targetReasons);
    } else if (isHistoricalLow && (savingsPercent >= 5 || Number(game.steamDiscountPercent || 0) >= 15 || dropCents > 0)) {
      recommendation = "buy";
      recommendationLabel = "Boa hora para comprar";
      reasons.push("O preço está no menor valor registrado.");
    } else if (hasUsefulHistory && Number(aboveHistoricalLowPercent) >= 15) {
      recommendation = "wait";
      recommendationLabel = "Melhor esperar";
      score = Math.min(score, 49);
      reasons.push(`O preço atual está ${aboveHistoricalLowPercent}% acima do menor registrado.`);
    } else if (dropPercent >= 10 || savingsPercent >= 20 || Number(game.steamDiscountPercent || 0) >= 50) {
      recommendation = "buy";
      recommendationLabel = "Oferta forte agora";
      if (dropPercent >= 10) reasons.push(`O preço caiu ${dropPercent}% desde a última atualização.`);
      if (savingsPercent >= 20) reasons.push(`A melhor loja está ${savingsPercent}% mais barata.`);
      if (Number(game.steamDiscountPercent || 0) >= 50) reasons.push(`A Steam está com ${Number(game.steamDiscountPercent)}% de desconto.`);
    } else {
      if (dropCents > 0) reasons.push(`O preço baixou ${formatBRLFromCents(dropCents)}.`);
      if (savingsPercent > 0) reasons.push(`${best.store} oferece ${savingsPercent}% de economia.`);
      if (!reasons.length) reasons.push("Ainda faltam queda, meta ou histórico suficiente para recomendar a compra.");
    }
  }

  if (safeMatch && isHistoricalLow && !reasons.some((reason) => reason.includes("menor"))) {
    reasons.push("Este é o menor preço registrado localmente.");
  }
  if (safeMatch && dropCents > 0 && !reasons.some((reason) => reason.includes("caiu") || reason.includes("baixou"))) {
    reasons.push(`O preço baixou ${formatBRLFromCents(dropCents)}.`);
  }

  return {
    trackingId: game.trackingId,
    appId: game.appId,
    title: game.title || game.steamTitle || game.enebaTitle,
    coverUrl: game.coverUrl || "",
    recommendation,
    recommendationLabel,
    opportunityScore: Math.max(0, Math.min(100, Math.round(score))),
    reasons: reasons.filter(Boolean).slice(0, 3),
    bestStore: best.store,
    bestPriceCents: best.cents,
    bestUrl: best.url,
    steamPriceCents: best.steam,
    enebaPriceCents: best.eneba,
    savingsCents,
    savingsPercent,
    priceDropCents: dropCents,
    priceDropPercent: dropPercent,
    targetReached,
    currentTargetCents: targetCents,
    currentTargetMinCents: targetMinCents,
    currentTargetMaxCents: targetMaxCents,
    smartTarget,
    historicalLow: isHistoricalLow,
    historicalLowCents,
    aboveHistoricalLowPercent,
    historyRecords: historicalBestPrices.length,
    discountReality,
    suspiciousPattern,
    safeMatch,
    matchStatus: game.matchStatus || "pending",
    lastCheckedAt: Number(game.lastCheckedAt || 0)
  };
}

function buildOpportunityData(games = [], histories = [], settings = DEFAULT_SETTINGS) {
  const opportunities = games.map((game) => buildOpportunity(game, histories, settings))
    .sort((a, b) => {
      const order = { buy: 0, review: 1, watch: 2, wait: 3 };
      return (order[a.recommendation] ?? 9) - (order[b.recommendation] ?? 9)
        || Number(b.opportunityScore || 0) - Number(a.opportunityScore || 0);
    });
  return {
    opportunities,
    summary: {
      total: opportunities.length,
      buy: opportunities.filter((item) => item.recommendation === "buy").length,
      wait: opportunities.filter((item) => item.recommendation === "wait").length,
      watch: opportunities.filter((item) => item.recommendation === "watch").length,
      review: opportunities.filter((item) => item.recommendation === "review").length,
      dropped: opportunities.filter((item) => item.priceDropCents > 0).length,
      targetReached: opportunities.filter((item) => item.targetReached).length,
      historicalLow: opportunities.filter((item) => item.historicalLow).length,
      targetsConfigured: opportunities.filter((item) => Number.isFinite(item.currentTargetCents)).length,
      smartTargetsAvailable: opportunities.filter((item) => item.smartTarget?.available && !item.smartTarget?.applied).length,
      potentialSavingsCents: opportunities
        .filter((item) => item.safeMatch)
        .reduce((sum, item) => sum + Math.max(0, Number(item.savingsCents || 0)), 0),
      buySavingsCents: opportunities
        .filter((item) => item.safeMatch && item.recommendation === "buy")
        .reduce((sum, item) => sum + Math.max(0, Number(item.savingsCents || 0)), 0),
      monthlyPlanPriceCents: 990,
      planReturnMultiple: Math.round((
        opportunities
          .filter((item) => item.safeMatch)
          .reduce((sum, item) => sum + Math.max(0, Number(item.savingsCents || 0)), 0)
        / 990
      ) * 10) / 10
    }
  };
}

async function attachOpportunityInsights(games = []) {
  const all = await chrome.storage.local.get(null);
  const histories = Object.entries(all)
    .filter(([key]) => key.startsWith(HISTORY_PREFIX))
    .map(([, value]) => value);
  const settings = sanitizeSettings(all[SETTINGS_KEY] || {});
  const data = buildOpportunityData(games, histories, settings);
  const byTrackingId = new Map(data.opportunities.map((item) => [item.trackingId, item]));
  return {
    ...data,
    games: games.map((game) => ({ ...game, opportunity: byTrackingId.get(game.trackingId) || null }))
  };
}

async function recordObservation(observation) {
  const settings = await getSettings();
  if (!settings.historyEnabled || !observation?.productKey) return { recorded: false };

  const key = historyStorageKey(observation.productKey);
  const stored = await chrome.storage.local.get(key);
  const history = Array.isArray(stored[key]?.records) ? stored[key].records.map(sanitizeHistoryRecord) : [];
  const record = {
    at: Number(observation.at || Date.now()),
    enebaPriceCents: historyPriceCentsOrNull(observation.enebaPriceCents),
    enebaEstimatedCents: historyPriceCentsOrNull(observation.enebaEstimatedCents),
    steamPriceCents: historyPriceCentsOrNull(observation.steamPriceCents),
    steamInitialPriceCents: historyPriceCentsOrNull(observation.steamInitialPriceCents),
    steamDiscountPercent: Number(observation.steamDiscountPercent || 0)
  };
  const previous = history[history.length - 1];
  const samePrices = previous
    && previous.enebaPriceCents === record.enebaPriceCents
    && previous.enebaEstimatedCents === record.enebaEstimatedCents
    && previous.steamPriceCents === record.steamPriceCents;
  const tooSoon = previous && record.at - Number(previous.at || 0) < 3 * 60 * 60 * 1000;
  if (!samePrices || !tooSoon) history.push(record);

  const payload = {
    productKey: observation.productKey,
    title: compactText(observation.title),
    enebaTitle: compactText(observation.enebaTitle || observation.title),
    enebaUrl: observation.enebaUrl || "",
    steamTitle: compactText(observation.steamTitle),
    steamUrl: observation.steamUrl || "",
    appId: finiteNumberOrNull(observation.appId),
    updatedAt: Date.now(),
    records: history.slice(-settings.maxHistory)
  };
  await chrome.storage.local.set({ [key]: payload });

  const favoriteKey = favoriteStorageKey(observation.productKey);
  const favoriteStored = await chrome.storage.local.get(favoriteKey);
  const favorite = favoriteStored[favoriteKey];
  if (favorite) {
    const updatedFavorite = {
      ...favorite,
      enebaPriceCents: record.enebaPriceCents,
      enebaEstimatedCents: record.enebaEstimatedCents,
      steamPriceCents: record.steamPriceCents,
      steamUrl: observation.steamUrl || favorite.steamUrl,
      enebaUrl: observation.enebaUrl || favorite.enebaUrl,
      appId: payload.appId || favorite.appId,
      lastSeenAt: Date.now()
    };
    await chrome.storage.local.set({ [favoriteKey]: updatedFavorite });
    await maybeNotifyFavorite(updatedFavorite, settings);
  }
  return { recorded: !samePrices || !tooSoon, count: payload.records.length, insights: historyInsights(payload.records) };
}

function isQuietTime(settings, now = new Date()) {
  if (!settings.quietHoursEnabled) return false;
  const hour = now.getHours();
  const start = Number(settings.quietStart);
  const end = Number(settings.quietEnd);
  if (start === end) return true;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

async function createPriceNotification(favorite, criterion) {
  const id = `sxe-price-${stableHash(`${favorite.productKey}:${criterion.key}:${criterion.value}`)}`;
  const url = criterion.source === "Steam" ? favorite.steamUrl : favorite.enebaUrl;
  await chrome.storage.local.set({
    [`${NOTIFICATION_PREFIX}${id}`]: { url, createdAt: Date.now() }
  });
  await chrome.notifications.create(id, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: `${favorite.title || favorite.enebaTitle} atingiu um alerta`,
    message: criterion.message,
    contextMessage: "Steam × Eneba Pro 2.11",
    priority: 1
  });
}

async function maybeNotifyFavorite(favorite, settings = null) {
  const currentSettings = settings || await getSettings();
  if (!currentSettings.alertsEnabled || isQuietTime(currentSettings)) return false;

  const steam = finiteNumberOrNull(favorite?.steamPriceCents);
  const eneba = finiteNumberOrNull(currentSettings.compareMode === "estimated" ? favorite?.enebaEstimatedCents : favorite?.enebaPriceCents);
  const best = [
    [steam, "Steam"], [eneba, "Eneba"]
  ].filter(([value]) => Number.isFinite(value)).sort((a, b) => a[0] - b[0])[0];
  const savings = Number.isFinite(steam) && Number.isFinite(eneba) ? Math.abs(steam - eneba) : null;
  const discount = Number(favorite?.steamDiscountPercent || 0);
  const criteria = [];

  const addPriceCriterion = (target, value, source, key) => {
    const parsedTarget = finiteNumberOrNull(target);
    if (Number.isFinite(parsedTarget) && Number.isFinite(value) && value <= parsedTarget) {
      criteria.push({ key, value, source, message: `${source}: ${formatBRLFromCents(value)} • alvo ${formatBRLFromCents(parsedTarget)}` });
    }
  };
  addPriceCriterion(favorite?.targetCents, best?.[0], best?.[1], "best");
  addPriceCriterion(favorite?.targetSteamCents, steam, "Steam", "steam");
  addPriceCriterion(favorite?.targetEnebaCents, eneba, "Eneba", "eneba");
  const targetSavings = finiteNumberOrNull(favorite?.targetSavingsCents);
  if (Number.isFinite(targetSavings) && Number.isFinite(savings) && savings >= targetSavings) {
    criteria.push({ key: "savings", value: savings, source: steam < eneba ? "Steam" : "Eneba", message: `Economia disponível: ${formatBRLFromCents(savings)}.` });
  }
  const targetDiscount = finiteNumberOrNull(favorite?.targetDiscountPercent);
  if (Number.isFinite(targetDiscount) && discount >= targetDiscount) {
    criteria.push({ key: "discount", value: discount, source: "Steam", message: `Desconto da Steam chegou a ${discount}%.` });
  }
  if (!criteria.length) return false;

  const criterion = criteria[0];
  const cooldown = Number(currentSettings.notificationCooldownHours || 20) * 60 * 60 * 1000;
  const sameCriterion = favorite.lastAlertCriterion === criterion.key && Number(favorite.lastAlertValue) === Number(criterion.value);
  if (sameCriterion && Date.now() - Number(favorite.lastAlertAt || 0) < cooldown) return false;

  await createPriceNotification(favorite, criterion);
  const key = favoriteStorageKey(favorite.productKey);
  await chrome.storage.local.set({
    [key]: {
      ...favorite,
      lastAlertAt: Date.now(),
      lastAlertCriterion: criterion.key,
      lastAlertValue: criterion.value,
      lastAlertSource: criterion.source
    }
  });
  return true;
}

async function saveFavorite(favorite) {
  if (!favorite?.productKey) throw new Error("Produto inválido para favoritos.");
  const key = favoriteStorageKey(favorite.productKey);
  const stored = await chrome.storage.local.get(key);
  const previous = stored[key] || {};
  const next = {
    ...previous,
    ...favorite,
    title: compactText(favorite.title || favorite.enebaTitle || previous.title),
    targetCents: Number.isFinite(finiteNumberOrNull(favorite.targetCents)) ? Math.max(0, Math.round(finiteNumberOrNull(favorite.targetCents))) : null,
    targetSteamCents: Number.isFinite(finiteNumberOrNull(favorite.targetSteamCents)) ? Math.max(0, Math.round(finiteNumberOrNull(favorite.targetSteamCents))) : null,
    targetEnebaCents: Number.isFinite(finiteNumberOrNull(favorite.targetEnebaCents)) ? Math.max(0, Math.round(finiteNumberOrNull(favorite.targetEnebaCents))) : null,
    targetSavingsCents: Number.isFinite(finiteNumberOrNull(favorite.targetSavingsCents)) ? Math.max(0, Math.round(finiteNumberOrNull(favorite.targetSavingsCents))) : null,
    targetDiscountPercent: Number.isFinite(finiteNumberOrNull(favorite.targetDiscountPercent)) ? Math.max(0, Math.min(100, finiteNumberOrNull(favorite.targetDiscountPercent))) : null,
    group: compactText(favorite.group || previous.group || "Geral").slice(0, 60) || "Geral",
    note: compactText(favorite.note || previous.note).slice(0, 500),
    tags: Array.isArray(favorite.tags) ? favorite.tags.map(compactText).filter(Boolean).slice(0, 10) : (Array.isArray(previous.tags) ? previous.tags : []),
    savedAt: previous.savedAt || Date.now(),
    updatedAt: Date.now()
  };
  await chrome.storage.local.set({ [key]: next });
  await maybeNotifyFavorite(next);
  return next;
}

async function removeFavorite(productKey) {
  await chrome.storage.local.remove(favoriteStorageKey(productKey));
}

function trackedIdentity(game = {}) {
  const appId = finiteNumberOrNull(game.appId);
  if (Number.isInteger(appId) && appId > 0) return `steam_app_${appId}`;
  const trackingId = compactText(game.trackingId);
  if (trackingId) return trackingId;
  const productKey = compactText(game.productKey);
  if (productKey) return `eneba_${stableHash(productKey)}`;
  const title = normalizeTitle(game.title || game.steamTitle || game.enebaTitle);
  return title ? `title_${stableHash(title)}` : "";
}

function trackedStorageKey(gameOrIdentity) {
  const identity = typeof gameOrIdentity === "string"
    ? compactText(gameOrIdentity)
    : trackedIdentity(gameOrIdentity);
  return identity ? `${TRACKED_PREFIX}${stableHash(identity)}` : "";
}

function sanitizeTrackedGame(game = {}, previous = {}) {
  const appId = finiteNumberOrNull(game.appId ?? previous.appId);
  const title = compactText(
    game.title || game.steamTitle || game.enebaTitle
    || previous.title || previous.steamTitle || previous.enebaTitle
  );
  const trackingId = trackedIdentity({ ...previous, ...game, appId, title });
  const numberOrPrevious = (incoming, oldValue) => {
    const parsed = finiteNumberOrNull(incoming);
    return Number.isFinite(parsed) ? Math.round(parsed) : (finiteNumberOrNull(oldValue) ?? null);
  };
  const optionalNumber = (key, min = 0, max = Number.POSITIVE_INFINITY) => {
    const source = Object.prototype.hasOwnProperty.call(game, key) ? game[key] : previous[key];
    const parsed = finiteNumberOrNull(source);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, Math.round(parsed))) : null;
  };
  const review = game.review && typeof game.review === "object"
    ? game.review
    : (previous.review && typeof previous.review === "object" ? previous.review : null);
  const clearEnebaMatch = game._clearEnebaMatch === true;
  return {
    ...previous,
    ...game,
    trackingId,
    productKey: compactText(game.productKey || previous.productKey),
    appId: Number.isInteger(appId) && appId > 0 ? appId : null,
    title,
    steamTitle: compactText(game.steamTitle || previous.steamTitle || title),
    enebaTitle: clearEnebaMatch ? "" : compactText(game.enebaTitle || previous.enebaTitle),
    steamUrl: compactText(game.steamUrl || previous.steamUrl),
    enebaUrl: clearEnebaMatch ? "" : compactText(game.enebaUrl || previous.enebaUrl),
    coverUrl: compactText(game.coverUrl || game.image || previous.coverUrl || previous.image),
    productType: compactText(game.productType || previous.productType || "game").toLowerCase(),
    steamPriceCents: numberOrPrevious(game.steamPriceCents, previous.steamPriceCents),
    steamInitialPriceCents: numberOrPrevious(game.steamInitialPriceCents, previous.steamInitialPriceCents),
    enebaPriceCents: clearEnebaMatch ? null : numberOrPrevious(game.enebaPriceCents, previous.enebaPriceCents),
    enebaEstimatedCents: clearEnebaMatch ? null : numberOrPrevious(game.enebaEstimatedCents, previous.enebaEstimatedCents),
    bestPriceCents: numberOrPrevious(game.bestPriceCents, previous.bestPriceCents),
    previousBestPriceCents: numberOrPrevious(game.previousBestPriceCents, previous.previousBestPriceCents),
    priceChangeCents: numberOrPrevious(game.priceChangeCents, previous.priceChangeCents),
    lastPriceDropCents: numberOrPrevious(game.lastPriceDropCents, previous.lastPriceDropCents),
    lastPriceDropPercent: Math.max(0, Number(game.lastPriceDropPercent ?? previous.lastPriceDropPercent ?? 0)),
    lastPriceDropAt: Number(game.lastPriceDropAt ?? previous.lastPriceDropAt ?? 0),
    steamDiscountPercent: Math.max(0, Math.min(100, Number(game.steamDiscountPercent ?? previous.steamDiscountPercent ?? 0))),
    targetCents: optionalNumber("targetCents"),
    targetMinCents: optionalNumber("targetMinCents"),
    targetMaxCents: optionalNumber("targetMaxCents"),
    targetSteamCents: optionalNumber("targetSteamCents"),
    targetEnebaCents: optionalNumber("targetEnebaCents"),
    targetSavingsCents: optionalNumber("targetSavingsCents"),
    targetDiscountPercent: optionalNumber("targetDiscountPercent", 0, 100),
    smartTargetMethod: compactText(game.smartTargetMethod || previous.smartTargetMethod).slice(0, 60),
    smartTargetConfidence: compactText(game.smartTargetConfidence || previous.smartTargetConfidence).slice(0, 30),
    smartTargetUpdatedAt: Number(game.smartTargetUpdatedAt ?? previous.smartTargetUpdatedAt ?? 0),
    matchScore: Math.max(0, Math.min(1, Number(game.matchScore ?? previous.matchScore ?? 0))),
    matchStatus: ["verified", "safe", "pending", "review", "blocked"].includes(game.matchStatus)
      ? game.matchStatus
      : (["verified", "safe", "pending", "review", "blocked"].includes(previous.matchStatus) ? previous.matchStatus : "pending"),
    matchReason: compactText(game.matchReason || previous.matchReason).slice(0, 500),
    matchCheckedAt: Number(game.matchCheckedAt ?? previous.matchCheckedAt ?? 0),
    matchReviewRequired: game.matchReviewRequired === undefined
      ? Boolean(previous.matchReviewRequired)
      : Boolean(game.matchReviewRequired),
    review,
    paused: game.paused === undefined ? Boolean(previous.paused) : Boolean(game.paused),
    savedAt: Number(previous.savedAt || game.savedAt || Date.now()),
    updatedAt: Date.now(),
    lastCheckedAt: Number(game.lastCheckedAt ?? previous.lastCheckedAt ?? 0),
    lastError: compactText(game.lastError || "")
  };
}

async function listTrackedGames() {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([key]) => key.startsWith(TRACKED_PREFIX))
    .map(([storageKey, value]) => ({ storageKey, ...sanitizeTrackedGame(value) }))
    .filter((game) => game.trackingId && game.title)
    .sort((a, b) => Number(a.savedAt || 0) - Number(b.savedAt || 0));
}

async function saveTrackedGame(game) {
  const incomingIdentity = trackedIdentity(game);
  if (!incomingIdentity) throw new Error("Jogo inválido para acompanhamento.");
  const existing = await listTrackedGames();
  const appId = finiteNumberOrNull(game.appId);
  const normalizedTitle = normalizeTitle(game.title || game.steamTitle || game.enebaTitle);
  const previous = existing.find((item) =>
    item.trackingId === incomingIdentity
    || (Number.isInteger(appId) && appId > 0 && Number(item.appId) === appId)
    || (normalizedTitle && normalizeTitle(item.title) === normalizedTitle)
  ) || {};
  const next = sanitizeTrackedGame(game, previous);
  const key = trackedStorageKey(next);
  if (!key) throw new Error("Não foi possível identificar o jogo acompanhado.");
  if (previous.storageKey && previous.storageKey !== key) await chrome.storage.local.remove(previous.storageKey);
  const { storageKey: _storageKey, _clearEnebaMatch: _clearEnebaMatch, ...storedValue } = next;
  await chrome.storage.local.set({ [key]: storedValue });
  return storedValue;
}

async function saveTrackedGameWithPlan(game) {
  const incomingIdentity = trackedIdentity(game);
  if (!incomingIdentity) throw new Error("Jogo inválido para acompanhamento.");
  const existing = await listTrackedGames();
  const appId = finiteNumberOrNull(game.appId);
  const normalizedTitle = normalizeTitle(game.title || game.steamTitle || game.enebaTitle);
  const alreadyTracked = existing.some((item) =>
    item.trackingId === incomingIdentity
    || (Number.isInteger(appId) && appId > 0 && Number(item.appId) === appId)
    || (normalizedTitle && normalizeTitle(item.title) === normalizedTitle)
  );
  const plan = await getPlanStatus(existing.length);
  if (!alreadyTracked && !plan.canAddTrackedGame) {
    const error = new Error(
      `O plano Gratuito permite até ${plan.trackedLimit} jogos acompanhados. Seus jogos atuais continuam salvos; remova um item ou ative o Pro quando a assinatura estiver disponível.`
    );
    error.code = "PLAN_LIMIT_REACHED";
    error.plan = plan;
    throw error;
  }
  return saveTrackedGame(game);
}

async function applySmartTarget(trackingId) {
  const games = await listTrackedGames();
  const game = games.find((item) => item.trackingId === compactText(trackingId));
  if (!game) throw new Error("O jogo acompanhado não foi encontrado.");
  const plan = await getPlanStatus(games.length);
  if (!plan.features?.smartTargets) {
    const error = new Error("A Meta Inteligente faz parte do Plano Pro.");
    error.code = "PRO_FEATURE_REQUIRED";
    error.plan = plan;
    throw error;
  }

  const all = await chrome.storage.local.get(null);
  const histories = Object.entries(all)
    .filter(([key]) => key.startsWith(HISTORY_PREFIX))
    .map(([, value]) => value);
  const settings = sanitizeSettings(all[SETTINGS_KEY] || {});
  const opportunity = buildOpportunity(game, histories, settings);
  if (!opportunity.smartTarget?.available || !Number.isFinite(opportunity.smartTarget.suggestedCents)) {
    throw new Error(opportunity.smartTarget?.reason || "Ainda não foi possível calcular uma meta confiável.");
  }
  const saved = await saveTrackedGame({
    ...game,
    targetCents: opportunity.smartTarget.suggestedCents,
    smartTargetMethod: opportunity.smartTarget.method,
    smartTargetConfidence: opportunity.smartTarget.confidence,
    smartTargetUpdatedAt: Date.now()
  });
  return {
    game: saved,
    target: opportunity.smartTarget,
    plan
  };
}

async function removeTrackedGame(identityOrGame) {
  const requested = typeof identityOrGame === "string"
    ? compactText(identityOrGame)
    : trackedIdentity(identityOrGame || {});
  const requestedAppId = finiteNumberOrNull(typeof identityOrGame === "object" ? identityOrGame?.appId : null);
  const games = await listTrackedGames();
  const keys = games
    .filter((game) =>
      game.trackingId === requested
      || game.storageKey === requested
      || (Number.isInteger(requestedAppId) && Number(game.appId) === requestedAppId)
    )
    .map((game) => game.storageKey);
  if (!keys.length && requested) {
    const direct = trackedStorageKey(requested);
    if (direct) keys.push(direct);
  }
  if (keys.length) await chrome.storage.local.remove([...new Set(keys)]);
  if (requested) {
    const all = await chrome.storage.local.get(null);
    const reportKeys = Object.entries(all)
      .filter(([key, value]) => key.startsWith(MATCH_REPORT_PREFIX) && value?.trackingId === requested)
      .map(([key]) => key);
    if (reportKeys.length) await chrome.storage.local.remove(reportKeys);
  }
  return keys.length;
}

async function setTrackedGamePaused(identity, paused) {
  const games = await listTrackedGames();
  const game = games.find((item) => item.trackingId === compactText(identity) || item.storageKey === compactText(identity));
  if (!game) throw new Error("Jogo acompanhado não encontrado.");
  if (paused) {
    await logDecision("wait", { title: game.title, priceCents: game.steamPriceCents });
  }
  return saveTrackedGame({ ...game, paused: Boolean(paused) });
}

function purchaseStorageKey(id) {
  return `${PURCHASE_PREFIX}${stableHash(id)}`;
}

function sanitizePurchase(purchase = {}, previous = {}) {
  const id = compactText(purchase.id || previous.id) || `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
  return {
    id,
    trackingId: compactText(purchase.trackingId ?? previous.trackingId),
    title: compactText(purchase.title || previous.title).slice(0, 200),
    coverUrl: compactText(purchase.coverUrl || previous.coverUrl),
    store: ["Steam", "Eneba"].includes(purchase.store) ? purchase.store : (previous.store || "Steam"),
    priceCents: Math.max(0, Math.round(finiteNumberOrNull(purchase.priceCents ?? previous.priceCents) || 0)),
    otherStorePriceCents: finiteNumberOrNull(purchase.otherStorePriceCents ?? previous.otherStorePriceCents),
    appId: finiteNumberOrNull(purchase.appId ?? previous.appId),
    purchasedAt: Number(purchase.purchasedAt ?? previous.purchasedAt ?? Date.now()),
    note: compactText(purchase.note || previous.note).slice(0, 300)
  };
}

async function listPurchases() {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all)
    .filter(([key]) => key.startsWith(PURCHASE_PREFIX))
    .map(([storageKey, value]) => ({ storageKey, ...sanitizePurchase(value) }))
    .filter((item) => item.title)
    .sort((a, b) => Number(b.purchasedAt || 0) - Number(a.purchasedAt || 0));
}

async function markPurchased(purchase) {
  const sanitized = sanitizePurchase(purchase || {});
  if (!sanitized.title) throw new Error("Informe o jogo comprado.");
  const key = purchaseStorageKey(sanitized.id);
  await chrome.storage.local.set({ [key]: sanitized });
  await logDiagnostic("info", "purchase_marked", { title: sanitized.title, priceCents: sanitized.priceCents });
  await logDecision("purchase", { title: sanitized.title, priceCents: sanitized.priceCents });
  return sanitized;
}

async function removePurchase(id) {
  const key = purchaseStorageKey(compactText(id));
  await chrome.storage.local.remove(key);
  return true;
}

function buildPurchaseStats(purchases = [], trackedGames = []) {
  const trackedByAppId = new Map(trackedGames.filter((game) => Number.isFinite(game.appId)).map((game) => [game.appId, game]));
  const now = new Date();
  const thisMonthKey = `${now.getUTCFullYear()}-${now.getUTCMonth()}`;
  let totalSpentCents = 0;
  let totalSavedCents = 0;
  let thisMonthSpentCents = 0;
  const monthlyTotals = new Map();
  const monthsWithPurchase = new Set();
  let bestFind = null;

  const enriched = purchases.map((purchase) => {
    totalSpentCents += purchase.priceCents;
    const savedCents = Number.isFinite(purchase.otherStorePriceCents)
      ? Math.max(0, purchase.otherStorePriceCents - purchase.priceCents)
      : 0;
    totalSavedCents += savedCents;
    if (!bestFind || savedCents > bestFind.savedCents) bestFind = { title: purchase.title, savedCents };

    const date = new Date(purchase.purchasedAt);
    const monthKey = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
    monthlyTotals.set(monthKey, (monthlyTotals.get(monthKey) || 0) + purchase.priceCents);
    monthsWithPurchase.add(monthKey);
    if (monthKey === thisMonthKey) thisMonthSpentCents += purchase.priceCents;

    const tracked = Number.isFinite(purchase.appId) ? trackedByAppId.get(purchase.appId) : null;
    const currentPrices = tracked ? [tracked.steamPriceCents, tracked.enebaEstimatedCents].filter(Number.isFinite) : [];
    const currentBestCents = currentPrices.length ? Math.min(...currentPrices) : null;
    return {
      ...purchase,
      savedCents,
      currentBestCents,
      priceDeltaSincePurchase: Number.isFinite(currentBestCents) ? currentBestCents - purchase.priceCents : null
    };
  });

  const monthValues = [...monthlyTotals.values()];
  const averageMonthlySpentCents = monthValues.length
    ? Math.round(monthValues.reduce((sum, value) => sum + value, 0) / monthValues.length)
    : 0;

  return {
    purchases: enriched,
    totalSpentCents,
    totalSavedCents,
    thisMonthSpentCents,
    averageMonthlySpentCents,
    bestFind,
    monthsWithPurchase: monthsWithPurchase.size,
    count: purchases.length
  };
}

function matchReportStorageKey(report = {}) {
  return `${MATCH_REPORT_PREFIX}${stableHash(`${report.trackingId}:${report.reportedAt}:${report.enebaUrl}`)}`;
}

function matchBlockStorageKey(url) {
  return `${MATCH_BLOCK_PREFIX}${stableHash(compactText(url).toLocaleLowerCase("pt-BR"))}`;
}

async function reportMatchIssue(payload = {}) {
  const identity = compactText(payload.trackingId);
  const games = await listTrackedGames();
  const game = games.find((item) => item.trackingId === identity || item.storageKey === identity);
  if (!game) throw new Error("Jogo acompanhado não encontrado.");
  const reportedAt = Date.now();
  const report = {
    trackingId: game.trackingId,
    appId: game.appId,
    title: game.title,
    steamTitle: game.steamTitle,
    enebaTitle: game.enebaTitle,
    steamUrl: game.steamUrl,
    enebaUrl: game.enebaUrl,
    steamPriceCents: game.steamPriceCents,
    enebaPriceCents: game.enebaPriceCents,
    enebaEstimatedCents: game.enebaEstimatedCents,
    matchScore: game.matchScore,
    productType: game.productType,
    reason: compactText(payload.reason || "O usuário informou que os produtos não são equivalentes.").slice(0, 500),
    status: "open",
    reportedAt
  };
  const reportKey = matchReportStorageKey(report);
  const blockKey = matchBlockStorageKey(report.enebaUrl);
  const updated = {
    ...sanitizeTrackedGame({
      ...game,
      matchStatus: "blocked",
      matchReason: report.reason,
      matchCheckedAt: reportedAt,
      matchReviewRequired: true,
      lastError: "Comparação bloqueada após denúncia. Reavalie antes de usar o preço da Eneba."
    }, game),
    enebaTitle: "",
    enebaUrl: "",
    enebaPriceCents: null,
    enebaEstimatedCents: null,
    matchScore: 0,
    bestPriceCents: finiteNumberOrNull(game.steamPriceCents),
    previousBestPriceCents: finiteNumberOrNull(game.bestPriceCents),
    priceChangeCents: null
  };
  const { storageKey: _storageKey, ...storedGame } = updated;
  await chrome.storage.local.set({
    [game.storageKey]: storedGame,
    [reportKey]: report,
    [blockKey]: {
      enebaUrl: report.enebaUrl,
      enebaTitle: report.enebaTitle,
      steamTitle: report.steamTitle,
      appId: report.appId,
      reason: report.reason,
      blockedAt: reportedAt
    }
  });
  await logDiagnostic("info", "match_reported", {
    trackingId: game.trackingId,
    appId: game.appId,
    reportKey
  });
  return { report: { storageKey: reportKey, ...report }, game: storedGame };
}

async function resolveMatchReport(storageKey) {
  const key = compactText(storageKey);
  if (!key.startsWith(MATCH_REPORT_PREFIX)) throw new Error("Revisão inválida.");
  const stored = await chrome.storage.local.get(key);
  const report = stored[key];
  if (!report) throw new Error("Revisão não encontrada.");
  await chrome.storage.local.remove(key);
  const games = await listTrackedGames();
  const game = games.find((item) => item.trackingId === report.trackingId);
  if (!game) return { resolved: true, refreshed: false };
  const pending = await saveTrackedGame({
    ...game,
    matchStatus: "pending",
    matchReason: "Revisão encerrada. Atualize os preços para confirmar uma nova correspondência.",
    matchReviewRequired: false,
    lastCheckedAt: 0,
    lastError: ""
  });
  const refreshed = await refreshTrackedGame(pending, await getSettings(), true);
  return { resolved: true, refreshed: true, game: refreshed };
}

function bestTrackedPriceCents(steamCents, enebaCents) {
  const prices = [steamCents, enebaCents].map(finiteNumberOrNull).filter(Number.isFinite);
  return prices.length ? Math.min(...prices) : null;
}

async function refreshTrackedGame(game, settings, force = false) {
  if (game.paused) return game;
  if (!force && Date.now() - Number(game.lastCheckedAt || 0) < TRACKED_REFRESH_TTL_MS) return game;

  let appId = finiteNumberOrNull(game.appId);
  let steamTitle = compactText(game.steamTitle || game.title);
  let steamUrl = compactText(game.steamUrl);
  let coverUrl = compactText(game.coverUrl);
  let steamPriceCents = finiteNumberOrNull(game.steamPriceCents);
  let steamInitialPriceCents = finiteNumberOrNull(game.steamInitialPriceCents);
  let steamDiscountPercent = Number(game.steamDiscountPercent || 0);
  let productType = compactText(game.productType);

  try {
    if (!Number.isInteger(appId) || appId <= 0) {
      const steamLookup = await fetchSteamLookup(steamTitle || game.title);
      if (steamLookup?.found && steamLookup.appId) {
        appId = Number(steamLookup.appId);
        steamTitle = compactText(steamLookup.title || steamTitle);
        steamUrl = compactText(steamLookup.url || steamUrl);
        coverUrl = compactText(steamLookup.image || coverUrl);
        steamPriceCents = finiteNumberOrNull(steamLookup.priceCents);
        steamInitialPriceCents = finiteNumberOrNull(steamLookup.initialPriceCents);
        steamDiscountPercent = Number(steamLookup.discountPercent || 0);
        productType = compactText(steamLookup.productType);
      }
    }

    if (Number.isInteger(appId) && appId > 0) {
      const descriptor = await getSteamAppDescriptor(appId);
      if (descriptor) {
        steamTitle = compactText(descriptor.title || steamTitle);
        steamUrl = `https://store.steampowered.com/app/${appId}/?cc=br&l=brazilian`;
        coverUrl = compactText(descriptor.coverUrl || coverUrl);
        steamPriceCents = finiteNumberOrNull(descriptor.priceCents);
        steamInitialPriceCents = finiteNumberOrNull(descriptor.initialPriceCents);
        steamDiscountPercent = Number(descriptor.discountPercent || 0);
        productType = compactText(descriptor.productType || productType);
      }
    }

    const sourceTitle = steamTitle || game.title;
    const enebaLookup = sourceTitle
      ? await fetchEnebaLookup(sourceTitle, {
        force,
        sourceProductType: productType,
        priority: "background"
      })
      : null;
    const lookupCompatibility = enebaLookup?.found
      ? strictProductCompatibility(sourceTitle, enebaLookup.title, { sourceProductType: productType })
      : null;
    const lookupScore = Number(enebaLookup?.score || 0);
    const acceptedMatch = Boolean(
      enebaLookup?.found
      && lookupCompatibility?.compatible
      && lookupScore >= 0.78
    );
    const rejectedMatch = Boolean(enebaLookup?.found && !acceptedMatch);
    const enebaPriceCents = acceptedMatch && Number.isFinite(Number(enebaLookup.price))
      ? Math.round(Number(enebaLookup.price) * 100)
      : (rejectedMatch || game.matchReviewRequired ? null : finiteNumberOrNull(game.enebaPriceCents));
    const enebaEstimatedCents = Number.isFinite(enebaPriceCents)
      ? Math.round(enebaPriceCents * (1 + Number(settings.feePercent || 0) / 100))
      : null;
    const review = Number.isInteger(appId) && appId > 0
      ? await getSteamReviewSummary(appId, force)
      : (game.review || null);
    const bestPriceCents = bestTrackedPriceCents(
      steamPriceCents,
      settings.compareMode === "advertised" ? enebaPriceCents : enebaEstimatedCents
    );
    const previousBestPriceCents = finiteNumberOrNull(game.bestPriceCents);
    const priceChangeCents = Number.isFinite(bestPriceCents) && Number.isFinite(previousBestPriceCents)
      ? bestPriceCents - previousBestPriceCents
      : null;
    const priceDropped = Number.isFinite(priceChangeCents) && priceChangeCents < 0;
    const lastPriceDropCents = priceDropped ? Math.abs(priceChangeCents) : finiteNumberOrNull(game.lastPriceDropCents);
    const lastPriceDropPercent = priceDropped && previousBestPriceCents > 0
      ? Math.round((Math.abs(priceChangeCents) / previousBestPriceCents) * 100)
      : Number(game.lastPriceDropPercent || 0);
    const lastPriceDropAt = priceDropped ? Date.now() : Number(game.lastPriceDropAt || 0);
    return saveTrackedGame({
      ...game,
      _clearEnebaMatch: rejectedMatch,
      appId,
      title: steamTitle || game.title,
      steamTitle,
      steamUrl,
      coverUrl,
      productType,
      steamPriceCents,
      steamInitialPriceCents,
      steamDiscountPercent,
      enebaTitle: acceptedMatch ? compactText(enebaLookup.title) : (rejectedMatch ? "" : game.enebaTitle),
      enebaUrl: acceptedMatch ? compactText(enebaLookup.url) : (rejectedMatch ? "" : game.enebaUrl),
      enebaPriceCents,
      enebaEstimatedCents,
      matchScore: acceptedMatch ? lookupScore : (rejectedMatch ? 0 : Number(game.matchScore || 0)),
      matchStatus: acceptedMatch ? (lookupScore >= 0.90 ? "verified" : "safe") : (rejectedMatch ? "blocked" : "pending"),
      matchReason: acceptedMatch
        ? (lookupScore >= 0.90 ? "Jogo, tipo de conteúdo e edição confirmados." : "Produtos compatíveis; mantenha região e ativação sob conferência.")
        : (lookupCompatibility?.reason || enebaLookup?.error || "Ainda não há correspondência confirmada."),
      matchCheckedAt: Date.now(),
      matchReviewRequired: rejectedMatch,
      review,
      previousBestPriceCents,
      bestPriceCents,
      priceChangeCents,
      lastPriceDropCents,
      lastPriceDropPercent,
      lastPriceDropAt,
      lastCheckedAt: Date.now(),
      lastError: acceptedMatch
        ? ""
        : compactText(rejectedMatch ? (lookupCompatibility?.reason || "Correspondência insegura bloqueada.") : (enebaLookup?.error || ""))
    });
  } catch (error) {
    return saveTrackedGame({
      ...game,
      appId,
      steamTitle,
      steamUrl,
      coverUrl,
      steamPriceCents,
      steamInitialPriceCents,
      steamDiscountPercent,
      lastCheckedAt: Date.now(),
      lastError: error?.message || "Não foi possível atualizar este jogo."
    });
  }
}

function selectTrackedGamesForRefresh(games = [], force = false, now = Date.now()) {
  return games
    .filter((game) => !game.paused)
    .filter((game) => force || now - Number(game.lastCheckedAt || 0) >= TRACKED_REFRESH_TTL_MS)
    .sort((a, b) => Number(a.lastCheckedAt || 0) - Number(b.lastCheckedAt || 0))
    .slice(0, force ? 60 : TRACKED_AUTO_REFRESH_LIMIT);
}

async function refreshTrackedGames(force = false) {
  if (trackedRefreshInFlight) {
    const current = await trackedRefreshInFlight;
    if (force && current.mode !== "manual") return refreshTrackedGames(true);
    return current;
  }
  trackedRefreshInFlight = (async () => {
    const settings = await getSettings();
    const games = await listTrackedGames();
    const selected = selectTrackedGamesForRefresh(games, force);
    const refreshedSelection = await runWithConcurrency(
      selected,
      force ? 2 : 1,
      (game) => refreshTrackedGame(game, settings, force)
    );
    const replacements = new Map(selected.map((game, index) => [
      game.trackingId,
      refreshedSelection[index] || game
    ]));
    const refreshed = games.map((game) => replacements.get(game.trackingId) || game);
    const staleTotal = games.filter((game) =>
      !game.paused && Date.now() - Number(game.lastCheckedAt || 0) >= TRACKED_REFRESH_TTL_MS
    ).length;
    const insights = await attachOpportunityInsights(refreshed);
    return {
      games: insights.games,
      checked: selected.length,
      total: games.length,
      remaining: Math.max(0, staleTotal - selected.length),
      mode: force ? "manual" : "automatic",
      plan: await getPlanStatus(refreshed.length),
      opportunities: insights.opportunities,
      opportunitySummary: insights.summary
    };
  })().finally(() => {
    trackedRefreshInFlight = null;
  });
  return trackedRefreshInFlight;
}

async function getHistory(productKey) {
  const key = historyStorageKey(productKey);
  const stored = await chrome.storage.local.get(key);
  const history = stored[key] || { productKey, records: [] };
  return {
    ...history,
    records: (Array.isArray(history.records) ? history.records : []).map(sanitizeHistoryRecord)
  };
}

function itadTimelineStorageKey(appId, months) {
  return `${ITAD_TIMELINE_PREFIX}${Number(appId)}_${Number(months)}`;
}

async function fetchItadJson(endpoint, apiKey, context) {
  // v2.22.1 — CAUSA DO "HISTÓRICO NÃO PUXA / SUMIU O GRÁFICO".
  //
  // A chave era enviada SOMENTE no cabeçalho `ITAD-API-Key`. A API do
  // IsThereAnyDeal autentica pelo parâmetro de query `key`; requisição sem ele
  // volta vazia/negada. Como o erro era engolido em `externalError` e a
  // timeline seguia só com os pontos locais (1 ou 2 registros), o gráfico
  // simplesmente não tinha dados para desenhar.
  //
  // Agora a chave vai nos dois lugares: query (que é o que a API lê) e header
  // (inofensivo, e mantém compatibilidade caso passem a aceitá-lo).
  const url = new URL(endpoint.toString());
  const key = compactText(apiKey);
  if (key) url.searchParams.set("key", key);

  const response = await fetchWithRetry(url.toString(), {
    method: "GET",
    credentials: "omit",
    headers: { Accept: "application/json", "ITAD-API-Key": key }
  }, context);

  if (response.status === 401 || response.status === 403) {
    throw new Error("Chave da API do IsThereAnyDeal recusada (HTTP " + response.status + ").");
  }

  let payload;
  try {
    payload = await response.json();
  } catch (_) {
    throw new Error("A API do IsThereAnyDeal devolveu uma resposta inválida.");
  }

  if (payload && typeof payload === "object" && payload.status_code && payload.reason_phrase) {
    throw new Error(payload.reason_phrase);
  }
  return payload;
}

async function lookupItadGameByAppId(appId, apiKey) {
  const endpoint = new URL("https://api.isthereanydeal.com/games/lookup/v1");
  endpoint.searchParams.set("appid", String(appId));
  const payload = await fetchItadJson(endpoint, apiKey, "Identificação do histórico Steam");
  if (!payload?.found || !payload?.game?.id) throw new Error("Jogo não localizado no histórico externo.");
  return payload.game;
}

function normalizeTimelinePoints(points) {
  const sorted = (Array.isArray(points) ? points : [])
    .map((point) => ({
      at: Number(point?.at),
      priceCents: historyPriceCentsOrNull(point?.priceCents),
      regularCents: historyPriceCentsOrNull(point?.regularCents),
      discountPercent: Number(point?.discountPercent || 0),
      source: compactText(point?.source || "local")
    }))
    .filter((point) => Number.isFinite(point.at) && Number.isFinite(point.priceCents))
    .sort((a, b) => a.at - b.at);
  const deduped = [];
  for (const point of sorted) {
    const previous = deduped[deduped.length - 1];
    if (previous && Math.abs(previous.at - point.at) < 60 * 1000 && previous.priceCents === point.priceCents) {
      // O ponto atual pode ter o mesmo preço do registro local salvo poucos
      // segundos antes. Preserve a origem histórica para que ele continue
      // contando no menor preço e no preço anterior.
      const mergedSource = previous.source !== "current" ? previous.source : point.source;
      deduped[deduped.length - 1] = { ...point, source: mergedSource };
      continue;
    }
    if (previous && previous.priceCents === point.priceCents && previous.discountPercent === point.discountPercent) continue;
    deduped.push(point);
  }
  return deduped;
}

async function fetchItadSteamHistory(appId, config, force = false) {
  const cacheKey = itadTimelineStorageKey(appId, config.months);
  if (!force) {
    const stored = await chrome.storage.local.get(cacheKey);
    const cached = stored[cacheKey];
    if (cached?.points && Date.now() - Number(cached.cachedAt || 0) < ITAD_CACHE_TTL_MS) return cached;
  }

  const game = await lookupItadGameByAppId(appId, config.apiKey);
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - Number(config.months || 24));
  const endpoint = new URL("https://api.isthereanydeal.com/games/history/v2");
  endpoint.searchParams.set("id", game.id);
  endpoint.searchParams.set("country", "BR");
  endpoint.searchParams.set("shops", String(STEAM_SHOP_ID_ITAD));
  // A API documenta date-time, mas rejeita a fração de segundos produzida
  // por Date#toISOString (ex.: .123Z). Envie UTC sem milissegundos.
  endpoint.searchParams.set("since", since.toISOString().replace(/\.\d{3}Z$/, "Z"));
  const payload = await fetchItadJson(endpoint, config.apiKey, "Histórico de preços da Steam");
  const points = normalizeTimelinePoints((Array.isArray(payload) ? payload : []).map((item) => ({
    at: Date.parse(item?.timestamp),
    priceCents: finiteNumberOrNull(item?.deal?.price?.amountInt) ?? (Number.isFinite(Number(item?.deal?.price?.amount)) ? Math.round(Number(item.deal.price.amount) * 100) : null),
    regularCents: finiteNumberOrNull(item?.deal?.regular?.amountInt) ?? (Number.isFinite(Number(item?.deal?.regular?.amount)) ? Math.round(Number(item.deal.regular.amount) * 100) : null),
    discountPercent: Number(item?.deal?.cut || 0),
    source: "itad"
  })));
  const result = { cachedAt: Date.now(), appId: Number(appId), gameId: game.id, gameTitle: game.title, points };
  await chrome.storage.local.set({ [cacheKey]: result });
  return result;
}

function buildSteamTimelineSummary(points, currentPriceCents) {
  let current = historyPriceCentsOrNull(currentPriceCents);
  const historical = points.filter((point) =>
    point.source !== "current" && isValidHistoryPriceCents(point.priceCents)
  );
  // Em páginas nas quais a Steam altera o seletor do preço, ainda é possível
  // apresentar o histórico usando o último valor válido registrado.
  if (!Number.isFinite(current)) {
    const lastPoint = points[points.length - 1];
    if (isValidHistoryPriceCents(lastPoint?.priceCents)) current = lastPoint.priceCents;
  }
  const historicalLowCents = historical.length ? Math.min(...historical.map((point) => point.priceCents)) : null;
  const previous = [...historical].reverse().find((point) => point.priceCents !== current) || historical[historical.length - 1] || null;
  let verdict = "insufficient";
  if (Number.isFinite(current) && Number.isFinite(historicalLowCents)) {
    if (current < historicalLowCents - 1) verdict = "new-low";
    else if (Math.abs(current - historicalLowCents) <= 1) verdict = "equal-low";
    else if (Number.isFinite(previous?.priceCents) && current < previous.priceCents) verdict = "lower";
    else if (Number.isFinite(previous?.priceCents) && current > previous.priceCents) verdict = "higher";
    else verdict = "same";
  } else if (Number.isFinite(current) && historical.length) verdict = "same";
  return {
    verdict,
    currentPriceCents: current,
    historicalLowCents,
    previousPriceCents: historyPriceCentsOrNull(previous?.priceCents),
    previousAt: Number(previous?.at || 0),
    observations: points.length
  };
}

const MONTH_NAMES_PT = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"
];

function buildSeasonality(points) {
  const historical = points.filter((point) => point.source !== "current" && isValidHistoryPriceCents(point.priceCents));
  const byMonth = Array.from({ length: 12 }, () => []);
  for (const point of historical) byMonth[new Date(point.at).getUTCMonth()].push(point.priceCents);
  const monthsWithData = byMonth
    .map((prices, month) => ({
      month,
      avgCents: prices.length ? Math.round(prices.reduce((sum, value) => sum + value, 0) / prices.length) : null,
      samples: prices.length
    }))
    .filter((item) => Number.isFinite(item.avgCents));
  if (monthsWithData.length < 3) return { available: false };
  const cheapest = monthsWithData.reduce((min, item) => (item.avgCents < min.avgCents ? item : min));
  const priciest = monthsWithData.reduce((max, item) => (item.avgCents > max.avgCents ? item : max));
  return {
    available: true,
    monthsWithData: monthsWithData.length,
    cheapestMonth: MONTH_NAMES_PT[cheapest.month],
    cheapestMonthAvgCents: cheapest.avgCents,
    priciestMonth: MONTH_NAMES_PT[priciest.month],
    priciestMonthAvgCents: priciest.avgCents
  };
}

function buildPriceDropRadar(points, currentPriceCents) {
  const historical = points
    .filter((point) => point.source !== "current" && isValidHistoryPriceCents(point.priceCents))
    .sort((a, b) => a.at - b.at);
  if (historical.length < 4) return { available: false };

  const dropAts = [];
  for (let index = 1; index < historical.length; index += 1) {
    if (historical[index].priceCents < historical[index - 1].priceCents - 1) dropAts.push(historical[index].at);
  }
  if (dropAts.length < 2) return { available: false };

  const intervals = [];
  for (let index = 1; index < dropAts.length; index += 1) intervals.push(dropAts[index] - dropAts[index - 1]);
  intervals.sort((a, b) => a - b);
  const dayMs = 24 * 60 * 60 * 1000;
  const medianDays = Math.round(intervals[Math.floor(intervals.length / 2)] / dayMs);
  const daysSinceLastDrop = Math.round((Date.now() - dropAts[dropAts.length - 1]) / dayMs);
  const current = historyPriceCentsOrNull(currentPriceCents);
  const historicalLow = Math.min(...historical.map((point) => point.priceCents));
  const atHistoricalLow = Number.isFinite(current) && current <= historicalLow;

  return {
    available: true,
    medianDaysBetweenDrops: medianDays,
    daysSinceLastDrop,
    estimatedDaysUntilNextDrop: atHistoricalLow ? null : Math.max(0, medianDays - daysSinceLastDrop),
    atHistoricalLow
  };
}

function buildUrgencyIndex(radar, discountPercent) {
  const discount = Math.max(0, Number(discountPercent || 0));
  if (radar?.atHistoricalLow) {
    return { verdict: "buy", label: "Compre agora — é o menor preço já visto", discountPercent: discount };
  }
  if (radar?.available && Number.isFinite(radar.estimatedDaysUntilNextDrop)) {
    if (radar.estimatedDaysUntilNextDrop <= 3 && discount < 40) {
      return { verdict: "wait", label: "Espere — uma nova queda costuma estar próxima", discountPercent: discount };
    }
    if (discount >= 40) {
      return { verdict: "buy", label: "Desconto já é forte — boa hora para comprar", discountPercent: discount };
    }
  }
  return { verdict: "watch", label: "Sem sinal forte — continue acompanhando", discountPercent: discount };
}

// ============================================================================
// PREVISÃO DE QUEDAS - Machine Learning Básico (Sem API)
// ============================================================================

function predictPriceDropPattern(points) {
  if (!Array.isArray(points) || points.length < 4) {
    return { available: false, reason: "Dados insuficientes" };
  }

  // v2.22.0 — antes o filtro só acontecia em normalizeTimelinePoints. Quando
  // predictPriceDropPattern era chamada com pontos crus (testes, chamadas
  // diretas), um priceCents nulo virava NaN e a queda era silenciosamente
  // ignorada — ou, pior, um preço 0 gerava divisão por zero (Infinity).
  const sorted = [...points]
    .filter((point) => Number.isFinite(Number(point?.at)) && Number(point?.priceCents) > 0)
    .sort((a, b) => Number(a.at) - Number(b.at));

  if (sorted.length < 4) {
    return { available: false, reason: "Dados insuficientes" };
  }

  const prices = sorted.map(p => Number(p.priceCents));

  // Detectar quedas (mudança de preço negativa significativa >5%)
  const drops = [];
  for (let i = 1; i < prices.length; i++) {
    const change = ((prices[i] - prices[i-1]) / prices[i-1]) * 100;
    if (change < -5) { // Queda >5%
      drops.push({
        at: sorted[i].at,
        index: i,
        priceBefore: prices[i-1],
        priceAfter: prices[i],
        percent: Math.abs(change)
      });
    }
  }

  if (drops.length < 2) {
    return { available: false, reason: "Poucas quedas detectadas" };
  }

  // Analisar intervalos entre quedas (em dias)
  const intervals = [];
  for (let i = 1; i < drops.length; i++) {
    const days = (drops[i].at - drops[i-1].at) / (1000 * 60 * 60 * 24);
    intervals.push(days);
  }

  // Duração da promoção: dias entre a queda e o momento em que o preço volta
  // a subir para perto do patamar anterior.
  //
  // v2.22.0 — BUG CORRIGIDO. A versão anterior media a distância até a QUEDA
  // SEGUINTE, o que é a definição de "intervalo", não de "duração". Por isso
  // o card mostrava duração ≈ intervalo (ex.: 43d de intervalo e 34d de
  // duração) e o número não queria dizer nada. Agora percorremos os pontos
  // seguintes até o preço recuperar ≥90% do valor de antes da queda.
  const durations = [];
  for (const drop of drops) {
    const recoveryThreshold = drop.priceBefore * 0.9;
    let recoveredAt = null;
    for (let i = drop.index + 1; i < sorted.length; i++) {
      if (prices[i] >= recoveryThreshold) {
        recoveredAt = sorted[i].at;
        break;
      }
    }
    // Promoção ainda em curso no fim da série: usa o último ponto conhecido
    // como limite inferior, em vez de fingir que durou até hoje.
    const endAt = recoveredAt ?? sorted[sorted.length - 1].at;
    const days = (endAt - drop.at) / (1000 * 60 * 60 * 24);
    if (days > 0) durations.push(Math.min(days, 60)); // Cap at 60 days
  }

  // Calcular médias. `durations` pode ficar vazio quando toda queda registrada
  // ainda não recuperou — dividir por zero devolvia NaN e o card imprimia
  // "NaNd duração".
  const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  const avgDuration = durations.length
    ? durations.reduce((a, b) => a + b, 0) / durations.length
    : null;
  const avgDropPercent = drops.reduce((sum, d) => sum + d.percent, 0) / drops.length;

  // Desvio padrão do intervalo (para incerteza)
  const variance = intervals.reduce((sum, x) => sum + Math.pow(x - avgInterval, 2), 0) / intervals.length;
  const stdDeviation = Math.sqrt(variance);

  // Calcular dias até próxima queda
  const lastDropAt = drops[drops.length - 1].at;
  const daysSinceLastDrop = (Date.now() - lastDropAt) / (1000 * 60 * 60 * 24);
  const rawDaysUntilNext = Math.round(avgInterval - daysSinceLastDrop);
  // v2.22.0 — quando o jogo já passou do intervalo médio sem cair, o
  // Math.max(0, …) antigo transformava tudo em "Queda em 0d", como se fosse
  // cair hoje. Agora sinalizamos `overdue` e a interface mostra "Queda
  // atrasada", que é o que o dado realmente diz.
  const overdue = rawDaysUntilNext < 0;
  const daysUntilNext = Math.max(0, rawDaysUntilNext);
  const uncertainty = Math.round(stdDeviation);

  // A confiança não pode depender só da quantidade de quedas: 9 quedas com
  // intervalos de 5 e 300 dias não são previsíveis. Penalizamos a dispersão.
  const dispersionRatio = avgInterval > 0 ? stdDeviation / avgInterval : 1;
  const dispersionPenalty = Math.min(30, Math.round(dispersionRatio * 30));
  const confidence = Math.max(
    35,
    Math.min(95, 50 + (drops.length * 10) - dispersionPenalty - (overdue ? 10 : 0))
  );

  return {
    available: true,
    daysUntilNext,
    overdue,
    daysOverdue: overdue ? Math.abs(rawDaysUntilNext) : 0,
    daysSinceLastDrop: Math.round(daysSinceLastDrop),
    uncertainty,
    avgInterval: Math.round(avgInterval),
    avgDuration: avgDuration === null ? null : Math.round(avgDuration),
    avgDropPercent: Math.round(avgDropPercent * 10) / 10,
    totalDropsDetected: drops.length,
    confidence
  };
}

// Calcular economia (savings) a partir de predição e preço atual
function enrichPredictionWithSavings(prediction, currentPriceCents) {
  // `Number(null)` é 0 — e 0 passa em Number.isFinite. Sem o teste explícito de
  // null, uma previsão sem queda média conhecida virava "economia de R$ 0,00",
  // que informa menos do que simplesmente não mostrar o dado.
  const dropPercent = prediction?.avgDropPercent;
  if (!prediction?.available || !Number.isFinite(currentPriceCents) || currentPriceCents <= 0
      || dropPercent == null || !Number.isFinite(Number(dropPercent)) || Number(dropPercent) <= 0) {
    return prediction;
  }

  const savingsPercent = Math.round(prediction.avgDropPercent);
  const savingsCents = Math.round((currentPriceCents * savingsPercent) / 100);
  const savingsReais = (savingsCents / 100).toFixed(2).replace('.', ',');

  return {
    ...prediction,
    savingsPercent,
    savingsAmount: savingsReais
  };
}

async function getSteamTimeline(message) {
  const appId = Number(message?.appId);
  if (!Number.isFinite(appId) || appId <= 0) throw new Error("AppID da Steam inválido.");
  const productKey = `steam_app_${appId}`;
  const localHistory = await getHistory(productKey);
  const localPoints = (Array.isArray(localHistory.records) ? localHistory.records : []).map((record) => ({
    at: Number(record.at),
    priceCents: historyPriceCentsOrNull(record.steamPriceCents),
    regularCents: historyPriceCentsOrNull(record.steamInitialPriceCents),
    discountPercent: Number(record.steamDiscountPercent || 0),
    source: "local"
  }));
  const currentPriceCents = historyPriceCentsOrNull(message?.currentPriceCents);
  const currentPoint = isValidHistoryPriceCents(currentPriceCents) ? [{
    at: Date.now(),
    priceCents: currentPriceCents,
    regularCents: historyPriceCentsOrNull(message?.regularPriceCents),
    discountPercent: Number(message?.discountPercent || 0),
    source: "current"
  }] : [];
  const config = await getItadConfig();
  let externalPoints = [];
  let externalError = "";
  console.log("🔍 DEBUG getSteamTimeline:", { appId, apiEnabled: config.enabled, hasApiKey: Boolean(config.apiKey), apiKeyFirst8: config.apiKey?.slice(0, 8) });
  if (config.enabled && config.apiKey) {
    try {
      const external = await fetchItadSteamHistory(appId, config, message?.force === true);
      externalPoints = external.points || [];
      console.log("✅ API IsThereAnyDeal retornou", externalPoints.length, "pontos");
    } catch (error) {
      externalError = error?.message || "Não foi possível carregar o histórico externo.";
      console.error("❌ Erro ao chamar API IsThereAnyDeal:", error);
      await logDiagnostic("error", "itad_history_failed", { appId, error: serializeError(error) });
    }
  } else {
    console.warn("⚠️ API desabilitada ou sem chave. enabled:", config.enabled, "hasKey:", Boolean(config.apiKey));
  }
  const points = normalizeTimelinePoints([...externalPoints, ...localPoints, ...currentPoint]).slice(-600);
  const priceDropRadar = buildPriceDropRadar(points, currentPriceCents);
  const dropPrediction = enrichPredictionWithSavings(predictPriceDropPattern(points), currentPriceCents);

  // ============================================================================
  // QUICK WINS: Calcular dados adicionais
  // ============================================================================

  // #3 - Menor preço já capturado
  // v2.22.0 — `currentPriceCents` pode ser null (historyPriceCentsOrNull).
  // O fallback antigo propagava esse null para faltaCairCents/priceDeviation
  // e a interface renderizava "NaN" ou "R$ NaN".
  const hasCurrentPrice = Number.isFinite(currentPriceCents) && currentPriceCents > 0;
  const validPrices = points.filter(p => Number.isFinite(p.priceCents) && p.priceCents > 0).map(p => p.priceCents);
  const lowestPriceCents = validPrices.length > 0
    ? Math.min(...validPrices)
    : (hasCurrentPrice ? currentPriceCents : null);
  const lowestPricePoint = Number.isFinite(lowestPriceCents)
    ? points.find(p => p.priceCents === lowestPriceCents)
    : null;

  // #10 - Quanto falta cair
  const faltaCairCents = hasCurrentPrice && Number.isFinite(lowestPriceCents)
    ? Math.max(0, currentPriceCents - lowestPriceCents)
    : 0;
  const faltaCairPercent = hasCurrentPrice ? Math.round((faltaCairCents / currentPriceCents) * 100 * 10) / 10 : 0;

  // #12 - Delta desde ontem
  // v2.22.0 — BUG CORRIGIDO. `recentPoint` era calculado e nunca usado: a
  // comparação sempre pegava points[length - 2], fosse ele de ontem ou de seis
  // meses atrás, e mesmo assim o card dizia "Desde ontem". Agora procuramos o
  // último ponto com pelo menos 20h de idade; se não existir nenhum, o bloco
  // simplesmente não aparece, em vez de mostrar um número errado.
  let deltaSinceYesterday = null;
  if (hasCurrentPrice && points.length >= 2) {
    const cutoff = Date.now() - (20 * 60 * 60 * 1000);
    const olderPoints = points.filter(p => p.at <= cutoff && Number.isFinite(p.priceCents) && p.priceCents > 0);
    const previousPoint = olderPoints.length ? olderPoints[olderPoints.length - 1] : null;
    if (previousPoint && previousPoint.priceCents !== currentPriceCents) {
      const delta = currentPriceCents - previousPoint.priceCents;
      const deltaPercent = Math.round((delta / previousPoint.priceCents) * 100 * 10) / 10;
      deltaSinceYesterday = {
        delta,
        deltaPercent,
        previousPrice: previousPoint.priceCents,
        previousAt: previousPoint.at,
        hoursAgo: Math.round((Date.now() - previousPoint.at) / (60 * 60 * 1000))
      };
    }
  }

  // #11 - Detecção de erro de preço (anomalia)
  const avgPrice = validPrices.length > 0 ? validPrices.reduce((a, b) => a + b, 0) / validPrices.length : null;
  const priceDeviation = hasCurrentPrice && Number.isFinite(avgPrice) && avgPrice > 0
    ? ((currentPriceCents - avgPrice) / avgPrice) * 100
    : 0;
  // Com menos de 5 pontos a "média histórica" é ruído; sinalizar erro de preço
  // nesse cenário produzia alerta falso em todo jogo recém-acompanhado.
  const isPriceAnomaly = validPrices.length >= 5 && priceDeviation < -60;

  // v2.22.0 — modo "lite" para as listagens. O card compacto da listagem só
  // precisa da previsão de queda; buscar DLC + descritor + bundles de cada
  // jogo visível somava 3 fetches por card e era o que fazia a página de busca
  // da Steam engasgar. As telas de detalhe continuam pedindo o pacote completo.
  const lite = message?.lite === true;
  const dlcInfo = lite
    ? { available: false, totalDlc: 0, recentDlc: [], allDlc: [] }
    : await getDlcInfo(appId).catch(() => ({ available: false, totalDlc: 0, recentDlc: [], allDlc: [] }));
  const appDescriptor = lite ? null : await getSteamAppDescriptor(appId).catch(() => null);
  const bundleInfo = appDescriptor?.title
    ? await findBundlesContaining(appDescriptor.title).catch(() => ({ available: false, bundles: [] }))
    : { available: false, bundles: [] };
  return {
    appId,
    points,
    summary: buildSteamTimelineSummary(points, currentPriceCents),
    seasonality: buildSeasonality(points),
    priceDropRadar,
    dropPrediction,
    urgencyIndex: buildUrgencyIndex(priceDropRadar, message?.discountPercent),
    dlcInfo,
    bundleInfo,
    // QUICK WINS - Dados adicionais
    lowestPriceCents,
    lowestPriceDate: lowestPricePoint?.at,
    faltaCairCents,
    faltaCairPercent,
    deltaSinceYesterday,
    isPriceAnomaly,
    priceDeviation: Math.round(priceDeviation * 10) / 10,
    source: externalPoints.length ? "itad+local" : "local",
    externalConfigured: Boolean(config.enabled && config.apiKey),
    externalEnabled: config.enabled,
    externalError,
    months: config.months,
    steamdbUrl: `https://steamdb.info/app/${appId}/#pricehistory`
  };
}

async function listStoredByPrefix(prefix) {
  const all = await chrome.storage.local.get(null);
  return Object.entries(all).filter(([key]) => key.startsWith(prefix)).map(([, value]) => value);
}

async function storageSizeEstimate(all) {
  try { return new Blob([JSON.stringify(all)]).size; } catch (_) { return 0; }
}

function buildGenreHeatmap(trackedGames = [], histories = [], all = {}) {
  const genreMonths = new Map();
  for (const game of trackedGames) {
    if (!Number.isFinite(game.appId)) continue;
    const descriptor = all[steamAppDetailsStorageKey(game.appId)];
    const genres = Array.isArray(descriptor?.genres) ? descriptor.genres : [];
    if (!genres.length) continue;
    const history = histories.find((item) => historyMatchesTrackedGame(item, game));
    const records = Array.isArray(history?.records) ? history.records.map(sanitizeHistoryRecord) : [];
    for (const record of records) {
      const price = historyPriceCentsOrNull(record.steamPriceCents);
      if (!Number.isFinite(price) || !Number.isFinite(record.at)) continue;
      const month = new Date(record.at).getUTCMonth();
      for (const genre of genres) {
        if (!genreMonths.has(genre)) genreMonths.set(genre, Array.from({ length: 12 }, () => []));
        genreMonths.get(genre)[month].push(price);
      }
    }
  }
  return [...genreMonths.entries()]
    .map(([genre, byMonth]) => {
      const monthAverages = byMonth
        .map((prices, month) => (prices.length
          ? { month, avgCents: Math.round(prices.reduce((sum, value) => sum + value, 0) / prices.length) }
          : null))
        .filter(Boolean);
      if (monthAverages.length < 2) return null;
      const cheapest = monthAverages.reduce((min, item) => (item.avgCents < min.avgCents ? item : min));
      return {
        genre,
        cheapestMonth: MONTH_NAMES_PT[cheapest.month],
        cheapestMonthAvgCents: cheapest.avgCents,
        monthsWithData: monthAverages.length
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.genre.localeCompare(b.genre, "pt-BR"));
}

async function getDashboardData() {
  const all = await chrome.storage.local.get(null);
  const valuesByPrefix = (prefix) => Object.entries(all).filter(([key]) => key.startsWith(prefix)).map(([storageKey, value]) => ({ storageKey, ...value }));
  const favorites = valuesByPrefix(FAVORITE_PREFIX);
  const trackedGames = valuesByPrefix(TRACKED_PREFIX)
    .map((item) => ({ ...item, ...sanitizeTrackedGame(item) }))
    .sort((a, b) => Number(a.savedAt || 0) - Number(b.savedAt || 0));
  const histories = valuesByPrefix(HISTORY_PREFIX);
  const mappings = valuesByPrefix("sxe_mapping_v1_");
  const ignored = valuesByPrefix("sxe_ignore_v1_");
  const matchReports = valuesByPrefix(MATCH_REPORT_PREFIX);
  const diagnostics = valuesByPrefix(DIAGNOSTIC_PREFIX).sort((a, b) => Number(b.at || 0) - Number(a.at || 0)).slice(0, 60);
  const settings = sanitizeSettings(all[SETTINGS_KEY] || {});
  const opportunityData = buildOpportunityData(trackedGames, histories, settings);
  const opportunitiesByTrackingId = new Map(opportunityData.opportunities.map((item) => [item.trackingId, item]));
  const trackedGamesWithInsights = trackedGames.map((game) => ({
    ...game,
    opportunity: opportunitiesByTrackingId.get(game.trackingId) || null
  }));
  const purchases = valuesByPrefix(PURCHASE_PREFIX).map((item) => sanitizePurchase(item)).filter((item) => item.title)
    .sort((a, b) => Number(b.purchasedAt || 0) - Number(a.purchasedAt || 0));
  const purchaseStats = buildPurchaseStats(purchases, trackedGames);
  const genreHeatmap = buildGenreHeatmap(trackedGames, histories, all);
  const decisionLog = (Array.isArray(all[DECISION_LOG_KEY]) ? all[DECISION_LOG_KEY] : []).slice(-30).reverse();
  updateActionBadge(opportunityData.summary.buy, settings).catch(() => {});
  return {
    settings,
    plan: buildPlanStatus(all[PLAN_ACCESS_KEY] || DEFAULT_PLAN_ACCESS, trackedGames.length),
    schemaVersion: Number(all[DATA_SCHEMA_KEY] || 1),
    nextSale: nextSteamSale(),
    favorites: favorites.sort((a, b) => Number(b.updatedAt || b.savedAt || 0) - Number(a.updatedAt || a.savedAt || 0)),
    trackedGames: trackedGamesWithInsights,
    opportunities: opportunityData.opportunities,
    opportunitySummary: opportunityData.summary,
    mappings: mappings.sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0)),
    ignored: ignored.sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0)),
    matchReports: matchReports.sort((a, b) => Number(b.reportedAt || 0) - Number(a.reportedAt || 0)),
    purchaseStats,
    genreHeatmap,
    decisionLog,
    diagnostics,
    summary: {
      favorites: favorites.length,
      tracked: trackedGames.length,
      histories: histories.length,
      historyRecords: histories.reduce((sum, item) => sum + (Array.isArray(item.records) ? item.records.length : 0), 0),
      mappings: mappings.length,
      ignored: ignored.length,
      matchReports: matchReports.length,
      safeMatches: trackedGames.filter((item) => ["verified", "safe"].includes(item.matchStatus) && !item.matchReviewRequired).length,
      buyOpportunities: opportunityData.summary.buy,
      priceDrops: opportunityData.summary.dropped,
      targetsReached: opportunityData.summary.targetReached,
      historicalLows: opportunityData.summary.historicalLow,
      diagnostics: diagnostics.length,
      storageBytes: await storageSizeEstimate(all)
    }
  };
}

async function refreshFavoriteSteamPrice(favorite) {
  const favoriteAppId = finiteNumberOrNull(favorite.appId);
  if (!Number.isFinite(favoriteAppId) || favoriteAppId <= 0) return favorite;
  const candidate = await enrichAppPrice({
    entityType: "app",
    entityId: favoriteAppId,
    appId: favoriteAppId,
    title: favorite.steamTitle || favorite.title,
    priceCents: null,
    initialPriceCents: null,
    priceText: "Preço indisponível",
    initialPriceText: "",
    discountPercent: 0,
    url: favorite.steamUrl || `https://store.steampowered.com/app/${favoriteAppId}/?cc=br&l=brazilian`
  });
  return {
    ...favorite,
    steamPriceCents: Number.isFinite(candidate.priceCents) ? candidate.priceCents : favorite.steamPriceCents,
    steamInitialPriceCents: Number.isFinite(candidate.initialPriceCents) ? candidate.initialPriceCents : favorite.steamInitialPriceCents,
    steamDiscountPercent: Number(candidate.discountPercent || 0),
    steamTitle: candidate.title || favorite.steamTitle,
    steamUrl: candidate.url || favorite.steamUrl,
    lastCheckedAt: Date.now()
  };
}

async function updateActionBadge(buyCount, settings) {
  try {
    if (!settings?.iconBadgeEnabled || !buyCount) {
      await chrome.action.setBadgeText({ text: "" });
      return;
    }
    await chrome.action.setBadgeText({ text: String(Math.min(99, buyCount)) });
    await chrome.action.setBadgeBackgroundColor({ color: "#22c55e" });
  } catch (_) {
    // O ícone de badge é cosmético; nunca deve interromper a extensão.
  }
}

async function checkFavoritesNow() {
  const settings = await getSettings();
  const favorites = await listStoredByPrefix(FAVORITE_PREFIX);
  let checked = 0;
  let notified = 0;
  for (const favorite of favorites.slice(0, 60)) {
    try {
      const updated = await refreshFavoriteSteamPrice(favorite);
      await chrome.storage.local.set({ [favoriteStorageKey(updated.productKey)]: updated });
      checked += 1;
      if (await maybeNotifyFavorite(updated, settings)) notified += 1;
    } catch (_) {
      // Um favorito com erro não interrompe os demais.
    }
  }
  try {
    const trackedGames = await listTrackedGames();
    const histories = await listStoredByPrefix(HISTORY_PREFIX);
    const opportunityData = buildOpportunityData(trackedGames, histories, settings);
    await updateActionBadge(opportunityData.summary.buy, settings);
  } catch (_) {}
  return { checked, notified };
}

async function schedulePriceWatch(settings = null) {
  const current = settings || await getSettings();
  await chrome.alarms.clear(PRICE_WATCH_ALARM);
  if (!current.alertsEnabled) return;
  chrome.alarms.create(PRICE_WATCH_ALARM, {
    delayInMinutes: 2,
    periodInMinutes: Math.max(60, Math.round(current.alertIntervalHours * 60))
  });
}

function nextSteamSale(referenceAt = Date.now()) {
  const now = new Date(referenceAt);
  const candidates = [];
  for (const sale of STEAM_SALE_CALENDAR) {
    for (const yearOffset of [0, 1]) {
      const year = now.getUTCFullYear() + yearOffset;
      const startsAt = Date.UTC(year, sale.month, sale.day);
      if (startsAt >= referenceAt) candidates.push({ name: sale.name, startsAt });
    }
  }
  candidates.sort((a, b) => a.startsAt - b.startsAt);
  const next = candidates[0];
  if (!next) return null;
  return {
    name: next.name,
    startsAt: next.startsAt,
    daysUntil: Math.ceil((next.startsAt - referenceAt) / (24 * 60 * 60 * 1000))
  };
}

async function scheduleSaleCalendar() {
  await chrome.alarms.clear(SALE_CALENDAR_ALARM);
  chrome.alarms.create(SALE_CALENDAR_ALARM, { delayInMinutes: 5, periodInMinutes: 12 * 60 });
}

async function checkSaleCalendarReminder() {
  const settings = await getSettings();
  if (!settings.saleCalendarRemindersEnabled) return;
  const sale = nextSteamSale();
  if (!sale || sale.daysUntil > SALE_CALENDAR_REMINDER_DAYS) return;

  const stored = await chrome.storage.local.get(SALE_CALENDAR_NOTIFIED_KEY);
  const notifiedKey = `${sale.name}_${sale.startsAt}`;
  if (stored[SALE_CALENDAR_NOTIFIED_KEY] === notifiedKey) return;

  const id = `sale_calendar_${sale.startsAt}`;
  await chrome.notifications.create(id, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: `${sale.name} está chegando`,
    message: sale.daysUntil <= 0
      ? `A promoção começa hoje, com base no padrão histórico da Steam.`
      : `Faltam cerca de ${sale.daysUntil} dia${sale.daysUntil === 1 ? "" : "s"} para a promoção começar, com base no padrão histórico da Steam.`,
    priority: 1
  });
  await chrome.storage.local.set({ [SALE_CALENDAR_NOTIFIED_KEY]: notifiedKey });
}

async function exportData() {
  const all = await chrome.storage.local.get(null);
  const filtered = Object.fromEntries(Object.entries(all).filter(([key]) =>
    key === SETTINGS_KEY
    || key.startsWith(FAVORITE_PREFIX)
    || key.startsWith(TRACKED_PREFIX)
    || key.startsWith(HISTORY_PREFIX)
    || key.startsWith(PURCHASE_PREFIX)
    || key.startsWith("sxe_mapping_v1_")
    || key.startsWith("sxe_ignore_v1_")
    || key.startsWith(MATCH_REPORT_PREFIX)
    || key.startsWith(MATCH_BLOCK_PREFIX)
    || key.startsWith(DIAGNOSTIC_PREFIX)
    || key === DATA_SCHEMA_KEY
  ));
  return { exportedAt: new Date().toISOString(), version: "2.22.1", schemaVersion: DATA_SCHEMA_VERSION, data: filtered };
}

function isAllowedImportKey(key) {
  return key === SETTINGS_KEY
    || key === DATA_SCHEMA_KEY
    || key.startsWith(FAVORITE_PREFIX)
    || key.startsWith(TRACKED_PREFIX)
    || key.startsWith(HISTORY_PREFIX)
    || key.startsWith(PURCHASE_PREFIX)
    || key.startsWith("sxe_mapping_v1_")
    || key.startsWith("sxe_ignore_v1_")
    || key.startsWith(MATCH_REPORT_PREFIX)
    || key.startsWith(MATCH_BLOCK_PREFIX);
}

async function importData(payload, replaceExisting = false) {
  if (!payload || typeof payload !== "object" || typeof payload.data !== "object" || Array.isArray(payload.data)) {
    throw new Error("Arquivo de backup inválido.");
  }
  const entries = Object.entries(payload.data).filter(([key, value]) => isAllowedImportKey(key) && value !== undefined);
  if (!entries.length) throw new Error("O backup não contém dados reconhecidos.");
  if (replaceExisting) {
    const all = await chrome.storage.local.get(null);
    const removable = Object.keys(all).filter(isAllowedImportKey);
    if (removable.length) await chrome.storage.local.remove(removable);
  }
  const object = Object.fromEntries(entries);
  if (object[SETTINGS_KEY]) object[SETTINGS_KEY] = sanitizeSettings(object[SETTINGS_KEY]);
  object[DATA_SCHEMA_KEY] = DATA_SCHEMA_VERSION;
  await chrome.storage.local.set(object);
  await schedulePriceWatch(object[SETTINGS_KEY] || await getSettings());
  await logDiagnostic("info", "backup_imported", { items: entries.length, replaceExisting });
  return { imported: entries.length };
}

async function migrateData() {
  const stored = await chrome.storage.local.get([DATA_SCHEMA_KEY, SETTINGS_KEY, PLAN_ACCESS_KEY]);
  const from = Number(stored[DATA_SCHEMA_KEY] || 1);
  if (from >= DATA_SCHEMA_VERSION && stored[PLAN_ACCESS_KEY]) {
    return { from, to: from, migrated: false };
  }
  if (from < 4) {
    const favorites = await listStoredByPrefix(FAVORITE_PREFIX);
    for (const favorite of favorites) {
      try {
        await saveTrackedGame({
          ...favorite,
          trackingId: favorite.appId ? `steam_app_${favorite.appId}` : "",
          coverUrl: favorite.coverUrl || favorite.image || "",
          title: favorite.steamTitle || favorite.title || favorite.enebaTitle
        });
      } catch (_) {
        // Um favorito antigo incompleto não impede a migração dos demais.
      }
    }
  }
  await chrome.storage.local.set({
    [DATA_SCHEMA_KEY]: DATA_SCHEMA_VERSION,
    [SETTINGS_KEY]: sanitizeSettings(stored[SETTINGS_KEY] || {}),
    [PLAN_ACCESS_KEY]: sanitizePlanAccess(stored[PLAN_ACCESS_KEY] || {
      ...DEFAULT_PLAN_ACCESS,
      updatedAt: Date.now()
    })
  });
  await logDiagnostic("info", "data_migrated", { from, to: DATA_SCHEMA_VERSION });
  return { from, to: DATA_SCHEMA_VERSION, migrated: true };
}

async function clearByPrefix(prefix) {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter((key) => key.startsWith(prefix));
  if (keys.length) await chrome.storage.local.remove(keys);
  return keys.length;
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  async function runner() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => runner()));
  return results;
}

function steamReviewStorageKey(appId) {
  return `${STEAM_REVIEW_PREFIX}${Number(appId)}`;
}

async function getSteamReviewSummary(appId, force = false) {
  const numericId = Number(appId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return { appId: String(appId || ""), available: false, error: "App ID inválido." };
  }

  const key = steamReviewStorageKey(numericId);
  if (!force) {
    try {
      const stored = await chrome.storage.local.get(key);
      const cached = stored[key];
      if (cached && Date.now() - Number(cached.cachedAt || 0) < STEAM_REVIEW_CACHE_TTL_MS) {
        return cached;
      }
    } catch (_) {}
  }

  try {
    const endpoint = new URL(`https://store.steampowered.com/appreviews/${numericId}`);
    endpoint.searchParams.set("json", "1");
    endpoint.searchParams.set("language", "all");
    endpoint.searchParams.set("purchase_type", "all");
    endpoint.searchParams.set("filter", "all");
    endpoint.searchParams.set("num_per_page", "0");
    const response = await fetchWithRetry(endpoint.toString(), {
      method: "GET",
      credentials: "omit",
      headers: { Accept: "application/json" }
    }, "Avaliações da Steam");
    const payload = await response.json();
    const summary = payload?.query_summary || {};
    const totalPositive = Math.max(0, Number(summary.total_positive || 0));
    const totalNegative = Math.max(0, Number(summary.total_negative || 0));
    const totalReviews = Math.max(0, Number(summary.total_reviews || totalPositive + totalNegative));
    const result = {
      appId: String(numericId),
      available: Boolean(payload?.success === 1 || totalReviews || summary.review_score_desc),
      reviewScore: Number(summary.review_score || 0),
      description: compactText(summary.review_score_desc || ""),
      totalPositive,
      totalNegative,
      totalReviews,
      positivePercent: totalReviews ? Math.round(totalPositive / totalReviews * 100) : null,
      cachedAt: Date.now()
    };
    try { await chrome.storage.local.set({ [key]: result }); } catch (_) {}
    return result;
  } catch (error) {
    return {
      appId: String(numericId),
      available: false,
      error: error?.message || "Avaliações indisponíveis.",
      cachedAt: Date.now()
    };
  }
}

async function getSteamReviewSummaries(appIds, force = false) {
  const ids = [...new Set((Array.isArray(appIds) ? appIds : [])
    .map((appId) => Number(appId))
    .filter((appId) => Number.isInteger(appId) && appId > 0))]
    .slice(0, 80);
  return runWithConcurrency(ids, 4, (appId) => getSteamReviewSummary(appId, force));
}

async function saveComparison(requestId, value) {
  await chrome.storage.local.set({
    [comparisonKey(requestId)]: { ...value, updatedAt: Date.now() }
  });
}



async function resolveSteamTitleByAppId(appId) {
  const numericId = Number(appId);
  if (!Number.isFinite(numericId) || numericId <= 0) return "";
  const key = `steam_app_name_v1_${numericId}`;
  try {
    const stored = await chrome.storage.local.get(key);
    const cached = stored[key];
    if (cached?.title && Date.now() - Number(cached.cachedAt || 0) < 7 * 24 * 60 * 60 * 1000) {
      return compactText(cached.title);
    }
  } catch (_) {}

  try {
    const endpoint = new URL("https://store.steampowered.com/api/appdetails");
    endpoint.searchParams.set("appids", String(numericId));
    endpoint.searchParams.set("cc", "br");
    endpoint.searchParams.set("l", "brazilian");
    const response = await fetchWithRetry(endpoint.toString(), {
      method: "GET",
      credentials: "omit",
      headers: { Accept: "application/json" }
    }, "Identificação do jogo Steam");
    const payload = await response.json();
    const title = compactText(payload?.[String(numericId)]?.data?.name);
    if (title) {
      try { await chrome.storage.local.set({ [key]: { title, cachedAt: Date.now() } }); } catch (_) {}
    }
    return title;
  } catch (_) {
    return "";
  }
}

function enebaCacheKeyForTitle(title, sourceProductType = "") {
  const normalized = `${normalizeTitle(title)}|${compactText(sourceProductType).toLowerCase()}`;
  let hash = 2166136261;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `eneba_price_${ENEBA_CACHE_VERSION}_${(hash >>> 0).toString(16)}`;
}

async function readEnebaCache(title, sourceProductType = "") {
  const key = enebaCacheKeyForTitle(title, sourceProductType);
  const stored = await chrome.storage.local.get(key);
  const entry = stored[key];
  if (!entry) return null;
  const ttl = entry.result?.found ? ENEBA_CACHE_TTL_MS : ENEBA_NEGATIVE_CACHE_TTL_MS;
  if (Date.now() - Number(entry.cachedAt || 0) > ttl) {
    await chrome.storage.local.remove(key);
    return null;
  }
  if (entry.result?.found === false && !isEnebaSteamFilteredSearchUrl(entry.result?.searchUrl)) {
    await chrome.storage.local.remove(key);
    return null;
  }
  return entry.result || null;
}

async function writeEnebaCache(title, result, sourceProductType = "") {
  if (result?.temporaryError) return false;
  const key = enebaCacheKeyForTitle(title, sourceProductType);
  await chrome.storage.local.set({
    [key]: { title: compactText(title), cachedAt: Date.now(), result }
  });
  return true;
}

function normalizeAllowedEnebaRegion(value, context = "") {
  const raw = compactText(`${value || ""} ${context || ""}`)
    .toLocaleUpperCase("pt-BR")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

  if (/\bLATAM\b|LATIN AMERICA|AMERICA LATINA/.test(raw)) return "LATAM";
  if (/\bGLOBAL\b|WORLDWIDE|WORLD WIDE/.test(raw)) return "GLOBAL";
  return "";
}

function inferEnebaCandidateMetadata(candidate = {}) {
  const context = normalizeTitle(`${candidate.title || ""} ${candidate.url || ""} ${candidate.details || ""}`);
  if (/\b(soundtrack|music album|trilha sonora)\b/.test(context)) {
    return { candidateProductType: "soundtrack", candidateEntityType: "" };
  }
  if (/\b(dlc|downloadable content|expansion|expansao|season pass|add on|addon)\b/.test(context)) {
    return { candidateProductType: "dlc", candidateEntityType: "" };
  }
  if (/\b(bundle includes|product bundle|pacote inclui)\b/.test(context)) {
    return { candidateProductType: "", candidateEntityType: "bundle" };
  }
  return { candidateProductType: "", candidateEntityType: "" };
}

function normalizeEnebaCandidates(candidates, sourceTitle, sourceProductType = "") {
  return (Array.isArray(candidates) ? candidates : [])
    .map((candidate) => {
      const title = compactText(candidate?.title);
      const url = compactText(candidate?.url);
      const details = compactText(candidate?.details).slice(0, 500);
      const region = normalizeAllowedEnebaRegion(candidate?.region, `${title} ${url} ${details}`);
      const inferredMetadata = inferEnebaCandidateMetadata({ title, url, details });
      const strictCompatibility = strictProductCompatibility(sourceTitle, title, {
        sourceProductType,
        ...inferredMetadata
      });
      const rawScore = Math.max(0, Math.min(1, Number(candidate?.score || titleSimilarity(sourceTitle, candidate?.title))));
      const score = strictCompatibility.compatible ? Math.max(0.92, rawScore) : rawScore;
      return {
        title,
        price: finiteNumberOrNull(candidate?.price),
        priceText: compactText(candidate?.priceText),
        url,
        score,
        region,
        activationType: compactText(candidate?.activationType || "key").toLowerCase(),
        steamCompatible: candidate?.steamCompatible !== false,
        details,
        strictCompatibility
      };
    })
    .filter((candidate) => candidate.title && Number.isFinite(candidate.price) && candidate.price >= 0 && candidate.url)
    // A comparação Steam → Eneba usa somente ofertas explicitamente marcadas
    // como GLOBAL ou LATAM. Região ausente e qualquer outra região são descartadas.
    .filter((candidate) => candidate.region === "GLOBAL" || candidate.region === "LATAM")
    .filter((candidate) =>
      candidate.steamCompatible
      && candidate.strictCompatibility.compatible
      && candidate.score >= 0.78
    )
    .sort((a, b) => Math.abs(b.score - a.score) > 0.06 ? b.score - a.score : a.price - b.price)
    .slice(0, 10);
}

function makeEnebaLookupResult(title, searchUrl, candidates, error = null, options = {}) {
  const normalized = normalizeEnebaCandidates(candidates, title, options.sourceProductType);
  const best = normalized[0] || null;
  if (!best) {
    return {
      found: false,
      title: compactText(title),
      searchUrl,
      candidates: normalized,
      error: error || "Nenhuma oferta Global ou LATAM compatível foi encontrada automaticamente.",
      temporaryError: options.temporaryError === true,
      securityCheck: options.securityCheck === true,
      rateLimited: options.rateLimited === true,
      retryAfterMs: options.rateLimited === true || options.securityCheck === true
        ? Math.max(ENEBA_TEMPORARY_RETRY_MS, Number(options.retryAfterMs || 0))
        : 0
    };
  }
  return {
    found: true,
    title: best.title,
    price: best.price,
    priceText: best.priceText || new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(best.price),
    url: best.url,
    score: best.score,
    region: best.region,
    activationType: best.activationType,
    sourceProductType: compactText(options.sourceProductType),
    fetchedAt: Date.now(),
    searchUrl,
    candidates: normalized,
    error: null,
    temporaryError: false,
    securityCheck: false,
    rateLimited: false,
    retryAfterMs: 0
  };
}

async function applyBlockedEnebaMatches(result) {
  if (!result?.found) return result;
  const all = await chrome.storage.local.get(null);
  const blockedUrls = new Set(
    Object.entries(all)
      .filter(([key]) => key.startsWith(MATCH_BLOCK_PREFIX))
      .map(([, value]) => compactText(value?.enebaUrl).toLocaleLowerCase("pt-BR"))
      .filter(Boolean)
  );
  if (!blockedUrls.size) return result;
  const isBlocked = (url) => blockedUrls.has(compactText(url).toLocaleLowerCase("pt-BR"));
  if (!isBlocked(result.url)) return result;
  const alternative = (Array.isArray(result.candidates) ? result.candidates : [])
    .find((candidate) => candidate?.url && !isBlocked(candidate.url));
  if (!alternative) {
    return {
      ...result,
      found: false,
      url: "",
      price: null,
      priceText: "",
      error: "A oferta encontrada foi denunciada como produto incorreto e permanece bloqueada."
    };
  }
  return {
    ...result,
    found: true,
    title: alternative.title,
    price: alternative.price,
    priceText: alternative.priceText || new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL"
    }).format(alternative.price),
    url: alternative.url,
    score: alternative.score,
    region: alternative.region,
    activationType: alternative.activationType,
    blockedAlternativeSkipped: true,
    fetchedAt: Date.now()
  };
}


function decodeHtmlText(value) {
  return String(value || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&nbsp;|&NonBreakingSpace;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function htmlAttribute(tag, name) {
  const escaped = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(tag).match(new RegExp(`\\b${escaped}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return decodeHtmlText(match?.[1] ?? match?.[2] ?? match?.[3] ?? "");
}

function stripHtmlText(value) {
  return compactText(decodeHtmlText(String(value || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")));
}

function normalizeEnebaUrl(value) {
  try {
    const url = new URL(decodeHtmlText(value), "https://www.eneba.com");
    if (url.hostname !== "www.eneba.com" && url.hostname !== "eneba.com") return "";
    url.search = "";
    url.hash = "";
    return url.href;
  } catch (_) {
    return "";
  }
}

function parseBRLPriceText(value) {
  const cleaned = decodeHtmlText(value).replace(/[^0-9,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const number = Number(cleaned);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function inferEnebaRegion(title) {
  const upper = compactText(title)
    .toLocaleUpperCase("pt-BR")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
  if (/\bLATAM\b|LATIN AMERICA|AMERICA LATINA/.test(upper)) return "LATAM";
  if (/\bGLOBAL\b|WORLDWIDE|WORLD WIDE/.test(upper)) return "GLOBAL";
  const regions = ["BRAZIL", "BRASIL", "EUROPE", "EU", "EMEA", "ROW", "RU/CIS", "CIS", "UNITED STATES", "US"];
  return regions.find((region) => upper.includes(region)) || "";
}

function cleanEnebaProductTitle(value) {
  return compactText(value)
    .replace(/^Ver ofertas\s*-\s*/i, "")
    .replace(/^Adicionar ao carrinho\s*-\s*/i, "")
    .replace(/^Comprar\s+/i, "");
}

function isEnebaProductPath(pathname) {
  const path = String(pathname || "").toLowerCase();
  if (!path.startsWith("/br/")) return false;
  if (["/br/", "/br/search", "/br/store", "/br/store/all"].includes(path.replace(/\/$/, ""))) return false;
  return !/(?:\/store(?:\/|$)|\/search(?:\/|$)|\/wishlist(?:\/|$)|\/cart(?:\/|$)|\/support(?:\/|$)|\/login(?:\/|$)|\/register(?:\/|$)|\/collection(?:\/|$)|\/promo(?:\/|$)|\/hub(?:\/|$))/.test(path);
}

function collectEnebaProductAnchors(source) {
  const anchors = [];
  const seenUrls = new Set();
  const anchorPattern = /<a\b[^>]*>/gi;
  let match;
  while ((match = anchorPattern.exec(source))) {
    const tag = match[0];
    const href = normalizeEnebaUrl(htmlAttribute(tag, "href"));
    if (!href || seenUrls.has(href)) continue;
    const url = new URL(href);
    if (!isEnebaProductPath(url.pathname)) continue;

    const title = cleanEnebaProductTitle(
      htmlAttribute(tag, "title") || htmlAttribute(tag, "aria-label")
    );
    if (!title || title.length < 3 || title.length > 260) continue;
    if (/^(Eneba|Ver ofertas|Adicionar ao carrinho|Saiba mais|Comprar agora)$/i.test(title)) continue;

    // A âncora principal do produto possui o nome completo. Coletamos produtos
    // de todas as plataformas para que o limite do card seja detectado antes
    // de filtrar apenas Steam. Isso impede o preço do card seguinte de vazar.
    seenUrls.add(href);
    anchors.push({ index: match.index, href, title });
  }
  return anchors;
}

function stripInjectedExtensionMarkup(segment) {
  return String(segment || "")
    .replace(/<a\b[^>]*class=(?:"[^"]*\bsxe-[^"]*"|'[^']*\bsxe-[^']*')[^>]*>[\s\S]*?<\/a>/gi, " ")
    .replace(/<aside\b[^>]*id=(?:"sxe-[^"]*"|'sxe-[^']*')[^>]*>[\s\S]*?<\/aside>/gi, " ");
}

function extractEnebaCandidatesFromHtml(html, sourceTitle, searchUrl) {
  const source = String(html || "");
  const productAnchors = collectEnebaProductAnchors(source);
  const candidates = [];

  for (let index = 0; index < productAnchors.length; index += 1) {
    const anchor = productAnchors[index];
    const haystack = `${anchor.title} ${new URL(anchor.href).pathname}`;
    const steamLike = /(?:^|[\s/_-])steam(?:$|[\s/_-])/i.test(haystack);
    const wrongPlatform = /(xbox|playstation|psn|nintendo|gog|epic|ubisoft|rockstar|origin|ea app|battle\.net)/i.test(haystack);
    if (!steamLike || wrongPlatform) continue;

    // O card termina no início do próximo produto, independentemente da
    // plataforma. Na versão anterior só o próximo produto Steam era usado,
    // permitindo capturar preços de cards Xbox/PSN seguintes.
    const end = productAnchors[index + 1]?.index ?? Math.min(source.length, anchor.index + 24000);
    const rawSegment = source.slice(anchor.index, Math.min(end, anchor.index + 24000));
    const segment = stripInjectedExtensionMarkup(rawSegment);
    const prices = [];
    const pricePattern = /R\$(?:\s|&nbsp;|&#160;|&#xA0;|\u00a0)*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2})/gi;
    let priceMatch;
    while ((priceMatch = pricePattern.exec(segment))) {
      const price = parseBRLPriceText(priceMatch[1]);
      if (Number.isFinite(price) && price >= 0) prices.push(price);
    }
    if (!prices.length) continue;

    // Nos cards com desconto, a Eneba mostra preço anterior e preço final.
    // O menor valor BRL dentro do mesmo card é o preço final anunciado.
    const price = Math.min(...prices);
    const activationType = /steam\s*gift|\bgift\b/i.test(haystack) ? "gift" : "key";
    candidates.push({
      title: anchor.title,
      price,
      priceText: new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(price),
      url: anchor.href,
      score: titleSimilarity(sourceTitle, anchor.title),
      region: inferEnebaRegion(anchor.title),
      activationType,
      steamCompatible: true,
      details: stripHtmlText(segment).slice(0, 500),
      source: "silent_fetch",
      searchUrl
    });
  }

  return candidates
    .sort((a, b) => {
      if (Math.abs(b.score - a.score) > 0.04) return b.score - a.score;
      if (a.activationType !== b.activationType) return a.activationType === "key" ? -1 : 1;
      return a.price - b.price;
    })
    .slice(0, 20);
}

function isEnebaSteamFilteredSearchUrl(searchUrl) {
  try {
    const url = new URL(searchUrl);
    return url.hostname === "www.eneba.com"
      && url.pathname === "/br/store/all"
      && url.searchParams.getAll("drms[]").some((value) => value.toLowerCase() === "steam");
  } catch (_) {
    return false;
  }
}

function ensureEnebaSteamFilteredUrl(searchUrl, title = "") {
  try {
    const url = new URL(searchUrl, "https://www.eneba.com");
    if (url.hostname !== "www.eneba.com") return searchUrl;
    if (/^\/br\/(?:search|store\/all)\/?$/i.test(url.pathname)) {
      // /br/search é redirecionado pela Eneba para /br/store/all. Abrir a rota
      // final evita que o redirecionamento descarte o filtro de plataforma.
      const resolvedTitle = compactText(title) || compactText(url.searchParams.get("text"));
      const preservedParams = [...url.searchParams.entries()].filter(([key]) =>
        !["currency", "drms", "drms[]", "page", "text"].includes(key)
      );
      url.pathname = "/br/store/all";
      url.search = "";
      url.searchParams.append("currency", "BRL");
      url.searchParams.append("drms[]", "steam");
      url.searchParams.append("page", "1");
      if (resolvedTitle) url.searchParams.append("text", resolvedTitle);
      for (const [key, value] of preservedParams) url.searchParams.append(key, value);
    }
    return url.toString()
      .replace(/drms%5B%5D=/ig, "drms[]=")
      .replace(/\+/g, "%20");
  } catch (_) {
    return searchUrl;
  }
}

function buildEnebaSearchUrls(title) {
  const cleanTitle = compactText(title);
  return [
    ensureEnebaSteamFilteredUrl(
      `https://www.eneba.com/br/store/all?currency=BRL&drms[]=steam&page=1&text=${encodeURIComponent(cleanTitle)}`,
      cleanTitle
    )
  ];
}

function enebaRuntimeStorage() {
  return chrome.storage.session || chrome.storage.local;
}

async function getPersistedEnebaRenderedModeUntil() {
  if (enebaRenderedModeLoaded) return enebaRenderedModeUntil;
  if (enebaRenderedModeLoadPromise) return enebaRenderedModeLoadPromise;
  enebaRenderedModeLoadPromise = (async () => {
    try {
      const stored = await enebaRuntimeStorage().get(ENEBA_RENDERED_MODE_KEY);
      enebaRenderedModeUntil = Number(stored?.[ENEBA_RENDERED_MODE_KEY]?.until || 0);
    } catch (_) {
      enebaRenderedModeUntil = 0;
    } finally {
      enebaRenderedModeLoaded = true;
      enebaRenderedModeLoadPromise = null;
    }
    return enebaRenderedModeUntil;
  })();
  return enebaRenderedModeLoadPromise;
}

function rememberEnebaRenderedMode() {
  enebaRenderedModeLoaded = true;
  enebaRenderedModeUntil = Date.now() + ENEBA_RENDERED_MODE_TTL_MS;
  enebaRuntimeStorage().set({
    [ENEBA_RENDERED_MODE_KEY]: {
      until: enebaRenderedModeUntil,
      reason: "A página atual exige renderização JavaScript."
    }
  }).catch(() => {});
}

function clearEnebaRenderedMode() {
  enebaRenderedModeLoaded = true;
  enebaRenderedModeUntil = 0;
  enebaRuntimeStorage().remove(ENEBA_RENDERED_MODE_KEY).catch(() => {});
}

async function getPersistedEnebaSecurityChallengeUntil() {
  if (enebaSecurityChallengeLoaded) return enebaSecurityChallengeUntil;
  if (enebaSecurityChallengeLoadPromise) return enebaSecurityChallengeLoadPromise;
  enebaSecurityChallengeLoadPromise = (async () => {
    try {
      const stored = await enebaRuntimeStorage().get(ENEBA_SECURITY_CHALLENGE_KEY);
      enebaSecurityChallengeUntil = Number(stored?.[ENEBA_SECURITY_CHALLENGE_KEY]?.until || 0);
    } catch (_) {
      enebaSecurityChallengeUntil = 0;
    } finally {
      enebaSecurityChallengeLoaded = true;
      enebaSecurityChallengeLoadPromise = null;
    }
    return enebaSecurityChallengeUntil;
  })();
  return enebaSecurityChallengeLoadPromise;
}

function markEnebaSecurityChallenge(reason = "") {
  enebaSecurityChallengeLoaded = true;
  enebaSecurityChallengeUntil = Date.now() + ENEBA_SECURITY_CHALLENGE_TTL_MS;
  enebaRuntimeStorage().set({
    [ENEBA_SECURITY_CHALLENGE_KEY]: {
      until: enebaSecurityChallengeUntil,
      reason: compactText(reason) || "A Eneba está concluindo uma verificação de segurança."
    }
  }).catch(() => {});
  return enebaSecurityChallengeUntil;
}

function clearEnebaSecurityChallenge() {
  enebaSecurityChallengeLoaded = true;
  enebaSecurityChallengeUntil = 0;
  enebaRuntimeStorage().remove(ENEBA_SECURITY_CHALLENGE_KEY).catch(() => {});
}

function makeEnebaSecurityWaitResult(title, searchUrl, until = enebaSecurityChallengeUntil, sourceProductType = "") {
  const remaining = Math.max(ENEBA_TEMPORARY_RETRY_MS, Number(until || 0) - Date.now());
  return {
    ...makeEnebaLookupResult(
      title,
      searchUrl,
      [],
      "A Eneba está concluindo uma verificação de segurança automática. A consulta será retomada sem precisar clicar.",
      {
        sourceProductType,
        temporaryError: true,
        securityCheck: true,
        retryAfterMs: remaining
      }
    ),
    lookupMode: "security_wait"
  };
}

async function waitForEnebaFetchSlot() {
  const now = Date.now();
  const reservedAt = Math.max(now, nextEnebaFetchAt);
  nextEnebaFetchAt = reservedAt + ENEBA_MIN_FETCH_GAP_MS;
  const remaining = reservedAt - now;
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

async function fetchEnebaHtmlSilently(searchUrl) {
  await waitForEnebaFetchSlot();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ENEBA_SILENT_FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(searchUrl, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "follow",
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7"
      },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`Eneba respondeu HTTP ${response.status}.`);
    if (!isEnebaSteamFilteredSearchUrl(response.url)) {
      throw new Error("A Eneba removeu o filtro Steam durante o redirecionamento da leitura direta.");
    }
    const html = await response.text();
    if (html.length < 3000) throw new Error("A resposta silenciosa da Eneba veio incompleta.");
    if (/captcha|cf-chl-|challenge-platform|access denied|executando verificação de segurança|serviço de segurança|proteção contra bots|não é um bot|cloudflare|security verification|checking your browser/i.test(html.slice(0, 120000))) {
      throw new Error("A Eneba está concluindo uma verificação de segurança automática.");
    }
    return { html, finalUrl: response.url };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchEnebaLookupSilently(title, searchUrls, sourceProductType = "") {
  const errors = [];
  let temporaryError = false;
  let securityCheck = false;
  let rateLimited = false;
  let lastUrl = searchUrls[0] || "";
  for (const searchUrl of searchUrls) {
    lastUrl = searchUrl;
    try {
      const { html, finalUrl } = await fetchEnebaHtmlSilently(searchUrl);
      const candidates = extractEnebaCandidatesFromHtml(html, title, searchUrl);
      if (candidates.length) {
        const result = makeEnebaLookupResult(title, searchUrl, candidates, null, { sourceProductType });
        return {
          ...result,
          conclusive: result.found !== true,
          attemptedUrls: searchUrls.slice(0, searchUrls.indexOf(searchUrl) + 1),
          finalUrl
        };
      }

      const productAnchors = collectEnebaProductAnchors(html);
      const hasRenderedBrlPrices = /R\$(?:\s|&nbsp;|&#160;|&#xA0;|\u00a0)*[0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{2}/i.test(html);
      if (productAnchors.length && hasRenderedBrlPrices) {
        return {
          ...makeEnebaLookupResult(
            title,
            searchUrl,
            [],
            "A busca filtrada por Steam carregou normalmente, mas não encontrou uma oferta Global ou LATAM compatível.",
            { sourceProductType }
          ),
          conclusive: true,
          attemptedUrls: searchUrls.slice(0, searchUrls.indexOf(searchUrl) + 1)
        };
      }

      // Uma resposta HTML válida, porém sem cards, normalmente significa que a
      // Eneba deixou a renderização para o JavaScript. Não gastamos tempo nas
      // outras rotas: retornamos imediatamente para ativar o fallback renderizado.
      errors.push(`${new URL(searchUrl).pathname}: HTML recebido sem cards/preços renderizados.`);
      return {
        ...makeEnebaLookupResult(
          title,
          searchUrl,
          [],
          `A leitura direta recebeu a página, mas os preços dependem da renderização do site. ${errors.join(" ")}`,
          { sourceProductType }
        ),
        attemptedUrls: searchUrls.slice(0, searchUrls.indexOf(searchUrl) + 1)
      };
    } catch (error) {
      if (/HTTP\s*429/i.test(String(error?.message || error))) {
        rateLimited = true;
      }
      if (error?.name === "AbortError" || isTemporaryEnebaError(error?.message || error)) {
        temporaryError = true;
      }
      if (/verificação (?:automática|de segurança)|cloudflare|security verification|checking your browser/i.test(String(error?.message || error))) {
        securityCheck = true;
      }
      if (error?.name === "AbortError") errors.push(`${new URL(searchUrl).pathname}: tempo limite excedido.`);
      else errors.push(`${new URL(searchUrl).pathname}: ${error?.message || "falha desconhecida"}.`);
    }
  }
  return {
    ...makeEnebaLookupResult(
      title,
      lastUrl,
      [],
      `A pesquisa silenciosa não encontrou uma oferta confiável. ${errors.join(" ")}`,
      { sourceProductType, temporaryError, securityCheck, rateLimited }
    ),
    attemptedUrls: searchUrls
  };
}


function enebaWorkerUrl(searchUrl) {
  try {
    const url = new URL(ensureEnebaSteamFilteredUrl(searchUrl));
    url.searchParams.set("sxe_lookup", "1");
    url.searchParams.set("sxe_nonce", String(Date.now()));
    url.hash = "sxe_lookup=1";
    return url.toString()
      .replace(/drms%5B%5D=/ig, "drms[]=")
      .replace(/\+/g, "%20");
  } catch (_) {
    return searchUrl;
  }
}

async function ensureEnebaWorkerTab() {
  const tab = await chrome.tabs.create({ url: "about:blank", active: false });
  if (tab?.id == null) throw new Error("O navegador não criou a aba reutilizável de consulta.");
  return tab.id;
}

async function discardEnebaWorkerTab(tabId) {
  try { await chrome.tabs.remove(tabId); } catch (_) {}
}

function isTemporaryEnebaError(error) {
  return /tempo limite|temporari|HTTP\s*(429|5\d\d)|verificação (?:automática|de segurança)|executando verificação de segurança|serviço de segurança|proteção contra bots|não é um bot|cloudflare|security verification|checking your browser|incompleta|não foi possível carregar|removeu o filtro Steam/i.test(String(error || ""));
}

function isEnebaRateLimitError(error) {
  return /HTTP\s*429/i.test(String(error || ""));
}

async function fetchEnebaLookupViaBackgroundTab(title, searchUrl, sourceProductType = "") {
  const cleanTitle = compactText(title);
  let tabId = null;
  try {
    // Assim como na v2.10, cada trabalho recebe uma aba isolada. O processador
    // limita o total a duas abas simultâneas e fecha cada uma ao terminar.
    tabId = await ensureEnebaWorkerTab();

    return await new Promise((resolve) => {
      const timeoutId = setTimeout(() => {
        completeEnebaLookupTab(
          tabId,
          [],
          "A página da Eneba carregou em segundo plano, mas nenhum preço apareceu dentro do tempo limite."
        ).catch(() => {});
      }, ENEBA_LOOKUP_TIMEOUT_MS);

      pendingByTab.set(tabId, {
        kind: "lookup",
        title: cleanTitle,
        searchUrl,
        resolve,
        timeoutId,
        startedAt: Date.now(),
        lookupMode: "background_tab",
        sourceProductType
      });

      chrome.tabs.update(tabId, { url: enebaWorkerUrl(searchUrl) }).catch((error) => {
        discardEnebaWorkerTab(tabId).catch(() => {});
        completeEnebaLookupTab(
          tabId,
          [],
          `Não foi possível carregar a Eneba em segundo plano: ${error?.message || "falha desconhecida"}.`
        ).catch(() => {});
      });
    });
  } catch (error) {
    if (tabId != null) {
      pendingByTab.delete(tabId);
      await discardEnebaWorkerTab(tabId);
    }
    return makeEnebaLookupResult(
      cleanTitle,
      searchUrl,
      [],
      `Não foi possível iniciar a consulta em segundo plano: ${error?.message || "falha desconhecida"}.`,
      { sourceProductType, temporaryError: true }
    );
  }
}

function pumpEnebaBackgroundLookupQueue() {
  if (Date.now() < enebaSecurityChallengeUntil) {
    while (enebaBackgroundLookupQueue.length) {
      const job = enebaBackgroundLookupQueue.shift();
      job.resolve(makeEnebaSecurityWaitResult(
        job.title,
        job.searchUrl,
        enebaSecurityChallengeUntil,
        job.sourceProductType
      ));
    }
    return;
  }
  while (
    activeEnebaBackgroundLookups < ENEBA_BACKGROUND_TAB_CONCURRENCY
    && enebaBackgroundLookupQueue.length
  ) {
    const job = enebaBackgroundLookupQueue.shift();
    activeEnebaBackgroundLookups += 1;

    const queueWaitMs = Math.max(0, Date.now() - Number(job.queuedAt || Date.now()));
    fetchEnebaLookupViaBackgroundTab(job.title, job.searchUrl, job.sourceProductType)
      .then((result) => job.resolve({ ...result, queueWaitMs }), (error) => {
        job.resolve(makeEnebaLookupResult(
          job.title,
          job.searchUrl,
          [],
          `A consulta renderizada falhou: ${error?.message || "erro desconhecido"}.`,
          { sourceProductType: job.sourceProductType, temporaryError: true }
        ));
      })
      .finally(() => {
        activeEnebaBackgroundLookups = Math.max(0, activeEnebaBackgroundLookups - 1);
        pumpEnebaBackgroundLookupQueue();
      });
  }
}

function insertEnebaBackgroundQueueJob(job, queue = enebaBackgroundLookupQueue) {
  if (job.priority === "foreground") {
    const firstBackground = queue.findIndex((queued) => queued.priority !== "foreground");
    if (firstBackground < 0) queue.push(job);
    else queue.splice(firstBackground, 0, job);
  } else {
    queue.push(job);
  }
  return queue;
}

function enqueueEnebaBackgroundLookup(title, searchUrl, sourceProductType = "", priority = "foreground") {
  return new Promise((resolve) => {
    const job = { title, searchUrl, sourceProductType, priority, queuedAt: Date.now(), resolve };
    insertEnebaBackgroundQueueJob(job);
    pumpEnebaBackgroundLookupQueue();
  });
}

function getEnebaQueueDebugState() {
  return {
    active: activeEnebaBackgroundLookups,
    queued: enebaBackgroundLookupQueue.length,
    pendingTabIds: [...pendingByTab.entries()]
      .filter(([, pending]) => pending?.kind === "lookup")
      .map(([tabId]) => tabId)
  };
}

async function completeEnebaLookupTab(tabId, candidates = [], error = null, options = {}) {
  const pending = pendingByTab.get(tabId);
  if (!pending || pending.kind !== "lookup") return;
  if (pending.timeoutId) clearTimeout(pending.timeoutId);
  pendingByTab.delete(tabId);
  const result = makeEnebaLookupResult(
    pending.title,
    pending.searchUrl,
    candidates,
    error,
    {
      sourceProductType: pending.sourceProductType,
      temporaryError: Boolean(error && isTemporaryEnebaError(error)),
      securityCheck: options.securityCheck === true,
      rateLimited: options.rateLimited === true || isEnebaRateLimitError(error),
      retryAfterMs: options.retryAfterMs
    }
  );
  try { pending.resolve(result); } catch (_) {}
  if (enebaSecurityProbeTabId === tabId) enebaSecurityProbeTabId = null;
  try { await chrome.tabs.remove(tabId); } catch (_) {}
}

function insertEnebaLookupPipelineJob(job, queue = enebaLookupPipelineQueue) {
  if (job.priority === "foreground") {
    const firstBackground = queue.findIndex((queued) => queued.priority !== "foreground");
    if (firstBackground < 0) queue.push(job);
    else queue.splice(firstBackground, 0, job);
  } else {
    queue.push(job);
  }
  return queue;
}

function pumpEnebaLookupPipeline() {
  while (
    activeEnebaLookupPipelineJobs < ENEBA_LOOKUP_PIPELINE_CONCURRENCY
    && enebaLookupPipelineQueue.length
  ) {
    const job = enebaLookupPipelineQueue.shift();
    activeEnebaLookupPipelineJobs += 1;
    Promise.resolve()
      .then(job.run)
      .then(job.resolve, job.reject)
      .finally(() => {
        activeEnebaLookupPipelineJobs = Math.max(0, activeEnebaLookupPipelineJobs - 1);
        pumpEnebaLookupPipeline();
      });
  }
}

function enqueueEnebaLookupPipeline(run, priority = "foreground") {
  return new Promise((resolve, reject) => {
    insertEnebaLookupPipelineJob({ run, resolve, reject, priority });
    pumpEnebaLookupPipeline();
  });
}

function getEnebaPipelineDebugState() {
  return {
    active: activeEnebaLookupPipelineJobs,
    queued: enebaLookupPipelineQueue.length
  };
}

async function fetchEnebaLookup(title, { force = false, sourceProductType = "", priority = "foreground" } = {}) {
  const cleanTitle = compactText(title);
  if (!cleanTitle) return makeEnebaLookupResult("", "", [], "Título do jogo não encontrado.");
  if (!force) {
    const cached = await readEnebaCache(cleanTitle, sourceProductType);
    if (cached) return applyBlockedEnebaMatches(cached);
  }

  const inFlightKey = `${normalizeTitle(cleanTitle)}|${compactText(sourceProductType).toLowerCase()}`;
  if (enebaLookupInFlight.has(inFlightKey)) return enebaLookupInFlight.get(inFlightKey);

  const promise = enqueueEnebaLookupPipeline(async () => {
    const lookupStartedAt = Date.now();
    const searchUrls = buildEnebaSearchUrls(cleanTitle);
    const searchUrl = searchUrls[0];
    const securityChallengeUntil = await getPersistedEnebaSecurityChallengeUntil();
    if (!force && Date.now() < securityChallengeUntil) {
      return {
        ...makeEnebaSecurityWaitResult(cleanTitle, searchUrl, securityChallengeUntil, sourceProductType),
        silent: true,
        lookupDurationMs: Math.max(0, Date.now() - lookupStartedAt)
      };
    }
    const preferRenderedMode = Date.now() < await getPersistedEnebaRenderedModeUntil();
    let directResult;

    if (preferRenderedMode) {
      directResult = makeEnebaLookupResult(
        cleanTitle,
        searchUrl,
        [],
        "Leitura direta ignorada temporariamente porque a Eneba está entregando os preços somente após renderizar a página.",
        { sourceProductType }
      );
    } else {
      try {
        // A rota principal é suficiente para decidir entre HTML pronto e fallback.
        // Não esperamos três timeouts seguidos antes de abrir a consulta renderizada.
        directResult = await fetchEnebaLookupSilently(cleanTitle, searchUrls.slice(0, 1), sourceProductType);
      } catch (error) {
        const message = error?.name === "AbortError"
          ? "A leitura direta da Eneba excedeu o tempo limite."
          : `A leitura direta da Eneba falhou: ${error?.message || "resposta indisponível"}.`;
        directResult = makeEnebaLookupResult(cleanTitle, searchUrl, [], message, { sourceProductType });
      }
    }

    let result = directResult;
    const directNeedsRenderedMode = Boolean(
      directResult?.temporaryError
      || directResult?.securityCheck
      || /renderiza|sem cards|preços dependem|removeu o filtro Steam/i.test(String(directResult?.error || ""))
    );
    if (directNeedsRenderedMode) rememberEnebaRenderedMode();
    const directConclusiveNoMatch = directResult?.found === false && directResult?.conclusive === true;
    if (!directResult?.found && !directConclusiveNoMatch) {
      // Até HTTP 429 na leitura direta pode seguir para uma aba com cookies,
      // porém as próximas consultas ignoram a leitura direta durante 15 minutos.
      const renderedResult = await enqueueEnebaBackgroundLookup(cleanTitle, searchUrl, sourceProductType, priority);
      if (renderedResult?.found) {
        result = {
          ...renderedResult,
          lookupMode: "background_tab",
          directFetchError: directResult?.error || null,
          directFetchSkipped: preferRenderedMode
        };
      } else {
        result = {
          ...renderedResult,
          error: [
            directResult?.error,
            renderedResult?.error
          ].filter(Boolean).join(" ") || "Nenhuma oferta compatível foi encontrada.",
          lookupMode: "background_tab_failed",
          attemptedUrls: searchUrls,
          directFetchSkipped: preferRenderedMode,
          // A leitura renderizada é a decisão final. Um 429 anterior da leitura
          // direta não transforma um "sem oferta" válido em erro temporário.
          temporaryError: Boolean(renderedResult?.temporaryError),
          securityCheck: Boolean(renderedResult?.securityCheck),
          // Só preserva o 429 direto quando a consulta renderizada também não
          // conseguiu chegar a uma decisão. Resultado vazio conclusivo é indisponível.
          rateLimited: Boolean(
            renderedResult?.rateLimited
            || (directResult?.rateLimited && renderedResult?.temporaryError)
          )
        };
      }
    } else if (directConclusiveNoMatch) {
      clearEnebaRenderedMode();
      result = { ...directResult, lookupMode: "direct_fetch_empty" };
    } else {
      clearEnebaRenderedMode();
      result = { ...directResult, lookupMode: "direct_fetch" };
    }

    if (result?.found) clearEnebaSecurityChallenge();
    result = await applyBlockedEnebaMatches(result);
    try { await writeEnebaCache(cleanTitle, result, sourceProductType); } catch (_) {}
    return {
      ...result,
      silent: true,
      lookupDurationMs: Math.max(0, Date.now() - lookupStartedAt)
    };
  }, priority).finally(() => enebaLookupInFlight.delete(inFlightKey));

  enebaLookupInFlight.set(inFlightKey, promise);
  return promise;
}

function makeRequestId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function finishRequest(tabId, requestId, payload, closeTab = true) {
  const pending = pendingByTab.get(tabId);
  if (pending?.timeoutId) clearTimeout(pending.timeoutId);
  pendingByTab.delete(tabId);
  await saveComparison(requestId, payload);
  if (closeTab) {
    try { await chrome.tabs.remove(tabId); } catch (_) {}
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "CHECK_ENEBA_LOOKUP_WORKER") {
    const pending = sender.tab?.id != null ? pendingByTab.get(sender.tab.id) : null;
    sendResponse({
      ok: true,
      isWorker: pending?.kind === "lookup",
      hasSteamFilter: (() => {
        try {
          return new URL(sender.tab?.url || "").searchParams.getAll("drms[]")
            .some((value) => value.toLowerCase() === "steam");
        } catch (_) {
          return false;
        }
      })()
    });
    return false;
  }

  if (message?.type === "GET_SETTINGS") {
    getSettings().then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível carregar as configurações." }));
    return true;
  }

  if (message?.type === "SAVE_SETTINGS") {
    saveSettings(message.settings || {}).then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível salvar as configurações." }));
    return true;
  }

  if (message?.type === "GET_ITAD_CONFIG") {
    getItadConfig().then((config) => sendResponse({ ok: true, config: { ...config, hasApiKey: Boolean(config.apiKey) } }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível carregar a configuração do histórico." }));
    return true;
  }

  if (message?.type === "SAVE_ITAD_CONFIG") {
    saveItadConfig(message.config || {}).then((config) => sendResponse({ ok: true, config: { ...config, hasApiKey: Boolean(config.apiKey) } }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível salvar a configuração do histórico." }));
    return true;
  }

  if (message?.type === "GET_STEAM_TIMELINE") {
    getSteamTimeline(message).then((timeline) => sendResponse({ ok: true, timeline }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível carregar a linha do tempo." }));
    return true;
  }

  if (message?.type === "GET_PREDICTION_FOR_APP") {
    // Retorna previsão de queda pra um app específico
    getSteamTimeline({
      appId: message.appId,
      currentPriceCents: message.currentPriceCents || 0,
      regularPriceCents: message.regularPriceCents || 0,
      discountPercent: message.discountPercent || 0,
      force: false,
      lite: true
    })
      .then((timeline) => {
        sendResponse({
          ok: true,
          prediction: timeline.dropPrediction || null
        });
      })
      .catch((error) => sendResponse({
        ok: false,
        prediction: null,
        error: error?.message || "Não foi possível calcular a previsão."
      }));
    return true;
  }

  if (message?.type === "GET_STEAM_REVIEW_SUMMARIES") {
    getSteamReviewSummaries(message.appIds, message.force === true)
      .then((reviews) => sendResponse({ ok: true, reviews }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível carregar as avaliações da Steam." }));
    return true;
  }

  if (message?.type === "CLEAR_ITAD_CACHE") {
    clearByPrefix(ITAD_TIMELINE_PREFIX).then((removed) => sendResponse({ ok: true, removed }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível limpar o cache do histórico." }));
    return true;
  }

  if (message?.type === "GET_DASHBOARD_DATA") {
    getDashboardData().then((data) => sendResponse({ ok: true, ...data }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível carregar o painel." }));
    return true;
  }

  if (message?.type === "GET_PLAN_STATUS") {
    getPlanStatus().then((plan) => sendResponse({ ok: true, plan }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível carregar o plano." }));
    return true;
  }

  if (message?.type === "GET_TRACKED_GAMES") {
    listTrackedGames().then(async (games) => {
      const insights = await attachOpportunityInsights(games);
      sendResponse({
        ok: true,
        games: insights.games,
        plan: await getPlanStatus(games.length),
        opportunities: insights.opportunities,
        opportunitySummary: insights.summary
      });
    })
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível carregar os jogos acompanhados." }));
    return true;
  }

  if (message?.type === "SAVE_TRACKED_GAME") {
    saveTrackedGameWithPlan(message.game).then(async (game) => sendResponse({
      ok: true,
      game,
      plan: await getPlanStatus()
    }))
      .catch((error) => sendResponse({
        ok: false,
        error: error?.message || "Não foi possível acompanhar este jogo.",
        code: error?.code || null,
        plan: error?.plan || null
      }));
    return true;
  }

  if (message?.type === "APPLY_SMART_TARGET") {
    applySmartTarget(message.trackingId).then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({
        ok: false,
        error: error?.message || "Não foi possível aplicar a Meta Inteligente.",
        code: error?.code || null,
        plan: error?.plan || null
      }));
    return true;
  }

  if (message?.type === "REMOVE_TRACKED_GAME") {
    removeTrackedGame(message.trackingId || message.game).then((removed) => sendResponse({ ok: true, removed }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível remover o acompanhamento." }));
    return true;
  }

  if (message?.type === "SET_TRACKED_PAUSED") {
    setTrackedGamePaused(message.trackingId, message.paused).then((game) => sendResponse({ ok: true, game }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível alterar o acompanhamento." }));
    return true;
  }

  if (message?.type === "MARK_PURCHASED") {
    markPurchased(message.purchase).then((purchase) => sendResponse({ ok: true, purchase }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível registrar a compra." }));
    return true;
  }

  if (message?.type === "REMOVE_PURCHASE") {
    removePurchase(message.id).then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível remover a compra." }));
    return true;
  }

  if (message?.type === "REFRESH_TRACKED_GAMES") {
    refreshTrackedGames(message.force === true).then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível atualizar os jogos acompanhados." }));
    return true;
  }

  if (message?.type === "REPORT_MATCH_ISSUE") {
    reportMatchIssue(message).then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível registrar a comparação incorreta." }));
    return true;
  }

  if (message?.type === "RESOLVE_MATCH_REPORT") {
    resolveMatchReport(message.storageKey).then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível reavaliar esta comparação." }));
    return true;
  }

  if (message?.type === "IMPORT_DATA") {
    importData(message.payload, message.replaceExisting === true).then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível importar o backup." }));
    return true;
  }

  if (message?.type === "REMOVE_MAPPING_BY_KEY") {
    chrome.storage.local.remove(message.storageKey).then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível remover o vínculo." }));
    return true;
  }

  if (message?.type === "REMOVE_IGNORED_BY_KEY") {
    chrome.storage.local.remove(message.storageKey).then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível reativar o produto." }));
    return true;
  }

  if (message?.type === "CLEAR_DIAGNOSTICS") {
    (async () => {
      const removed = await clearByPrefix(DIAGNOSTIC_PREFIX);
      await chrome.storage.local.remove(DIAGNOSTIC_INDEX_KEY);
      sendResponse({ ok: true, removed });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível limpar o diagnóstico." }));
    return true;
  }

  if (message?.type === "LOG_DIAGNOSTIC") {
    logDiagnostic(message.level || "info", message.event || "content_event", message.data || {})
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: true }));
    return true;
  }

  if (message?.type === "SAVE_FAVORITE") {
    saveFavorite(message.favorite).then((favorite) => sendResponse({ ok: true, favorite }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível salvar o favorito." }));
    return true;
  }

  if (message?.type === "REMOVE_FAVORITE") {
    removeFavorite(message.productKey).then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível remover o favorito." }));
    return true;
  }

  if (message?.type === "GET_HISTORY") {
    getHistory(message.productKey).then((history) => sendResponse({ ok: true, history }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível carregar o histórico." }));
    return true;
  }

  if (message?.type === "RECORD_OBSERVATION") {
    recordObservation(message.observation).then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível salvar o histórico." }));
    return true;
  }

  if (message?.type === "CHECK_FAVORITES_NOW") {
    checkFavoritesNow().then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível verificar os favoritos." }));
    return true;
  }

  if (message?.type === "EXPORT_DATA") {
    exportData().then((data) => sendResponse({ ok: true, exportData: data }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível exportar os dados." }));
    return true;
  }

  if (message?.type === "CLEAR_HISTORY") {
    (async () => {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all).filter((key) => key.startsWith(HISTORY_PREFIX));
      if (keys.length) await chrome.storage.local.remove(keys);
      sendResponse({ ok: true, removed: keys.length });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível limpar o histórico." }));
    return true;
  }

  if (message?.type === "CLEAR_FAVORITES") {
    (async () => {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all).filter((key) => key.startsWith(FAVORITE_PREFIX));
      if (keys.length) await chrome.storage.local.remove(keys);
      sendResponse({ ok: true, removed: keys.length });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível limpar os favoritos." }));
    return true;
  }

  if (message?.type === "CLEAR_TRACKED_GAMES") {
    Promise.all([clearByPrefix(TRACKED_PREFIX), clearByPrefix(MATCH_REPORT_PREFIX)])
      .then(([trackedRemoved, reportsRemoved]) => sendResponse({ ok: true, removed: trackedRemoved + reportsRemoved }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível apagar os jogos acompanhados." }));
    return true;
  }

  if (message?.type === "LOOKUP_STEAM_BATCH") {
    (async () => {
      const incomingItems = Array.isArray(message.items)
        ? message.items
        : (Array.isArray(message.titles) ? message.titles.map((title) => ({ title })) : []);
      const items = incomingItems
        .map((item) => ({
          title: compactText(item?.title),
          productKey: compactText(item?.productKey),
          mapping: item?.mapping || null
        }))
        .filter((item) => item.title)
        .slice(0, STEAM_BATCH_LIMIT);

      const results = await runWithConcurrency(items, 3, async (item) => ({
        title: item.title,
        productKey: item.productKey,
        result: await fetchSteamLookup(item.title, item.mapping)
      }));
      sendResponse({ ok: true, results });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível consultar a Steam." }));
    return true;
  }


  if (message?.type === "LOOKUP_ENEBA_BATCH") {
    (async () => {
      const items = (Array.isArray(message.items) ? message.items : [])
        .map((item) => ({
          title: compactText(item?.title),
          productKey: compactText(item?.productKey),
          appId: item?.appId || null,
          steamPrice: finiteNumberOrNull(item?.steamPrice),
          force: item?.force === true
        }))
        .filter((item) => item.title || item.appId)
        .slice(0, ENEBA_BATCH_LIMIT);

      const results = await runWithConcurrency(items, 2, async (item) => {
        const resolvedTitle = item.title || await resolveSteamTitleByAppId(item.appId);
        const descriptor = item.appId ? await getSteamAppDescriptor(item.appId).catch(() => null) : null;
        const result = resolvedTitle
          ? await fetchEnebaLookup(resolvedTitle, {
            force: item.force,
            sourceProductType: descriptor?.productType || ""
          })
          : makeEnebaLookupResult("", "", [], "Não foi possível identificar o nome deste jogo na Steam.");
        const review = item.appId ? await getSteamReviewSummary(item.appId, item.force).catch(() => null) : null;
        return {
          title: resolvedTitle,
          productKey: item.productKey,
          appId: item.appId,
          steamPrice: item.steamPrice,
          review,
          result: { ...result, sourceTitle: resolvedTitle }
        };
      });
      sendResponse({ ok: true, results });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível consultar a Eneba." }));
    return true;
  }

  if (message?.type === "CLEAR_STEAM_CACHE") {
    (async () => {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all).filter((key) =>
        key.startsWith("steam_price_")
        || key.startsWith(STEAM_REVIEW_PREFIX)
        || key.startsWith(STEAM_APP_DETAILS_PREFIX)
      );
      if (keys.length) await chrome.storage.local.remove(keys);
      sendResponse({ ok: true, removed: keys.length });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível limpar o cache." }));
    return true;
  }


  if (message?.type === "CLEAR_ENEBA_CACHE") {
    (async () => {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all).filter((key) => key.startsWith("eneba_price_"));
      if (keys.length) await chrome.storage.local.remove(keys);
      sendResponse({ ok: true, removed: keys.length });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível limpar o cache da Eneba." }));
    return true;
  }

  if (message?.type === "CLEAR_STEAM_MAPPINGS") {
    (async () => {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all).filter((key) =>
        key.startsWith("sxe_mapping_v1_") || key.startsWith("sxe_ignore_v1_")
      );
      if (keys.length) await chrome.storage.local.remove(keys);
      sendResponse({ ok: true, removed: keys.length });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível limpar os vínculos." }));
    return true;
  }

  if (message?.type === "COMPARE_ENEBA") {
    (async () => {
      const title = compactText(message.title);
      if (!title) return sendResponse({ ok: false, error: "Título do jogo não encontrado." });
      const requestId = makeRequestId();
      const result = await fetchEnebaLookup(title, { force: message.force === true });
      await saveComparison(requestId, {
        status: result.found ? "done" : "not_found",
        title,
        steamPrice: message.steamPrice ?? null,
        steamPriceText: message.steamPriceText || "",
        searchUrl: result.searchUrl,
        candidates: result.candidates || [],
        error: result.error || null,
        silent: true
      });
      sendResponse({ ok: true, requestId, searchUrl: result.searchUrl, result });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Não foi possível iniciar a comparação silenciosa." }));
    return true;
  }

  if (message?.type === "ENEBA_WORKER_STATUS" && sender.tab?.id != null) {
    const pending = pendingByTab.get(sender.tab.id);
    if (!pending || pending.kind !== "lookup" || message.worker?.challenge !== true) {
      sendResponse({ ok: false, ignored: true });
      return false;
    }
    const challengeError = "A Eneba está concluindo uma verificação de segurança automática.";
    const challengeUntil = markEnebaSecurityChallenge(challengeError);
    // Libera imediatamente todos os trabalhos que ainda não começaram. Apenas
    // uma aba permanece como sonda; a outra também é liberada para a fila avançar.
    pumpEnebaBackgroundLookupQueue();
    if (enebaSecurityProbeTabId != null && enebaSecurityProbeTabId !== sender.tab.id) {
      completeEnebaLookupTab(sender.tab.id, [], challengeError, {
        securityCheck: true,
        retryAfterMs: ENEBA_SECURITY_CHALLENGE_TTL_MS
      }).catch(() => {});
      sendResponse({ ok: true, extended: false, released: true, challengeUntil });
      return false;
    }
    enebaSecurityProbeTabId = sender.tab.id;
    if (pending.timeoutId) clearTimeout(pending.timeoutId);
    const elapsedMs = Math.max(
      0,
      Date.now() - Number(pending.startedAt || Date.now())
    );
    const remainingMs = Math.max(
      1000,
      ENEBA_SECURITY_LOOKUP_TIMEOUT_MS - elapsedMs
    );
    pending.timeoutId = setTimeout(() => {
      completeEnebaLookupTab(sender.tab.id, [], challengeError, {
        securityCheck: true,
        retryAfterMs: ENEBA_SECURITY_CHALLENGE_TTL_MS
      }).catch(() => {});
    }, remainingMs);
    sendResponse({ ok: true, extended: true, remainingMs, challengeUntil });
    return false;
  }

  if (message?.type === "ENEBA_RESULTS" && sender.tab?.id != null) {
    (async () => {
      const pending = pendingByTab.get(sender.tab.id);
      if (!pending) return sendResponse({ ok: false, ignored: true });
      const candidates = Array.isArray(message.candidates) ? message.candidates.slice(0, 10) : [];
      const worker = message.worker && typeof message.worker === "object" ? message.worker : {};
      const temporaryEmpty = !candidates.length && (
        worker.challenge === true
        || worker.filterMissing === true
        || (worker.timedOut === true && worker.pageHasProductCards !== true)
      );
      const emptyError = temporaryEmpty
        ? (worker.filterMissing === true
          ? "A Eneba removeu o filtro Steam durante o redirecionamento; a página não foi usada para comparar preços."
          : worker.challenge === true
          ? "A Eneba ainda está concluindo a verificação de segurança automática."
          : "A Eneba não carregou os cards dentro do tempo limite.")
        : "Nenhuma oferta compatível foi identificada automaticamente.";

      if (pending.kind === "lookup") {
        if (worker.challenge === true) markEnebaSecurityChallenge(emptyError);
        await completeEnebaLookupTab(
          sender.tab.id,
          candidates,
          candidates.length ? null : emptyError,
          {
            securityCheck: worker.challenge === true,
            retryAfterMs: worker.challenge === true ? ENEBA_SECURITY_CHALLENGE_TTL_MS : ENEBA_TEMPORARY_RETRY_MS
          }
        );
        sendResponse({ ok: true });
        return;
      }

      await finishRequest(sender.tab.id, pending.requestId, {
        status: candidates.length ? "done" : "not_found",
        title: pending.title,
        steamPrice: pending.steamPrice,
        steamPriceText: pending.steamPriceText,
        searchUrl: pending.searchUrl,
        candidates,
        error: candidates.length ? null : emptyError
      }, true);
      sendResponse({ ok: true });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || "Erro ao salvar ofertas." }));
    return true;
  }

  return false;
});


chrome.runtime.onInstalled.addListener(() => {
  migrateData().catch(() => {});
  schedulePriceWatch().catch(() => {});
  scheduleSaleCalendar().catch(() => {});

  // v2.22.1 — enquanto a chave da API ia só no cabeçalho, as chamadas voltavam
  // vazias e o resultado vazio era gravado no cache por 24h. Sem limpar isso na
  // atualização, o histórico continuaria em branco por mais um dia mesmo com a
  // autenticação já corrigida.
  clearByPrefix(ITAD_TIMELINE_PREFIX)
    .then((removidos) => {
      if (removidos) console.log(`[SXE] Cache do histórico externo limpo (${removidos} entradas).`);
    })
    .catch(() => {});

  // Garante a chave gravada já na instalação, sem depender da primeira consulta.
  getItadConfig().catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  migrateData().catch(() => {});
  schedulePriceWatch().catch(() => {});
  scheduleSaleCalendar().catch(() => {});
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === PRICE_WATCH_ALARM) checkFavoritesNow().catch(() => {});
  if (alarm.name === SALE_CALENDAR_ALARM) checkSaleCalendarReminder().catch(() => {});
});

chrome.notifications.onClicked.addListener(async (notificationId) => {
  try {
    const key = `${NOTIFICATION_PREFIX}${notificationId}`;
    const stored = await chrome.storage.local.get(key);
    const url = stored[key]?.url;
    if (url) await chrome.tabs.create({ url, active: true });
    await chrome.notifications.clear(notificationId);
    await chrome.storage.local.remove(key);
  } catch (_) {}
});

migrateData().catch(() => {});
schedulePriceWatch().catch(() => {});
