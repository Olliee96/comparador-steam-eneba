/**
 * Testes da v2.22.0
 * ============================================================================
 * Cobre exatamente o que mudou nesta versão:
 *
 *  A. Bugs corrigidos na consulta de histórico / previsão (background.js)
 *  B. Remoção dos filtros por nota nos dois painéis
 *  C. Card compacto de previsão nas listagens
 *  D. Reordenação da página do jogo
 *  E. Integridade dos arquivos (o steam.js chegou truncado nesta pasta)
 *
 * Rodar:  node tests/test_v2220.js
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(projectRoot, file), "utf8");

const background = read("background.js");
const steam = read("steam.js");
const eneba = read("eneba.js");
const predictive = read("predictive-alerts-listing.js");
const theme = read("sxe-theme.css");
const manifest = JSON.parse(read("manifest.json"));

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, error });
  }
}

/** Extrai uma função nomeada do fonte para avaliá-la isolada. */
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

const sandbox = vm.createContext({ console, Date, Math, Number, Array, Object, JSON });
vm.runInContext(extractNamedFunction(background, "predictPriceDropPattern"), sandbox);
vm.runInContext(extractNamedFunction(background, "enrichPredictionWithSavings"), sandbox);

const DAY = 24 * 60 * 60 * 1000;

/** Série sintética: cai ~40%, recupera ~10 dias depois, a cada 60 dias. */
function buildSeries({ cycles = 4, interval = 60, promoDays = 10, base = 10000, lastDropDaysAgo = 20 }) {
  const points = [];
  const now = Date.now();
  const firstDrop = now - lastDropDaysAgo * DAY - (cycles - 1) * interval * DAY;
  for (let c = 0; c < cycles; c += 1) {
    const dropAt = firstDrop + c * interval * DAY;
    points.push({ at: dropAt - 2 * DAY, priceCents: base });
    points.push({ at: dropAt, priceCents: Math.round(base * 0.6) });
    points.push({ at: dropAt + promoDays * DAY, priceCents: base });
  }
  return points;
}

/* ==========================================================================
   A. BACKGROUND — previsão e histórico
   ========================================================================== */

test("A1 · avgDuration mede a promoção, não o intervalo entre quedas", () => {
  const prediction = sandbox.predictPriceDropPattern(buildSeries({ interval: 60, promoDays: 10 }));
  assert.equal(prediction.available, true, "previsão deveria estar disponível");
  assert.ok(
    Math.abs(prediction.avgDuration - 10) <= 2,
    `duração esperada ~10d, veio ${prediction.avgDuration}d (antes do fix vinha ~intervalo)`
  );
  assert.ok(
    prediction.avgDuration < prediction.avgInterval,
    "duração da promoção tem de ser menor que o intervalo entre quedas"
  );
});

test("A2 · queda vencida vira overdue em vez de 'Queda em 0d'", () => {
  // Última queda há 200 dias, com intervalo típico de 60 dias.
  const prediction = sandbox.predictPriceDropPattern(
    buildSeries({ interval: 60, lastDropDaysAgo: 200 })
  );
  assert.equal(prediction.available, true);
  assert.equal(prediction.overdue, true, "deveria estar marcada como atrasada");
  assert.ok(prediction.daysOverdue > 0, "daysOverdue precisa dizer há quanto tempo passou");
});

test("A3 · pontos inválidos (null/zero) não geram NaN nem Infinity", () => {
  const points = buildSeries({});
  points.splice(2, 0, { at: Date.now() - 400 * DAY, priceCents: null });
  points.splice(5, 0, { at: Date.now() - 380 * DAY, priceCents: 0 });
  const prediction = sandbox.predictPriceDropPattern(points);
  for (const key of ["daysUntilNext", "avgInterval", "avgDropPercent", "confidence", "uncertainty"]) {
    assert.ok(Number.isFinite(prediction[key]), `${key} deveria ser finito, veio ${prediction[key]}`);
  }
});

test("A4 · confiança penaliza intervalos irregulares", () => {
  const regular = sandbox.predictPriceDropPattern(buildSeries({ cycles: 5, interval: 60 }));

  const now = Date.now();
  const irregular = sandbox.predictPriceDropPattern([
    { at: now - 400 * DAY, priceCents: 10000 },
    { at: now - 395 * DAY, priceCents: 6000 },
    { at: now - 390 * DAY, priceCents: 10000 },
    { at: now - 200 * DAY, priceCents: 6000 },
    { at: now - 190 * DAY, priceCents: 10000 },
    { at: now - 185 * DAY, priceCents: 6000 },
    { at: now - 180 * DAY, priceCents: 10000 },
    { at: now - 30 * DAY, priceCents: 6000 },
    { at: now - 20 * DAY, priceCents: 10000 }
  ]);

  assert.ok(regular.available && irregular.available);
  assert.ok(
    irregular.confidence < regular.confidence,
    `série irregular (${irregular.confidence}%) devia ter menos confiança que a regular (${regular.confidence}%)`
  );
});

test("A5 · enrichPredictionWithSavings ignora avgDropPercent ausente", () => {
  const semQueda = sandbox.enrichPredictionWithSavings({ available: true, avgDropPercent: null }, 5000);
  assert.equal(semQueda.savingsAmount, undefined, "não deveria inventar economia sem queda média");

  const comQueda = sandbox.enrichPredictionWithSavings({ available: true, avgDropPercent: 40 }, 5000);
  assert.equal(comQueda.savingsPercent, 40);
  assert.equal(comQueda.savingsAmount, "20,00");
});

test("A6 · deltaSinceYesterday não usa mais a variável morta recentPoint", () => {
  assert.ok(
    !/const recentPoint = points\.findLast/.test(background),
    "o cálculo antigo (recentPoint calculado e nunca usado) ainda está no arquivo"
  );
  assert.ok(
    /olderPoints\[olderPoints\.length - 1\]/.test(background),
    "o novo cálculo, que procura um ponto de pelo menos 20h atrás, não foi encontrado"
  );
});

test("A7 · anomalia de preço exige base histórica mínima", () => {
  assert.ok(
    /validPrices\.length >= 5 && priceDeviation < -60/.test(background),
    "isPriceAnomaly deveria exigir ao menos 5 pontos antes de gritar 'erro de preço'"
  );
});

test("A8 · GET_PREDICTION_FOR_APP usa o modo lite (sem DLC/bundles)", () => {
  assert.ok(/lite: true/.test(background), "handler deveria pedir timeline em modo lite");
  assert.ok(/const lite = message\?\.lite === true/.test(background), "getSteamTimeline deveria aceitar lite");
});

/* ==========================================================================
   B. PAINÉIS — filtros por nota removidos
   ========================================================================== */

test("B1 · Eneba não tem mais slider de nota mínima", () => {
  assert.ok(!/data-min-score/.test(eneba), "sobrou referência a data-min-score");
  assert.ok(!/\bminScoreFilter\b(?!.*removido)/.test(eneba.replace(/\/\/.*$/gm, "")),
    "sobrou uso de minScoreFilter fora de comentário");
});

test("B2 · Eneba não tem mais faixas Excelente/Boa/Regular no painel", () => {
  const painel = eneba.slice(eneba.indexOf("sxe-quality-filters"), eneba.indexOf("sxe-active-filter"));
  assert.ok(!/data-filter="excellent"/.test(painel), "botão Excelente ainda está no painel");
  assert.ok(!/data-filter="good"/.test(painel), "botão Boa ainda está no painel");
  assert.ok(!/data-filter="regular"/.test(painel), "botão Regular ainda está no painel");
  assert.ok(/data-filter="all"/.test(painel) && /data-filter="review"/.test(painel)
    && /data-filter="favorites"/.test(painel), "os três atalhos que deviam ficar sumiram");
});

test("B3 · Eneba não oferece mais ranking por nota", () => {
  assert.ok(!/<option value="score">/.test(eneba), "opção 'Nota' ainda existe no seletor de ranking");
  assert.ok(!/mode === "score"/.test(eneba), "ordenação por score ainda existe");
});

test("B4 · Steam sem sort por nota e sem estatística de nota média", () => {
  assert.ok(!/data-rank-sort="score"/.test(steam), "botão de ordenar por Nota ainda existe");
  assert.ok(!/<b data-average-score>/.test(steam), "estatística de nota média ainda está no HTML");
  assert.ok(/STEAM_RANKING_SORTS = new Set\(\["percentage"/.test(steam), "conjunto de ordenações não foi atualizado");
});

test("B5 · Steam não quebra ao atualizar o resumo sem o elemento de nota média", () => {
  // O bug seria: panel.querySelector("[data-average-score]").textContent = …
  // com o elemento removido → TypeError e o painel inteiro deixa de atualizar.
  const linha = steam.split("\n").find((l) => l.includes("[data-average-score]"));
  assert.ok(linha, "linha de referência não encontrada");
  assert.ok(linha.includes("?."), "o acesso precisa ser opcional (?.) agora que o elemento não existe");
});

test("B6 · preferências antigas com filtro por nota caem em 'all'", () => {
  assert.ok(
    /\["all", "review", "eneba", "steam", "favorites"\]\.includes\(migratedMode\)/.test(eneba),
    "a migração de filterMode não descarta os modos excellent/good/regular"
  );
});

/* ==========================================================================
   C. CARD COMPACTO DE PREVISÃO
   ========================================================================== */

test("C1 · componente exporta a API usada pelos dois sites", () => {
  for (const api of ["buildCard", "mountSteam", "mountEneba", "fetchPrediction", "primeCache", "remove"]) {
    assert.ok(new RegExp(`\\b${api}\\b`).test(predictive), `API ${api} não exportada`);
  }
  assert.ok(/globalThis\.SXEPredictiveCard = SXEPredictiveCard/.test(predictive), "componente não é exposto globalmente");
});

test("C2 · o scanner que floodava o background foi removido", () => {
  assert.ok(!/querySelectorAll\(\s*['"`]\[class\*="product"\]/.test(predictive),
    "a varredura genérica de cards da Eneba ainda existe");
  assert.ok(!/for \(const card of cards\)[\s\S]{0,200}await getPredictionForApp/.test(predictive),
    "o laço sequencial com await por card ainda existe");
  assert.ok(/inFlight/.test(predictive) && /CACHE_TTL_MS/.test(predictive),
    "cache e deduplicação de chamadas não foram implementados");
});

test("C3 · Steam monta o card ao lado do selo; Eneba abaixo dele", () => {
  assert.ok(/mountSteam\(entry\.card, badge, prediction\)/.test(steam), "Steam não chama mountSteam");
  assert.ok(/mountEneba\(entry\.card, badge, prediction\)/.test(eneba), "Eneba não chama mountEneba");
  assert.ok(/sxe-predict-slot-steam/.test(theme) && /sxe-predict-slot-eneba/.test(theme),
    "os slots de posicionamento não estão no CSS");
  assert.ok(/badge\.insertAdjacentElement\("afterend", slot\)/.test(predictive),
    "no fluxo estático da Eneba o card precisa entrar logo APÓS o selo");
});

test("C4 · o card mostra só o essencial; os 4 números vão para o hover", () => {
  const build = predictive.slice(predictive.indexOf("function buildCard"), predictive.indexOf("function mountSteam"));
  assert.ok(/sxe-predict-label/.test(build) && /sxe-predict-conf/.test(build), "card sem rótulo ou confiança");
  assert.ok(!/avgInterval/.test(build), "o card compacto não deveria imprimir avgInterval direto");

  const pop = predictive.slice(predictive.indexOf("function showPopover"), predictive.indexOf("function positionPopover"));
  for (const campo of ["avgInterval", "avgDuration", "avgDropPercent", "totalDropsDetected"]) {
    assert.ok(new RegExp(campo).test(pop), `popover sem ${campo}`);
  }
});

test("C5 · a linha antiga dentro do selo da Eneba foi aposentada", () => {
  assert.ok(!/predictiveRow\.innerHTML/.test(eneba), "a linha preditiva dentro do selo ainda é montada");
  assert.ok(/sxe-badge-predictive-row"\)\?\.remove\(\)/.test(eneba), "faltou limpar o formato antigo");
});

test("C6 · avgDuration null não vira 'nulld' na interface", () => {
  for (const [nome, fonte] of [["steam.js", steam], ["eneba.js", eneba]]) {
    assert.ok(
      /Number\.isFinite\(Number\(prediction\.avgDuration\)\)/.test(fonte),
      `${nome} não protege a exibição de avgDuration`
    );
  }
});

/* ==========================================================================
   D. ORDEM DA PÁGINA DO JOGO
   ========================================================================== */

test("D1 · Steam mostra veredito e preços antes de tudo", () => {
  const inicio = steam.indexOf("function createAppPanel");
  const corpo = steam.slice(inicio, steam.indexOf("recordCurrentSteamObservation(info)", inicio));
  const ordem = ["sxe-verdict-block", "sxe-alerts-section", "sxe-predictive-section", "sxe-result",
                 "sxe-price-analysis-section", "sxe-detailed-analysis"];
  let anterior = -1;
  for (const marca of ordem) {
    const pos = corpo.indexOf(marca);
    assert.notEqual(pos, -1, `${marca} não está no painel`);
    assert.ok(pos > anterior, `${marca} está fora de ordem na página do jogo`);
    anterior = pos;
  }
});

test("D2 · a seção de previsão da Steam deixou de ser código morto", () => {
  assert.ok(/id="sxe-predictive-section"/.test(steam),
    "o HTML nunca teve essa seção — renderPredictiveDetailPanel apontava para o nada");
  assert.ok(/id="sxe-predictive-detail-container"/.test(steam), "container da previsão ausente");
});

test("D3 · card de previsão não aparece duplicado na Steam", () => {
  const alerts = steam.slice(steam.indexOf("function renderAlerts"), steam.indexOf("function renderDetailedAnalysis"));
  assert.ok(!/sxe-predictive-stats/.test(alerts),
    "renderAlerts ainda desenha o card de previsão, que agora tem seção própria");
});

test("D4 · painel de detalhe da Eneba coloca decisão e previsão antes da ficha", () => {
  const painel = eneba.slice(eneba.indexOf("async function openDetailPanel"), eneba.indexOf("async function handleBadgeClick"));
  const ordem = ["sxe-verdict-block", "sxe-detail-predictive", "sxe-detail-history-content", "Ficha do produto"];
  let anterior = -1;
  for (const marca of ordem) {
    const pos = painel.indexOf(marca);
    assert.notEqual(pos, -1, `${marca} não encontrado no painel de detalhe`);
    assert.ok(pos > anterior, `${marca} está fora de ordem`);
    anterior = pos;
  }
});

test("D5 · consulta de histórico do card trata falha do background", () => {
  const dialogo = eneba.slice(eneba.indexOf("async function openHistoryDialog"), eneba.indexOf("async function copyOffer"));
  assert.ok(/try \{/.test(dialogo), "openHistoryDialog ainda não tem try/catch");
  assert.ok(/response\?\.ok === false/.test(dialogo), "resposta de erro do background não é verificada");

  const detalhe = eneba.slice(eneba.indexOf("async function openDetailPanel"), eneba.indexOf("async function handleBadgeClick"));
  assert.ok(/!timelineResponse\?\.ok/.test(detalhe), "o painel de detalhe ainda ignora ok:false e fica em 'Carregando…'");
});

test("D6 · histórico respeita o modo de comparação escolhido", () => {
  assert.ok(/function enebaHistoryCents/.test(eneba), "helper de leitura do histórico não existe");
  assert.ok(/settings\.compareMode === "advertised" \? advertised : estimated/.test(eneba),
    "o histórico continua fixo em enebaEstimatedCents, ignorando o modo 'anunciado'");
});

/* ==========================================================================
   E. INTEGRIDADE DOS ARQUIVOS
   ========================================================================== */

test("E1 · steam.js está completo (chegou truncado nesta pasta)", () => {
  assert.ok(/\}\)\(\);\s*$/.test(steam.trimEnd() + "\n"), "steam.js não fecha a IIFE — arquivo truncado");
  assert.ok(/initialize\(\);/.test(steam), "steam.js nunca chama initialize()");
  assert.ok(!/const direction = \(eve$/m.test(steam), "o corte original ainda está lá");
});

test("E2 · todos os JS parseiam", () => {
  for (const file of ["background.js", "steam.js", "eneba.js", "predictive-alerts-listing.js", "popup.js", "tracked-ui.js"]) {
    const source = read(file);
    assert.doesNotThrow(() => new vm.Script(source, { filename: file }), `${file} tem erro de sintaxe`);
  }
});

test("E3 · CSS do tema tem chaves balanceadas", () => {
  let depth = 0;
  let index = 0;
  while (index < theme.length) {
    if (theme[index] === "/" && theme[index + 1] === "*") {
      const end = theme.indexOf("*/", index + 2);
      index = end === -1 ? theme.length : end + 2;
      continue;
    }
    if (theme[index] === "{") depth += 1;
    if (theme[index] === "}") depth -= 1;
    assert.ok(depth >= 0, "chave } sem { correspondente no sxe-theme.css");
    index += 1;
  }
  assert.equal(depth, 0, "sxe-theme.css tem bloco não fechado");
});

test("E4 · manifest carrega o tema por último nos dois sites", () => {
  // O que este teste garante é a ORDEM do CSS, não a versão exata; travar em
  // 2.22.x fazia o arquivo falhar a cada bump seguinte.
  const [maior, menor] = manifest.version.split(".").map(Number);
  assert.ok(maior > 2 || (maior === 2 && menor >= 22), `versão inesperada: ${manifest.version}`);
  for (const script of manifest.content_scripts) {
    assert.equal(script.css[script.css.length - 1], "sxe-theme.css",
      "o tema precisa ser o último CSS para vencer a cascata do CSS legado");
  }
});

test("E5 · nenhum arquivo declarado no manifest está faltando", () => {
  const arquivos = new Set([manifest.background.service_worker, manifest.action.default_popup]);
  for (const script of manifest.content_scripts) {
    for (const item of [...script.js, ...script.css]) arquivos.add(item);
  }
  for (const arquivo of arquivos) {
    assert.ok(fs.existsSync(path.join(projectRoot, arquivo)), `arquivo ausente: ${arquivo}`);
  }
});

/* ==========================================================================
   F. HISTÓRICO EXTERNO (IsThereAnyDeal) — v2.22.1
   ========================================================================== */

test("F1 · a chave da API vai na query string, não só no header", () => {
  const fn = extractNamedFunction(background, "fetchItadJson");
  assert.ok(/url\.searchParams\.set\("key", key\)/.test(fn),
    "a API autentica pelo parâmetro `key`; só o header ITAD-API-Key volta vazio");
  assert.ok(/ITAD-API-Key/.test(fn), "o header foi removido — melhor manter os dois");
});

test("F2 · resposta 401/403 vira erro explícito", () => {
  const fn = extractNamedFunction(background, "fetchItadJson");
  assert.ok(/response\.status === 401 \|\| response\.status === 403/.test(fn),
    "chave recusada precisa virar mensagem, não resposta vazia silenciosa");
});

test("F3 · a chave padrão fica salva e ativa por padrão", () => {
  assert.ok(/const DEFAULT_ITAD_API_KEY = "15f6b05b17666829bbc9f8a67d88fa07b9abdf2c"/.test(background),
    "a chave padrão não está definida");
  const fn = extractNamedFunction(background, "getItadConfig");
  assert.ok(/if \(!current\.apiKey\) patch\.apiKey = DEFAULT_ITAD_API_KEY/.test(fn),
    "config sem chave deveria receber a padrão, mesmo estando desligada");
  assert.ok(/if \(!current\.enabled && !current\.userDisabled\) patch\.enabled = true/.test(fn),
    "config desligada sem escolha do usuário deveria religar sozinha");
});

test("F4 · desligar pelo popup continua sendo respeitado", () => {
  const fn = extractNamedFunction(background, "saveItadConfig");
  assert.ok(/userDisabled/.test(fn), "saveItadConfig não registra a escolha do usuário");
  assert.ok(/compactText\(incoming\.apiKey\)\.slice\(0, 240\) \|\| DEFAULT_ITAD_API_KEY/.test(fn),
    "limpar o campo da chave deveria voltar para a padrão, não deixar sem histórico");
});

test("F5 · a atualização limpa o cache de respostas vazias", () => {
  assert.ok(/clearByPrefix\(ITAD_TIMELINE_PREFIX\)[\s\S]{0,400}Cache do histórico externo limpo/.test(background),
    "sem limpar o cache, o histórico segue em branco por 24h após o fix");
});

test("F6 · o motivo da falha aparece acima do gráfico, nos dois sites", () => {
  for (const [nome, fonte] of [["steam.js", steam], ["eneba.js", eneba]]) {
    assert.ok(/sxe-timeline-notice/.test(fonte), `${nome} não mostra aviso de origem do histórico`);
    assert.ok(/timeline\?\.externalError/.test(fonte), `${nome} ignora externalError na área do gráfico`);
  }
  assert.ok(/\.sxe-timeline-notice/.test(theme), "o aviso não tem estilo no tema");
});

/* ========================================================================== */

const falhas = results.filter((r) => !r.ok);
for (const r of results) {
  console.log(`${r.ok ? "✓" : "✗"} ${r.name}`);
  if (!r.ok) console.log(`    → ${r.error.message}`);
}
console.log(`\n${results.length - falhas.length}/${results.length} testes passaram.`);
process.exit(falhas.length ? 1 : 0);
