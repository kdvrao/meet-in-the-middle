// Speed limits for hostile share links, lossless save/open, cache staleness, caps and parseTxt.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, b64url } = require("./harness");

const LS = "mitm.trips";
const sample = () => load().run("sample()");
const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const DAY0 = Date.UTC(2027, 0, 1) / 864e5;
const flightOn = (i, w = i % 3) => {
  const d = iso(DAY0 + i), out = i % 2 === 0;
  return { w, f: out ? "Seattle" : "Chicago", t: out ? "Chicago" : "Seattle", d, a: d, dt: "09:00", at: "15:00", al: "Sample Air", fn: "SA" + (100 + i), fare: "", px: 10, bk: "", note: "", u: "" };
};
const consecutive = (n) => ({ ...sample(), l: Array.from({ length: n }, (_, i) => flightOn(i)), ev: [] });

function timedOpen(trip) {
  const app = load();
  const t0 = Date.now();
  app.exec(`openShared(${JSON.stringify(b64url(trip))})`);
  return { app, ms: Date.now() - t0 };
}
const STRIP_LIMIT = 600000; // characters of strip HTML

const hostile = {
  "sample trip with an event ending 2200-12-31": () => { const t = sample(); t.ev[0].e = "2200-12-31"; return t; },
  "flights in 1900 and 2200": () => { const t = sample(); t.l = [{ ...t.l[0], d: "1900-01-05", a: "1900-01-05" }, { ...t.l[1], f: "Chicago", t: "Seattle", d: "2200-12-30", a: "2200-12-30" }]; return t; },
  "100 flights on 100 consecutive days": () => consecutive(100),
  "500 flights on 500 consecutive days": () => consecutive(500),
  "500 flights spread over 300 years": () => ({ ...sample(), l: Array.from({ length: 500 }, (_, i) => flightOn(i * 120)) }),
  "500 flights on one day": () => ({ ...sample(), l: Array.from({ length: 500 }, (_, i) => ({ ...flightOn(0), fn: "SA" + i })) }),
  "500 events spread over 300 years": () => { const t = sample(); t.ev = Array.from({ length: 500 }, (_, i) => ({ n: "e", d: iso(DAY0 + i * 120 - 40000), e: iso(DAY0 + i * 120 - 39990), m: "🎉" })); return t; },
};
for (const [name, make] of Object.entries(hostile)) {
  test(`hostile link opens fast and draws a bounded strip: ${name}`, () => {
    const trip = make();
    const { app, ms } = timedOpen(trip);
    console.log(`  ${name}: ${ms} ms`);
    assert.ok(ms < 1000, `openShared took ${ms} ms`);
    const strip = app.el("strip");
    assert.ok(strip.length < STRIP_LIMIT, `strip HTML is ${strip.length} characters`);
    assert.ok((strip.match(/class="dc/g) || []).length <= 760, "too many day buttons");
    // nothing stored is dropped: S keeps every clean() accepted flight and event
    const kept = app.run("[S.l.length,S.ev.length]");
    assert.deepEqual(kept, [trip.l.length, trip.ev.length]);
    // scrubber, selection and the strip stay inside the drawn range
    const [lo, hi] = app.run("[+$('scrub').min,+$('scrub').max]");
    assert.ok(hi - lo <= 760, `scrubber spans ${hi - lo} days`);
    const T = app.run("T");
    assert.ok(T >= lo && T <= hi, "T outside the scrubber");
    const t1 = Date.now();
    app.exec(`$("scrub").oninput({target:{value:"${hi}"}});$("scrub").oninput({target:{value:"${lo}"}});select({t:"l",k:0});select(null);drawSide();`);
    assert.ok(Date.now() - t1 < 1000, "scrub, select and redraw too slow");
    const T2 = app.run("T");
    assert.ok(T2 >= lo && T2 <= hi, "T outside the scrubber after selecting");
  });
}

test("a trimmed strip says so in one short line; a normal trip does not", () => {
  const long = hostile["flights in 1900 and 2200"]();
  const a = timedOpen(long).app;
  assert.match(a.el("strip"), /Showing about 2 years/);
  assert.equal(a.run("S.l[0].d"), "1900-01-05"); // data is intact
  assert.equal(a.run("S.l[1].d"), "2200-12-30");
  assert.doesNotMatch(timedOpen(sample()).app.el("strip"), /Showing about/);
  assert.doesNotMatch(timedOpen(consecutive(500)).app.el("strip"), /Showing about/);
});

test("a normal trip draws exactly as before: one button per day, event bar not clamped", () => {
  const app = timedOpen(sample()).app;
  const strip = app.el("strip");
  assert.equal((strip.match(/class="dc/g) || []).length, 18); // measured on the code before this change; the markup is byte-identical
  assert.ok(/class="evb"[^>]*width:\d+px/.test(strip));
});

test("playing and gaps scale: every drawn day has finite state with 500 flights", () => {
  const { app } = timedOpen(consecutive(500));
  const t0 = Date.now();
  app.exec("playing=true;for(let i=0;i<30;i++){T+=.37;sync(false)}playing=false;");
  // worst case: every tick changes who is flying, so the strip, itinerary and map all redraw (about 50 ms per tick with 500 flights)
  assert.ok(Date.now() - t0 < 4000, "30 playback ticks too slow");
  const t1 = Date.now();
  app.exec("drawMid();drawSide();fitKey='';drawMap(true);");
  assert.ok(Date.now() - t1 < 1000, "full redraw too slow");
});

// ---- finding 2: nothing legitimate is lost -----------------------------------------------------
const LONG = (n, c = "a") => c.repeat(n);
function roundTrip(trip) {
  const app = load();
  app.exec(`openShared(${JSON.stringify(b64url(trip))})`);
  app.exec(`$("cpy").onclick()`); // Save a copy -> storage -> openTrip
  const stored = JSON.parse(app.storage.get(LS));
  assert.equal(stored.length, 1);
  const reopened = app.run("S");
  assert.deepEqual(app.run("clean(S)"), reopened, "clean is not idempotent");
  return { app, reopened, stored: stored[0].data };
}

test("save, open, compare: legitimate values survive unchanged", () => {
  const t = sample();
  t.title = "Trip " + LONG(990);
  const base = t.l[0];
  t.l = [
    { ...base, px: -45.5, note: LONG(5000), u: "www.example.test/booking", bk: LONG(1000), al: LONG(1000), fn: LONG(1000), fare: LONG(1000) },
    { ...base, px: 0, u: "https://example.test/it's?x=1&y=2", note: "It's \"quoted\" & <ok>" },
    { ...base, px: 1e9, u: "https://example.test/" + LONG(3970) },
    { ...base, px: -1e9, u: "javascript:alert(1)" },
    { ...base, px: 12.34, u: "data:text/html,<b>x</b>" },
  ];
  t.p[0].n = LONG(100); t.p[1].n = "O'Brien";
  t.ev = [
    { n: LONG(1000), d: "2027-02-06", e: "2027-02-13", m: "🏔️" },
    { n: "no date", d: "", e: "", m: "📌" },
    { n: "bad date", d: "2027-99-05", e: "nonsense", m: "🎉" },
  ];
  const { reopened } = roundTrip(t);
  assert.equal(reopened.title, t.title);
  assert.equal(reopened.l.length, 5);
  t.l.forEach((l, i) => { for (const k of ["px", "note", "u", "bk", "al", "fn", "fare"]) assert.equal(reopened.l[i][k], l[k], `l[${i}].${k}`); });
  assert.deepEqual(reopened.p.map((p) => p.n), [t.p[0].n, "O'Brien"]);
  assert.deepEqual(reopened.ev, [t.ev[0], t.ev[1], { n: "bad date", d: "", e: "", m: "🎉" }]);
});

test("a link over 4000 characters becomes empty, never cut; other text is capped", () => {
  const t = sample();
  t.l[0].u = "https://example.test/" + LONG(4000);
  t.l[1].note = LONG(5001);
  t.l[2].bk = LONG(1001);
  const { reopened } = roundTrip(t);
  assert.equal(reopened.l[0].u, "");
  assert.equal(reopened.l[1].note.length, 5000);
  assert.equal(reopened.l[2].bk.length, 1000);
});

test("price limits: finite and within size", () => {
  const app = load();
  const px = (v) => app.run(`clean({l:[{w:1,f:"Seattle",t:"Chicago",d:"2027-02-05",px:${v}}]}).l[0].px`);
  assert.equal(px("-20"), -20);
  assert.equal(px('"-7.5"'), -7.5);
  assert.equal(px("-1e12"), 0);
  assert.equal(px("1e12"), 0);
  assert.equal(px('"abc"'), 0);
  assert.equal(px("null"), 0);
});

test("every built-in colour and emoji survives save and open", () => {
  const app = load();
  const [PCOL, EMO, PEMO] = app.run("[PCOL,EMO,PEMO]");
  assert.ok(PCOL.length >= 10 && EMO.length >= 20 && PEMO.length >= 20);
  for (const c of PCOL) {
    const t = sample(); t.p[0].c = c; t.p[1].c = c; t.tc = c;
    const { reopened } = roundTrip(t);
    assert.deepEqual([reopened.p[0].c, reopened.p[1].c, reopened.tc], [c, c, c]);
  }
  for (const e of PEMO) {
    const t = sample(); t.p[0].e = e; t.p[1].e = e;
    assert.deepEqual(roundTrip(t).reopened.p.map((p) => p.e), [e, e], e);
  }
  for (const m of EMO) {
    const t = sample(); t.ev[0].m = m;
    assert.equal(roundTrip(t).reopened.ev[0].m, m, m);
  }
});

test("an event with a blank or invalid date opens and every view copes", () => {
  const t = sample();
  t.ev = [{ n: "a", d: "", e: "", m: "🎉" }, { n: "b", d: "2027-99-05", e: "2027-02-08", m: "🎂" }, { n: "c", d: "2027-02-08", e: "", m: "🏖️" }];
  const app = load();
  app.exec(`openShared(${JSON.stringify(b64url(t))})`);
  app.exec(`select({t:"l",k:1});drawStrip();drawSide();drawMid();thumb.s=null;thumb();sync(true);$("scrub").oninput({target:{value:"${DAY0 + 40}"}});`);
  assert.equal(app.run("S.ev.length"), 3);
  assert.deepEqual(app.run("S.ev.map(v=>[v.d,v.e])"), [["", ""], ["", "2027-02-08"], ["2027-02-08", "2027-02-08"]]);
  // editing a date field to blank in the side panel must not break drawing either
  app.exec(`S.ev[2].d="";drawStrip();thumb.s=null;thumb();sync(true);`);
});

// ---- caps in the UI ----------------------------------------------------------------------------
test("the UI refuses to add or import flights and events past the cap", () => {
  const { app } = timedOpen(consecutive(500));
  app.exec(`$("addfl").onclick()`);
  assert.equal(app.run("ED"), null);
  assert.match(app.run(`$("toast").textContent`), /500 flights/);
  assert.equal(app.run("S.l.length"), 500);
  app.exec(`$("scroll").onclick({target:{id:"addev",closest:()=>null,dataset:{}}})`);
  assert.equal(app.run("S.ev.length"), 1); // below the event cap: allowed
  const ev = Array.from({ length: 500 }, () => ({ n: "", d: "2027-02-06", e: "2027-02-06", m: "📌" }));
  app.exec(`S.ev=${JSON.stringify(ev)};$("scroll").onclick({target:{id:"addev",closest:()=>null,dataset:{}}})`);
  assert.equal(app.run("S.ev.length"), 500);
  assert.match(app.run(`$("toast").textContent`), /500 events/);

  const near = timedOpen(consecutive(499)).app;
  // Updated for release 2 (T5): import is Preview, then Add selected, and the limit is checked when adding (nothing partial is added).
  const pvAdd = `$("sheet").onclick({target:{closest:()=>({dataset:{a:"pvadd"},id:""})}})`;
  near.exec(`openSheet(-1);ED.txt="DL 1234 2027-02-05 SEA 10:00 AM ORD 4:00 PM. DL 1235 2027-02-06 ORD 10:00 AM SEA 4:00 PM";$("sheet").onclick({target:{closest:()=>({dataset:{},id:"imp"})}})`);
  near.exec(pvAdd);
  assert.equal(near.run("S.l.length"), 499);
  assert.match(near.run(`$("toast").textContent`), /500 flights/);
  near.exec(`pvBack();ED.txt="DL 1234 2027-02-05 SEA 10:00 AM ORD 4:00 PM";$("sheet").onclick({target:{closest:()=>({dataset:{},id:"imp"})}})`);
  near.exec(pvAdd);
  assert.equal(near.run("S.l.length"), 500);
});

test("parseTxt skips impossible times and dates instead of storing or throwing", () => {
  const app = load();
  const go = (txt) => app.run(`parseTxt(${JSON.stringify(txt)},0)`);
  assert.equal(go("DL 1234 2027-02-05 SEA 10:00 AM ORD 4:00 PM").length, 1);
  assert.equal(go("DL 1234 2027-02-05 SEA 24:10 ORD 16:00").length, 0);
  assert.equal(go("DL 1234 2027-02-05 SEA 10:00 ORD 16:75").length, 0);
  assert.equal(go("DL 1234 2027-99-05 SEA 10:00 ORD 16:00").length, 0);
  assert.equal(go("DL 1234 2027-02-30 SEA 10:00 ORD 16:00").length, 0);
  assert.equal(go("DL 1234 Dec 99 9999 SEA 10:00 ORD 16:00").length, 0);
  // one bad flight does not stop a good one after it
  const r = go("DL 1234 2027-99-05 SEA 10:00 ORD 16:00\nDL 1235 2027-02-06 ORD 10:00 AM SEA 4:00 PM");
  assert.equal(r.length, 1);
  assert.equal(r[0].fn, "DL1235");
  for (const l of r) assert.deepEqual(app.run(`clean({l:[${JSON.stringify(l)}]}).l.length`), 1);
});

// ---- finding 1b: caches never go stale -----------------------------------------------------------
const SNAP = `(()=>{const[a,b]=range();const ts=[a,(a+b)/2,b].concat(S.l.map(l=>win(l)[0]+.1));
return{range:[a,b],ref:ref(),wins:S.l.map(win),no:S.l.map(legNo),per:[0,1].map(i=>legsOf(i).map(l=>S.l.indexOf(l))),
wh:[0,1].map(i=>ts.map(t=>{const w=where(i,t);return w?{c:w.city||null,k:w.leg?S.l.indexOf(w.leg):null,p:w.p??null}:null})),act:active(),gaps:S.l.map((l,k)=>gaps(k))}})()`;
// What a brand-new app computes for the same trip must equal what the warmed-up app computes after an in-place change.
function assertFresh(app, label) {
  app.exec("SEL=null;sync(true)");
  const s = app.run("S"), T = app.run("T");
  const fresh = load();
  fresh.exec(`S=clean(${JSON.stringify(s)});norm();RO=true;SEL=null;T=${T};sync(true)`);
  assert.deepEqual(app.run(SNAP), fresh.run(SNAP), label + ": derived values are stale");
  assert.equal(app.el("strip"), fresh.el("strip"), label + ": strip is stale");
  // T2: the home rows differ on purpose between an editable and a view-only panel (fresh is view-only); home.test.js covers them
  const noHome = (h) => h.replace(/<div class="hm">[\s\S]*?(?=<div class="kp">)/, "").replace(/<p class="hint tip"[^]*?<\/p>/, ""); // the names tip is editable-panel only
  assert.equal(noHome(app.el("scroll")), noHome(fresh.el("scroll")), label + ": itinerary is stale");
  assert.equal(app.el("mid"), fresh.el("mid"), label + ": map is stale");
}
const warm = () => { const app = timedOpen(sample()).app; app.run(SNAP); return app; };

const mutations = {
  "edit a date in place": "S.l[1].d='2027-03-10';S.l[1].a='2027-03-10'",
  "edit a time in place": "S.l[0].dt='06:30';S.l[0].at='23:00'",
  "edit the first flight's city (changes the reference time zone)": "S.l[0].f='Denver'",
  "edit who is flying": "S.l[2].w=0",
  "add a flight that becomes the earliest": "S.l.push({...S.l[0],f:'Los Angeles',t:'Denver',d:'2027-01-01',a:'2027-01-01'})",
  "add a flight at the end": "S.l.push({...S.l[0],d:'2027-04-01',a:'2027-04-02'})",
  "delete the first flight": "S.l.splice(0,1)",
  "delete every flight": "S.l.splice(0,S.l.length)",
  "reorder the flights": "S.l.reverse()",
  "replace the flight list": "S.l=[{...S.l[3],d:'2027-05-05',a:'2027-05-05'}]",
  "replace the whole trip": "S=clean({title:'Other',l:[{w:2,f:'Miami',t:'Boston',d:'2027-06-01',a:'2027-06-01',dt:'08:00',at:'11:00'}]});norm()",
};
for (const [name, code] of Object.entries(mutations)) {
  test(`cache is not stale after: ${name}`, () => {
    const app = warm();
    app.exec(code);
    assertFresh(app, name);
  });
}

test("cache is not stale after editing, adding and deleting through the flight sheet", () => {
  const tripApp = () => {
    const app = load({ storage: { [LS]: JSON.stringify([{ id: 1, title: "A", data: sample(), updated: 1 }, { id: 2, title: "B", data: { ...sample(), l: [flightOn(3), flightOn(9)] }, updated: 2 }]) } });
    app.exec("openTrip(1)"); app.run(SNAP); return app;
  };
  const click = (app, dataset) => app.exec(`$("sheet").onclick({target:{closest:()=>({dataset:${JSON.stringify(dataset)}})}})`);
  let app = tripApp();
  app.exec("openSheet(0);ED.l.d='2027-02-01';ED.l.f='Denver'"); click(app, { a: "save" });
  assert.equal(app.run("S.l[0].d"), "2027-02-01");
  assertFresh(app, "sheet edit");
  app = tripApp();
  app.exec("openSheet(-1);Object.assign(ED.l,{f:'Miami',t:'Boston',d:'2027-01-10',dt:'05:00',at:'09:00'})"); click(app, { a: "save" });
  assert.equal(app.run("S.l.length"), 5);
  assertFresh(app, "sheet add");
  app = tripApp();
  app.exec("openSheet(0)"); click(app, { a: "del" });
  assert.equal(app.run("S.l.length"), 3);
  assertFresh(app, "sheet delete");
});

test("cache is not stale after switching between saved trips", () => {
  const b = { ...sample(), l: [flightOn(3), flightOn(9, 2), { ...flightOn(20), f: "Miami", t: "Boston" }] };
  const app = load({ storage: { [LS]: JSON.stringify([{ id: 1, title: "A", data: sample(), updated: 1 }, { id: 2, title: "B", data: b, updated: 2 }]) } });
  app.exec("openTrip(1)"); app.run(SNAP);
  app.exec("openTrip(2)");
  assert.equal(app.run("S.l.length"), 3);
  assertFresh(app, "A to B");
  app.exec("openTrip(1)");
  assert.equal(app.run("S.l.length"), 4);
  assertFresh(app, "B to A");
});
