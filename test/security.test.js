const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load, b64url, HTML } = require("./harness");

const LS = "mitm.trips";
// Unique tag name: if "<zzz" ever shows up in rendered HTML, attacker markup got through unescaped.
const EVIL = `"><zzz onx="window.__ran=1">'`;
const sample = () => load().run("sample()");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function openShared(trip) {
  const app = load();
  app.exec(`openShared(${JSON.stringify(b64url(trip))})`);
  return app;
}
// Render every view that turns trip data into HTML.
function renderEverything(app) {
  app.exec(`select({t:"l",k:0});openSheet(0);openSheet(-1);SEL={t:"c",c:S.l[0]?S.l[0].f:"Seattle"};showChip();sync(true);drawStrip();drawSide();drawMid();`);
  return app.html();
}
function assertNoInjection(html) {
  assert.ok(!html.includes("<zzz"), "attacker markup reached the page: " + html.slice(html.indexOf("<zzz") - 80, html.indexOf("<zzz") + 80));
  assert.ok(!/<img/i.test(html) && !html.includes("onerror"), "img/onerror injected");
}

test("proven exploit: p[0].c with an img onerror does not reach the page", () => {
  const t = sample();
  t.p[0].c = `red"><img src=x onerror="window.__ran=1">`;
  const app = openShared(t);
  const html = renderEverything(app);
  assert.ok(!html.includes("<img"), "an <img> tag was injected");
  assert.ok(!html.includes("onerror"), "onerror attribute present");
  assert.equal(app.ctx.__ran, undefined);
  assert.equal(app.run("S.p[0].c"), "#007afc");
});

test("attack string in every string field is neutralised in clean() and in rendered HTML", () => {
  const t = sample();
  t.title = EVIL; t.tc = EVIL;
  t.p = t.p.map((p) => ({ n: EVIL, c: EVIL, e: EVIL }));
  t.ev = [{ n: EVIL, d: "2027-02-06", e: "2027-02-13", m: EVIL }];
  t.l = t.l.map((l) => ({ ...l, al: EVIL, fn: EVIL, fare: EVIL, bk: EVIL, note: EVIL, u: EVIL, dt: EVIL, at: EVIL, a: EVIL }));
  const app = openShared(t);
  const s = app.run("S");
  assert.equal(s.p[0].c, "#007afc");
  assert.equal(s.tc, "#d5dae2");
  assert.equal(s.l.length, 4);
  for (const l of s.l) { assert.equal(l.u, EVIL); assert.equal(l.dt, ""); assert.equal(l.at, ""); }
  assertNoInjection(renderEverything(app));
  assert.equal(app.ctx.__ran, undefined);
});

test("rendering escapes even if bad data bypasses clean() (defence in depth)", () => {
  const app = load();
  app.exec(`S=sample();S.title=${JSON.stringify(EVIL)};S.tc=${JSON.stringify(EVIL)};
    S.p.forEach(p=>{p.n=${JSON.stringify(EVIL)};p.c=${JSON.stringify(EVIL)};p.e=${JSON.stringify(EVIL)}});
    S.ev=[{n:${JSON.stringify(EVIL)},d:${JSON.stringify(EVIL)},e:${JSON.stringify(EVIL)},m:${JSON.stringify(EVIL)}}];
    S.l.forEach(l=>{l.al=l.fn=l.fare=l.bk=l.note=${JSON.stringify(EVIL)};l.u="https://x.test/"+${JSON.stringify(EVIL)}});
    RO=true;`);
  assertNoInjection(renderEverything(app));
});

test("esc escapes & < > \" and '", () => {
  assert.equal(load().run(`esc(${JSON.stringify(`&<>"'`)})`), "&amp;&lt;&gt;&quot;&#39;");
});

test("booking link: text is kept, but only a strict http or https link is rendered as an href", () => {
  const rendered = (u) => { const t = sample(); t.l[0].u = u; const app = openShared(t); assert.equal(app.run("S.l[0].u"), u, `stored ${u}`); assertNoInjection(renderEverything(app)); app.exec(`select({t:"l",k:0});drawSide();`); return app.html(); };
  const bad = ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,<script>1</script>", "vbscript:x", "//evil.test", " javascript:alert(1)", "https://a.test/\"onclick=\"x", "https://a.test/ x", "www.example.test/booking", "ftp://example.test/x", "https://"];
  for (const u of bad) {
    const html = rendered(u);
    assert.ok(!/href\s*=/i.test(html), `href rendered for ${u}`);
    assertNoInjection(html);
  }
  for (const u of ["https://example.test/book?id=1", "http://example.test/x", "https://example.test/it's", "HTTPS://example.test/UP"]) {
    const html = rendered(u);
    assert.ok(html.includes(`href="${esc(u)}"`), `no link for ${u}`);
    assertNoInjection(html);
  }
  assert.equal(load().run(`clean({l:[{w:1,f:"Seattle",t:"Chicago",d:"2027-02-05",u:"www.example.test/it's"}]}).l[0].u`), "www.example.test/it's");
});

test("city names must be own properties of C; __proto__ and friends drop the flight only", () => {
  for (const bad of ["__proto__", "constructor", "toString", "hasOwnProperty", "Atlantis", ""]) {
    const t = sample();
    t.l.push({ ...t.l[0], f: bad }, { ...t.l[0], t: bad });
    const app = openShared(t);
    assert.equal(app.run("S.l.length"), 4, `city ${bad}`);
    assert.ok(app.run("S.l.every(l=>Object.prototype.hasOwnProperty.call(C,l.f)&&Object.prototype.hasOwnProperty.call(C,l.t))"));
  }
});

test("input that is not an object is rejected", () => {
  const app = load();
  for (const bad of ["null", "5", '"str"', "[]", "true", "undefined"]) {
    assert.throws(() => app.exec(`clean(${bad})`), /Not a trip/, bad);
  }
  for (const bad of ["null", "5", '"hello"', "[1,2]"]) {
    const a = load();
    assert.throws(() => a.exec(`openShared(${JSON.stringify(b64url(bad))})`), bad);
  }
});

test("field rules: dates, times, price, who, caps, unknown keys", () => {
  const t = sample();
  const good = t.l[0];
  t.__proto__x = 1; t.evil = "<zzz>";
  t.l = [
    { ...good, d: "2027-02-30" },             // not a real date: dropped
    { ...good, d: "27-2-5" },                 // wrong format: dropped
    { ...good, w: 3 },                        // bad w: dropped
    { ...good, w: "1" },                      // bad w: dropped
    { ...good, dt: "25:00", at: "9:5", px: -5, evil: "x" }, // bad times blank, refund price kept
    { ...good, px: "abc" },
    { ...good, px: 12.5, w: 0 },
    null, 5, "x",
  ];
  t.ev = [{ n: "ok", d: "2027-02-30", e: "2027-02-31", m: "x" }, { n: "ok", d: "2027-03-01", e: "bad", m: "" }, 7];
  const s = openShared(t).run("S");
  assert.equal(s.evil, undefined);
  assert.equal(s.l.length, 3);
  assert.equal(s.l[0].dt, ""); assert.equal(s.l[0].at, ""); assert.equal(s.l[0].px, -5);
  assert.equal(s.l[0].evil, undefined);
  assert.equal(s.l[1].px, 0);
  assert.deepEqual([s.l[2].px, s.l[2].w], [12.5, 0]);
  // an event with an invalid date is kept with a blank date; a non-object entry is dropped
  assert.deepEqual(s.ev, [{ n: "ok", d: "", e: "", m: "x" }, { n: "ok", d: "2027-03-01", e: "2027-03-01", m: "📌" }]);
});

test("exactly two people, and size caps", () => {
  for (const p of [undefined, [], [{ n: "a" }], [{}, {}, {}], "x", { 0: 1 }]) {
    const t = sample(); t.p = p;
    assert.equal(openShared(t).run("S.p.length"), 2);
  }
  const t = sample();
  t.l = Array.from({ length: 600 }, () => ({ ...t.l[0] }));
  t.ev = Array.from({ length: 600 }, () => ({ ...t.ev[0] }));
  t.title = "x".repeat(100000);
  const s = load().run(`clean(${JSON.stringify(t)})`);
  assert.equal(s.l.length, 500);
  assert.equal(s.ev.length, 500);
  assert.ok(s.title.length <= 1000);
});

test("a normal trip (sample) survives encode, decode and clean unchanged", () => {
  const app = load();
  // norm() adds the default together-colour to a bare sample(); nothing else may change
  // T2: clean() now also gives every person an empty home city (h:""); everything else is the same
  const s = app.run("sample()"), expected = { ...s, tc: "#d5dae2", p: s.p.map((p) => ({ ...p, h: "" })) };
  assert.deepEqual(app.run("clean(dec(enc()))"), expected);
  assert.deepEqual(app.run("clean(sample())"), expected);
  assert.deepEqual(app.run("clean(dec(enc()))"), { ...app.run("S"), p: expected.p });
});

test("an old trip with missing optional fields still opens", () => {
  const old = { title: "Old trip", l: [{ w: 1, f: "Seattle", t: "Chicago", d: "2027-02-05", a: "2027-02-05" }] };
  const app = openShared(old);
  const s = app.run("S");
  assert.equal(s.l.length, 1);
  assert.equal(s.l[0].f, "Seattle");
  assert.equal(s.p.length, 2);
  assert.deepEqual(s.ev, []);
  assert.equal(s.tc, "#d5dae2");
  renderEverything(app);
  // trip with no flights or events at all
  openShared({ title: "Empty" });
  // T7 review: openShared now reads through openHash, so a link holding only {} (no trip in it) is refused like any wrong-shape link
  // (it used to open an empty default trip). A real old link always has at least a title, people, events or flights.
  assert.throws(() => openShared({}));
});

test("saved trips are cleaned when opened, and opening never rewrites storage", () => {
  const evilData = sample();
  evilData.p[1].c = EVIL; evilData.tc = EVIL; evilData.l[0].u = "javascript:alert(1)"; evilData.l[0].al = EVIL;
  const stored = JSON.stringify([
    { id: 1, title: EVIL, data: evilData, updated: 5 },
    { id: `2"><zzz>`, title: "x", data: null, updated: `9"><zzz>` },
    null, 7,
  ]);
  const app = load({ storage: { [LS]: stored } });
  assertNoInjection(app.html()); // home screen
  app.exec("openTrip(1)");
  assert.equal(app.run("S.tc"), "#d5dae2");
  assert.equal(app.run("S.l[0].u"), "javascript:alert(1)"); // kept as text, never rendered as a link
  const shown = renderEverything(app);
  assertNoInjection(shown);
  assert.ok(!/href\s*=/i.test(shown), "javascript: text became an href");
  assert.equal(app.storage.get(LS), stored, "opening a trip must not rewrite localStorage");
  // junk storage must not crash the home screen
  for (const raw of ["{}", "null", "garbage", '"s"']) load({ storage: { [LS]: raw } });
  // a stored trip with no data at all still opens
  const app2 = load({ storage: { [LS]: JSON.stringify([{ id: 3, title: "Blank", updated: 1 }]) } });
  app2.exec("openTrip(3)");
  assert.equal(app2.run("S.p.length"), 2);
});

test("Save a copy stores a cleaned trip", () => {
  const t = sample();
  t.l[0].u = "javascript:alert(1)"; t.p[0].c = EVIL; t.title = "Shared";
  const app = openShared(t);
  app.exec(`$("cpy").onclick()`);
  const saved = JSON.parse(app.storage.get(LS));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].data.l[0].u, "javascript:alert(1)");
  assert.equal(saved[0].data.p[0].c, "#007afc");
  assert.equal(saved[0].title, "Shared");
});

test("a #t= link in the address opens through clean()", () => {
  const t = sample(); t.p[0].c = EVIL;
  const app = load({ hash: "#t=" + b64url(t) });
  assert.equal(app.run("S.p[0].c"), "#007afc");
  assertNoInjection(renderEverything(app));
});

test("Content-Security-Policy meta matches _headers (minus frame-ancestors)", () => {
  const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(HTML);
  assert.ok(meta, "CSP meta tag missing");
  const headers = fs.readFileSync(path.join(__dirname, "..", "_headers"), "utf8");
  const policy = /Content-Security-Policy:\s*(.*)/.exec(headers)[1].trim();
  const expected = policy.split(";").map((s) => s.trim()).filter((s) => s && !s.startsWith("frame-ancestors")).join("; ");
  assert.equal(meta[1], expected);
  assert.ok(!meta[1].includes("frame-ancestors"));
});
