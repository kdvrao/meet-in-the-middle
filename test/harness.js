// Loads the REAL scripts of index.html and runs them in node:vm with a tiny DOM stub.
// Like a browser, it runs every <script src> in page order, then the inline script, all in ONE context
// (top-level const and let are shared between them, they are not window properties). The ?v= query is ignored.
// A script file that is missing makes load() throw, so a broken path can never pass silently.
// Set INDEX_HTML to point at a different copy of the page (used to prove tests fail on old code,
// and to run on an old single-file page that has no <script src> at all).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const FILE = process.env.INDEX_HTML || path.join(__dirname, "..", "index.html");
const HTML = fs.readFileSync(FILE, "utf8");
// Every script of the page, in order: { src } for a file, { code } for the inline script.
const SCRIPTS = [...HTML.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].map((m) => {
  const src = /\ssrc="([^"]*)"/.exec(m[1]);
  return src ? { src: src[1].split(/[?#]/)[0] } : { code: m[2] };
});
if (!SCRIPTS.some((s) => s.code)) throw new Error("harness: no inline script found in " + FILE);
for (const s of SCRIPTS) {
  if (s.src) {
    s.file = path.resolve(path.dirname(FILE), s.src);
    if (!fs.existsSync(s.file)) throw new Error("harness: script file is missing: " + s.src);
    s.code = fs.readFileSync(s.file, "utf8");
  }
}
const SCRIPT = SCRIPTS.filter((s) => s.code && !s.src).map((s) => s.code).join("\n"); // the inline script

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
// opts.now: a fixed clock in ms (Date.now() and new Date() both return it), so nothing depends on today's date
// opts.omit: script files to leave out, e.g. ["js/core.js"], to act like a file that failed to load in a browser
function load(opts = {}) {
  const els = new Map();
  const getEl = (id) => { if (!els.has(id)) els.set(id, makeEl()); return els.get(id); };
  const rafQ = []; // with opts.manualRaf, animation frames wait here until flushRaf() (a hidden browser tab never runs them)
  const mem = new Map(Object.entries(opts.storage || {}));
  const replaced = []; // every address history.replaceState was given
  const writes = []; // every localStorage.setItem key, so a test can prove nothing was written
  const top = { window: {}, document: {} }; // listeners added to window and document, run by emit()
  const on = (who) => (type, fn) => { (top[who][type] = top[who][type] || []).push(fn); };
  const body = { className: "", textContent: "", innerHTML: "" };
  const ctx = {
    document: { getElementById: getEl, addEventListener: on("document"), visibilityState: "visible", querySelector: () => makeEl(), querySelectorAll: () => [], body },
    localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { writes.push(k); mem.set(k, String(v)); }, get length() { return mem.size; }, key: (i) => [...mem.keys()][i] ?? null },
    location: { hash: opts.hash || "", origin: "https://example.test", pathname: "/meet-in-the-middle/" },
    history: { replaceState: (a, b, url) => { replaced.push(url); if (typeof url === "string" && !url.includes("#")) ctx.location.hash = ""; } }, // like a browser: a new address with no # clears the hash
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (fn) => { if (opts.manualRaf) { rafQ.push(fn); return 0; } fn(0); return 0; },
    addEventListener: on("window"), confirm: () => true, navigator: {},
    innerWidth: 1000, innerHeight: 700,
    btoa: (s) => Buffer.from(s, "latin1").toString("base64"),
    atob: (s) => Buffer.from(s, "base64").toString("latin1"),
    // a long timer (the page's one wait for midnight) must not keep node alive after the tests finish
    setTimeout: (fn, ms, ...a) => { const h = setTimeout(fn, ms, ...a); if (ms >= 60000 && h.unref) h.unref(); return h; }, clearTimeout, console,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  if (opts.now !== undefined) {
    vm.runInContext(`(()=>{const D0=Date,NOW=${Number(opts.now)};globalThis.Date=class extends D0{constructor(...a){if(a.length)super(...a);else super(NOW)}static now(){return NOW}}})()`, ctx);
  }
  const omit = new Set((opts.omit || []).map((s) => path.resolve(path.dirname(FILE), s)));
  const errors = []; // like a browser console: with opts.omit an uncaught error in a script is recorded, not thrown
  for (const s of SCRIPTS) {
    if (s.file && omit.has(s.file)) continue;
    try { vm.runInContext(s.code, ctx, { filename: s.file || FILE }); } catch (e) { if (!omit.size) throw e; errors.push(String(e.message)); }
  }
  return {
    ctx,
    errors,
    storage: mem,
    writes,
    replaced,
    body,
    flushRaf: () => { while (rafQ.length) rafQ.shift()(0); },
    // run code in the app's own scope (sees its const/let bindings); result is returned as plain JSON data
    run: (code) => { const r = vm.runInContext(`JSON.stringify((()=>{return ${code}})())`, ctx); return r === undefined ? undefined : JSON.parse(r); },
    exec: (code) => vm.runInContext(code, ctx),
    html: () => [...els.values()].map((e) => e.innerHTML).join("\n"),
    // fire(id, type, target): like the browser would. Calls the on<type> property only for types browsers have as properties,
    // then every listener recorded by addEventListener. focusin/focusout have NO property in browsers, so only listeners run.
    fire: (id, type, target, extra) => {
      const el = getEl(id), e = { type, target, ...extra };
      if (PROPS.has(type) && typeof el["on" + type] === "function") el["on" + type](e);
      for (const fn of el.listeners[type] || []) fn(e);
    },
    // emit("window"|"document", type): run the listeners the page added there, e.g. pagehide
    // extra (optional) is merged into the event, e.g. { key: "Escape" } for a keydown
    emit: (who, type, extra) => { for (const fn of top[who][type] || []) fn({ type, target: ctx[who], ...extra }); },
    el: (id) => getEl(id).innerHTML, // innerHTML of one element, e.g. "strip"
  };
}

const b64url = (obj) => Buffer.from(typeof obj === "string" ? obj : JSON.stringify(obj), "utf8").toString("base64url");

module.exports = { load, b64url, HTML, FILE, SCRIPT, SCRIPTS };
