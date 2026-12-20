// Loads the REAL script out of index.html and runs it in node:vm with a tiny DOM stub.
// Set INDEX_HTML to point at a different copy of the page (used to prove tests fail on old code).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const FILE = process.env.INDEX_HTML || path.join(__dirname, "..", "index.html");
const HTML = fs.readFileSync(FILE, "utf8");
const SCRIPT = /<script>([\s\S]*)<\/script>/.exec(HTML)[1];

const PROPS = new Set(["click", "input", "change", "keydown", "keyup", "pointerdown", "pointerup", "pointermove", "pointercancel", "wheel", "submit", "focus", "blur"]);

function makeEl() {
  const store = {
    dataset: {}, style: { setProperty() {} }, innerHTML: "", textContent: "", value: "", hidden: false,
    className: "", offsetHeight: 0, offsetWidth: 0, offsetLeft: 0, clientWidth: 0, scrollTop: 0, scrollLeft: 0,
    firstChild: null, listeners: {},
    addEventListener(type, fn) { (store.listeners[type] = store.listeners[type] || []).push(fn); },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    getBoundingClientRect: () => ({ width: 1000, height: 700, left: 0, top: 0, right: 1000, bottom: 700 }),
    querySelectorAll: () => [], querySelector: () => makeEl(), closest: () => null,
  };
  return new Proxy(store, {
    get(t, k) { if (k in t) return t[k]; if (typeof k === "symbol") return undefined; return () => undefined; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

// opts.storage: initial localStorage contents, e.g. { "mitm.trips": "[...]" }
// opts.hash: initial location.hash
function load(opts = {}) {
  const els = new Map();
  const getEl = (id) => { if (!els.has(id)) els.set(id, makeEl()); return els.get(id); };
  const rafQ = []; // with opts.manualRaf, animation frames wait here until flushRaf() (a hidden browser tab never runs them)
  const mem = new Map(Object.entries(opts.storage || {}));
  const top = { window: {}, document: {} }; // listeners added to window and document, run by emit()
  const on = (who) => (type, fn) => { (top[who][type] = top[who][type] || []).push(fn); };
  const ctx = {
    document: { getElementById: getEl, addEventListener: on("document"), visibilityState: "visible", querySelector: () => makeEl(), querySelectorAll: () => [], body: { className: "" } },
    localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) },
    location: { hash: opts.hash || "", origin: "https://example.test", pathname: "/meet-in-the-middle/" },
    history: { replaceState() {} },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (fn) => { if (opts.manualRaf) { rafQ.push(fn); return 0; } fn(0); return 0; },
    addEventListener: on("window"), confirm: () => true, navigator: {},
    innerWidth: 1000, innerHeight: 700,
    btoa: (s) => Buffer.from(s, "latin1").toString("base64"),
    atob: (s) => Buffer.from(s, "base64").toString("latin1"),
    setTimeout, clearTimeout, console,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(SCRIPT, ctx);
  return {
    ctx,
    storage: mem,
    flushRaf: () => { while (rafQ.length) rafQ.shift()(0); },
    // run code in the app's own scope (sees its const/let bindings); result is returned as plain JSON data
    run: (code) => { const r = vm.runInContext(`JSON.stringify((()=>{return ${code}})())`, ctx); return r === undefined ? undefined : JSON.parse(r); },
    exec: (code) => vm.runInContext(code, ctx),
    html: () => [...els.values()].map((e) => e.innerHTML).join("\n"),
    // fire(id, type, target): like the browser would. Calls the on<type> property only for types browsers have as properties,
    // then every listener recorded by addEventListener. focusin/focusout have NO property in browsers, so only listeners run.
    fire: (id, type, target) => {
      const el = getEl(id), e = { type, target };
      if (PROPS.has(type) && typeof el["on" + type] === "function") el["on" + type](e);
      for (const fn of el.listeners[type] || []) fn(e);
    },
    // emit("window"|"document", type): run the listeners the page added there, e.g. pagehide
    emit: (who, type) => { for (const fn of top[who][type] || []) fn({ type, target: ctx[who] }); },
    el: (id) => getEl(id).innerHTML, // innerHTML of one element, e.g. "strip"
  };
}

const b64url = (obj) => Buffer.from(typeof obj === "string" ? obj : JSON.stringify(obj), "utf8").toString("base64url");

module.exports = { load, b64url, HTML, FILE };
