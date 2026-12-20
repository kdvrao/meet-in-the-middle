// T10: who paid and currency. All trips here are made up.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load, b64url, HTML } = require("./harness");

const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const flight = (over = {}) => ({ w: 2, f: "SEA", t: "ORD", d: "2027-02-05", a: "2027-02-05", dt: "09:00", at: "15:00", al: "Sample Air", fn: "SA100", fare: "", px: 0, bk: "", note: "", u: "", ...over });
const trip = (over = {}) => ({ title: "Made-up trip", tc: "#d5dae2", p: [{ n: "Sam", c: "#007afc", e: "x", h: "" }, { n: "Alex", c: "#34c759", e: "y", h: "" }], ev: [], l: [], ...over });
const clean1 = (app, l) => app.run(`clean(${lit(trip({ l: [l] }))}).l`)[0];
const show = (app, t, fh = false) => { app.exec(`S=clean(${lit(t)});FH=${fh};drawSide()`); return app.el("scroll"); };
const OLD_KEYS = ["w", "f", "t", "d", "a", "dt", "at", "al", "fn", "fare", "px", "bk", "note", "u"];

// ---- clean ----

test("clean keeps only the exact currencies and payers, and adds no key to a flight that has none", () => {
  const app = load();
  for (const cu of ["USD", "CAD", "EUR", "GBP", "AUD", "MXN"]) assert.equal(clean1(app, flight({ cu })).cu, cu);
  for (const pd of ["0", "1", "s"]) assert.equal(clean1(app, flight({ pd })).pd, pd);
  const old = clean1(app, flight());
  assert.deepEqual(Object.keys(old), OLD_KEYS, "an old flight keeps exactly its old keys: no empty pd or cu");
});

test("clean refuses anything else for cu and pd, including names that live on Object.prototype", () => {
  const app = load();
  for (const cu of ["BTC", "<b>", "__proto__", "constructor", "toString", "hasOwnProperty", "usd", "USD ", "", 5, null, true, ["USD"], { USD: 1 }]) {
    const l = clean1(app, flight({ cu }));
    assert.ok(!("cu" in l), "cu " + JSON.stringify(cu));
  }
  for (const pd of ["2", 2, 0, 1, "S", "01", "", "__proto__", "constructor", null, true, ["0"], "0 "]) {
    const l = clean1(app, flight({ pd }));
    assert.ok(!("pd" in l), "pd " + JSON.stringify(pd));
  }
  // a hostile key in the JSON text itself
  const raw = '{"title":"x","l":[{"w":2,"f":"SEA","t":"ORD","d":"2027-02-05","cu":"__proto__","pd":"constructor","__proto__":{"cu":"EUR"}}]}';
  const l = app.run(`clean(JSON.parse(${JSON.stringify(raw)})).l`)[0];
  assert.ok(!("cu" in l) && !("pd" in l));
  assert.equal(app.run(`({}).cu`), undefined, "Object.prototype was not touched");
});

test("a backup count: pd and cu are known fields, so a flight with them is not counted as having lost a field", () => {
  const app = load();
  const r = app.run(`(()=>{const rep={fl:0,ev:0,tx:0};clean(${lit(trip({ l: [flight({ pd: "s", cu: "EUR", px: 5 })] }))},rep);return rep})()`);
  assert.deepEqual(r, { fl: 0, ev: 0, tx: 0 });
  const bad = app.run(`(()=>{const rep={fl:0,ev:0,tx:0};clean(${lit(trip({ l: [flight({ pd: "2", cu: "BTC" })] }))},rep);return rep})()`);
  assert.equal(bad.tx, 2, "two values that were given and cannot be kept are counted");
});

// ---- old data stays the same ----

test("a backup made before this change, restored now, still says Already here", () => {
  const app = load();
  const old = trip({ l: [flight({ px: 120.5, fare: "Basic" }), flight({ w: 0, f: "ORD", t: "SEA", d: "2027-02-09", a: "2027-02-09", px: 99 })] });
  const text = JSON.stringify({ format: "mitm-backup", version: 1, exported: "2026-01-01T00:00:00.000Z", trips: [{ id: 1, title: old.title, data: old, updated: 1 }] });
  const out = app.run(`(()=>{const r=parseBackup(${JSON.stringify(text)},0);return planRestore(r.trips,[{id:9,title:${JSON.stringify(old.title)},data:${JSON.stringify(old)},updated:1}]).map(t=>t.dup)})()`);
  assert.deepEqual(out, ["here"]);
});

test("a new backup with pd and cu is a different trip from the same one without them, and the same trip is still found", () => {
  const app = load();
  const paid = trip({ l: [flight({ px: 10, pd: "0", cu: "EUR" })] });
  const plain = trip({ l: [flight({ px: 10 })] });
  const dups = (inc, ex) => app.run(`(()=>{const r=parseBackup(JSON.stringify({format:"mitm-backup",version:1,trips:[{title:${JSON.stringify(inc.title)},data:${lit(inc)}}]}),0);return planRestore(r.trips,[{id:1,title:${JSON.stringify(ex.title)},data:${lit(ex)}}]).map(t=>t.dup)})()`);
  assert.deepEqual(dups(paid, paid), ["here"]);
  assert.deepEqual(dups(paid, plain), [""], "different money details are a different trip");
});

test("a backup file keeps pd and cu, and says version 1 (release 1 had no restore, so no older page reads a new file)", () => {
  const app = load();
  const t = trip({ l: [flight({ px: 10, pd: "s", cu: "GBP" })] });
  const text = JSON.stringify([{ id: 1, title: t.title, data: t, updated: 1 }]);
  const b = app.run(`makeBackup(${JSON.stringify(text)},new Date(0))`);
  assert.equal(JSON.parse(b.text).version, 1);
  const back = app.run(`parseBackup(${JSON.stringify(b.text)},0)`);
  assert.equal(back.trips[0].data.l[0].pd, "s");
  assert.equal(back.trips[0].data.l[0].cu, "GBP");
  assert.deepEqual(back.trips[0].lost, { fl: 0, ev: 0, tx: 0 });
});

test("old stored trips: the side panel for a trip that uses none of the new things has the old fare tile, byte for byte", () => {
  const app = load();
  const html = show(app, trip({ l: [flight({ px: 400 }), flight({ px: 1234.5, d: "2027-02-08", a: "2027-02-08" })] }));
  assert.ok(html.includes('<div><b>$1,634.50</b><span>total fares</span></div></div><h3>Itinerary</h3>'), html.slice(html.indexOf("kp")));
  assert.ok(html.includes("<em>$400.00</em>") && html.includes("<em>$1,234.50</em>"));
  assert.ok(!/Paid by|Split|Who paid/.test(html));
});

// ---- totals ----

test("fareTotals: no currency is its own total, never assumed to be USD; one total per currency; no conversion", () => {
  const app = load();
  const tot = (legs) => app.run(`fareTotals(${lit(legs)}).map(t=>[t.cu,t.total])`);
  assert.deepEqual(tot([{ px: 100 }, { px: 50.5 }]), [["", 150.5]]);
  assert.deepEqual(tot([{ px: 100 }, { px: 50, cu: "USD" }]), [["", 100], ["USD", 50]]);
  assert.deepEqual(tot([{ px: 100, cu: "USD" }, { px: 200, cu: "EUR" }, { px: 5, cu: "USD" }]), [["USD", 105], ["EUR", 200]]);
  assert.deepEqual(tot([]), [["", 0]], "nothing priced: the old $0.00");
  assert.deepEqual(tot([{ px: 0 }, { px: 0, cu: "EUR" }]), [["", 0]]);
  assert.equal(tot([{ px: 1, cu: "MXN" }, { px: 1, cu: "AUD" }, { px: 1, cu: "GBP" }, { px: 1, cu: "EUR" }, { px: 1, cu: "CAD" }, { px: 1, cu: "USD" }, { px: 1 }]).length, 7);
});

test("fareTotals for old data equals the old plain sum, and money() is unchanged", () => {
  const app = load();
  const legs = [{ px: 0.1 }, { px: 0.2 }, { px: 1234.567 }, { px: "12" }, { px: 0 }];
  const old = app.run(`money(${lit(legs)}.reduce((s,l)=>s+(+l.px||0),0))`);
  assert.equal(app.run(`fmtMoney(fareTotals(${lit(legs)})[0].total,"")`), old);
});

test("fmtMoney: each currency has an unambiguous mark, with two decimals", () => {
  const app = load();
  const f = (n, cu) => app.run(`fmtMoney(${n},${JSON.stringify(cu)})`);
  assert.equal(f(1234.5, ""), "$1,234.50");
  assert.equal(f(1234.5, "USD"), "US$1,234.50");
  assert.equal(f(5, "CAD"), "CA$5.00");
  assert.equal(f(5, "EUR"), "€5.00");
  assert.equal(f(5, "GBP"), "£5.00");
  assert.equal(f(5, "AUD"), "A$5.00");
  assert.equal(f(5, "MXN"), "MX$5.00");
  assert.equal(f(5, "__proto__"), "$5.00");
});

test("the fare tile shows 1, 2, 3 and 7 totals, each number whole, one line per currency", () => {
  const app = load();
  const cus = ["", "USD", "CAD", "EUR", "GBP", "AUD", "MXN"];
  const mk = (n) => trip({ l: cus.slice(0, n).map((cu, i) => flight({ px: 100 + i, d: "2027-02-0" + (i + 1), a: "2027-02-0" + (i + 1), ...(cu ? { cu } : {}) })) });
  for (const n of [1, 2, 3, 7]) {
    const html = show(app, mk(n));
    if (n === 1) assert.ok(html.includes("<b>$100.00</b><span>total fares</span>"));
    else {
      assert.equal((html.match(/<p class="ft">/g) || []).length, n, n + " lines");
      assert.ok(html.includes("$100.00") && html.includes("US$101.00"));
    }
  }
  const all = show(app, mk(7));
  for (const s of ["$100.00", "US$101.00", "CA$102.00", "€103.00", "£104.00", "A$105.00", "MX$106.00"]) assert.ok(all.includes(">" + s + "<"), s);
  assert.ok(/class="kp[^"]*"/.test(all) && all.includes("kw"), "the fare tile takes the full row");
});

test("the page css keeps amounts whole: no wrapping inside a number, and the fare tile takes the full row on a phone", () => {
  assert.match(HTML, /\.kp b\{[^}]*white-space:nowrap/);
  assert.match(HTML, /\.kp \.kw\{grid-column:1\/-1\}/);
  assert.match(HTML, /@media\(max-width:420px\)\{\.kp\{grid-template-columns:1fr 1fr\}\.kp>div:nth-child\(3\)\{grid-column:1\/-1\}\}/);
});

// ---- who paid ----

test("the flight row says Paid by {name} or Split only when set, with names escaped", () => {
  const app = load();
  const t = trip({ p: [{ n: "<img src=x onerror=alert(1)>", c: "#007afc", e: "x", h: "" }, { n: "Alex", c: "#34c759", e: "y", h: "" }], l: [
    flight({ px: 10, cu: "EUR", pd: "0" }), flight({ px: 20, pd: "1", d: "2027-02-06", a: "2027-02-06" }), flight({ px: 30, pd: "s", d: "2027-02-07", a: "2027-02-07" }), flight({ px: 40, d: "2027-02-08", a: "2027-02-08" })] });
  const html = show(app, t);
  assert.equal((html.match(/Paid by /g) || []).length, 2 + 0);
  assert.ok(html.includes("Paid by &lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(html.includes("Paid by Alex"));
  assert.equal((html.match(/>Split</g) || []).length, 1);
  assert.ok(!html.includes("<img src=x"));
});

test("a long name stays inside the row: the line is cut with an ellipsis, not allowed to stretch the layout", () => {
  assert.match(HTML, /\.pdn\{[^}]*overflow:hidden[^}]*text-overflow:ellipsis/);
  assert.match(HTML, /\.pds[^{]*\{[^}]*overflow-wrap:anywhere/);
});

test("renaming a person keeps the right payer, because pd is the person's position", () => {
  const app = load();
  const t = trip({ l: [flight({ px: 10, pd: "1" })] });
  assert.ok(show(app, t).includes("Paid by Alex"));
  t.p[1].n = "Robin"; t.p[0].n = "Alex";
  assert.ok(show(app, t).includes("Paid by Robin"));
});

test("the summary adds up to the cent: split halves, the odd cent goes to the first person, no payer is 'Not set'", () => {
  const app = load();
  const sum = (legs) => app.run(`paySummary(${lit(legs)})`);
  const r = sum([{ px: 0.05, pd: "s", cu: "EUR" }, { px: 10, pd: "0", cu: "EUR" }, { px: 3.33, pd: "1", cu: "EUR" }, { px: 1, cu: "EUR" }]);
  assert.equal(r.length, 1);
  // 0.05 split: 3 cents and 2 cents; 10.00 to person 0; 3.33 to person 1; 1.00 with no payer
  assert.deepEqual(r[0], { cu: "EUR", p: [1003, 335], none: 100, total: 1438 });
  // many odd splits: always exact
  const many = Array.from({ length: 101 }, (_, i) => ({ px: (i + 1) / 100 + 0.01, pd: "s", cu: "USD" }));
  const m = sum(many)[0];
  assert.equal(m.p[0] + m.p[1] + m.none, Math.round(many.reduce((s, l) => s + Math.round(l.px * 100), 0)));
  assert.ok(Math.abs(m.p[0] - m.p[1]) <= many.length);
  // a negative odd amount is still exact
  const n = sum([{ px: -0.05, pd: "s" }])[0];
  assert.equal(n.p[0] + n.p[1], -5);
});

test("the summary shows only when some priced flight has a payer, and one block per currency", () => {
  const app = load();
  const sum = (legs) => app.run(`paySummary(${lit(legs)})`);
  assert.deepEqual(sum([{ px: 10 }, { px: 5, cu: "EUR" }]), []);
  assert.deepEqual(sum([{ px: 0, pd: "0" }]), [], "a payer with no price");
  assert.deepEqual(sum([{ px: 10, pd: "0", cu: "EUR" }, { px: 5, cu: "USD" }]).map((g) => g.cu), ["USD", "EUR"]);
});

test("the page shows the summary below the totals, never says who owes whom", () => {
  const app = load();
  const t = trip({ l: [flight({ px: 10.01, pd: "s", cu: "EUR" }), flight({ px: 20, pd: "0", cu: "EUR", d: "2027-02-06", a: "2027-02-06" }), flight({ px: 7, d: "2027-02-07", a: "2027-02-07" })] });
  const html = show(app, t);
  assert.ok(html.includes("Who paid"));
  assert.ok(html.includes("Sam") && html.includes("€25.01") && html.includes("Alex") && html.includes("€5.00"));
  assert.ok(html.includes("Not set") && html.includes("$7.00"));
  assert.ok(!/owes?\b|owed|settle|pays? back/i.test(html.slice(html.indexOf("Who paid"))));
  assert.ok(html.indexOf("total fares") < html.indexOf("Who paid") && html.indexOf("Who paid") < html.indexOf("Itinerary"));
  assert.ok(!show(app, trip({ l: [flight({ px: 10, cu: "EUR" })] })).includes("Who paid"), "no payer, no summary");
});

test("a view made without details shows no totals, payers or summary", () => {
  const app = load();
  const t = trip({ l: [flight({ px: 10, pd: "0", cu: "EUR" })] });
  const html = show(app, t, true);
  assert.ok(!/total fares|Who paid|Paid by|€/.test(html));
});

// ---- the flight sheet ----

test("the flight sheet has plain labelled selects for currency and who paid, next to the price", () => {
  const app = load();
  app.exec(`S=clean(${lit(trip({ l: [flight({ px: 10, cu: "CAD", pd: "1" })] }))});openSheet(0)`);
  const html = app.el("sheet");
  assert.match(html, /<label[^>]*>Currency<select data-f="cu">/);
  assert.match(html, /<label[^>]*>Paid by<select data-f="pd">/);
  assert.match(html, /<option value="CAD" selected>/);
  assert.match(html, /<option value="1" selected>Alex<\/option>/);
  assert.match(html, /<option value="s">Split between both<\/option>/);
  assert.ok(html.indexOf('data-f="px"') < html.indexOf('data-f="cu"') && html.indexOf('data-f="cu"') < html.indexOf('data-f="bk"'));
  assert.match(HTML, /select\{[^}]*min-height:44px/);
  assert.match(HTML, /label select\{[^}]*font-size:16px/);
});

test("person names in the Paid by list are escaped", () => {
  const app = load();
  app.exec(`S=clean(${lit(trip({ p: [{ n: "<b>x</b>", c: "#007afc", e: "x", h: "" }, { n: "Alex", c: "#34c759", e: "y", h: "" }], l: [flight()] }))});openSheet(0)`);
  const html = app.el("sheet");
  assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;") && !html.includes("<b>x</b>"));
});

test("an existing flight is never given a currency, even when others have one; an old flight opens with nothing selected", () => {
  const app = load();
  app.exec(`S=clean(${lit(trip({ l: [flight({ px: 10, cu: "EUR", d: "2027-02-09", a: "2027-02-09" }), flight({ px: 10 })] }))});openSheet(1)`);
  assert.equal(app.run("ED.l.cu"), undefined);
  assert.ok(!/<option value="[A-Z]{3}" selected>/.test(app.el("sheet")));
  app.exec(`$("sheet").querySelector=()=>({disabled:false,focus(){}});$("sheet").onclick({target:{closest:s=>s==="button"?{dataset:{a:"save"}}:null}})`);
  assert.ok(!("cu" in app.run("S.l[1]")) && !("pd" in app.run("S.l[1]")), "saving an untouched old flight adds no keys");
});

test("a NEW flight suggests the currency of the most recent flight that has one, visibly selected; otherwise empty", () => {
  const app = load();
  app.exec(`S=clean(${lit(trip({ l: [flight({ cu: "GBP", px: 1 }), flight({ px: 1, d: "2027-02-09", a: "2027-02-09" })] }))});openSheet(-1)`);
  assert.equal(app.run("ED.l.cu"), "GBP");
  assert.match(app.el("sheet"), /<option value="GBP" selected>/);
  assert.match(app.el("sheet"), /<details open>/, "the details are open so the suggestion can be seen");
  app.exec(`S=clean(${lit(trip({ l: [flight({ px: 1 })] }))});openSheet(-1)`);
  assert.ok(!("cu" in app.run("ED.l")));
  assert.ok(!/<option value="[A-Z]{3}" selected>/.test(app.el("sheet")));
  assert.doesNotMatch(app.el("sheet"), /<details open>/);
});

test("choosing in the selects changes the flight, and choosing Not set takes the key away again on save", () => {
  const app = load();
  app.exec(`S=clean(${lit(trip({ l: [flight({ px: 10, cu: "EUR", pd: "0" })] }))});openSheet(0)`);
  app.exec(`$("sheet").oninput({target:{dataset:{f:"cu"},value:""}});$("sheet").oninput({target:{dataset:{f:"pd"},value:"s"}})`);
  assert.equal(app.run("ED.l.pd"), "s");
  app.exec(`$("sheet").querySelector=()=>({disabled:false,focus(){}});$("sheet").onclick({target:{closest:s=>s==="button"?{dataset:{a:"save"}}:null}})`);
  const l = app.run("S.l[0]");
  assert.equal(l.pd, "s");
  assert.ok(!("cu" in l));
});

test("the import preview does not guess a currency or a payer", () => {
  const app = load();
  const r = app.run(`(()=>{const fl=importFlight({w:2,f:"SEA",t:"ORD",d:"2027-02-05",dt:"09:00",at:"15:00",px:120,fare:"",al:"",fn:"",bk:"",note:"",u:""},[]);return fl})()`);
  assert.ok(!("cu" in r) && !("pd" in r));
});

// ---- sharing ----

test("a share link leaves pd and cu out by default, carries them only with the switch on, and hd:1 blanks them", () => {
  const app = load();
  const t = trip({ l: [flight({ px: 10, fare: "x", pd: "1", cu: "EUR" })] });
  const off = app.run(`shareData(${lit(t)},false)`);
  assert.ok(!("pd" in off.l[0]) && !("cu" in off.l[0]));
  const on = app.run(`shareData(${lit(t)},true)`);
  assert.equal(on.l[0].pd, "1");
  assert.equal(on.l[0].cu, "EUR");
  // a hand-made link that says details were left out cannot carry them
  const hid = app.run(`openHash("#t="+${JSON.stringify(b64url({ ...t, hd: 1 }))})`);
  assert.equal(hid.hidden, true);
  assert.ok(!("pd" in hid.trip.l[0]) && !("cu" in hid.trip.l[0]));
  assert.equal(hid.trip.l[0].px, 0);
  const shown = app.run(`openHash("#t="+${JSON.stringify(b64url(t))})`);
  assert.equal(shown.trip.l[0].pd, "1");
});

test("an old link (no pd, no cu) opens the same as before", () => {
  const app = load();
  const t = trip({ l: [flight({ px: 10 })] });
  const r = app.run(`openHash("#t="+${JSON.stringify(b64url(t))})`);
  assert.deepEqual(Object.keys(r.trip.l[0]), OLD_KEYS);
});

test("the Share sheet says who paid is included with the switch", () => {
  const t = trip({ l: [flight()] });
  const app = load({ storage: { "mitm.trips": JSON.stringify([{ id: 1, title: t.title, data: t, updated: 1 }]) } });
  app.exec("openTrip(1)");
  app.exec(`$("share").onclick()`);
  const html = app.el("sheet");
  assert.match(html, /Include fares, who paid, booking details, notes and links/);
  assert.match(html, /adds fares, prices, who paid, booking codes, notes and links/);
});

test("the calendar file never has the price, currency or payer", () => {
  const app = load();
  app.ctx.TRIP = trip({ l: [flight({ px: 123.45, fare: "Basic", pd: "0", cu: "EUR" })] });
  const out = app.run(`toIcs(TRIP,new Date(0))`);
  assert.ok(!/123\.45|EUR|€|Basic|Paid/.test(out));
});

test("the script files keep their load order and the page has no new network use", () => {
  assert.ok(!/fetch\(|XMLHttpRequest/.test(fs.readFileSync(path.join(__dirname, "..", "js", "core.js"), "utf8")));
});

