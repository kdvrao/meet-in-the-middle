// T6: countdown to the next time together, today marker, opening at today, event names. All trips here are made up.
process.env.TZ = "UTC"; // the viewer's own zone; tests that need another zone switch it and put it back
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const { load, b64url, HTML } = require("./harness");

const DAYMS = 864e5;
const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const P = (n, h) => ({ n, c: "#007afc", e: "🧔", ...(h === undefined ? {} : { h }) });
const fl = (w, f, t, d, dt = "08:00", at = "11:00") => ({ w, f, t, d, a: d, dt, at, al: "Sample Air", fn: "SA1", fare: "", px: 0, bk: "", note: "", u: "" });
const trip = (p, l, ev = []) => ({ title: "Made-up", tc: "#d5dae2", p, ev, l });
const dn = (s) => Date.parse(s + "T00:00:00Z") / DAYMS;
const at = (s, h = 12, m = 0) => Date.parse(s + "T00:00:00Z") + (h * 60 + m) * 60000; // a UTC instant on a date

// A flies Seattle to Denver on Mar 1 and home on Mar 5. B lives in Denver. Together at the end of Mar 1, 2, 3 and 4.
const VISIT = trip([P("Sam"), P("Alex", "Denver")], [fl(0, "Seattle", "Denver", "2027-03-01"), fl(0, "Denver", "Seattle", "2027-03-05", "10:00", "12:00")]);
// the same, twice: Mar 1 to Mar 4 and Mar 10 to Mar 12
const TWICE = trip([P("Sam"), P("Alex", "Denver")], [fl(0, "Seattle", "Denver", "2027-03-01"), fl(0, "Denver", "Seattle", "2027-03-05", "10:00", "12:00"), fl(0, "Seattle", "Denver", "2027-03-10"), fl(0, "Denver", "Seattle", "2027-03-13", "10:00", "12:00")]);
const NEWYEAR = trip([P("Sam"), P("Alex", "Denver")], [fl(0, "Seattle", "Denver", "2026-12-30"), fl(0, "Denver", "Seattle", "2027-01-03", "10:00", "12:00")]);

const stored = (t) => ({ "mitm.trips": JSON.stringify([{ id: 1, title: t.title, data: t, updated: 1 }]) });
// open a saved trip through the real openTrip, with the clock fixed at the UTC instant ms
const openApp = (t, ms) => { const app = load({ now: ms, storage: stored(t) }); app.exec("openTrip(1)"); return app; };
// move the page's clock (Date.now() and new Date()), on top of the harness clock
const setClock = (app, ms) => app.exec(`globalThis.__NOW=${ms};if(!globalThis.__D0){globalThis.__D0=Date;Date=class extends __D0{constructor(...a){if(a.length)super(...a);else super(globalThis.__NOW)}static now(){return globalThis.__NOW}}}`);
const withTZ = (z, fn) => { const old = process.env.TZ; process.env.TZ = z; try { return fn(); } finally { process.env.TZ = old; } };
const cdOf = (app) => { const m = /<div class="cd" id="cd"[^>]*>([^<]*)<\/div>/.exec(app.el("scroll")); return m ? m[1] : null; };
const cells = (app) => [...app.el("strip").matchAll(/<button class="dc([^"]*)"[^>]*data-n="(\d+)"[^>]*>/g)].map((m) => ({ cls: m[1].split(" "), n: +m[2], tag: m[0] }));
const dd = (s) => (s.match(/./g) || []).map((c, i) => ({ n: 100 + i, together: c === "X", c0: "", c1: "" })); // "..XX." as a perDay list

// ---- the pure pieces ----

test("localDay is the viewer's own calendar date, not UTC, in zones ahead and behind", () => {
  const app = load();
  const ld = (ms) => app.run(`localDay(new Date(${ms}))`);
  const at30 = Date.UTC(2027, 1, 28, 10, 30); // 10:30 UTC on Feb 28
  withTZ("Pacific/Kiritimati", () => assert.strictEqual(ld(at30), dn("2027-03-01"))); // +14: already Mar 1, 00:30
  withTZ("America/Los_Angeles", () => assert.strictEqual(ld(at30), dn("2027-02-28"))); // -8: 02:30 on Feb 28
  withTZ("America/Los_Angeles", () => assert.strictEqual(ld(Date.UTC(2027, 2, 1, 7, 59)), dn("2027-02-28"))); // 23:59 on Feb 28
  withTZ("America/Los_Angeles", () => assert.strictEqual(ld(Date.UTC(2027, 2, 1, 8, 0)), dn("2027-03-01"))); // 00:00 on Mar 1
  withTZ("Pacific/Pago_Pago", () => assert.strictEqual(ld(Date.UTC(2027, 2, 1, 10, 59)), dn("2027-02-28"))); // -11
  withTZ("UTC", () => assert.strictEqual(ld(at30), dn("2027-02-28")));
});

test("localDay across a daylight saving change keeps the calendar date", () => {
  const app = load();
  const ld = (ms) => app.run(`localDay(new Date(${ms}))`);
  withTZ("America/New_York", () => {
    // spring forward on 2027-03-14: 01:59 EST is followed by 03:00 EDT, still Mar 14
    assert.strictEqual(ld(Date.UTC(2027, 2, 14, 6, 59)), dn("2027-03-14"));
    assert.strictEqual(ld(Date.UTC(2027, 2, 14, 7, 0)), dn("2027-03-14"));
    assert.strictEqual(ld(Date.UTC(2027, 2, 15, 3, 59)), dn("2027-03-14")); // 23:59 EDT
    assert.strictEqual(ld(Date.UTC(2027, 2, 15, 4, 0)), dn("2027-03-15"));
    // fall back on 2027-11-07: 01:30 happens twice, the day is 25 hours long
    assert.strictEqual(ld(Date.UTC(2027, 10, 7, 5, 30)), dn("2027-11-07"));
    assert.strictEqual(ld(Date.UTC(2027, 10, 7, 6, 30)), dn("2027-11-07"));
    assert.strictEqual(ld(Date.UTC(2027, 10, 8, 4, 59)), dn("2027-11-07")); // 23:59 EST
    assert.strictEqual(ld(Date.UTC(2027, 10, 8, 5, 0)), dn("2027-11-08"));
  });
});

test("msToNextDay is the time to the next local midnight, also on a 25 hour day", () => {
  const app = load();
  const ms = (t) => app.run(`msToNextDay(new Date(${t}))`);
  withTZ("UTC", () => assert.strictEqual(ms(Date.UTC(2027, 0, 5, 23, 0)), 3600000));
  withTZ("America/New_York", () => {
    assert.strictEqual(ms(Date.UTC(2027, 10, 7, 4, 0)), 25 * 3600000); // 00:00 EDT on the day clocks go back
    assert.strictEqual(ms(Date.UTC(2027, 2, 14, 5, 0)), 23 * 3600000); // 00:00 EST on the day clocks go forward
  });
});

test("countdown: before, during, between runs, after, never 0 or negative", () => {
  const app = load();
  const cd = (s, today) => app.run(`countdown(${lit(dd(s))},${today})`);
  // "..XXX.." covers days 100..106; together on 102, 103, 104
  assert.deepStrictEqual(cd("..XXX..", 100), { kind: "future", days: 2 });
  assert.deepStrictEqual(cd("..XXX..", 101), { kind: "future", days: 1 });
  assert.deepStrictEqual(cd("..XXX..", 102), { kind: "now", left: 3 }); // today counts as a day left
  assert.deepStrictEqual(cd("..XXX..", 103), { kind: "now", left: 2 });
  assert.deepStrictEqual(cd("..XXX..", 104), { kind: "now", left: 1 });
  assert.strictEqual(cd("..XXX..", 105), null);
  assert.deepStrictEqual(cd("..XXX..", 99), { kind: "future", days: 3 }); // before the listed days
  assert.strictEqual(cd("......", 100), null); // no time together
  assert.strictEqual(cd("", 100), null); // empty trip
  assert.strictEqual(cd("XX", 500), null); // a past trip
  // several separate times together: the current run while in it, else the next one
  assert.deepStrictEqual(cd("XX..XXX", 101), { kind: "now", left: 1 });
  assert.deepStrictEqual(cd("XX..XXX", 102), { kind: "future", days: 2 });
  assert.deepStrictEqual(cd("XX..XXX", 104), { kind: "now", left: 3 });
  for (let t = 90; t < 120; t++) { const r = cd("XX..XXX.X", t); if (r) assert.ok((r.days || r.left) >= 1, "never 0 days or less"); }
});

test("countdownText wording", () => {
  const app = load();
  const tx = (c) => app.run(`countdownText(${lit(c)})`);
  assert.strictEqual(tx({ kind: "future", days: 12 }), "Together in 12 days");
  assert.strictEqual(tx({ kind: "future", days: 1 }), "Together in 1 day");
  assert.strictEqual(tx({ kind: "now", left: 3 }), "Together now, 3 days left");
  assert.strictEqual(tx({ kind: "now", left: 2 }), "Together now, 2 days left");
  assert.strictEqual(tx({ kind: "now", left: 1 }), "Together now, last day");
  assert.strictEqual(tx(null), "");
});

// ---- the countdown for a real trip uses the same together calculation as the days together number ----

test("countdown for a trip: 12 days, 1 day, now with days left, last day, then nothing", () => {
  const cdFor = (t, today) => { const app = load({ now: at("2027-02-17") }); app.exec(`S=clean(${lit(t)});norm()`); return app.run(`countdownText(countdownNow(${dn(today)}))`); };
  assert.strictEqual(cdFor(VISIT, "2027-02-17"), "Together in 12 days");
  assert.strictEqual(cdFor(VISIT, "2027-02-28"), "Together in 1 day");
  assert.strictEqual(cdFor(VISIT, "2027-03-01"), "Together now, 4 days left");
  assert.strictEqual(cdFor(VISIT, "2027-03-02"), "Together now, 3 days left");
  assert.strictEqual(cdFor(VISIT, "2027-03-04"), "Together now, last day");
  assert.strictEqual(cdFor(VISIT, "2027-03-05"), ""); // past: nothing
  assert.strictEqual(cdFor(VISIT, "2027-06-01"), "");
  assert.strictEqual(cdFor(TWICE, "2027-03-03"), "Together now, 2 days left"); // the current run, not the next one
  assert.strictEqual(cdFor(TWICE, "2027-03-07"), "Together in 3 days"); // the next run
  assert.strictEqual(cdFor(NEWYEAR, "2026-12-25"), "Together in 5 days"); // over the year boundary
  assert.strictEqual(cdFor(NEWYEAR, "2026-12-31"), "Together now, 3 days left");
  assert.strictEqual(cdFor(trip([P("Sam"), P("Alex")], []), "2027-03-01"), ""); // empty trip
  assert.strictEqual(cdFor(trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")]), "2027-02-20"), ""); // never together
});

test("the countdown and the days together number agree, for every day of the trip", () => {
  const app = load({ now: at("2027-02-17") });
  app.exec(`S=clean(${lit(TWICE)});norm()`);
  const r = app.run(`(()=>{const f=derived().full,x=daysTogether(S,f[0],f[1]),out=[];
    for(let t=f[0];t<=f[1];t++){const c=countdown(x.perDay,t);out.push({t,c,here:x.perDay.find(d=>d.n===t).together,left:x.perDay.filter(d=>d.together&&d.n>=t).length})}
    return{total:x.total,out}})()`);
  assert.strictEqual(r.total, 7);
  for (const o of r.out) {
    assert.strictEqual(!!o.c && o.c.kind === "now", o.here, "now exactly when today is a day together, day " + o.t);
    assert.strictEqual(o.c === null, o.left === 0, "nothing exactly when no day together is left, day " + o.t);
  }
});

// ---- the page ----

test("the countdown line shows at the top of the panel, also in a view-only shared trip", () => {
  const app = openApp(VISIT, at("2027-02-17"));
  assert.strictEqual(cdOf(app), "Together in 12 days");
  const html = app.el("scroll");
  assert.ok(html.indexOf('id="cd"') < html.indexOf('class="kp"'), "above the numbers");
  assert.ok(html.indexOf('id="cd"') > html.indexOf('id="ttl"'), "just under the title");
  const sh = load({ now: at("2027-03-02"), hash: "#t=" + b64url(VISIT) });
  assert.strictEqual(cdOf(sh), "Together now, 3 days left");
  assert.ok(/ro/.test(sh.body.className));
});

test("past trips, trips with no time together and empty trips show no countdown text", () => {
  assert.strictEqual(cdOf(openApp(VISIT, at("2027-05-01"))), "");
  assert.strictEqual(cdOf(openApp(trip([P("Sam"), P("Alex")], []), at("2027-05-01"))), "");
  const none = cdOf(openApp(trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")]), at("2027-02-01")));
  assert.strictEqual(none, "");
  assert.ok(/id="cd" hidden/.test(openApp(VISIT, at("2027-05-01")).el("scroll")), "an empty line is hidden, not a blank box");
});

test("viewer zone near midnight: the countdown uses the local date", () => {
  const ms = Date.UTC(2027, 1, 28, 10, 30); // Feb 28 10:30 UTC, which is Mar 1 00:30 in Kiritimati and Feb 28 02:30 in Los Angeles
  withTZ("Pacific/Kiritimati", () => assert.strictEqual(cdOf(openApp(VISIT, ms)), "Together now, 4 days left"));
  withTZ("America/Los_Angeles", () => assert.strictEqual(cdOf(openApp(VISIT, ms)), "Together in 1 day"));
});

// ---- the today marker and opening at today ----

test("today marker: one cell with a Today label and aria-current, different from the selected day", () => {
  const app = openApp(VISIT, at("2027-03-02"));
  let c = cells(app).filter((x) => x.cls.includes("today"));
  assert.strictEqual(c.length, 1);
  assert.strictEqual(c[0].n, dn("2027-03-02"));
  assert.ok(/aria-current="date"/.test(c[0].tag));
  assert.strictEqual((app.el("strip").match(/aria-current="date"/g) || []).length, 1);
  assert.ok(/<i class="tdl">Today<\/i>/.test(app.el("strip")), "a text label, not only a color");
  // select another day: the marker stays on today and the selected day is a different cell
  app.exec(`T=${dn("2027-03-04") + 0.5};drawStrip()`);
  c = cells(app);
  const sel = c.filter((x) => x.cls.includes("sel")), td = c.filter((x) => x.cls.includes("today"));
  assert.strictEqual(sel.length, 1);
  assert.strictEqual(sel[0].n, dn("2027-03-04"));
  assert.strictEqual(td[0].n, dn("2027-03-02"));
  assert.ok(!td[0].cls.includes("sel") && !sel[0].cls.includes("today"));
});

test("today outside the trip: no marker", () => {
  for (const when of ["2027-01-10", "2027-08-01"]) {
    const app = openApp(VISIT, at(when));
    assert.strictEqual(cells(app).filter((x) => x.cls.includes("today")).length, 0, when);
    assert.ok(!/aria-current|tdl/.test(app.el("strip")), when);
  }
});

test("opening a trip: at today when today is inside the range, else as before; nothing is written", () => {
  const first = (ms) => { const app = openApp(VISIT, ms); return { app, T: app.run("T"), a: app.run("range()[0]") }; };
  let r = first(at("2027-03-03", 14, 30)); // underway
  assert.strictEqual(Math.floor(r.T), dn("2027-03-03"));
  assert.deepStrictEqual(r.app.writes, [], "opening never writes");
  r = first(at("2027-02-28")); // the day before the first flight is inside the range
  assert.strictEqual(Math.floor(r.T), dn("2027-02-28"));
  r = first(at("2027-01-01")); // before the trip: as before
  assert.strictEqual(r.T, r.a + 1);
  r = first(at("2027-09-01")); // after the trip: as before
  assert.strictEqual(r.T, r.a + 1);
  assert.deepStrictEqual(r.app.writes, []);
  // the selected strip cell is today, so the strip scrolls to it
  assert.ok(cells(openApp(VISIT, at("2027-03-03"))).some((x) => x.cls.includes("sel") && x.cls.includes("today")));
  // a shared view-only trip also opens at today
  const sh = load({ now: at("2027-03-03"), hash: "#t=" + b64url(VISIT) });
  assert.strictEqual(Math.floor(sh.run("T")), dn("2027-03-03"));
  assert.deepStrictEqual(sh.writes, []);
});

test("a trip with no flights still opens inside its range, and an empty trip works", () => {
  const app = openApp(trip([P("Sam"), P("Alex")], []), at("2027-03-03"));
  const [a, b] = app.run("range()");
  assert.ok(app.run("T") >= a && app.run("T") <= b);
  assert.strictEqual(cdOf(app), "");
});

// ---- the page stays open past midnight ----

test("past midnight: the countdown and the marker move, the time being viewed stays, and the panel is not redrawn", () => {
  const app = openApp(VISIT, at("2027-02-27", 23, 59));
  assert.strictEqual(cdOf(app), "Together in 2 days");
  app.exec(`T=${dn("2027-03-02") + 0.25};drawStrip()`); // looking at Mar 2
  app.exec(`$("scroll").innerHTML="TYPING";$("strip").scrollLeft=77`);
  const before = app.run("T");
  setClock(app, at("2027-02-28", 0, 1)); // a minute after midnight
  app.exec("dayRoll()");
  assert.strictEqual(app.run("T"), before, "the viewed time does not move");
  assert.strictEqual(app.el("scroll"), "TYPING", "the side panel is not redrawn");
  assert.strictEqual(app.run('$("cd").textContent'), "Together in 1 day");
  assert.strictEqual(app.run('$("cd").hidden'), false);
  assert.strictEqual(app.run('$("strip").scrollLeft'), 77, "the strip is not scrolled");
  const td = cells(app).filter((x) => x.cls.includes("today"));
  assert.strictEqual(td.length, 1);
  assert.strictEqual(td[0].n, dn("2027-02-28"));
  assert.deepStrictEqual(app.writes, []);
  // the same day again does nothing
  app.exec(`$("strip").innerHTML="KEEP"`);
  app.exec("dayRoll()");
  assert.strictEqual(app.el("strip"), "KEEP");
});

test("showing the tab again on a later day updates it, and hiding it does not", () => {
  const app = openApp(VISIT, at("2027-03-01", 10));
  assert.strictEqual(cdOf(app), "Together now, 4 days left");
  setClock(app, at("2027-03-03", 9));
  app.exec('document.visibilityState="hidden"');
  app.emit("document", "visibilitychange");
  assert.strictEqual(app.run("TD"), dn("2027-03-01"), "hidden: nothing to do");
  app.exec('document.visibilityState="visible"');
  app.emit("document", "visibilitychange");
  assert.strictEqual(app.run("TD"), dn("2027-03-03"));
  assert.strictEqual(app.run('$("cd").textContent'), "Together now, 2 days left");
});

test("past midnight with no trip open does not crash", () => {
  const app = load({ now: at("2027-03-01") });
  setClock(app, at("2027-03-02"));
  assert.doesNotThrow(() => app.exec("dayRoll()"));
});

test("only one timer for midnight, never one that runs every second", () => {
  const app = load({ now: at("2027-03-01", 20) });
  const html = HTML;
  assert.ok(!/setInterval/.test(html), "no interval timers");
  assert.ok(/msToNextDay\(/.test(html), "the one timer is set from the time to the next midnight");
  assert.strictEqual(app.run("typeof dayRoll"), "function");
});

test("500 flights and 500 events still open quickly with the countdown", () => {
  const l = [], ev = [];
  for (let i = 0; i < 500; i++) l.push(fl(i % 2, i % 2 ? "Denver" : "Seattle", i % 2 ? "Seattle" : "Denver", new Date(Date.UTC(2027, 0, 1) + i * 3 * DAYMS).toISOString().slice(0, 10)));
  for (let i = 0; i < 500; i++) ev.push(EV("Event " + i, { d: "2027-03-03", e: "2027-03-04" }));
  const t0 = Date.now();
  const app = openApp(trip([P("Sam", "Seattle"), P("Alex", "Denver")], l, ev), at("2027-06-01"));
  assert.ok(Date.now() - t0 < 5000, "opened in " + (Date.now() - t0) + " ms");
  assert.ok(cdOf(app) !== null);
});

// ---- event names ----

const EV = (n, extra = {}) => ({ n, d: "2027-03-03", e: "2027-03-04", m: "🎂", ...extra });

test("event names: round trip through clean, old events keep what they had, long saved names are never cut", () => {
  const app = load();
  const long = "w".repeat(1000);
  app.exec(`S=clean(${lit(trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")], [EV("Dinner"), EV(""), { d: "2027-03-03", m: "🎂" }, EV(long)]))});norm()`);
  assert.deepStrictEqual(app.run("S.ev.map(v=>v.n.length)"), [6, 0, 0, 1000]);
  assert.strictEqual(app.run("S.ev[0].n"), "Dinner");
  assert.strictEqual(app.run("clean(JSON.parse(JSON.stringify(S))).ev[0].n"), "Dinner");
});

test("event names appear in the panel and in the strip bar, escaped, with the full name for screen readers", () => {
  const evil = '<img onerror=1> & "x"';
  const app = openApp(trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")], [EV(evil), EV("Picnic", { d: "2027-03-02", e: "2027-03-02" })]), at("2027-03-01"));
  const side = app.el("scroll"), strip = app.el("strip");
  for (const h of [side, strip]) { assert.ok(!/<img/.test(h), "no raw tag"); assert.ok(h.includes("&lt;img onerror=1&gt;")); }
  assert.ok(/<input[^>]*data-e="0"[^>]*data-f="n"[^>]*value="&lt;img onerror=1&gt; &amp; &quot;x&quot;"/.test(side));
  assert.ok(/<label[^>]*>Name<input/.test(side), "the label is Name");
  assert.ok(/maxlength="100"/.test(side.match(/<input[^>]*data-f="n"[^>]*>/)[0]), "a sensible limit for typing");
  assert.ok(/<button class="evb"[^>]*aria-label="&lt;img onerror=1&gt; &amp; &quot;x&quot;, Mar 3 to Mar 4"/.test(strip), "full name for screen readers");
  assert.ok(/>🎂 &lt;img onerror=1&gt; &amp; &quot;x&quot;, Mar 3 to Mar 4<\/button>/.test(strip), "name first, then the dates");
  assert.ok(/>🎂 Picnic, Mar 2<\/button>/.test(strip), "a one day event has one date");
});

test("an event with no name shows exactly what is shown today", () => {
  const app = openApp(trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")], [EV("")]), at("2027-03-01"));
  const bar = app.el("strip").match(/<button class="evb"[^>]*>[^<]*<\/button>/)[0];
  const left = (dn("2027-03-03") - app.run("span().a2")) * 62;
  assert.strictEqual(bar, `<button class="evb" data-n="${dn("2027-03-03")}" style="left:${left}px;width:118px;top:0px" title="Mar 3 to Mar 4">🎂 Mar 3 to Mar 4</button>`);
});

test("view-only: no empty name box, and a named event still shows its name", () => {
  const ro = (ev) => load({ now: at("2027-03-01"), hash: "#t=" + b64url(trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")], ev)) });
  assert.ok(!/data-f="n"/.test(ro([EV("")]).el("scroll")));
  assert.ok(/data-f="n"[^>]*value="Picnic"/.test(ro([EV("Picnic")]).el("scroll")));
});

test("typing a name saves it and redraws only the strip, not the panel", () => {
  const app = openApp(trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")], [EV("")]), at("2027-03-01"));
  app.exec(`$("scroll").innerHTML="TYPING"`);
  app.fire("scroll", "input", { value: "Picnic <b>", dataset: { e: "0", f: "n" } });
  assert.strictEqual(app.run("S.ev[0].n"), "Picnic <b>", "stored as typed, a partial or empty name is fine");
  assert.strictEqual(app.el("scroll"), "TYPING");
  assert.ok(app.el("strip").includes("Picnic &lt;b&gt;, Mar 3 to Mar 4"));
  app.fire("scroll", "input", { value: "", dataset: { e: "0", f: "n" } });
  assert.strictEqual(app.run("S.ev[0].n"), "");
  // leaving the box never changes the date or shows a date error
  app.fire("scroll", "focusout", { value: "x y", dataset: { e: "0", f: "n" }, validity: {} });
  assert.strictEqual(app.run("S.ev[0].d"), "2027-03-03");
});

test("a 200 character name with no spaces cannot push the layout out: the CSS lets it shrink and wrap", () => {
  const name = "W".repeat(200);
  const app = openApp(trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")], [EV(name)]), at("2027-03-01"));
  assert.ok(app.el("strip").includes(name + ", Mar 3 to Mar 4"));
  assert.ok(app.el("scroll").includes('value="' + name + '"'), "the whole name is kept in the box");
  const css = HTML.slice(0, HTML.indexOf("</style>"));
  assert.ok(/\.evn\{[^}]*min-width:0/.test(css), ".evn shrinks");
  assert.ok(/\.evn input\{[^}]*min-width:0/.test(css), "the name box shrinks");
  assert.ok(/\.cd\{[^}]*overflow-wrap:anywhere/.test(css), "the countdown wraps");
  assert.ok(/\.evb\{[^}]*text-overflow:ellipsis/.test(css), "the strip bar ends with an ellipsis");
  assert.ok(/@media\(max-width:820px\)\{[^}]*\.evn input\{[^}]*font-size:16px[^}]*min-height:44px/.test(css), "16px and about 44px high on phones");
});
