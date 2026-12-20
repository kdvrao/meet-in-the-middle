// Review round 2: strip clicks keep the clicked day, pasted values are never changed into other valid ones,
// date limits, no-flight trips with events, and bounded side-panel size.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, b64url } = require("./harness");

const sample = () => load().run("sample()");
const open = (trip) => { const app = load(); app.exec(`openShared(${JSON.stringify(b64url(trip))})`); return app; };
const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const ev = (d, e = d) => ({ n: "x", d, e, m: "🎉" });
const clickStrip = (app, sel, n) => app.exec(`$("strip").onclick({target:{closest:(s)=>s===${JSON.stringify(sel)}?{dataset:{n:${JSON.stringify(String(n))}}}:null}})`);
const addEvent = (app) => app.exec(`RO=false;CUR=null;$("scroll").onclick({target:{id:"addev",closest:()=>null,dataset:{}}})`);

// ---- F1 ---------------------------------------------------------------------------------------
function clickCases(name, make) {
  test(`strip clicks keep the clicked day: ${name}`, () => {
    const app = open(make());
    const html = app.el("strip");
    const days = [...html.matchAll(/class="dc[^"]*" data-n="(-?\d+)"/g)].map((m) => +m[1]);
    const bars = [...html.matchAll(/class="evb" data-n="(-?\d+)"/g)].map((m) => +m[1]);
    assert.ok(days.length > 0 && bars.length > 0);
    for (const n of [days[0], days[days.length - 1], ...bars]) {
      clickStrip(app, ".dc", n);
      assert.equal(Math.floor(app.run("T")), n, `day ${iso(n)}`);
      addEvent(app);
      assert.equal(app.run("S.ev[S.ev.length-1].d"), iso(n), `new event after clicking ${iso(n)}`);
    }
    for (const n of bars) {
      clickStrip(app, ".evb", n);
      assert.equal(Math.floor(app.run("T")), n, `bar ${iso(n)}`);
    }
  });
}
clickCases("events before and after the flights", () => { const t = sample(); t.ev = [ev("2027-01-10"), ev("2027-03-06")]; return t; });
clickCases("no flights", () => { const t = sample(); t.l = []; t.ev = [ev("2027-03-06")]; return t; });

test("a click on a day inside the flights is unchanged", () => {
  const app = open(sample());
  const [a] = app.run("range()");
  clickStrip(app, ".dc", a + 3);
  assert.equal(Math.floor(app.run("T")), a + 3);
});

// ---- F2 ---------------------------------------------------------------------------------------
test("parseTxt never turns an impossible value into a different valid one", () => {
  const app = load();
  const go = (txt) => app.run(`parseTxt(${JSON.stringify(txt)},0)`);
  const line = (d, t1, t2) => `DL 1234 ${d} SEA ${t1} ORD ${t2}`;
  for (const d of ["Feb 30, 2027", "Jan 45 2027", "Dec 99 2027"]) assert.equal(go(line(d, "10:00 AM", "4:00 PM")).length, 0, d);
  assert.equal(go(line("2027-02-05", "25:10 PM", "4:00 PM")).length, 0);
  assert.equal(go(line("2027-02-05", "99:10 AM", "4:00 PM")).length, 0);
  assert.equal(go(line("2027-02-05", "10:00 AM", "0:30 AM"))[0].at, "00:30"); // hour 0 with AM is midnight (G4)
  const t = go(line("2027-02-05", "12:05 AM", "12:05 PM"));
  assert.deepEqual([t[0].dt, t[0].at], ["00:05", "12:05"]);
  assert.equal(go(line("Feb 29, 2028", "10:00 AM", "4:00 PM"))[0].d, "2028-02-29");
  const r = go(line("2027-02-05", "13:00 PM", "11:59 PM"));
  assert.deepEqual([r[0].dt, r[0].at], ["13:00", "23:59"]);
});

// ---- N1 ---------------------------------------------------------------------------------------
test("date fields have limits and the flight form refuses out-of-range dates", () => {
  const app = open(sample());
  app.exec(`openSheet(-1)`);
  assert.match(app.html(), /type="date"[^>]*min="1900-01-01"[^>]*max="2200-12-31"/);
  assert.match(app.el("scroll"), /type="date" data-e="0" data-f="d" min="1900-01-01" max="2200-12-31"/);
  const ok = (d) => app.run(`(ED.l.f="Seattle",ED.l.t="Chicago",ED.l.dt="09:00",ED.l.at="10:00",ED.l.d=${JSON.stringify(d)},!!ok())`);
  assert.equal(ok("2027-02-05"), true);
  for (const d of ["1899-12-31", "2201-01-01", "275760-09-13", "0001-01-01", "2027-02-30"]) assert.equal(ok(d), false, d);
  app.exec(`ED.l.d="2300-01-01";renderSheet()`);
  assert.match(app.el("sheet"), /id="derr"[^>]*hidden>[^<]*1900 and 2200/);
  assert.match(app.el("sheet"), /data-a="save" disabled/);
  app.exec(`ED.l.d="2027-02-05";renderSheet()`);
});

test("typing an event year by keyboard: no toast, no panel rebuild, final value stored; focusout restores or clears", () => {
  const app = open(sample());
  app.exec(`$("toast").textContent="";$("scroll").innerHTML="MARK"`);
  const field = (value) => ({ dataset: { e: "0", f: "d" }, value });
  for (const v of ["0002-02-06", "0020-02-06", "0202-02-06", "2026-02-06"]) { const t = field(v); app.fire("scroll", "input", t); app.fire("scroll", "change", t); }
  assert.equal(app.run("S.ev[0].d"), "2026-02-06");
  assert.equal(app.run(`$("toast").textContent`), "");
  assert.equal(app.el("scroll"), "MARK", "side panel was rebuilt");
  assert.match(app.el("strip"), /class="dc/);
  // focus leaves with an out-of-range value: message shown, old date put back in the field, panel untouched
  const bad = field("0020-02-06");
  app.fire("scroll", "input", bad); app.fire("scroll", "change", bad); app.fire("scroll", "focusout", bad);
  assert.equal(app.run("S.ev[0].d"), "2026-02-06");
  assert.equal(bad.value, "2026-02-06");
  assert.match(app.run(`$("toast").textContent`), /1900 and 2200/);
  assert.equal(app.el("scroll"), "MARK", "focusout rebuilt the panel");
  const blank = field("");
  app.fire("scroll", "input", blank); app.fire("scroll", "change", blank); app.fire("scroll", "focusout", blank);
  assert.equal(app.run("S.ev[0].d"), "");
});

test("flight sheet: message only after the date field loses focus, inline, Save stays disabled", () => {
  const app = open(sample());
  app.exec(`openSheet(-1);ED.l.f="Seattle";ED.l.t="Chicago";ED.l.dt="09:00";ED.l.at="10:00";$("toast").textContent="";$("derr").hidden=true`);
  const type = (v) => { const t = { dataset: { f: "d" }, value: v }; app.fire("sheet", "input", t); return t; };
  let t = type("0002-02-06");
  assert.equal(app.run(`$("toast").textContent`), "");
  assert.equal(app.run(`$("derr").hidden`), true);
  assert.equal(app.run("!!ok()"), false);
  app.fire("sheet", "focusout", t);
  assert.equal(app.run(`$("derr").hidden`), false);
  assert.equal(app.run(`$("toast").textContent`), "");
  type("2026-02-06");
  assert.equal(app.run(`$("derr").hidden`), true);
  assert.equal(app.run("!!ok()"), true);
  assert.match(app.html(), /id="derr"[^>]*hidden/);
});

test("the page never assigns .onfocusout or .onfocusin (browsers have no such properties)", () => {
  const { HTML } = require("./harness");
  assert.doesNotMatch(HTML, /\.onfocus(out|in)\s*=/);
});
test("long unbroken text wraps inside the side panel", () => {
  const { HTML } = require("./harness");
  assert.match(HTML, /\.scroll\{[^}]*overflow-wrap:anywhere/);
});
// ---- N2 ---------------------------------------------------------------------------------------
test("no flights and one event in 2030 draws the event and shows no notice", () => {
  const t = sample(); t.l = []; t.ev = [ev("2030-05-05", "2030-05-07")];
  const html = open(t).el("strip");
  assert.doesNotMatch(html, /Showing about/);
  assert.match(html, /class="evb"/);
  assert.ok(html.includes(`data-n="${Date.UTC(2030, 4, 5) / 864e5}"`));
});

test("the notice shows only when days are really left out", () => {
  const t = sample(); t.l = []; t.ev = [ev("2027-01-01"), ev("2030-01-01")];
  assert.match(open(t).el("strip"), /Showing about 2 years/);
});

// ---- N3 ---------------------------------------------------------------------------------------
test("long names are shortened in repeated messages and stay whole in storage", () => {
  const t = sample();
  const base = t.l[0];
  const day0 = Date.UTC(2027, 0, 1) / 864e5;
  t.p[0].n = "A".repeat(1000); t.p[1].n = "B".repeat(1000);
  t.l = Array.from({ length: 500 }, (_, i) => { const d = iso(day0 + i), out = i % 2 === 0; return { ...base, w: i % 2, f: out ? "Seattle" : "Chicago", t: out ? "Chicago" : "Seattle", d, a: d, dt: "09:00", at: "15:00", fn: "SA" + i }; });
  t.ev = [];
  const app = open(t);
  const len = app.html().length;
  assert.ok(len < 1500000, `side panel HTML is ${len} characters`);
  assert.equal(app.run("S.p[0].n.length"), 1000);
  assert.match(app.el("scroll"), /A{40}…/);
});
