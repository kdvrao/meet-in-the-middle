// T2: an optional home city per person, and one days-together function. All trips here are made up.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { load, b64url } = require("./harness");

const FIX = path.join(__dirname, "fixtures");
const OLD = JSON.parse(fs.readFileSync(path.join(FIX, "old-trip.json"), "utf8"));
const GOLD = JSON.parse(fs.readFileSync(path.join(FIX, "golden.json"), "utf8"));
const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);
const DAYMS = 864e5;
const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const P = (n, h) => ({ n, c: "#007afc", e: "🧔", ...(h === undefined ? {} : { h }) });
const fl = (w, f, t, d, dt = "08:00", at = "11:00") => ({ w, f, t, d, a: d, dt, at, al: "Sample Air", fn: "SA1", fare: "", px: 0, bk: "", note: "", u: "" });
const trip = (p, l, ev = []) => ({ title: "Made-up", tc: "#d5dae2", p, ev, l });
const open = (app, t) => app.exec(`S=clean(${lit(t)});norm()`);
const dn = (s) => Date.parse(s + "T00:00:00Z") / DAYMS;

// A flies Seattle to Denver on Mar 1 and back on Mar 5. B lives in Denver and has no flights.
const VISIT = trip([P("Sam"), P("Alex", "Denver")], [fl(0, "Seattle", "Denver", "2027-03-01"), fl(0, "Denver", "Seattle", "2027-03-05", "10:00", "12:00")]);

test("a visitor and a person at home with no flights: days together are the days the visitor is in the home city", () => {
  const app = load({ now: NOW });
  open(app, VISIT);
  const r = app.run("(()=>{const[a,b]=range();const x=daysTogether(S,a,b);return{total:x.total,days:x.perDay.filter(d=>d.together).map(d=>iso(d.n))}})()");
  assert.deepStrictEqual(r.days, ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04"]);
  assert.strictEqual(r.total, 4);
});

test("no flights and no home: zero days together, and needsHome says who to ask", () => {
  const app = load({ now: NOW });
  open(app, trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")]));
  assert.strictEqual(app.run("(()=>{const[a,b]=range();return daysTogether(S,a,b).total})()"), 0);
  assert.strictEqual(app.run("needsHome(1)"), true);
  assert.strictEqual(app.run("needsHome(0)"), false);
  open(app, trip([P("Sam"), P("Alex")], []));
  assert.strictEqual(app.run("needsHome(0)||needsHome(1)"), false); // nobody flies: nothing to ask for
  open(app, trip([P("Sam"), P("Alex", "Denver")], [fl(0, "Seattle", "Denver", "2027-03-01")]));
  assert.strictEqual(app.run("needsHome(1)"), false); // a home is set
});

test("old trips open with an empty home and identical flights", () => {
  const app = load({ now: NOW });
  open(app, OLD);
  assert.deepStrictEqual(app.run("S.p.map(p=>p.h)"), ["", ""]);
  assert.deepStrictEqual(app.run("S.l"), GOLD.trips.old.cleaned.l);
  // everything except the new field is exactly what the old code produced
  assert.deepStrictEqual(app.run("S.p.map(({h,...r})=>r)"), GOLD.trips.old.cleaned.p);
});

test("bad home values give an empty home and never drop the rest of the person", () => {
  const app = load({ now: NOW });
  const bad = ["<img onerror=1>", "__proto__", "constructor", "toString", "hasOwnProperty", 5, null, true, ["Denver"], { Denver: 1 }, "denver", " Denver", "", "x".repeat(100000)];
  for (const h of bad) {
    open(app, trip([{ n: "Sam", c: "#ff0000", e: "🦊", h }, P("Alex")], []));
    assert.deepStrictEqual(app.run("S.p[0]"), { n: "Sam", c: "#ff0000", e: "🦊", h: "" }, JSON.stringify(h).slice(0, 40));
  }
  open(app, trip([{ n: "Sam", c: "#ff0000", e: "🦊", h: "Denver" }, P("Alex")], []));
  assert.strictEqual(app.run("S.p[0].h"), "Denver");
});

test("a one-way visit leaves the person at the destination", () => {
  const app = load({ now: NOW });
  open(app, trip([P("Sam"), P("Alex", "Denver")], [fl(0, "Seattle", "Denver", "2027-03-01")]));
  assert.deepStrictEqual(app.run("whereAt(0,range()[1]+30)"), { city: "Denver" });
  const r = app.run("(()=>{const[a,b]=range();const x=daysTogether(S,a,b);return[x.total,b-day('2027-03-01')]})()");
  assert.strictEqual(r[0], r[1] + 1); // Mar 1 to the last day of the range
});

test("both people with the same home and no flights: zero, no crash", () => {
  const app = load({ now: NOW });
  open(app, trip([P("Sam", "Denver"), P("Alex", "Denver")], []));
  const r = app.run("(()=>{const[a,b]=range();const x=daysTogether(S,a,b);return{t:x.total,n:x.perDay.length,c:x.perDay[0].c0}})()");
  assert.strictEqual(r.t, 0);
  assert.ok(r.n > 0);
  assert.strictEqual(r.c, "Denver");
});

test("a home that differs from the first departure city: at home until the flight leaves, no invented travel", () => {
  const app = load({ now: NOW });
  open(app, trip([P("Sam", "Boston"), P("Alex", "Seattle")], [fl(0, "Seattle", "Denver", "2027-03-01"), fl(0, "Denver", "Seattle", "2027-03-05")]));
  assert.deepStrictEqual(app.run("whereAt(0,win(S.l[0])[0]-3)"), { city: "Boston" });
  assert.strictEqual(app.run("whereAt(0,win(S.l[0])[0]+.01).leg.fn"), "SA1"); // in the air: the flight itself, from the departure city
  assert.deepStrictEqual(app.run("whereAt(0,win(S.l[0])[1]+.2)"), { city: "Denver" });
  // Sam is in Boston until the plane leaves, Alex is in Seattle: together only once Sam is back in Seattle on Mar 5
  const days = app.run("(()=>{const[a,b]=range();return daysTogether(S,a,b).perDay.filter(d=>d.together).map(d=>iso(d.n))})()");
  assert.ok(!days.includes("2027-02-28") && !days.includes("2027-03-01"));
  assert.ok(days.includes("2027-03-05"));
});

test("with no home set, where and whereAt agree everywhere (old trips are unchanged)", () => {
  const app = load({ now: NOW });
  for (const t of [OLD, trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")])]) {
    open(app, t);
    const r = app.run("(()=>{const[a,b]=range(),o=[];for(let t=a-5;t<=b+5;t+=.37)for(const i of[0,1]){const x=JSON.stringify(where(i,t)),y=JSON.stringify(whereAt(i,t));if(x!==y)o.push([i,t,x,y])}return o})()");
    assert.deepStrictEqual(r, []);
  }
});

test("the total matches the old inline count for old trips and the sample", () => {
  const app = load({ now: NOW });
  for (const expr of [lit(OLD), "sample()"]) {
    app.exec(`S=clean(${expr});norm()`);
    const r = app.run(`(()=>{const[a,b]=range();let n=0;for(let d=a;d<=b;d++){const x=where(0,d+.9999),y=where(1,d+.9999),c0=x&&(x.city||x.leg.t),c1=y&&(y.city||y.leg.t);if(c0&&c0===c1)n++}return[n,daysTogether(S,a,b).total]})()`);
    assert.strictEqual(r[1], r[0]);
    assert.ok(r[0] > 0);
  }
});

test("a trip longer than 750 days counts every day together but draws only the cut range, and stays fast", () => {
  const app = load({ now: NOW });
  const t = trip([P("Sam"), P("Alex", "Denver")], [fl(0, "Seattle", "Denver", "2000-01-01"), fl(0, "Denver", "Seattle", "2190-01-01")]);
  open(app, t);
  const t0 = Date.now();
  const r = app.run("(()=>{const[a,b]=range();const x=daysTogether(S,a,b);return{n:x.perDay.length,total:x.total,cut:derived().cut}})()");
  assert.ok(Date.now() - t0 < 3000, "took " + (Date.now() - t0) + "ms");
  assert.strictEqual(r.cut, true);
  assert.ok(r.n <= 752);
  assert.strictEqual(r.total, dn("2190-01-01") - dn("2000-01-01"));
});

// the plain slow version: ask whereAt() for every day, as the first version of daysTogether did.
// Changed in the final review (finding 2): a day is also not together when someone is in the air at its end, unless both are on the same flight (the same leg object).
const SLOW = `(a,b)=>{const f=S.l.length?derived().full:null,lo=f?Math.min(a,f[0]):a,hi=f?Math.max(b,f[1]):b,perDay=[];let total=0;
const end=(i,t)=>{const w=whereAt(i,t);return w?(w.city||w.leg.t):""},air=(i,t)=>{const w=whereAt(i,t);return w&&w.leg||null};
for(let d=lo;d<=hi;d++){const inV=d>=a&&d<=b,inF=f&&d>=f[0]&&d<=f[1];if(!inV&&!inF)continue;const c0=end(0,d+.9999),c1=end(1,d+.9999),together=!!S.l.length&&sameCity(c0,c1)&&air(0,d+.9999)===air(1,d+.9999);
if(together&&inF)total++;if(inV)perDay.push({n:d,together,c0,c1})}return{perDay,total}}`;

test("the one-pass daysTogether equals the slow day-by-day version on many random trips", () => {
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const cities = ["Atlanta", "Boston", "Chicago", "Denver", "Miami", "Seattle", "Tampa"];
  const app = load({ now: NOW });
  for (let k = 0; k < 150; k++) {
    const n = rnd(9), l = [];
    for (let i = 0; i < n; i++) {
      const d0 = Date.UTC(2027, 0, 1) + rnd(rnd(3) === 0 ? 400 : 12) * DAYMS, d = new Date(d0).toISOString().slice(0, 10);
      const on = rnd(4) === 0, t0 = rnd(5) === 0 ? "" : String(rnd(24)).padStart(2, "0") + ":" + String(rnd(60)).padStart(2, "0");
      const t1 = rnd(5) === 0 ? "" : String(rnd(24)).padStart(2, "0") + ":" + String(rnd(60)).padStart(2, "0");
      l.push(fl(rnd(3), cities[rnd(7)], cities[rnd(7)], d, t0, t1), on ? {} : null);
      l[l.length - 2].a = new Date(d0 + (on ? DAYMS : 0)).toISOString().slice(0, 10);
      l.pop();
    }
    const home = () => (rnd(3) === 0 ? "" : cities[rnd(7)]);
    open(app, trip([P("A", home()), P("B", home())], l.filter((x) => x.f !== x.t || rnd(2))));
    const r = app.run(`(()=>{const slow=${SLOW},[a,b]=range(),out=[];for(const[x,y]of[[a,b],[a-9,b+9],[a+1,a+3]]){const s=slow(x,y),f=daysTogether(S,x,y);out.push(JSON.stringify(s)===JSON.stringify(f))}return out})()`);
    assert.deepStrictEqual(r, [true, true, true], "random trip " + k);
  }
});

test("500 flights spread over 1900 to 2199 with both homes set open fast", () => {
  const app = load({ now: NOW });
  const names = ["Atlanta", "Boston", "Chicago", "Denver", "Miami"], l = [];
  for (let i = 0; i < 500; i++) { const d = `${1900 + Math.floor(i * 299 / 500)}-${String(1 + (i % 12)).padStart(2, "0")}-10`; l.push(fl(i % 3, names[i % 5], names[(i + 1) % 5], d)); }
  open(app, trip([P("A", "Boston"), P("B", "Miami")], l));
  const t0 = Date.now();
  app.exec("{const s=span();daysTogether(S,s.a2,s.b2)}");
  const ms = Date.now() - t0;
  assert.ok(ms < 1500, "daysTogether took " + ms + "ms"); // about 20 ms in practice; the day-by-day version took 650 ms
  const slow = app.run(`(()=>{const s=span(),x=(${SLOW})(s.a2,s.b2);return x.total===daysTogether(S,s.a2,s.b2).total})()`);
  assert.strictEqual(slow, true);
});

test("changing a home in place never shows a stale result", () => {
  const app = load({ now: NOW });
  open(app, trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01"), fl(0, "Denver", "Seattle", "2027-03-05", "10:00", "12:00")]));
  const tot = () => app.run("(()=>{const[a,b]=range();return daysTogether(S,a,b).total})()");
  assert.strictEqual(tot(), 0);
  app.exec('S.p[1].h="Denver"');
  assert.strictEqual(tot(), 4);
  app.exec('S.p[1].h="Seattle"');
  assert.ok(tot() > 0 && tot() !== 4, "home Seattle: the days before the first flight and after the last one");
  app.exec('S.p[1].h=""');
  assert.strictEqual(tot(), 0);
});

test("the strip highlight, the KPI and the total agree, the line shows only when needed", () => {
  const app = load({ now: NOW });
  open(app, trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01"), fl(0, "Denver", "Seattle", "2027-03-05", "10:00", "12:00")]));
  app.exec("T=range()[0]+1.5;drawStrip();sync(true)");
  assert.match(app.el("scroll"), /Add a home city for Alex to count days together\./);
  assert.doesNotMatch(app.el("scroll"), /Add a home city for Sam/);
  assert.match(app.el("scroll"), /<b>0<\/b><span>days together/);
  app.exec('S.p[1].h="Denver";drawStrip();drawSide()');
  const side = app.el("scroll"), strip = app.el("strip");
  assert.doesNotMatch(side, /Add a home city/);
  assert.match(side, /<b>4<\/b><span>days together/);
  assert.strictEqual((strip.match(/class="dc t[ "]/g) || []).length, 4);
  assert.match(side, /<input[^>]*id="ap-h1"[^>]*data-ap="h1"/); // the home uses the same search picker as the flight sheet
  assert.match(side, /<label[^>]*for="ap-h1"[^>]*><span[^>]*>Home city for Alex<\/span><input/); // a label people can read
  assert.match(side, /data-ap="h1"[^>]*value="DEN Denver"/); // an old city name shows as its airport and city
});

test("view-only trips show the home as text and have no control or prompt", () => {
  const app = load({ now: NOW });
  open(app, trip([P("Sam"), P("Alex", "Denver")], [fl(0, "Seattle", "Denver", "2027-03-01")]));
  app.exec("RO=true;T=range()[0]+1.5;sync(true)");
  assert.doesNotMatch(app.el("scroll"), /<select|data-ap="h/);
  assert.match(app.el("scroll"), /Alex[^<]*<\/span><span[^>]*>Denver/);
  open(app, trip([P("Sam"), P("Alex")], [fl(0, "Seattle", "Denver", "2027-03-01")]));
  app.exec("drawSide()");
  assert.doesNotMatch(app.el("scroll"), /Add a home city/);
});

test("names and homes are escaped, and a long name cannot break the line", () => {
  const app = load({ now: NOW });
  open(app, trip([P('<img src=x onerror="1">'), P("W".repeat(300))], [fl(0, "Seattle", "Denver", "2027-03-01")]));
  app.exec("T=range()[0]+1.5;sync(true)");
  assert.doesNotMatch(app.el("scroll"), /<img/);
  assert.match(app.el("scroll"), /&lt;img src=x onerror=&quot;1&quot;&gt;/);
});

test("changing a home in the panel updates the map, status and strip, and is saved", () => {
  const app = load({ now: NOW });
  open(app, trip([P("Sam"), P("Alex")], []));
  app.exec("T=range()[0]+1.5;sync(true)");
  assert.doesNotMatch(app.el("stat"), /Denver/);
  app.exec('cbPick("h1","Denver")'); // what picking a result does; a new home is stored as the airport code
  assert.strictEqual(app.run("S.p[1].h"), "DEN");
  assert.match(app.el("stat"), /Alex<\/b> Denver/);
  assert.match(app.el("mid"), /data-c="DEN"/);
  app.exec('setHome(1,"<b>")');
  assert.strictEqual(app.run("S.p[1].h"), "");
});

test("share links carry the home; old links still open; the old page opens a new link", () => {
  const app = load({ now: NOW });
  open(app, VISIT);
  const link = app.run("enc()");
  assert.strictEqual(app.run(`clean(dec(${JSON.stringify(link)})).p[1].h`), "Denver");
  const oldLink = load({ now: NOW, hash: "#t=" + b64url(OLD) });
  assert.deepStrictEqual(oldLink.run("S.p.map(p=>p.h)"), ["", ""]);
  assert.strictEqual(oldLink.run("S.l.length"), 8);
  // the page as it is on main (before this feature) must open a link that has a home in it
  let oldPage;
  // release 1 as published (single file). It was "main", which stopped being release 1 when release 2 went live.
  try { oldPage = execFileSync("git", ["show", "9a20051:index.html"], { cwd: path.join(__dirname, ".."), encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] }); } catch { return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mitm-oldpage-"));
  try {
    fs.writeFileSync(path.join(dir, "old.html"), oldPage);
    const out = execFileSync(process.execPath, ["-e", `const h=require(${JSON.stringify(path.join(__dirname, "harness.js"))}).load({hash:${JSON.stringify("#t=" + link)}});console.log(JSON.stringify([h.run("RO"),h.run("S.l.length"),h.run("S.p[1].n")]))`],
      { env: { ...process.env, INDEX_HTML: path.join(dir, "old.html") }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    assert.deepStrictEqual(JSON.parse(out), [true, 2, "Alex"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
