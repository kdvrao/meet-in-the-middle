// Golden snapshots: the app's numbers and text, captured from the code BEFORE it was split into js/ files.
// They prove the split changed nothing. The data, time and flight snapshot (golden.json) stays for good and
// must never be regenerated to make a test pass. (The rendered HTML snapshot only proved the split and was removed in T2,
// which changes the HTML on purpose.) clean() output now also holds p[i].h; the probe below checks it is "" and compares the rest as before.
// To capture again from known-good code only: GOLDEN_WRITE=1 node --test test/golden.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load, SCRIPTS } = require("./harness");
const SPLIT = SCRIPTS.some((s) => s.src) ? false : "needs the split page (INDEX_HTML points at a single-file page)";

const FIX = path.join(__dirname, "fixtures");
const NOW = Date.UTC(2027, 0, 15, 12, 0, 0); // fixed clock: every run behaves as if it were this moment
const OLD = JSON.parse(fs.readFileSync(path.join(FIX, "old-trip.json"), "utf8"));
const WRITE = process.env.GOLDEN_WRITE === "1";

// made-up trips with no real data
const NO_FLIGHTS = { title: "Nothing booked", p: [{ n: "Sam", c: "#007afc", e: "🧔" }, { n: "Alex", c: "#228a56", e: "👩" }],
  ev: [{ n: "Picnic", d: "2027-01-20", e: "2027-01-22", m: "🥂" }, { n: "Concert", d: "2027-02-03", e: "", m: "🎵" }], l: [] };
const NEW_YEAR = { title: "New year", p: NO_FLIGHTS.p, ev: [],
  l: [{ w: 0, f: "New York", t: "Seattle", d: "2027-12-31", a: "2028-01-01", dt: "22:00", at: "01:30" },
      { w: 1, f: "Seattle", t: "Tampa", d: "2028-01-03", a: "2028-01-03", dt: "08:00", at: "15:00" }] };

const TEXTS = [
  "Confirmation ABC123\nSample Air SA 101  Mon 5 Feb 2027\nSEA 10:00 AM  to  ORD 4:05 PM\nTotal $212.40",
  "Demo Airways DA202\nDepart Denver (DEN) 09:00 on 2027-02-06\nArrive Chicago (ORD) 10:45\nFare $150.00\nDA203 13 Feb 2027 DEN 13:00 ORD 16:30",
  "DL 1234 Feb 20 ATL 6:15 AM MIA 8:00 AM $99.00\nUA 55 Mar 2, 2027 SFO 11:00 PM SEA 1:20 AM",
];
const DATE_TEXTS = ["2027-02-05 and 2027-13-40", "Feb 5, 2027", "5 Feb 2027", "June 3", "3rd of may 2027", "Sat 7 Mar", "Dec 31", "on 05 FEB, 2027"];

const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")"; // a trip as code for the app's scope
// Everything below runs in the app's own scope. `tripJson` is plain JSON text for a trip (or "sample()").
const probe = (app, tripExpr) => app.run(`(()=>{
  const c=clean(${tripExpr});
  /* release 2 added p[i].h (home city, "" when unset). Prove it is empty, then take it off so every other value, including the share link, is compared exactly as before. */
  if(c.p.some(p=>p.h!==""))throw new Error("an old trip must open with an empty home");
  c.p.forEach(p=>{delete p.h});
  const cleaned=JSON.parse(JSON.stringify(c)); S=c; norm();
  const [a,b]=range(), at=i=>a+(b-a)*i/19+.37, ix=w=>w&&w.leg?{leg:S.l.indexOf(w.leg),p:w.p}:w;
  const ts=[...Array(20).keys()].map(at);
  return {cleaned, norm:JSON.parse(JSON.stringify(S)), range:[a,b], ref:ref(), noFl:noFl(), span:span(),
    flights:S.l.map(l=>({abs0:abs(l,0),abs1:abs(l,1),hrs:hrs(l),win:win(l),no:legNo(l)})),
    legs:[0,1].map(i=>legsOf(i).map(l=>S.l.indexOf(l))),
    where:ts.map(t=>[t,ix(where(0,t)),ix(where(1,t))]),
    together:(()=>{let n=0;for(let d=a-1;d<=b+1;d++){const x=where(0,d+.9999),y=where(1,d+.9999),c0=x&&(x.city||x.leg.t),c1=y&&(y.city||y.leg.t);if(c0&&c0===c1)n++}return n})(),
    enc:enc()};
})()`);

function snapshot() {
  const app = load({ now: NOW });
  const snap = { trips: {}, parse: [], dates: [] };
  snap.trips.old = probe(app, lit(OLD));
  snap.trips.sample = probe(app, "sample()");
  snap.trips.noFlights = probe(app, lit(NO_FLIGHTS));
  snap.trips.newYear = probe(app, lit(NEW_YEAR));
  snap.parse = [0, 1].flatMap((who) => TEXTS.map((t) => app.run(`parseTxt(${JSON.stringify(t)},${who})`)));
  snap.dates = DATE_TEXTS.map((t) => app.run(`dates(${JSON.stringify(t)})`));
  snap.misc = app.run(`({esc:esc("<a href=\\"x\\">&'"),t12:["",'09:05','13:30','00:00'].map(t12),dur:dur(5.75),money:money(1234.5),fd:fd("2027-02-05")})`);
  return snap;
}

// Release 2 (T3) changed the app in exactly two ways that show up in the old snapshot. golden.json itself is NOT regenerated; the two
// differences are written out here, so every other number and string must still match the old code exactly.
const CODE = { Atlanta: "ATL", Montreal: "YUL", Tampa: "TPA", "New York": "JFK", Toronto: "YYZ", Chicago: "ORD", "Los Angeles": "LAX", Miami: "MIA", Boston: "BOS",
  Dallas: "DFW", Denver: "DEN", Seattle: "SEA", "San Francisco": "SFO", Vancouver: "YVR", "Washington DC": "DCA", Houston: "IAH", "San Antonio": "SAT" };
function withExpectedDifferences(g) {
  const e = JSON.parse(JSON.stringify(g));
  // 1. Pasted flights name their airports by exact code (a pasted JFK is JFK, not "New York"), so f and t are the old city's code instead of its name.
  for (const flights of e.parse) for (const l of flights) { l.f = CODE[l.f]; l.t = CODE[l.t]; }
  // 2. Times now come from real clock rules. The old trip is flown in April, when every city it visits (Seattle, Chicago, Miami, Denver, Los Angeles,
  //    Toronto, New York) is on daylight time, one hour ahead of the fixed winter offsets the old code used. So for that trip only: the UTC hour of every
  //    take off and landing (abs0, abs1) is 1 hour smaller, and the reference offset (ref, Seattle) is 1 hour larger (-8 became -7). Both move together,
  //    so durations (hrs), the reference-clock windows (win), where each person is, days together and the share link do not change.
  //    The sample trip (February), the new-year trip (December and January) and the trip with no flights are in standard time: no difference.
  const o = e.trips.old;
  o.ref += 1;
  for (const f of o.flights) { f.abs0 -= 1; f.abs1 -= 1; }
  // 3. Design option C: the example trip's two people are coral and sky blue instead of blue and green.
  const col = (t) => t.replace(/#007afc/g, "#ff7a66").replace(/#228a56/g, "#4db4f5");
  const sm = JSON.parse(col(JSON.stringify(e.trips.sample)));
  sm.enc = Buffer.from(col(Buffer.from(sm.enc, "base64url").toString()), "utf8").toString("base64url");
  e.trips.sample = sm;
  return e;
}
function check(file, actual) {
  const p = path.join(FIX, file);
  const json = JSON.parse(JSON.stringify(actual)); // what a file would hold (NaN and undefined become null)
  if (WRITE) { fs.writeFileSync(p, JSON.stringify(json, null, 1) + "\n"); return; }
  assert.deepStrictEqual(json, withExpectedDifferences(JSON.parse(fs.readFileSync(p, "utf8"))));
}

test("golden: data, times, windows, share link, pasted text and dates match the old code", () => {
  check("golden.json", snapshot());
});

test("golden: the snapshot covers the date parsing and a trip with no flights", () => {
  const g = JSON.parse(fs.readFileSync(path.join(FIX, "golden.json"), "utf8"));
  assert.ok(g.dates.length >= 8 && g.dates.some((d) => d.length > 0));
  assert.ok(g.parse.some((r) => r.length > 0));
  assert.deepStrictEqual(g.trips.noFlights.flights, []);
  assert.ok(g.trips.noFlights.range[1] > g.trips.noFlights.range[0]);
  assert.strictEqual(g.trips.old.flights.length, 8);
});

test("a js file that fails to load shows a short message and never writes to storage", { skip: SPLIT }, () => {
  for (const f of ["js/land.js", "js/data.js", "js/airports.js", "js/core.js"]) {
    const app = load({ omit: [f], storage: { "mitm.trips": "[]" } });
    assert.match(app.body.innerHTML, /could not load all of its files/, f);
    assert.ok(app.errors.length >= 1, f); // a later script may fail too, as in a browser
    app.emit("window", "pagehide");
    app.emit("document", "visibilitychange");
    assert.deepStrictEqual(app.writes, [], f + ": wrote to storage");
    assert.strictEqual(app.storage.get("mitm.trips"), "[]");
  }
});

test("harness: a missing script file fails loudly, and a single-file page still loads", { skip: SPLIT }, () => {
  const { execFileSync } = require("node:child_process");
  const os = require("node:os");
  const { HTML, FILE } = require("./harness");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mitm-harness-"));
  const run = (page) => {
    fs.writeFileSync(path.join(dir, "page.html"), page);
    return execFileSync(process.execPath, ["-e", `const h=require(${JSON.stringify(path.join(__dirname, "harness.js"))}).load();console.log(h.run("clean(sample()).l.length"))`],
      { env: { ...process.env, INDEX_HTML: path.join(dir, "page.html") }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  };
  try {
    fs.cpSync(path.join(path.dirname(FILE), "js"), path.join(dir, "js"), { recursive: true });
    assert.throws(() => run(HTML.replace(/js\/core\.js\?v=\d+/, "js/nope.js?v=1")), /script file is missing: js\/nope\.js/);
    // single file: every js file pasted into one inline script, like the old page
    const base = path.dirname(FILE);
    let page = HTML;
    for (const n of ["land", "data", "airports", "core"]) page = page.replace(new RegExp(`<script src="js/${n}\\.js[^"]*"></script>`), "");
    const js = ["land", "data", "airports", "core"].map((n) => fs.readFileSync(path.join(base, "js", n + ".js"), "utf8")).join("");
    page = page.replace("<script>", () => "<script>\n" + js);
    assert.strictEqual(run(page).trim(), "4");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});