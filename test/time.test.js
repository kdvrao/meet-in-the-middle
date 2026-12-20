// T3: real time zones. Times a person types are local clock times; durations come from the zone rules on the flight's date.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./harness");

const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);
const U = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h, mi);
const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const fl = (w, f, t, d, dt, at, a = d) => ({ w, f, t, d, a, dt, at, al: "Sample Air", fn: "SA1", fare: "", px: 0, bk: "", note: "", u: "" });
const P = [{ n: "Sam", c: "#007afc", e: "🧔" }, { n: "Alex", c: "#228a56", e: "👩" }];
const open = (app, l) => app.exec(`S=clean(${lit({ title: "t", tc: "#d5dae2", p: P, ev: [], l })});norm()`);

test("tzOffsetMin gives the real offset in minutes for a date", () => {
  const app = load({ now: NOW });
  const off = (tz, t) => app.run(`tzOffsetMin(${JSON.stringify(tz)},${t})`);
  assert.strictEqual(off("America/New_York", U(2027, 1, 15, 12)), -300);
  assert.strictEqual(off("America/New_York", U(2027, 7, 15, 12)), -240);
  assert.strictEqual(off("America/Phoenix", U(2027, 1, 15, 12)), -420);
  assert.strictEqual(off("America/Phoenix", U(2027, 7, 15, 12)), -420, "Phoenix has no daylight time");
  assert.strictEqual(off("Asia/Kolkata", U(2027, 1, 15, 12)), 330);
  assert.strictEqual(off("Australia/Sydney", U(2027, 1, 15, 12)), 660);
  assert.strictEqual(off("Australia/Sydney", U(2027, 7, 15, 12)), 600);
  assert.strictEqual(off("America/St_Johns", U(2027, 1, 15, 12)), -210);
  assert.strictEqual(off("Europe/London", U(1999, 7, 1, 12)), 60);
  assert.strictEqual(off("Europe/London", U(2200, 12, 1, 12)), 0);
});

test("a skipped local time moves forward by the gap, a repeated local time takes the first one", () => {
  const app = load({ now: NOW });
  const at = (d, h, tz) => app.run(`localToUtc(${JSON.stringify(d)},${JSON.stringify(h)},${JSON.stringify(tz)})`);
  assert.strictEqual(at("2026-03-08", "02:30", "America/New_York"), U(2026, 3, 8, 7, 30), "02:30 does not exist: it becomes 03:30 EDT");
  assert.strictEqual(at("2026-11-01", "01:30", "America/New_York"), U(2026, 11, 1, 5, 30), "01:30 happens twice: the first (EDT)");
  assert.strictEqual(at("2026-03-08", "01:59", "America/New_York"), U(2026, 3, 8, 6, 59));
  assert.strictEqual(at("2026-03-08", "03:00", "America/New_York"), U(2026, 3, 8, 7, 0));
  assert.strictEqual(at("2026-11-01", "02:00", "America/New_York"), U(2026, 11, 1, 7, 0));
  assert.strictEqual(at("2027-01-15", "09:00", "America/New_York"), U(2027, 1, 15, 14, 0));
  assert.strictEqual(at("2027-07-15", "09:00", "America/New_York"), U(2027, 7, 15, 13, 0));
  assert.strictEqual(at("2027-01-15", "12:00", "America/Phoenix"), at("2027-07-15", "12:00", "America/Phoenix") - 181 * 864e5);
  assert.strictEqual(at("2027-01-15", "12:00", "America/Phoenix"), U(2027, 1, 15, 19, 0));
  assert.strictEqual(at("2027-01-15", "05:30", "Asia/Kolkata"), U(2027, 1, 15, 0, 0));
  assert.strictEqual(at("2027-03-28", "02:30", "Europe/Paris"), U(2027, 3, 28, 1, 30), "02:30 does not exist in Paris: it becomes 03:30 CEST = 01:30Z");
});

test("a LAX to NRT flight has a positive length and lands the next day", () => {
  const app = load({ now: NOW });
  open(app, [fl(2, "LAX", "NRT", "2027-06-10", "11:00", "15:00")]);
  app.exec("arrDate(S.l[0])");
  assert.strictEqual(app.run("S.l[0].a"), "2027-06-11");
  // 11:00 PDT = 18:00Z; 15:00 JST on the 11th = 06:00Z on the 11th
  assert.strictEqual(app.run("hrs(S.l[0])"), 12);
  assert.strictEqual(app.run("abs(S.l[0],0)"), U(2027, 6, 10, 18) / 36e5);
  assert.ok(app.run("hrs(S.l[0])") > 0);
});

test("a Dec 31 to Jan 1 flight rolls into the new year", () => {
  const app = load({ now: NOW });
  open(app, [fl(2, "JFK", "LHR", "2027-12-31", "20:00", "08:00")]);
  app.exec("arrDate(S.l[0])");
  assert.strictEqual(app.run("S.l[0].a"), "2028-01-01");
  assert.strictEqual(app.run("hrs(S.l[0])"), 7); // 20:00 EST = 01:00Z, 08:00 GMT = 08:00Z
  const [a, b] = app.run("win(S.l[0])");
  assert.ok(b > a && Math.abs(b - a - 7 / 24) < 1e-9);
});

test("missing times keep the 9:00 and 14:00 defaults, and a flight that would end before it starts keeps the 2 hour fallback", () => {
  const app = load({ now: NOW });
  open(app, [fl(2, "SEA", "ORD", "2027-02-05", "", ""), fl(2, "SEA", "ORD", "2027-02-06", "10:00", "09:00")]);
  assert.strictEqual(app.run("abs(S.l[0],0)"), U(2027, 2, 5, 17) / 36e5); // 09:00 PST
  assert.strictEqual(app.run("abs(S.l[0],1)"), U(2027, 2, 5, 20) / 36e5); // 14:00 CST
  assert.strictEqual(app.run("hrs(S.l[0])"), 3);
  assert.strictEqual(app.run("hrs(S.l[1])"), 2 + 0); // arrives before it leaves: the 2 hour fallback (not changed by real zones)
});

test("legacy flights across a clock change differ by one hour from the old fixed offsets, and nowhere else", () => {
  const app = load({ now: NOW });
  const OLDFIXED = { Seattle: -8, Chicago: -6 };
  const oldHrs = (l) => ((Date.parse(l.a + "T00:00:00Z") / 864e5) * 24 + (+l.at.slice(0, 2) + +l.at.slice(3) / 60) - OLDFIXED[l.t]) - ((Date.parse(l.d + "T00:00:00Z") / 864e5) * 24 + (+l.dt.slice(0, 2) + +l.dt.slice(3) / 60) - OLDFIXED[l.f]);
  const CASES = [
    // spring: Chicago moves to daylight time at 02:00 on 2027-03-14, so this flight is one hour shorter than the old fixed offsets said
    [fl(2, "Seattle", "Chicago", "2027-03-13", "22:00", "04:00", "2027-03-14"), 4, 3],
    // fall: Chicago moves back at 02:00 on 2027-11-07, so this flight is one hour longer
    [fl(2, "Seattle", "Chicago", "2027-11-06", "22:00", "04:00", "2027-11-07"), 4, 5],
    // no clock change between take off and landing: identical
    [fl(2, "Seattle", "Chicago", "2027-07-10", "10:00", "16:00"), 4, 4],
    [fl(2, "Seattle", "Chicago", "2027-02-05", "10:00", "16:00"), 4, 4],
    [fl(2, "Seattle", "Chicago", "2027-03-14", "10:00", "16:00"), 4, 4],
    [fl(2, "Seattle", "Chicago", "2027-11-07", "10:00", "16:00"), 4, 4],
  ];
  open(app, CASES.map((c) => c[0]));
  CASES.forEach(([l, was, now], i) => {
    assert.strictEqual(oldHrs(l), was, "old fixed-offset length, case " + i);
    assert.strictEqual(app.run(`hrs(S.l[${i}])`), now, "real-zone length, case " + i);
  });
});

test("one formatter per zone, whatever the number of calls", () => {
  const app = load({ now: NOW });
  app.exec("TZC.clear();OFFC.clear();globalThis.__n=0;const O=Intl.DateTimeFormat;Intl.DateTimeFormat=function(...a){__n++;return new O(...a)}");
  app.exec(`for(let i=0;i<10000;i++){tzOffsetMin("America/New_York",${U(2027, 1, 1)}+i*3600000*7);tzOffsetMin("Asia/Tokyo",${U(2027, 1, 1)}+i*3600000*5)}`);
  assert.ok(app.run("__n") <= 2, "formatters built: " + app.run("__n"));
  const before = app.run("__n");
  app.exec(`for(let i=0;i<10000;i++){localToUtc("2027-0"+(1+i%9)+"-1"+(i%9),"1"+(i%9)+":30","Europe/Paris")}`);
  assert.ok(app.run("__n") - before <= 1, "one more zone, one more formatter");
});

test("the offset cache is bounded: a hostile link with many dates cannot grow it", () => {
  const app = load({ now: NOW });
  app.exec(`for(let i=0;i<60000;i++){tzOffsetMin("America/Chicago",${U(1900, 1, 1)}+i*3600000*11)}`);
  assert.ok(app.run("OFFC.size") <= 5000, "offset cache size " + app.run("OFFC.size"));
  assert.ok(app.run("TZC.size") <= 400, "formatter cache size");
  // zones come only from the airport list, so names in a link cannot add formatters
  app.exec(`for(let i=0;i<2000;i++){try{tzOffsetMin("Made/Up"+i,0)}catch(e){}}`);
  assert.ok(app.run("TZC.size") <= 400, "formatter cache size after made-up names: " + app.run("TZC.size"));
  const bad = load({ now: NOW });
  assert.strictEqual(bad.run('typeof tzOffsetMin("Made/Up",0)'), "number");
});

test("a zone Intl rejects falls back to a known alias, then to the offset implied by longitude", () => {
  const app = load({ now: NOW });
  app.exec(`TZC.clear();OFFC.clear();const O=Intl.DateTimeFormat;Intl.DateTimeFormat=function(l,o){if(o&&(o.timeZone==="Asia/Kolkata"||o.timeZone==="America/Denver"))throw new RangeError("Invalid time zone");return new O(l,o)}`);
  assert.strictEqual(app.run(`tzOffsetMin("Asia/Kolkata",${U(2027, 1, 15)})`), 330, "alias Asia/Calcutta gives the true offset");
  // Denver is rejected and has no alias: the airports in that zone sit near 105 degrees west, which is 7 hours behind
  assert.strictEqual(app.run(`tzOffsetMin("America/Denver",${U(2027, 1, 15)})`), -420);
  assert.strictEqual(app.run(`tzOffsetMin("America/Denver",${U(2027, 7, 15)})`), -420, "no daylight rule is guessed");
  // the page still works with such flights, without throwing
  open(app, [fl(2, "DEN", "ORD", "2027-02-05", "10:00", "13:00")]);
  assert.strictEqual(typeof app.run("hrs(S.l[0])"), "number");
  assert.strictEqual(app.run("hrs(S.l[0])"), 2);
  assert.doesNotThrow(() => app.exec("sync(true);drawStrip();drawSide();drawMid()"));
  // a rejected zone that no airport uses: zero, never NaN
  const z = load({ now: NOW });
  z.exec(`TZC.clear();OFFC.clear();Intl.DateTimeFormat=function(){throw new RangeError("no")}`);
  assert.strictEqual(z.run('tzOffsetMin("Made/Up",0)'), 0);
});

test("speed: a 500 flight link across the world and the years opens, scrubs and plays within the old limits", () => {
  // A wall-clock limit fails on a busy machine, not only on a slow program: take the best of up to 3 runs and stop at the first one under the limit.
  // The limit itself is unchanged, so a real slowdown (every run slow) still fails.
  const LIMIT = 4000;
  const best = (fn) => { let b = Infinity; for (let i = 0; i < 3 && b >= LIMIT; i++) { const t = Date.now(); fn(); b = Math.min(b, Date.now() - t); } return b; };
  let app;
  const opened = best(() => {
    app = load({ now: NOW });
    const codes = app.run("AIRPORTS.map(r=>r[0])");
    const L = Array.from({ length: 500 }, (_, i) => fl(i % 3, codes[(i * 7) % codes.length], codes[(i * 13 + 5) % codes.length], new Date(Date.UTC(1990 + (i % 60), i % 12, 1 + (i % 27))).toISOString().slice(0, 10), "0" + (i % 10) + ":15", "1" + (i % 10) + ":45"));
    open(app, L);
    app.exec("sync(true);for(let k=0;k<30;k++){T=range()[0]+k*3;sync(false)}");
  });
  assert.ok(opened < LIMIT, "500 flights took " + opened + " ms");
  assert.ok(app.run("S.l.length") >= 400);
  const edited = best(() => app.exec("for(let k=0;k<200;k++){S.l[k].dt='0'+(k%9)+':00';derived()}"));
  assert.ok(edited < LIMIT, "edits took " + edited + " ms");
});
