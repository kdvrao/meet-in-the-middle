// Release 2, final round: gaps BETWEEN the features. Every feature has its own test file; these tests use several features on ONE trip.
// All data is made up (example.test, Sam, Alex, invented codes).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load, b64url, HTML } = require("./harness");

const LS = "mitm.trips";
const ROOT = path.join(__dirname, "..");
const NOW = Date.parse("2027-01-02T12:00:00Z");
const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const saved = (...trips) => ({ [LS]: JSON.stringify(trips.map((t, i) => ({ id: i + 1, title: t.title, data: t, updated: 1 + i }))) });
const keyOf = (o) => JSON.stringify(o);

// ---- one trip that uses everything ----
const MARK = { fare: "Basic, \"light\"", px: 199.99, bk: "ZZ9PLURAL", note: "Gate; B12\nsecond line", u: "https://example.test/b?x=1&y=2" };
const SECRETS = ["ZZ9PLURAL", "Basic", "199", "Gate", "second line", "example.test"];
const BIG = () => ({
  title: "Made-up grand trip, with; punctuation", tc: "#d5dae2",
  p: [{ n: "Sam", c: "#007afc", e: "\u{1F9D4}", h: "JFK" }, { n: "Alex", c: "#34c759", e: "\u{1F469}", h: "PHX" }],
  ev: [{ n: "Birthday, big; bash", d: "2027-05-06", e: "2027-05-07", m: "\u{1F389}" }, { n: "", d: "2027-05-12", e: "2027-05-12", m: "\u{1F4CC}" }],
  l: [
    { w: 0, f: "JFK", t: "LAX", d: "2027-05-03", a: "2027-05-04", dt: "22:30", at: "01:15", al: "Sample Air", fn: "SA1", ...MARK, pd: "0", cu: "USD" }, // overnight
    { w: 1, f: "LGA", t: "PHX", d: "2027-05-05", a: "2027-05-05", dt: "09:00", at: "11:30", al: "Demo Airways", fn: "DA2", fare: "", px: 120, bk: "", note: "", u: "", pd: "1" },
    { w: 2, f: "LAX", t: "NRT", d: "2027-05-10", a: "2027-05-11", dt: "11:00", at: "15:00", al: "Sample Air", fn: "SA3", fare: "Plain", px: 800, bk: "QQ7DATELINE", note: "Window seat", u: "", pd: "s", cu: "EUR" }, // date line
    { w: 2, f: "NRT", t: "EWR", d: "2027-05-20", a: "2027-05-20", dt: "17:00", at: "16:30", al: "Sample Air", fn: "SA4", fare: "", px: 0, bk: "", note: "", u: "", cu: "EUR" }, // lands before it left on the clock
    { w: 2, f: "Seattle", t: "New York", d: "2027-06-01", a: "2027-06-01", dt: "", at: "", al: "", fn: "", fare: "", px: 0, bk: "", note: "", u: "" }, // old city names, missing times
  ],
});
const DETAIL_KEYS = ["fare", "px", "bk", "note", "u", "pd", "cu"];

test("the everything trip is already canonical: clean() changes nothing, so no feature loses data on a plain open", () => {
  const app = load({ now: NOW });
  assert.deepEqual(app.run(`clean(${lit(BIG())})`), BIG());
});

test("save and reopen: the saved trip comes back with every field, and opening writes nothing", () => {
  const app = load({ now: NOW, storage: saved(BIG()) });
  const before = app.storage.get(LS);
  app.exec("openTrip(1)");
  assert.deepEqual(app.run("S"), BIG());
  assert.equal(app.writes.length, 0);
  assert.equal(app.storage.get(LS), before);
  // an edit and a real save keeps everything else
  app.exec(`S.title="Renamed";svT=1;flush()`);
  const e = JSON.parse(app.storage.get(LS))[0];
  assert.deepEqual(e.data, { ...BIG(), title: "Renamed" });
});

test("backup then restore: every field survives, and the trips already there are not touched", () => {
  const other = { ...BIG(), title: "Another made-up trip" };
  const src = load({ now: NOW, storage: saved(BIG(), other) });
  const mk = src.run(`makeBackup(localStorage.getItem(${JSON.stringify(LS)}),new Date(${NOW}))`);
  assert.equal(mk.ok, true);
  assert.equal(mk.count, 2);
  const rd = src.run(`parseBackup(${JSON.stringify(mk.text)},${NOW})`);
  assert.equal(rd.ok, true);
  assert.deepEqual(rd.trips.map((t) => t.data), [BIG(), other]);
  // into a store that has a different trip
  const keep = { title: "Keep me", tc: "#d5dae2", p: BIG().p, ev: [], l: [BIG().l[4]] };
  const dst = load({ now: NOW, storage: saved(keep) });
  const before = dst.storage.get(LS);
  const m = dst.run(`mergeRestore(localStorage.getItem(${JSON.stringify(LS)}),parseBackup(${JSON.stringify(mk.text)},${NOW}).trips,${NOW})`);
  assert.equal(m.ok, true);
  assert.equal(m.added, 2);
  const list = JSON.parse(m.text);
  assert.equal(list.length, 3);
  assert.equal(keyOf(list[0]), keyOf(JSON.parse(before)[0]), "the old entry is byte-identical");
  assert.deepEqual(list[1].data, BIG());
  assert.equal(new Set(list.map((t) => t.id)).size, 3, "new ids");
  assert.equal(dst.storage.get(LS), before, "mergeRestore only builds the text; the caller writes it");
});

test("share with details on: opens with every field; Save a copy keeps them all", () => {
  const app = load({ now: NOW });
  const r = app.run(`makeLink(${lit(BIG())},true,"https://example.test/meet-in-the-middle/")`);
  assert.equal(r.ok, true);
  const hash = r.url.slice(r.url.indexOf("#"));
  const view = load({ now: NOW, hash });
  assert.equal(view.run("RO"), true);
  assert.equal(view.run("FH"), false);
  assert.deepEqual(view.run("S"), BIG());
  assert.equal(view.writes.length, 0, "opening a link writes nothing");
  view.fire("cpy", "click", {});
  const list = JSON.parse(view.storage.get(LS));
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].data, BIG());
});

test("share with details off: no fare, price, payer, currency, booking, note or link is anywhere in the decoded link; the rest is kept", () => {
  const app = load({ now: NOW });
  const r = app.run(`makeLink(${lit(BIG())},false,"https://example.test/meet-in-the-middle/")`);
  assert.equal(r.ok, true);
  const raw = Buffer.from(r.url.split("#t=")[1], "base64url").toString("utf8");
  const d = JSON.parse(raw);
  for (const l of d.l) for (const k of DETAIL_KEYS) assert.ok(!(k in l), "flight has " + k);
  for (const bad of [...SECRETS, "QQ7DATELINE", "Window seat", "800", "EUR", "USD", '"pd"', '"cu"', '"px"']) assert.ok(!raw.includes(bad), "link contains " + bad);
  assert.equal(d.hd, 1);
  // what is kept
  const view = load({ now: NOW, hash: r.url.slice(r.url.indexOf("#")) });
  const S = view.run("S");
  assert.equal(view.run("FH"), true);
  assert.deepEqual(S.l.map((l) => [l.w, l.f, l.t, l.d, l.a, l.dt, l.at, l.al, l.fn]), BIG().l.map((l) => [l.w, l.f, l.t, l.d, l.a, l.dt, l.at, l.al, l.fn]));
  assert.deepEqual(S.p, BIG().p);
  assert.deepEqual(S.ev, BIG().ev);
  // the shown trip and its saved copy carry no details either
  assert.ok(!/ZZ9PLURAL|Basic|example\.test|Gate/.test(view.html()), "nothing private on the page");
  view.fire("cpy", "click", {});
  const stored = view.storage.get(LS);
  assert.ok(!/ZZ9PLURAL|QQ7DATELINE|Basic|Window seat|example\.test|Gate|"pd"|"cu"/.test(stored), "the saved copy has no details");
  assert.ok(JSON.parse(stored)[0].data.l.every((l) => l.px === 0 && !l.fare && !l.bk && !l.note && !l.u));
});

// ---- calendar file ----
const unfold = (s) => s.replace(/\r\n /g, "");
test("calendar file of the everything trip: valid lines, UTC times, escaping, and no money, booking, note or link", () => {
  const app = load({ now: NOW });
  const ics = app.run(`toIcs(${lit(BIG())},new Date(Date.UTC(2027,0,2,12,0,0)))`);
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/(^|[^\r])\n/.test(ics), "every line break is CRLF");
  const lines = ics.split("\r\n");
  assert.equal(lines.pop(), "");
  for (const ln of lines) {
    assert.ok(Buffer.byteLength(ln, "utf8") <= 75, "line too long: " + ln);
    assert.ok(!ln.includes("\uFFFD"));
  }
  const u = unfold(ics);
  assert.match(u, /DTSTART:20270504T023000Z/, "JFK 22:30 EDT is 02:30Z next day");
  assert.match(u, /DTEND:20270504T081500Z/, "LAX 01:15 PDT");
  assert.match(u, /DTSTART:20270510T180000Z/, "LAX 11:00 PDT to NRT");
  assert.match(u, /DTEND:20270511T060000Z/, "NRT 15:00 JST next day, over the date line");
  assert.match(u, /DTSTART:20270520T080000Z\r\nDTEND:20270520T203000Z/, "NRT 17:00 JST to EWR 16:30 EDT the same date is a 12.5 hour flight, not a negative one");
  assert.match(u, /DTSTART;VALUE=DATE:20270601/, "missing times: an all-day entry, no time invented");
  assert.match(u, /SUMMARY:.*Birthday\\, big\\; bash/, "event name escaped");
  assert.match(u, /JFK/); assert.match(u, /LGA/); assert.match(u, /EWR/);
  for (const bad of [...SECRETS, "QQ7DATELINE", "Window seat", "EUR", "USD", "Basic"]) assert.ok(!u.includes(bad), "calendar contains " + bad);
  // the same trip and stamp gives the same text, so a calendar updates instead of duplicating
  assert.equal(app.run(`toIcs(${lit(BIG())},new Date(Date.UTC(2027,0,2,12,0,0)))`), ics);
  // every event has a unique UID
  const uids = u.match(/^UID:.*$/gm);
  assert.equal(new Set(uids).size, uids.length);
  assert.equal(uids.length, BIG().l.length + BIG().ev.length);
});

test("calendar file: a long hostile name with emoji and newlines folds without breaking a character or starting a new property", () => {
  const app = load({ now: NOW });
  const name = "\u{1F389}x".repeat(120) + "\nATTENDEE:evil\r\nEND:VCALENDAR;\\";
  const t = { ...BIG(), ev: [{ n: name, d: "2027-05-06", e: "2027-05-06", m: "\u{1F389}" }], p: [{ ...BIG().p[0], n: "A,B;C\nD" }, BIG().p[1]] };
  const ics = app.run(`toIcs(${lit(t)},new Date(0))`);
  const lines = ics.split("\r\n");
  for (const ln of lines) assert.ok(Buffer.byteLength(ln, "utf8") <= 75 && !ln.includes("\uFFFD"));
  assert.ok(!lines.some((l) => /^ATTENDEE|^END:VCALENDAR;/.test(l)), "no injected property");
  assert.equal(lines.filter((l) => l === "END:VCALENDAR").length, 1);
  assert.ok(unfold(ics).includes("A\\,B\\;C\\nD"));
});

// ---- release 1 data ----
test("a release 1 trip and a release 1 link (every old city name, missing times, no arrival date) open with the same flights, people, dates, prices and events", () => {
  const names = load().run("Object.keys(C)");
  assert.equal(names.length, 17);
  const old = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "old-trip.json"), "utf8"));
  names.forEach((n, i) => old.l.push({ w: i % 3, f: n, t: names[(i + 1) % names.length], d: "2027-06-" + String(1 + i).padStart(2, "0"), a: "2027-06-" + String(1 + i).padStart(2, "0"), dt: i % 2 ? "" : "08:00", at: i % 2 ? "" : "10:00", al: "", fn: "X" + i, fare: "", px: i * 10, bk: "b" + i, note: "", u: "" }));
  const same = (S) => {
    assert.equal(S.title, old.title);
    assert.deepEqual(S.ev, old.ev);
    S.p.forEach((p, i) => { for (const k of Object.keys(old.p[i])) assert.equal(p[k], old.p[i][k]); assert.equal(p.h, "", "no home city is guessed"); });
    assert.equal(S.l.length, old.l.length);
    S.l.forEach((l, i) => {
      const q = old.l[i];
      for (const k of ["w", "f", "t", "d", "dt", "at", "al", "fn", "fare", "bk", "note", "u"]) assert.equal(l[k], q[k] ?? "", `flight ${i} ${k}`);
      assert.equal(l.a, q.a || q.d, `flight ${i} a`);
      assert.equal(Number(l.px), Number(q.px || 0), `flight ${i} px`);
      assert.ok(!("pd" in l) && !("cu" in l), "no payer or currency invented");
    });
  };
  const a = load({ now: NOW, storage: saved(old) });
  const before = a.storage.get(LS);
  a.exec("openTrip(1)");
  same(a.run("S"));
  assert.equal(a.writes.length, 0);
  assert.equal(a.storage.get(LS), before);
  const b = load({ now: NOW, hash: "#t=" + b64url(old) }); // release 1 made links with btoa of the trip as JSON, the same bytes
  assert.equal(b.run("RO"), true);
  assert.equal(b.run("FH"), false, "an old link shows its fares, as before");
  same(b.run("S"));
  assert.equal(b.writes.length, 0);
  // old fares with no currency stay plain dollars: one total, no currency named
  const tot = b.run("fareTotals(S.l)");
  assert.equal(tot.length, 1);
  assert.ok(!tot[0].cur);
  assert.equal(tot[0].total, old.l.reduce((s, l) => s + Number(l.px || 0), 0));
  // two people needing nothing new: the flight times are the same instants the old fixed offsets gave, give or take a clock change
  assert.ok(b.run("S.l.every(l=>isFinite(win(l)[0])&&isFinite(win(l)[1])&&win(l)[1]>win(l)[0])"));
});

// ---- import, edit, cancel ----
const click = (app, id, a_) => app.exec(`$("sheet").onclick({target:{closest:()=>({id:${JSON.stringify(id || "")},dataset:{a:${JSON.stringify(a_ || "")}}}),dataset:{}}})`);
test("import, then edit one imported flight, then cancel: every other flight is untouched; save changes only that one", () => {
  const app = load({ now: NOW, storage: saved(BIG()) });
  app.exec("openTrip(1)");
  const base = app.run("S.l");
  app.exec(`openSheet(-1);ED.txt=${JSON.stringify("UA 321 Fri 05 Feb 2027 PHX 08:15 AM -> LGA 4:30 PM\nUA 322 Mon 08 Feb 2027 LGA 10:00 AM -> PHX 1:20 PM")}`);
  click(app, "imp");
  assert.equal(app.run("S.l.length"), base.length, "the preview adds nothing");
  click(app, "", "pvadd");
  const after = app.run("S.l");
  assert.equal(after.length, base.length + 2);
  assert.equal(keyOf(after.filter((l) => !/^UA32[12]$/.test(l.fn)).sort((a, b) => a.d.localeCompare(b.d) || a.fn.localeCompare(b.fn))), keyOf(base.slice().sort((a, b) => a.d.localeCompare(b.d) || a.fn.localeCompare(b.fn))), "the old flights are unchanged");
  const k = app.run(`S.l.findIndex(l=>l.fn==="UA322")`);
  const snap = keyOf(app.run("S.l"));
  app.exec(`openSheet(${k});ED.l.fn="CHANGED";ED.l.note="x"`);
  click(app, "", "close");
  assert.equal(keyOf(app.run("S.l")), snap, "cancel changes nothing");
  app.exec(`openSheet(${k});ED.l.fn="UA999"`);
  click(app, "", "save");
  const l2 = app.run("S.l");
  assert.equal(l2[k].fn, "UA999");
  assert.equal(keyOf(l2.filter((_, i) => i !== k)), keyOf(JSON.parse(snap).filter((_, i) => i !== k)), "only the edited flight changed");
});

// ---- view-only ----
test("a view-only link never writes to storage, whatever the new features are asked to do", () => {
  const app = load({ now: NOW, hash: "#t=" + b64url(BIG()), storage: saved({ ...BIG(), title: "Mine" }) });
  const before = app.storage.get(LS);
  assert.equal(app.run("RO"), true);
  const snap = keyOf(app.run("S"));
  const steps = [
    `setHome(0,"LAX")`, `setHome(1,"")`, `save()`, `flush()`, `commit("x")`, `sync(true)`, `openSheet(0)`, `ED&&ED.l&&(ED.l.fn="HACK")`, `renderSheet()`,
    `openSheet(-1)`, `closeSheet()`, `doBackup()`, `updateShare(true)`, `updateShare(false)`, `openShare()`, `downloadCalendar()`,
    `$("scroll").oninput&&$("scroll").oninput({target:{dataset:{e:"0",f:"n"},value:"HACK"}})`,
    `$("scroll").onchange&&$("scroll").onchange({target:{dataset:{ap:"h0"},value:"LAX"}})`,
    `$("scroll").oninput&&$("scroll").oninput({target:{dataset:{ap:"h0"},value:"lax"}})`,
  ];
  for (const s of steps) { try { app.exec(s); } catch (e) { /* the DOM stub may not support a call; a throw is not a write */ } }
  for (const [id, type] of [["share", "click"], ["ics", "click"], ["bk", "click"], ["rs", "click"], ["add", "click"], ["scroll", "click"], ["scroll", "input"], ["scroll", "change"]]) { try { app.fire(id, type, {}); } catch (e) { /* same */ } }
  app.flushRaf();
  assert.equal(app.writes.length, 0, "no setItem at all");
  assert.equal(app.storage.get(LS), before, "storage byte-identical");
  assert.equal(app.run("RO"), true);
  assert.ok(![...app.storage.keys()].some((k) => k.includes("damaged")));
  assert.equal(keyOf(app.run("S")).length > 0, true);
  void snap;
});

// ---- hostile text ----
const X = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
const unsafe = (h) => /<img src=x|<script>alert|"><img/.test(h);
const HOSTILE = () => ({
  title: X, tc: X,
  p: [{ n: X, c: X, e: X, h: X }, { n: X, c: "#34c759", e: "x", h: "LAX" }],
  ev: [{ n: X, d: "2027-05-06", e: "2027-05-08", m: X }],
  l: [{ w: 0, f: "LAX", t: "NRT", d: "2027-05-10", a: "2027-05-11", dt: "11:00", at: "15:00", al: X, fn: X, fare: X, px: 5, bk: X, note: X, u: "javascript:alert(1)", pd: "0", cu: "<b>" }, { w: 1, f: X, t: "LAX", d: "2027-05-12", a: "2027-05-12", dt: "", at: "", al: "", fn: "", fare: "", px: 0, bk: "", note: "", u: "", pd: X, cu: X }],
});
function shows(app) {
  app.exec("T=range()[0]+1.5;sync(true)");
  const out = [app.html()];
  for (const k of [0, -1]) { app.exec(`openSheet(${k})`); out.push(app.html()); app.exec("closeSheet()"); }
  return out.join("\n");
}
test("hostile text in every field is escaped wherever it is shown: saved trip, share link (both modes), backup restore and Save a copy", () => {
  const sources = {};
  sources.saved = () => { const a = load({ now: NOW, storage: saved(HOSTILE()) }); a.exec("openTrip(1)"); return a; };
  sources.linkOn = () => { const a = load({ now: NOW }); const u = a.run(`makeLink(${lit(HOSTILE())},true,"https://example.test/")`); assert.ok(u.ok, "link made: " + u.message); return load({ now: NOW, hash: u.url.slice(u.url.indexOf("#")) }); };
  sources.linkOff = () => { const a = load({ now: NOW }); const u = a.run(`makeLink(${lit(HOSTILE())},false,"https://example.test/")`); return load({ now: NOW, hash: u.url.slice(u.url.indexOf("#")) }); };
  sources.rawLink = () => load({ now: NOW, hash: "#t=" + b64url(HOSTILE()) });
  sources.backup = () => {
    const a = load({ now: NOW, storage: saved(HOSTILE()) });
    const mk = a.run(`makeBackup(localStorage.getItem(${JSON.stringify(LS)}),new Date(${NOW}))`);
    const b = load({ now: NOW });
    const m = b.run(`mergeRestore(null,parseBackup(${JSON.stringify(mk.text)},${NOW}).trips,${NOW})`);
    b.storage.set(LS, m.text);
    b.exec("openTrip(JSON.parse(localStorage.getItem(LS))[0].id)");
    return b;
  };
  sources.copy = () => { const a = sources.rawLink(); a.fire("cpy", "click", {}); return a; };
  for (const [name, make] of Object.entries(sources)) {
    const app = make();
    const html = shows(app);
    assert.ok(!unsafe(html), name + ": raw hostile markup reached the page");
    assert.ok(html.includes("&lt;img"), name + ": the hostile text is shown as text");
    const S = app.run("S");
    for (const p of S.p) assert.ok(/^$|^[A-Z]{3}$|^[A-Z][a-z]/.test(p.h) && !p.h.includes("<"), name + " home: " + p.h);
    for (const l of S.l) {
      assert.ok(!("cu" in l) || ["USD", "CAD", "EUR", "GBP", "AUD", "MXN"].includes(l.cu), name + " cu");
      assert.ok(!("pd" in l) || ["0", "1", "s"].includes(l.pd), name + " pd");
    }
    assert.ok(S.l.length >= 1, name + ": the good flight is kept; the one with a hostile airport is dropped");
    assert.ok(S.l.every((l) => /^[A-Z]{3}$|^[A-Z]/.test(l.f) && !l.f.includes("<")));
    assert.ok(!/href=["']?\s*javascript:/i.test(html), name + ": a javascript: link is never made clickable");
  }
});

// ---- network, CSP, files ----
test("no network use: connect-src 'none', no network APIs, and the only outside addresses are Google Fonts and the one fixed issue link", () => {
  assert.match(HTML, /connect-src 'none'/);
  assert.match(HTML, /default-src 'self'/);
  assert.match(HTML, /base-uri 'none'/);
  assert.ok(!/frame-src|object-src \*|connect-src [^;']/.test(HTML));
  const files = ["index.html", "js/core.js", "js/data.js", "js/airports.js", "js/land.js"];
  const allowed = [/^https?:\/\/www\.w3\.org\/2000\/svg$/, /^https:\/\/fonts\.googleapis\.com(\/css2\?family=DM\+Sans:wght@400;500;700&display=swap)?$/, /^https:\/\/fonts\.gstatic\.com$/, /^https:\/\/github\.com\/kdvrao\/meet-in-the-middle\/issues\/new\?title=$/, /^http:\/\/www\.w3\.org\/2000\/svg$/, /^https:\/\/kdvrao\.github\.io\/meet-in-the-middle\/(og\.png)?$/];
  for (const f of files) {
    const t = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts|serviceWorker|\bimport\s*\(/.test(t), f + " uses a network API");
    for (const m of t.matchAll(/https?:\/\/[A-Za-z0-9._~:/?#@!$&*+,;=%\-]+/g)) {
      const v = m[0].replace(/[;,)]+$/, "").replace(/(issues\/new\?title=).*$/, "$1");
      assert.ok(allowed.some((r) => r.test(v)), f + " has an outside address: " + v);
    }
  }
  const tags = HTML.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (m) => m.slice(0, m.indexOf(">") + 1)).match(/<(link|script|img|iframe|form|a|embed|object|source)\b[^>]*>/gi) || [];
  for (const tag of tags) {
    for (const m of tag.matchAll(/\b(?:src|href|action)="([^"]*)"/g)) {
      const v = m[1];
      assert.ok(/^(js\/[a-z]+\.js\?v=\d+|data:image\/svg\+xml,[^"]*|https:\/\/fonts\.googleapis\.com\/css2\?family=DM\+Sans[^"]*|#?)$/.test(v) || v === "", "unexpected address in a tag: " + v);
    }
  }
  // the page code that builds the issue link is the only anchor with an outside target
  assert.equal((fs.readFileSync(path.join(ROOT, "index.html"), "utf8").match(/MISSING_AIRPORT_URL/g) || []).length >= 1, true);
});

test("script tags keep their load order and every one has a version query", () => {
  const srcs = [...HTML.matchAll(/<script[^>]*\ssrc="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(srcs.map((s) => s.replace(/\?v=\d+$/, "")), ["js/land.js", "js/data.js", "js/airports.js", "js/core.js"]);
  for (const s of srcs) assert.match(s, /\?v=\d+$/);
  assert.equal(new Set(srcs.map((s) => s.split("?v=")[1])).size, 1, "all versions are bumped together");
});

test("no test in the folder is skipped, todo or only, except the two golden tests that skip only on a single-file page", () => {
  const dir = __dirname;
  const hits = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".js") && n !== "release2.test.js")) {
    const t = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of t.matchAll(/(?:test|it|describe)\.(?:skip|todo|only)\b|[{,]\s*(?:skip|todo|only)\s*:\s*[A-Za-z0-9_"'`]+/g)) hits.push(f + ": " + m[0].replace(/^[{,]\s*/, ""));
  }
  assert.deepEqual(hits, ["golden.test.js: skip: SPLIT", "golden.test.js: skip: SPLIT"]);
  const g = fs.readFileSync(path.join(dir, "golden.test.js"), "utf8");
  assert.match(g, /const SPLIT\s*=[^;]*INDEX_HTML[^;]*;|SPLIT\s*=/, "SPLIT is a plain condition");
});
