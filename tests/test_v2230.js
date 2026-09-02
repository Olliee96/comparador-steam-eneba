/**
 * Testes da v2.23.0 — início manual (play)
 * ============================================================================
 * Cobre o que mudou nesta versão:
 *
 *  A. Registro do activation.js/css no manifest, antes dos demais scripts
 *  B. Gate real dentro de initialize() nos dois content scripts
 *  C. Abas de consulta da Eneba (sxe_lookup=1) continuam automáticas
 *  D. Settings manualStart / manualStartScope em background e popup
 *  E. Comportamento do módulo SXEActivation rodando em DOM simulado
 *
 * Rodar:  node tests/test_v2230.js
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(projectRoot, file), "utf8");

const activation = read("activation.js");
const activationCss = read("activation.css");
const background = read("background.js");
const steam = read("steam.js");
const eneba = read("eneba.js");
const popupHtml = read("popup.html");
const popupJs = read("popup.js");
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
const asyncTests = [];
function testAsync(name, fn) {
  asyncTests.push({ name, fn });
}

/* ============================ A. manifest ================================= */

test("manifest injeta activation.js antes de steam.js e eneba.js", () => {
  for (const entry of manifest.content_scripts) {
    assert.equal(entry.js[0], "activation.js", `activation.js não é o primeiro em ${entry.matches[0]}`);
  }
});

test("manifest carrega activation.css nos dois sites", () => {
  for (const entry of manifest.content_scripts) {
    assert.ok(entry.css.includes("activation.css"), `activation.css ausente em ${entry.matches[0]}`);
  }
});

test("arquivos novos existem e não estão vazios", () => {
  assert.ok(activation.length > 1000, "activation.js parece truncado");
  assert.ok(activationCss.includes(".sxe-activation-btn"), "activation.css sem o estilo do botão");
});

/* ====================== B. gate nos content scripts ======================= */

/** Recorta o corpo de initialize() para conferir a ordem das chamadas. */
function initializeBody(source, arquivo) {
  const start = source.indexOf("async function initialize()");
  assert.notEqual(start, -1, `initialize() não encontrado em ${arquivo}`);
  return source.slice(start, start + 6000);
}

test("steam.js espera o play antes de qualquer varredura", () => {
  const corpo = initializeBody(steam, "steam.js");
  const gate = corpo.indexOf("SXEActivation");
  assert.notEqual(gate, -1, "steam.js não consulta SXEActivation");
  assert.ok(/await globalThis\.SXEActivation\.ready\(\)/.test(corpo), "steam.js não aguarda ready()");
  for (const chamada of ["ensureSteamFilterPanel()", "startCardObservers()", "scanSteamCards()", "SXETrackedUI?.init()"]) {
    const pos = corpo.indexOf(chamada);
    assert.notEqual(pos, -1, `${chamada} sumiu do initialize()`);
    assert.ok(pos > gate, `${chamada} roda antes do play`);
  }
});

test("eneba.js espera o play antes de montar badges e painel", () => {
  const corpo = initializeBody(eneba, "eneba.js");
  const gate = corpo.indexOf("SXEActivation");
  assert.notEqual(gate, -1, "eneba.js não consulta SXEActivation");
  assert.ok(/await globalThis\.SXEActivation\.ready\(\)/.test(corpo), "eneba.js não aguarda ready()");
  for (const chamada of ["applyBadgeMode()", "startObserver()", "maybeShowEnebaProductPanel()"]) {
    const pos = corpo.indexOf(chamada);
    assert.notEqual(pos, -1, `${chamada} sumiu do initialize()`);
    assert.ok(pos > gate, `${chamada} roda antes do play`);
  }
});

/* =================== C. abas de consulta seguem automáticas =============== */

test("o gate da Eneba fica depois do bloco de aba de consulta", () => {
  const corpo = initializeBody(eneba, "eneba.js");
  const worker = corpo.indexOf("if (IS_LOOKUP_WORKER)");
  const gate = corpo.indexOf("SXEActivation");
  assert.notEqual(worker, -1, "bloco IS_LOOKUP_WORKER sumiu");
  assert.ok(gate > worker, "a aba de consulta passaria a esperar clique e a busca quebraria");
});

test("activation.js libera páginas marcadas com sxe_lookup=1", () => {
  assert.ok(/sxe_lookup=1/.test(activation), "activation.js não reconhece a aba de consulta");
});

/* ========================== D. novos settings ============================= */

test("background.js define manualStart e manualStartScope", () => {
  assert.ok(/manualStart:\s*true/.test(background), "manualStart não vem ligado por padrão");
  assert.ok(/manualStartScope:\s*"tab"/.test(background), "manualStartScope não tem padrão \"tab\"");
  assert.ok(/manualStart:\s*value\.manualStart !== false/.test(background), "sanitizeSettings ignora manualStart");
  assert.ok(
    /manualStartScope:\s*value\.manualStartScope === "page" \? "page" : "tab"/.test(background),
    "sanitizeSettings não valida manualStartScope"
  );
});

test("popup expõe os controles de play", () => {
  assert.ok(/id="manualStart"/.test(popupHtml), "checkbox manualStart ausente no popup");
  assert.ok(/id="manualStartScope"/.test(popupHtml), "select manualStartScope ausente no popup");
  assert.ok(/id="startOnActiveTab"/.test(popupHtml), "botão de iniciar na aba atual ausente");
  assert.ok(/"manualStart", "autoCompare"/.test(popupJs), "manualStart não é aplicado ao formulário");
  assert.ok(/manualStartScope"\]/.test(popupJs) || /"manualStartScope"/.test(popupJs), "manualStartScope não é lido/aplicado");
  assert.ok(/SXE_ACTIVATION_START/.test(popupJs), "popup não dispara o play na aba atual");
});

/* ==================== E. comportamento do SXEActivation =================== */

/** DOM mínimo para rodar o módulo fora do navegador. */
function makeElement(tag) {
  const element = {
    tagName: tag,
    children: [],
    dataset: {},
    attributes: {},
    listeners: {},
    className: "",
    id: "",
    isConnected: false,
    _text: "",
    get textContent() { return this._text; },
    set textContent(value) { this._text = String(value); this.children.length = 0; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    getAttribute(name) { return this.attributes[name] ?? null; },
    addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); },
    removeEventListener() {},
    append(...nodes) { for (const node of nodes) this.appendChild(node); },
    appendChild(node) { this.children.push(node); node.isConnected = this.isConnected; return node; },
    remove() { this.isConnected = false; },
    click() { for (const handler of this.listeners.click || []) handler({}); }
  };
  return element;
}

function runActivation({ settings = {}, url = "https://store.steampowered.com/app/1/", session = {} } = {}) {
  const body = makeElement("body");
  body.isConnected = true;
  const documentStub = {
    readyState: "complete",
    body,
    documentElement: makeElement("html"),
    createElement: (tag) => makeElement(tag),
    addEventListener() {}
  };
  const parsed = new URL(url);
  const reloads = { count: 0 };
  const messageListeners = [];
  const context = {
    console: { debug() {}, warn() {}, log() {} },
    document: documentStub,
    location: {
      hostname: parsed.hostname,
      search: parsed.search,
      hash: parsed.hash,
      href: url,
      reload: () => { reloads.count += 1; }
    },
    sessionStorage: {
      getItem: (key) => (key in session ? session[key] : null),
      setItem: (key, value) => { session[key] = String(value); },
      removeItem: (key) => { delete session[key]; }
    },
    chrome: {
      runtime: {
        id: "test-extension",
        sendMessage: async (message) => (
          message?.type === "GET_SETTINGS" ? { ok: true, settings } : { ok: false }
        ),
        onMessage: { addListener: (fn) => messageListeners.push(fn) }
      }
    },
    setTimeout,
    clearTimeout,
    Promise,
    URL,
    URLSearchParams
  };
  context.globalThis = context;
  context.window = context;
  vm.createContext(context);
  vm.runInContext(activation, context);
  return {
    api: context.globalThis.SXEActivation,
    body,
    session,
    reloads,
    fire: (message) => {
      let answer = null;
      for (const listener of messageListeners) listener(message, {}, (value) => { answer = value; });
      return answer;
    }
  };
}

const settled = (promise) => Promise.race([
  promise.then(() => "resolvida"),
  new Promise((resolve) => setTimeout(() => resolve("pendente"), 30))
]);

testAsync("sem play, ready() fica pendente e o botão aparece", async () => {
  const run = runActivation();
  assert.equal(await settled(run.api.ready()), "pendente", "a extensão rodaria sozinha ao abrir a página");
  const fab = run.body.children[0];
  assert.ok(fab, "botão de play não foi montado");
  assert.equal(fab.dataset.state, "idle");
  assert.equal(run.api.isStarted(), false);
});

testAsync("clicar no botão libera o initialize()", async () => {
  const run = runActivation();
  const pronto = run.api.ready();
  await new Promise((resolve) => setTimeout(resolve, 10));
  run.body.children[0].children[0].click();
  assert.equal(await settled(pronto), "resolvida", "o play não destravou o initialize()");
  assert.equal(run.api.isStarted(), true);
  assert.equal(run.session.sxe_activation_started_v1, "1", "o play não foi lembrado na aba");
  assert.equal(run.body.children[0].dataset.state, "running");
});

testAsync("escopo \"tab\": segunda página da mesma aba não pede play de novo", async () => {
  const session = { sxe_activation_started_v1: "1" };
  const run = runActivation({ session });
  assert.equal(await settled(run.api.ready()), "resolvida", "o play da aba não foi reaproveitado");
  assert.equal(run.body.children[0].dataset.state, "running");
});

testAsync("escopo \"page\": cada página aberta exige um play novo", async () => {
  const session = { sxe_activation_started_v1: "1" };
  const run = runActivation({ settings: { manualStartScope: "page" }, session });
  assert.equal(await settled(run.api.ready()), "pendente", "o escopo por página foi ignorado");
  assert.equal(session.sxe_activation_started_v1, undefined, "a marca da aba anterior não foi limpa");
});

testAsync("manualStart desligado volta ao comportamento automático", async () => {
  const run = runActivation({ settings: { manualStart: false } });
  assert.equal(await settled(run.api.ready()), "resolvida", "o modo automático não foi respeitado");
  assert.equal(run.body.children.length, 0, "não deveria existir botão de play no modo automático");
});

testAsync("aba de consulta da Eneba nunca espera clique", async () => {
  const run = runActivation({ url: "https://www.eneba.com/br/store/all?sxe_lookup=1&drms[]=steam" });
  assert.equal(await settled(run.api.ready()), "resolvida", "a aba de consulta ficaria travada e a busca quebraria");
  assert.equal(run.body.children.length, 0, "a aba técnica não deve mostrar botão");
});

testAsync("popup consegue dar play pela mensagem SXE_ACTIVATION_START", async () => {
  const run = runActivation();
  const pronto = run.api.ready();
  await new Promise((resolve) => setTimeout(resolve, 10));
  const resposta = run.fire({ type: "SXE_ACTIVATION_START" });
  // O objeto vem de outro realm (vm), entao compara campo a campo.
  assert.equal(resposta?.ok, true);
  assert.equal(resposta?.started, true);
  assert.equal(await settled(pronto), "resolvida", "a mensagem do popup não iniciou a comparação");
});

testAsync("clicar de novo para a comparação e recarrega a página", async () => {
  const run = runActivation();
  await new Promise((resolve) => setTimeout(resolve, 10));
  const botao = run.body.children[0].children[0];
  botao.click();
  botao.click();
  assert.equal(run.reloads.count, 1, "parar não recarregou a página");
  assert.equal(run.session.sxe_activation_started_v1, undefined, "a marca da aba não foi limpa ao parar");
});

/* ========================================================================== */

(async () => {
  for (const { name, fn } of asyncTests) {
    try {
      await fn();
      results.push({ name, ok: true });
    } catch (error) {
      results.push({ name, ok: false, error });
    }
  }
  const falhas = results.filter((r) => !r.ok);
  for (const r of results) {
    console.log(`${r.ok ? "✓" : "✗"} ${r.name}`);
    if (!r.ok) console.log(`    → ${r.error.message}`);
  }
  console.log(`\n${results.length - falhas.length}/${results.length} testes passaram.`);
  process.exit(falhas.length ? 1 : 0);
})();
