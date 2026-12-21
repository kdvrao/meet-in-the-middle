// R3-T1: the first-visit home screen and link previews. All trips are made up.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("./harness");

const LS = "mitm.trips";
const t1 = { title: "Made-up trip", tc: "#d5dae2", p: [{ n: "Sam", c: "#007afc", e: "🧔", h: "Seattle" }, { n: "Alex", c: "#34c759", e: "👩", h: "" }], ev: [], l: [] };
const one = JSON.stringify([{ id: 1, title: t1.title, data: t1, updated: 1 }]);
const page = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("the home screen says what the app is and that it is free, with or without trips", () => {
  for (const storage of [{}, { [LS]: one }]) {
    const h = load({ storage }).html();
    assert.ok(h.includes("See both of your trips on one map"));
    assert.ok(h.includes("For couples, friends and family in different cities. Add each other's flights, count the days until you're together, and share it with one link."));
    assert.ok(h.includes("Free. No account. Your trips stay on this device."));
    assert.ok(h.includes("Meet in the Middle"));
    assert.ok(!h.includes("Plan trips between the people you miss"));
  }
});

test("the empty box is short and does not repeat the headline line", () => {
  const h = load({ storage: {} }).html();
  assert.ok(h.includes("No trips yet. </b>") || h.includes("No trips yet.</b> Start one, or look at the example first."));
  assert.ok(!h.includes("Start your first trip") && !h.includes("Trips are saved in this browser"));
});

test("with no trips, backup and restore sit behind a 'Back up or restore' button; with trips or damaged storage they show", () => {
  const empty = load({ storage: {} }).html();
  assert.match(empty, /id="bkt"[^>]*aria-expanded="false"[^>]*aria-controls="bkbox"[^>]*>Back up or restore</);
  assert.match(empty, /id="bkbox" hidden>/);
  for (const storage of [{ [LS]: one }, { [LS]: "{damaged" }]) {
    const h = load({ storage }).html();
    assert.ok(!/id="bkt"/.test(h));
    assert.ok(!/id="bkbox" hidden/.test(h));
    assert.ok(/id="bk"/.test(h) && /id="rs"/.test(h));
  }
  assert.ok(load({ storage: { [LS]: "{damaged" } }).html().includes("Your saved trips could not be read"));
});

test("the 'Back up or restore' button reveals and hides the backup box and keeps aria-expanded true to it", () => {
  const app = load({ storage: {} });
  app.exec(`globalThis.R=[]`);
  app.exec(`$("bkbox").hidden=true`);
  app.exec(`$("bkt").setAttribute=(k,v)=>{R.push(k+"="+v)}`);
  app.run(`$("bkt").onclick()`);
  assert.equal(app.run(`$("bkbox").hidden`), false);
  app.run(`$("bkt").onclick()`);
  assert.equal(app.run(`$("bkbox").hidden`), true);
  assert.deepEqual(app.run("R"), ["aria-expanded=true", "aria-expanded=false"]);
});

test("link preview tags are in the head, og.png is 1200x630 and small, and robots and the CSP are unchanged", () => {
  const head = page.slice(0, page.indexOf("</head>"));
  for (const s of ['property="og:type" content="website"', 'property="og:title" content="Meet in the Middle"', 'property="og:url" content="https://kdvrao.github.io/meet-in-the-middle/"', 'property="og:image" content="https://kdvrao.github.io/meet-in-the-middle/og.png"', 'property="og:image:width" content="1200"', 'property="og:image:height" content="630"', 'property="og:image:alt"', 'name="twitter:card" content="summary_large_image"', 'name="robots" content="noindex"', "default-src 'self'; script-src 'self' 'unsafe-inline'"]) assert.ok(head.includes(s), s);
  const d = /property="og:description" content="([^"]+)"/.exec(head);
  assert.ok(d && d[1].length < 160, "og:description under 160 characters");
  const png = fs.readFileSync(path.join(__dirname, "..", "og.png"));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.ok(png.length < 300 * 1024);
});

// R3-T2: a banner on a shared link, so a phone sees the title, "view only" and what to do without opening the panel.
const shared = (title) => { const app = load(); app.exec(`showShared(clean(${JSON.stringify({ ...t1, title })}),false)`); return app; };

test("a shared trip shows a banner with the escaped title, the words, and both actions; the panel bar has them too", () => {
  const app = shared("<b>Sam & Alex</b>");
  assert.equal(app.run(`$("shb").hidden`), false);
  assert.match(app.body.className, /\bro\b/);
  for (const h of [app.el("shb"), app.el("bar2")]) {
    assert.ok(h.includes("&lt;b&gt;Sam &amp; Alex&lt;/b&gt;"), h);
    assert.ok(h.includes("Shared with you. View only."));
    assert.ok(/Save a copy/.test(h) && h.includes("Plan your own trip"));
    assert.ok(!/role="alert"/.test(h));
  }
  assert.ok(!app.el("shb").includes("<b>Sam"));
});

test("the banner's Save a copy saves once and opens the copy; Plan your own trip goes home, resets the address and saves nothing", () => {
  const a = shared("Made-up trip");
  a.fire("cpy2", "click", {});
  assert.equal(a.writes.length > 0, true);
  assert.equal(a.run(`$("shb").hidden`), true);
  assert.doesNotMatch(a.body.className, /\bro\b/);
  for (const id of ["own2", "own"]) {
    const b = shared("Made-up trip");
    b.fire(id, "click", {});
    assert.equal(b.writes.length, 0);
    assert.equal(b.body.className, "home");
    assert.equal(b.run(`$("shb").hidden`), true);
    assert.ok(b.replaced.includes("/meet-in-the-middle/"));
    assert.ok(b.html().includes("New trip"));
  }
});

test("the banner is gone for a saved trip and after a shared link is replaced by a saved trip", () => {
  const app = load({ storage: { [LS]: one } });
  app.exec(`openTrip(1)`);
  assert.equal(app.run(`$("shb").hidden`), true);
  assert.doesNotMatch(app.body.className, /\bro\b/);
  app.exec(`showShared(sample(),false)`);
  assert.equal(app.run(`$("shb").hidden`), false);
  app.exec(`openTrip(1)`);
  assert.equal(app.run(`$("shb").hidden`), true);
});

test("the banner CSS: phone only, 2-line title that cannot widen the page, 44px buttons, hidden with the panel open, not inert", () => {
  assert.match(page, /<div class="shb panel" id="shb" hidden><\/div>/);
  assert.match(page, /\.shn\{[^}]*-webkit-line-clamp:2[^}]*overflow-wrap:anywhere/);
  assert.match(page, /body\.ro #shb:not\(\[hidden\]\)\{display:/);
  assert.match(page, /body:has\(\.side\.open\) #shb\{display:none/);
  assert.match(page, /#shb button\{[^}]*min-height:44px/);
  assert.match(page, /for\(const id of\["map","stat","chip","mc","showside","fcall","dock","shb","first"\]\)/);
});

// R3-T3: empty trip button, default From, names tip, New trip on one line.
const fl = { w: 2, f: "Seattle", t: "Boston", d: "2030-05-01", dt: "09:00", at: "17:00", al: "", fn: "", fare: "", px: "", bk: "", note: "", u: "", cu: "" };
const opened = (data, ui) => { const st = { "mitm.trips": JSON.stringify([{ id: 1, title: data.title, data, updated: 1 }]) }; if (ui) st["mitm.ui"] = ui; const app = load({ storage: st }); app.exec(`openTrip(1)`); return app; };

test("the empty trip has a big 'Add your first flight' button that shows only with no flights and not view-only", () => {
  const app = opened({ ...t1, l: [] });
  assert.equal(app.run(`$("first").hidden`), false);
  assert.ok(page.includes('id="first"') && page.includes("Add your first flight"));
  app.exec(`S.l.push(${JSON.stringify(fl)});sync(true)`);
  assert.equal(app.run(`$("first").hidden`), true);
  app.exec(`S.l.length=0;sync(true)`);
  assert.equal(app.run(`$("first").hidden`), false);
  const v = load(); v.exec(`showShared(clean(${JSON.stringify({ ...t1, l: [] })}),false)`);
  assert.equal(v.run(`$("first").hidden`), true);
});

test("the first-flight button opens the Add flight sheet like the panel button, is inert with the map, and its CSS is 44px and clear of the pill", () => {
  const app = opened({ ...t1, l: [] });
  app.fire("first", "click", {});
  assert.equal(app.run(`$("sheet").hidden`), false);
  assert.equal(app.run(`ED.k`), -1);
  assert.ok(/for\(const id of\[[^\]]*"first"/.test(page));
  const css = /#first\{[^}]*\}/.exec(page);
  assert.ok(css && /min-height:\s*(4[4-9]|[5-9]\d)px/.test(css[0]), "44px or taller");
  assert.ok(/body:not\(\.trip\)[^{]*#first/.test(page) && /\.ro #first/.test(page));
});

test("a new flight starts From empty, or the home city of the person it is for", () => {
  const none = opened({ ...t1, p: [{ ...t1.p[0], h: "" }, t1.p[1]], l: [] });
  none.exec(`openSheet(-1)`); assert.equal(none.run(`ED.l.f`), "");
  assert.equal(none.run(`ok()`), false);
  assert.ok(none.el("sheet").includes('data-ap="f"'));
  const app = opened({ ...t1, l: [] });
  app.exec(`openSheet(-1)`); assert.equal(app.run(`ED.l.f`), app.run(`homeOf(0)`)); assert.ok(app.run(`ED.l.f`));
  app.exec(`closeSheet();ED={};`);
  const two = opened({ ...t1, p: [{ ...t1.p[0], h: "" }, { ...t1.p[1], h: "Boston" }], l: [] });
  two.exec(`openSheet(-1)`); assert.equal(two.run(`ED.l.f`), "", "both: first person's home only");
  two.exec(`closeSheet();S.l.push(${JSON.stringify(fl)});openSheet(-1)`);
  assert.equal(two.run(`ED.l.f`), "Boston", "a later flight starts from the previous destination");
  assert.ok(!page.includes('"Atlanta"') || !/f:p\?p\.t:"Atlanta"/.test(page));
});

test("the names tip shows with default names and a flight, is dismissed for good on this device, and a bad value breaks nothing", () => {
  const dflt = { ...t1, p: [{ ...t1.p[0], n: "You" }, { ...t1.p[1], n: "Partner" }], l: [fl] };
  const tip = "Tip: tap a name to change it.";
  assert.ok(opened(dflt).el("scroll").includes(tip));
  assert.ok(!opened({ ...dflt, l: [] }).el("scroll").includes(tip), "no flights");
  assert.ok(!opened({ ...dflt, p: [{ ...dflt.p[0], n: "Sam" }, dflt.p[1]] }).el("scroll").includes(tip), "renamed");
  const v = load(); v.exec(`showShared(clean(${JSON.stringify(dflt)}),false)`);
  assert.ok(!v.el("scroll").includes(tip), "view only");
  for (const bad of ["{oops", "null", "5"]) assert.ok(opened(dflt, bad).el("scroll").includes(tip), bad);
  const app = opened(dflt);
  app.exec(`dismissTip()`);
  assert.ok(!app.el("scroll").includes(tip));
  assert.equal(JSON.parse(app.storage.get("mitm.ui")).tip, 1);
  assert.ok(!opened(dflt, app.storage.get("mitm.ui")).el("scroll").includes(tip));
  assert.ok(!app.storage.get("mitm.trips").includes("mitm.ui") && !app.storage.get("mitm.trips").includes('"tip"'));
});

test("'New trip' stays on one line on the home screen", () => {
  assert.ok(/\.act2 button\{[^}]*white-space:\s*nowrap/.test(page));
});
