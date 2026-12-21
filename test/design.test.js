// Design C ("Two lights"): self-hosted font, strict font CSP, reduced motion, people colours. All trips here are made up.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load, b64url, HTML } = require("./harness");

const ROOT = path.join(__dirname, "..");
const headers = fs.readFileSync(path.join(ROOT, "_headers"), "utf8");
const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const css = () => HTML.slice(HTML.indexOf("<style>"), HTML.indexOf("</style>"));

test("no Google Fonts anywhere in the page", () => {
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(HTML));
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(headers));
});

test("the font-src of the CSP is exactly 'self' data: in the page and in _headers", () => {
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(HTML);
  assert.ok(meta, "the page has a CSP meta tag");
  for (const policy of [meta[1], headers]) {
    const m = /font-src ([^;]*)/.exec(policy);
    assert.ok(m, "a font-src directive exists");
    assert.equal(m[1].trim(), "'self' data:");
  }
});

test("prefers-reduced-motion turns off every new animation", () => {
  const at = css().lastIndexOf("@media(prefers-reduced-motion:reduce){.meet i");
  assert.ok(at >= 0, "a reduced-motion rule for the new animations exists");
  const rule = css().slice(at).split("\n")[0];
  for (const sel of [".meet i", ".cd", ".fresh .cd", ".cd.again", ".fresh .st .dot", '.fresh #mid circle[r="5"]']) {
    assert.ok(rule.includes(sel), "reduced motion covers " + sel);
  }
  assert.ok(rule.includes("{animation:none}"));
  assert.ok(css().includes(".fresh .cd,.cd.again{animation:rise"), "the countdown eases in only on open and on a day change, not on every redraw");
});

test("a new trip gets coral and sky for the two people", () => {
  const app = load();
  const t = app.run("clean({})");
  assert.deepEqual(t.p.map((p) => p.c), ["#ff7a66", "#4db4f5"]);
  assert.deepEqual(app.run("sample().p").map((p) => p.c), ["#ff7a66", "#4db4f5"]);
});

test("old saved trips and old links keep the colours they stored", () => {
  const trip = {
    title: "Made-up old trip", tc: "#d5dae2",
    p: [{ n: "Sam", c: "#007afc", e: "🧔" }, { n: "Alex", c: "#34c759", e: "👩" }],
    ev: [], l: [{ w: 0, f: "Seattle", t: "Chicago", d: "2027-02-05", a: "2027-02-05", dt: "09:00", at: "15:00", al: "Sample Air", fn: "SA100" }],
  };
  const app = load();
  assert.deepEqual(app.run(`clean(${lit(trip)})`).p.map((p) => p.c), ["#007afc", "#34c759"]);
  const r = app.run(`openHash("#t=${b64url(trip)}")`);
  assert.equal(r.ok, true);
  assert.deepEqual(r.trip.p.map((p) => p.c), ["#007afc", "#34c759"]);
  assert.equal(r.trip.tc, "#d5dae2");
  // a saved trip, opened from the home list
  const saved = load({ storage: { "mitm.trips": JSON.stringify([{ id: 1, title: trip.title, data: trip, updated: 1 }]) } });
  assert.deepEqual(saved.run("readStored(localStorage.getItem('mitm.trips')).items[0].data.p.map(p=>p.c)"), ["#007afc", "#34c759"]);
  saved.run("(()=>{S=clean(readStored(localStorage.getItem('mitm.trips')).items[0].data);return 1})()");
  assert.deepEqual(saved.run("S.p.map(p=>p.c)"), ["#007afc", "#34c759"]);
});
