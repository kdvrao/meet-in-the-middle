// Final review of release 2: one test group per finding. All data is made up (example.test, Sam, Alex, invented trips).
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./harness");

const LS = "mitm.trips";
const NOW = Date.parse("2027-01-02T12:00:00Z");
const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const trip = (l, extra = {}) => ({ title: "T", tc: "#d5dae2", p: [{ n: "Sam", c: "#007afc", e: "\u{1F9D4}", h: "" }, { n: "Alex", c: "#34c759", e: "\u{1F469}", h: "" }], ev: [], l, ...extra });
const fl = (o) => ({ w: 2, f: "HND", t: "LAX", d: "2027-03-10", a: "2027-03-10", dt: "00:05", at: "17:05", al: "", fn: "", fare: "", px: 0, bk: "", note: "", u: "", ...o });

const home = (a, b) => ({ p: [{ n: "Sam", c: "#007afc", e: "\u{1F9D4}", h: a }, { n: "Alex", c: "#34c759", e: "\u{1F469}", h: b }] });
const dayN = (s) => Date.parse(s) / 86400000;

// ============ 1. a flight that lands on the calendar day before it left ============

// the arrival date the OLD code chose (kept here as the reference for "ordinary flights give exactly what they gave")
const OLD_ARR = `(l=>{l=({...l});let n=day(l.d);l.a=iso(n);while(abs(l,1)<=abs(l,0)&&n<day(l.d)+2){n++;l.a=iso(n)}return l.a})`;

test("1. HND to LAX, departs 00:05 and lands 17:05 the day before: stored as the day before, 10 hours", () => {
  const app = load({ now: NOW });
  const r = app.run(`(()=>{const l=${lit(fl({}))};arrDate(l);S=clean(${lit(trip([]))});S.l.push(l);norm();return{a:l.a,h:hrs(l)}})()`);
  assert.equal(r.a, "2027-03-09");
  assert.ok(Math.abs(r.h - 10) < 1e-9, "duration " + r.h);
});

test("1. the import stores the day before, shows 'arrives the day before', and a '+1' in the text still wins", () => {
  const app = load({ now: NOW });
  assert.equal(app.run(`importFlight(${lit(fl({}))},0).a`), "2027-03-09");
  // the text says "+1": the text decides, as before
  assert.equal(app.run(`importFlight(${lit(fl({}))},1).a`), "2027-03-11");
  // an ordinary flight with no "+1" keeps arriving the same day
  assert.equal(app.run(`importFlight(${lit(fl({ f: "JFK", t: "LAX", dt: "09:00", at: "12:00" }))},0).a`), "2027-03-10");
  app.exec(`S=clean(blank());norm();openSheet(-1);ED.txt=${JSON.stringify("NH 106 Wed 10 Mar 2027 HND 00:05 -> LAX 17:05")};pvStart()`);
  const h = app.html();
  assert.match(h, /arrives the day before/);
  assert.match(h, /9 Mar|Mar 9/);
  assert.doesNotMatch(h, /arrives next day|days later/);
});

test("1. the calendar file, the map window and the days together use the day-before arrival", () => {
  const app = load({ now: NOW });
  const l = fl({ a: "2027-03-09" });
  const ics = app.run(`toIcs(${lit(trip([l]))},new Date(${NOW}))`);
  // 00:05 JST on 10 Mar is 15:05Z on 9 Mar; 17:05 PST on 9 Mar is 01:05Z on 10 Mar
  assert.match(ics, /DTSTART:20270309T150500Z/);
  assert.match(ics, /DTEND:20270310T010500Z/);
  const w = app.run(`(()=>{S=clean(${lit(trip([l]))});norm();const x=win(S.l[0]);return[x[0],x[1],(x[1]-x[0])*24]})()`);
  assert.ok(Math.abs(w[2] - 10) < 1e-9, "window hours " + w[2]);
});

test("1. a wrong early date is never picked: ordinary flights give exactly what the old code gave", () => {
  const app = load({ now: NOW });
  // every pair of the 17 old cities, many time pairs (incl. missing times), dates on and around clock changes
  const res = app.run(`(()=>{const cities=Object.keys(LEGACY),times=["","00:05","06:00","09:00","12:30","18:00","23:55"],dates=["2027-03-13","2027-03-14","2027-03-15","2027-11-06","2027-11-07","2027-11-08","2027-06-15"];
  let n=0,bad=[];for(const f of cities)for(const t of cities){if(f===t)continue;for(const d of dates)for(const dt of times)for(const at of times){const l={w:2,f,t,d,a:d,dt,at,al:"",fn:"",fare:"",px:0,bk:"",note:"",u:""};const want=${OLD_ARR}(l);const g={...l};arrDate(g);n++;if(g.a!==want&&bad.length<5)bad.push([f,t,d,dt,at,g.a,want])}}return{n,bad}})()`);
  assert.ok(res.n > 90000);
  assert.deepEqual(res.bad, []);
});

test("1. across the world only a real date-line flight changes; everything else, and missing times, are as before", () => {
  const app = load({ now: NOW });
  const res = app.run(`(()=>{const codes=AIRPORTS.map(r=>r[0]).filter((c,i)=>i%11===0).concat(["HND","LAX","SYD","HNL","AKL","JFK","LHR","SIN"]),times=["","00:05","01:00","08:00","15:00","23:30"],dates=["2027-03-10","2027-03-14","2027-10-31"];
  let n=0,changed=0,bad=[];for(const f of codes)for(const t of codes){if(f===t)continue;for(const d of dates)for(const dt of times)for(const at of times){const l={w:2,f,t,d,a:d,dt,at};const want=${OLD_ARR}(l);const g={...l};arrDate(g);n++;
  if(g.a!==want){changed++;const du=abs(g,1)-abs(g,0),far=offH(g,0)-offH(g,1);if(!(dt&&at&&g.a<d&&du>0&&du<=24&&far>=12)&&bad.length<5)bad.push([f,t,d,dt,at,g.a,want])}}}return{n,changed,bad}})()`);
  assert.deepEqual(res.bad, []);
  assert.ok(res.changed > 0, "some real date-line flights change");
  // missing time: not guessed
  assert.equal(app.run(`(()=>{const l=${lit(fl({ dt: "", at: "" }))};arrDate(l);return l.a})()`), "2027-03-10");
  assert.equal(app.run(`(()=>{const l=${lit(fl({ f: "SYD", t: "HNL", dt: "", at: "09:00" }))};arrDate(l);return l.a})()`), "2027-03-10");
  // same zone, arrival clock earlier than departure: overnight, next day, as before
  assert.equal(app.run(`(()=>{const l=${lit(fl({ f: "JFK", t: "LGA", dt: "23:00", at: "00:30" }))};arrDate(l);return l.a})()`), "2027-03-11");
});

// ============ 2. days together and the countdown: someone in the air at the end of a day is not together ============
// Rule: a day counts as together when, at its end, both are in the same city and neither is in the air (or both are on the same flight).
// The strip highlight, the total and the countdown all read daysTogether(), so they follow this one rule.
const VISIT2 = () => trip([
  fl({ w: 1, f: "LAX", t: "JFK", d: "2027-02-05", a: "2027-02-06", dt: "22:30", at: "06:45" }),
  fl({ w: 1, f: "JFK", t: "LAX", d: "2027-02-08", a: "2027-02-08", dt: "10:00", at: "13:00" }),
], home("JFK", "LAX"));
const cd2 = (t, today) => { const a = load({ now: NOW }); return a.run(`(()=>{S=clean(${lit(t)});norm();const x=countdownNow(day(${JSON.stringify(today)}));return[countdownText(x),x]})()`); };

test("2. B lands the morning after: Feb 4 is 2 days away, Feb 5 is 1 day away and never 'Together now'", () => {
  assert.equal(cd2(VISIT2(), "2027-02-04")[0], "Together in 2 days");
  assert.equal(cd2(VISIT2(), "2027-02-05")[0], "Together in 1 day");
  assert.equal(cd2(VISIT2(), "2027-02-06")[0], "Together now, 2 days left");
  assert.equal(cd2(VISIT2(), "2027-02-07")[0], "Together now, last day");
  assert.equal(cd2(VISIT2(), "2027-02-08")[0], ""); // B flew home the same day, in the air or home by the end of it
  assert.equal(cd2(VISIT2(), "2027-02-09")[0], "");
});

test("2. the strip, the total and the countdown agree: Feb 6 and 7 are together, Feb 5 is not, total 2", () => {
  const app = load({ now: NOW });
  const r = app.run(`(()=>{S=clean(${lit(VISIT2())});norm();const a=day("2027-02-04"),x=daysTogether(S,a,day("2027-02-09"));return{total:x.total,days:x.perDay.map(d=>[iso(d.n),d.together])}})()`);
  assert.deepEqual(r.days, [["2027-02-04", false], ["2027-02-05", false], ["2027-02-06", true], ["2027-02-07", true], ["2027-02-08", false], ["2027-02-09", false]]);
  assert.equal(r.total, 2);
  const agree = app.run(`(()=>{const f=derived().full,x=daysTogether(S,f[0],f[1]),bad=[];for(let t=f[0];t<=f[1];t++){const c=countdown(x.perDay,t),here=x.perDay.find(d=>d.n===t).together;if(!!c&&c.kind==="now"!==here)bad.push(t)}return bad})()`);
  assert.deepEqual(agree, []);
});

test("2. a shared overnight flight is together; two flights in the air at once are not together, and one person with no flights is together only when the other has landed", () => {
  const app = load({ now: NOW });
  // both on one flight across midnight: together on the days before, during and after
  const shared = trip([fl({ w: 2, f: "JFK", t: "LAX", d: "2027-02-05", a: "2027-02-06", dt: "22:30", at: "01:45" })], home("JFK", "JFK"));
  const r = app.run(`(()=>{S=clean(${lit(shared)});norm();const x=daysTogether(S,day("2027-02-04"),day("2027-02-07"));return x.perDay.map(d=>[iso(d.n),d.together])})()`);
  assert.deepEqual(r, [["2027-02-04", true], ["2027-02-05", true], ["2027-02-06", true], ["2027-02-07", true]]);
  // two people on DIFFERENT flights that are both in the air at the end of the day: not together, even if both go to the same city
  const two = trip([fl({ w: 0, f: "JFK", t: "LAX", d: "2027-02-05", a: "2027-02-06", dt: "22:00", at: "01:30" }), fl({ w: 1, f: "LGA", t: "LAX", d: "2027-02-05", a: "2027-02-06", dt: "22:15", at: "01:45" })], home("JFK", "LGA"));
  const r2 = app.run(`(()=>{S=clean(${lit(two)});norm();const x=daysTogether(S,day("2027-02-05"),day("2027-02-07"));return x.perDay.map(d=>[iso(d.n),d.together])})()`);
  assert.deepEqual(r2, [["2027-02-05", false], ["2027-02-06", true], ["2027-02-07", true]]); // both in the air at the end of Feb 5, on different flights
  // B (home LAX) with no flights, A flies in on an overnight and out again: B is never in the air
  const one = trip([fl({ w: 0, f: "JFK", t: "LAX", d: "2027-02-05", a: "2027-02-06", dt: "22:30", at: "01:45" }), fl({ w: 0, f: "LAX", t: "JFK", d: "2027-02-08", a: "2027-02-08", dt: "10:00", at: "18:00" })], home("JFK", "LAX"));
  const r3 = app.run(`(()=>{S=clean(${lit(one)});norm();const x=daysTogether(S,day("2027-02-04"),day("2027-02-09"));return{t:x.total,d:x.perDay.map(d=>d.together)}})()`);
  assert.deepEqual(r3.d, [false, false, true, true, false, false]);
  assert.equal(r3.t, 2);
});

// ============ 3. trip cards by keyboard ============
const saved3 = (...trips) => ({ [LS]: JSON.stringify(trips.map((t, i) => ({ id: i + 1, title: t.title, data: t, updated: 1700000000000 + i }))) });

test("3. each trip card has one real button to open it and a separate real delete button, no role=button div with a button inside", () => {
  const app = load({ now: NOW, storage: saved3({ ...trip([]), title: "Made-up trip one" }, { ...trip([]), title: "Made-up trip two" }) });
  app.exec("showHome()");
  const h = app.html();
  assert.equal((h.match(/<button class="to"/g) || []).length, 2, "one open button per card");
  assert.equal((h.match(/data-del="\d+" aria-label="Delete trip"/g) || []).length, 2);
  assert.doesNotMatch(h, /class="tc"[^>]*(role="button"|tabindex)/);
  assert.match(h, /<button class="to"[^>]*><b>Made-up trip one<\/b>/);
  // the delete button is a sibling of the open button, never inside it
  assert.doesNotMatch(h, /<button class="to"[^>]*>(?:(?!<\/button>).)*<button/s);
});

// ============ 4. the same trip open in two tabs ============
// Two "tabs" are two loaded pages. They share one localStorage here by copying the stored text from one to the other (what the browser does).
const two4 = (t, fixedNow = NOW) => {
  const st = { [LS]: JSON.stringify([{ id: 1, title: t.title, data: t, updated: fixedNow }, { id: 2, title: "Other made-up trip", data: trip([]), updated: 5 }]) };
  const A = load({ now: fixedNow, storage: st }), B = load({ now: fixedNow, storage: st });
  A.exec("openTrip(1)"); B.exec("openTrip(1)"); A.exec('$("emo").hidden=true'); B.exec('$("emo").hidden=true'); // the real picker starts hidden; the stub''s elements start visible
  return { A, B, sync: (from, to) => to.storage.set(LS, from.storage.get(LS)) };
};
const stored4 = (app) => JSON.parse(app.storage.get(LS));
const click4 = (app, a) => app.fire("cf", "click", { closest: () => ({ dataset: { cf: a } }) });

test("4. the second tab does not overwrite the first: A's edits stay on screen, nothing is saved, a message with two choices stays", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  const before = A.storage.get(LS);
  A.exec(`S.title="From A";svT=1;flush()`);
  assert.equal(A.storage.get(LS), before, "the other tab's trip is untouched");
  assert.equal(A.run("S.title"), "From A", "A's edit is still on screen");
  const h = A.el("cf");
  assert.match(h, /Save mine as a copy/);
  assert.match(h, /Load the other version/);
  assert.match(h, /another tab/i);
  assert.equal(A.run('$("cf").hidden'), false);
  // more edits do not save either, and the message stays
  A.exec(`S.title="From A 2";save()`);
  assert.equal(A.storage.get(LS), before);
  assert.equal(A.run('$("cf").hidden'), false);
});

test("4. 'Save mine as a copy' keeps A's edits as a new trip and leaves the other version alone", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.exec(`S.title="From A";svT=1;flush()`);
  click4(A, "copy");
  const items = stored4(A);
  assert.equal(items.length, 3);
  assert.equal(items.find((x) => x.id === 1).title, "From B");
  const copy = items.find((x) => x.title === "From A (copy)");
  assert.ok(copy, "a copy with A's title");
  assert.equal(A.run("CUR"), copy.id);
  assert.equal(A.run("S.title"), "From A (copy)");
  assert.equal(A.run('$("cf").hidden'), true);
  // the copy saves normally from now on
  A.exec(`S.title="Mine again";svT=1;flush()`);
  assert.equal(stored4(A).find((x) => x.id === copy.id).title, "Mine again");
});

test("4. 'Load the other version' replaces A's edits with what is stored, only when chosen", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.exec(`S.title="From A";svT=1;flush()`);
  assert.equal(A.run("S.title"), "From A");
  click4(A, "load");
  assert.equal(A.run("S.title"), "From B");
  assert.equal(A.run('$("cf").hidden'), true);
  A.exec(`S.title="After";svT=1;flush()`);
  assert.equal(stored4(A).find((x) => x.id === 1).title, "After");
});

test("4. two saves in the same millisecond cannot hide a change (the clock is frozen here)", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  B.exec(`S.title="From B";svT=1;flush()`);
  B.exec(`S.title="From B again";svT=1;flush()`);
  const ups = stored4(B).find((x) => x.id === 1).updated;
  assert.ok(ups > NOW + 1, "each save moves the marker on, even with the same clock: " + ups);
  sync(B, A);
  A.exec(`S.title="From A";svT=1;flush()`);
  assert.equal(stored4(A).find((x) => x.id === 1).title, "From B again");
  assert.equal(A.run('$("cf").hidden'), false);
});

test("4. the storage event: no unsaved edits loads the other version quietly and keeps the time; with edits it asks at once", () => {
  const { A, B, sync } = two4({ ...trip([fl({ f: "JFK", t: "LAX", dt: "09:00", at: "12:00" })]), title: "Start" });
  A.exec(`T=day("2027-03-10")+.5`);
  const t0 = A.run("T");
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.emit("window", "storage", { key: LS });
  assert.equal(A.run("S.title"), "From B");
  assert.equal(A.run("T"), t0, "the time stays");
  assert.equal(A.run('$("cf").hidden'), true);
  // unsaved edits in A: the message comes at once, the edits stay, nothing is saved
  const { A: A2, B: B2, sync: s2 } = two4({ ...trip([]), title: "Start" });
  A2.exec(`S.title="Mine";svT=1`);
  B2.exec(`S.title="From B";svT=1;flush()`);
  s2(B2, A2);
  const before = A2.storage.get(LS);
  A2.emit("window", "storage", { key: LS });
  assert.equal(A2.run("S.title"), "Mine");
  assert.equal(A2.storage.get(LS), before);
  assert.equal(A2.run('$("cf").hidden'), false);
});

test("4. the storage event does nothing while a sheet is open or a box is being typed in, and ignores other keys", () => {
  for (const setup of [`$("sheet").hidden=false`, `document.activeElement={tagName:"INPUT",type:"text"}`, `document.activeElement={tagName:"TEXTAREA"}`]) {
    const { A, B, sync } = two4({ ...trip([]), title: "Start" });
    A.exec(setup);
    B.exec(`S.title="From B";svT=1;flush()`);
    sync(B, A);
    A.emit("window", "storage", { key: LS });
    assert.equal(A.run("S.title"), "Start", setup);
    // but A's next own save is still protected
    A.exec(`S.title="Mine";svT=1;flush()`);
    assert.equal(stored4(A).find((x) => x.id === 1).title, "From B", setup);
    assert.equal(A.run('$("cf").hidden'), false, setup);
  }
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.emit("window", "storage", { key: "something.else" });
  assert.equal(A.run("S.title"), "Start");
});

test("4. as before: another trip in the other tab, a trip deleted there, full storage, damaged storage and view-only links", () => {
  // another trip changed in the other tab: this tab saves as usual
  {
    const { A, B, sync } = two4({ ...trip([]), title: "Start" });
    B.exec(`openTrip(2);S.title="Two changed";svT=1;flush()`);
    sync(B, A);
    A.emit("window", "storage", { key: LS });
    A.exec(`S.title="Mine";svT=1;flush()`);
    const it = stored4(A);
    assert.equal(it.find((x) => x.id === 1).title, "Mine");
    assert.equal(it.find((x) => x.id === 2).title, "Two changed");
    assert.equal(A.run('$("cf").hidden'), true);
  }
  // deleted in the other tab: not added back, same message as before
  {
    const { A, B, sync } = two4({ ...trip([]), title: "Start" });
    B.exec(`delTrip(1)`);
    sync(B, A);
    A.emit("window", "storage", { key: LS });
    assert.equal(A.run("S.title"), "Start");
    A.exec(`S.title="Mine";svT=1;flush()`);
    assert.equal(stored4(A).some((x) => x.id === 1), false);
    assert.equal(A.run("SAVEFAIL"), true);
    assert.equal(A.run('$("cf").hidden'), true);
  }
  // full storage: the save fails with the old message and the marker does not move
  {
    const { A } = two4({ ...trip([]), title: "Start" });
    A.exec(`localStorage.setItem=()=>{throw new Error("full")}`);
    A.exec(`S.title="Mine";svT=1;flush()`);
    assert.equal(A.run("SAVEFAIL"), true);
    assert.equal(A.run('$("cf").hidden'), true);
  }
  // damaged storage
  {
    const { A } = two4({ ...trip([]), title: "Start" });
    A.storage.set(LS, "{not json");
    A.exec(`S.title="Mine";svT=1;flush()`);
    assert.equal(A.storage.get(LS), "{not json");
    assert.equal(A.run("SAVEFAIL"), true);
  }
  // a view-only link: no saving, no banner, a storage event changes nothing
  {
    const app = load({ now: NOW, hash: "#t=" + Buffer.from(JSON.stringify(trip([fl({})]))).toString("base64url") });
    app.exec("route()");
    assert.equal(app.run("RO"), true);
    app.emit("window", "storage", { key: LS });
    assert.equal(app.run('$("cf").hidden'), true);
    assert.equal(app.writes.length, 0);
  }
});

test("4. leaving with unsaved edits asks first, and the page warns before it closes", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.exec(`S.title="From A";svT=1;flush()`);
  let asked = 0;
  A.exec(`confirm=()=>{globalThis.__asked=(globalThis.__asked||0)+1;return false}`);
  A.exec("showHome()");
  assert.equal(A.run("globalThis.__asked"), 1);
  assert.equal(A.run("S.title"), "From A");
  assert.equal(A.run("document.body.className"), "trip");
  let prevented = false;
  A.emit("window", "beforeunload", { preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
});

// ============ 6. keyboard focus: inert behind a sheet and behind the home screen, and a closed phone panel ============
const BEHIND = ["map", "stat", "chip", "mc", "showside", "fcall", "dock", "side"];
const inertOf = (app, id) => app.run(`$(${JSON.stringify(id)}).inert`);
const states = (app, ids = BEHIND) => Object.fromEntries(ids.map((i) => [i, inertOf(app, i)]));
const all = (v, ids = BEHIND) => Object.fromEntries(ids.map((i) => [i, v]));
// a panel whose classList really remembers "open" (the test stub's does not)
const realSide = (app) => app.exec(`(()=>{const s=new Set();$("side").classList={add:x=>s.add(x),remove:x=>s.delete(x),toggle:x=>{s.has(x)?s.delete(x):s.add(x);return s.has(x)},contains:x=>s.has(x)}})()`);
const phone = (app, on) => app.exec(`matchMedia=()=>({matches:${on}})`);
const open6 = (opts = {}) => { const app = load({ now: NOW, storage: { [LS]: JSON.stringify([{ id: 1, title: "T", data: trip([fl({ f: "JFK", t: "LAX", dt: "09:00", at: "12:00" })]), updated: 1 }, { id: 2, title: "T2", data: trip([]), updated: 2 }]) }, ...opts }); app.exec("openTrip(1)"); app.exec('$("emo").hidden=true'); return app; }; // the real picker starts hidden; the stub''s elements start visible

test("6. with a sheet open everything behind it is inert; every way of closing it removes inert again", () => {
  const closers = {
    cancel: `closeSheet()`,
    "cancel with no focus move": `closeSheet(true)`,
    save: `ED.l.f="JFK";ED.l.t="LAX";ED.l.d="2027-05-01";ED.l.dt="09:00";ED.l.at="12:00";arrDate(ED.l);S.l.push(ED.l);closeSheet();commit("Flight added")`,
    "opening another trip": `openTrip(2)`,
    "going home": `showHome()`,
  };
  for (const [name, code] of Object.entries(closers)) {
    const app = open6();
    assert.deepEqual(states(app), all(false), "before, " + name);
    app.exec("openSheet(-1)");
    assert.deepEqual(states(app), all(true), "open, " + name);
    assert.notEqual(inertOf(app, "toast"), true, "the toast is never inert");
    assert.notEqual(inertOf(app, "emo"), true, "the emoji picker is never inert");
    assert.notEqual(inertOf(app, "cf"), true, "the other-tab message is never inert");
    app.exec(code);
    if (name === "going home") assert.deepEqual(states(app), all(true), "behind the home screen, " + name);
    else assert.deepEqual(states(app), all(false), "closed, " + name);
  }
  // Escape
  const app = open6();
  app.exec("openSheet(-1)");
  app.emit("document", "keydown", { key: "Escape" });
  assert.deepEqual(states(app), all(false), "Escape");
  // opening one sheet from another keeps it inert, and the last close frees it
  app.exec("openSheet(-1)"); app.exec("openSheet(-1)");
  assert.deepEqual(states(app), all(true), "sheet from sheet");
  app.exec("closeSheet()");
  assert.deepEqual(states(app), all(false), "sheet from sheet, closed");
  // the share sheet and the restore sheet use their own opening code
  app.exec("openShare()");
  assert.deepEqual(states(app), all(true), "share open");
  app.emit("document", "keydown", { key: "Escape" });
  assert.deepEqual(states(app), all(false), "share closed");
});

test("6. behind the home screen the trip is inert and the screen is not; opening a trip frees it; a sheet over the home screen makes the screen inert too", () => {
  const app = open6();
  app.exec("showHome()");
  assert.deepEqual(states(app), all(true));
  assert.equal(inertOf(app, "screen"), false);
  app.exec("openTrip(2)");
  assert.deepEqual(states(app), all(false));
  app.exec("showHome()");
  app.exec("$('sheet').hidden=false;syncInert()");
  assert.equal(inertOf(app, "screen"), true);
  app.exec("closeSheet(true)");
  assert.equal(inertOf(app, "screen"), false);
  assert.deepEqual(states(app), all(true), "still behind the home screen");
  app.exec("openTrip(1)");
  assert.deepEqual(states(app), all(false));
});

test("6. on a phone the closed Flights panel is inert and the open one is not; resize and rotate follow; desktop is never inert", () => {
  const app = open6();
  realSide(app);
  assert.equal(inertOf(app, "side"), false, "desktop");
  phone(app, true);
  app.emit("window", "resize");
  assert.equal(inertOf(app, "side"), true, "phone, closed");
  assert.equal(inertOf(app, "dock"), false, "only the panel");
  assert.equal(inertOf(app, "showside"), false, "the button that opens it is reachable");
  app.fire("showside", "click");
  assert.equal(inertOf(app, "side"), false, "phone, open");
  assert.equal(app.run('$("showside").textContent'), "Close");
  app.fire("showside", "click");
  assert.equal(inertOf(app, "side"), true, "phone, closed again");
  // rotate or widen to desktop while closed: free; back to a phone: inert; widen while open: free
  phone(app, false); app.emit("window", "resize");
  assert.equal(inertOf(app, "side"), false, "widened");
  phone(app, true); app.emit("window", "resize");
  assert.equal(inertOf(app, "side"), true);
  // a sheet opened from the open panel: the panel is inert behind the sheet, and free again after
  app.fire("showside", "click");
  app.exec("openSheet(-1)");
  assert.equal(inertOf(app, "side"), true);
  app.exec("closeSheet()");
  assert.equal(inertOf(app, "side"), false, "the panel is still open");
  // the panel closes while focus is inside it: focus goes to the button that opened it
  let focused = "";
  app.exec(`document.activeElement={}`);
  app.exec(`$("side").contains=()=>true;$("showside").focus=()=>{globalThis.__f="showside"}`);
  app.fire("showside", "click");
  assert.equal(app.run("globalThis.__f"), "showside");
});

test("6. focus returns to the button that opened the sheet", () => {
  const app = open6();
  const btn = `globalThis.__b={isConnected:true,focus(){globalThis.__got=1}};document.activeElement=__b`;
  app.exec(btn);
  app.exec("openSheet(-1)");
  app.exec("closeSheet()");
  return new Promise((ok) => setTimeout(() => { assert.equal(app.run("globalThis.__got"), 1); ok(); }, 20));
});

// ============ 7. restore in view-only mode ============
test("7. startRestore and restoreAdd do not return early in view-only mode: from the home screen after a shared link, a restore works and adds the trip", () => {
  const src = load({ now: NOW });
  const text = src.run(`makeBackup(JSON.stringify([{id:9,title:"Backed up trip",data:${JSON.stringify(trip([]))},updated:7}]),new Date(${NOW})).text`);
  const app = load({ now: NOW, hash: "#t=" + Buffer.from(JSON.stringify(trip([fl({})]))).toString("base64url") });
  app.exec("route()");
  assert.equal(app.run("RO"), true);
  app.exec("showHome()"); // the view-only flag is still set on the home screen
  assert.equal(app.run("RO"), true);
  app.exec(`startRestore(${JSON.stringify(text)})`);
  assert.equal(app.run('$("sheet").hidden'), false, "the restore sheet opens");
  assert.match(app.el("sheet"), /Restore trips/);
  app.exec("restoreAdd()");
  const items = JSON.parse(app.storage.get(LS));
  assert.deepEqual(items.map((x) => x.title), ["Backed up trip"]);
  assert.deepEqual(Object.fromEntries(BEHIND_IDS.map((i) => [i, app.run(`$("${i}").inert`)])), Object.fromEntries(BEHIND_IDS.map((i) => [i, true])), "behind the home screen again after the sheet closes");
});
const BEHIND_IDS = ["map", "dock", "side"];

// ============ 8. re-review: two tabs, sheets, failed saves, leaving, long connecting journeys ============
const fl3 = [1, 2, 3].map((n) => fl({ f: "JFK", t: "LAX", dt: "09:00", at: "12:00", al: "AA", fn: String(n) }));

test("8.1 'Load the other version' closes an open flight sheet and the emoji picker, so Save or Delete cannot hit another flight", () => {
  const { A, B, sync } = two4({ ...trip(fl3), title: "Start" });
  B.exec(`S.l.splice(0,1);svT=1;flush()`);
  sync(B, A);
  A.exec(`S.title="Mine";svT=1;flush()`);
  assert.equal(A.run('$("cf").hidden'), false);
  A.exec(`openSheet(1);openPick("ev",0,{getBoundingClientRect:()=>({left:0,bottom:0})})`);
  assert.equal(A.run('$("emo").hidden'), false);
  click4(A, "load");
  assert.equal(A.run("ED"), null, "no flight is being edited any more");
  assert.equal(A.run('$("sheet").hidden'), true);
  assert.equal(A.run('$("emo").hidden'), true);
  assert.equal(A.run('$("emo").dataset.k'), undefined);
  assert.equal(A.run("S.l.length"), 2);
  // the same with a shorter other version: no null flight can be stored
  const x = two4({ ...trip(fl3), title: "Start" });
  x.B.exec(`S.l.splice(1,2);svT=1;flush()`);
  x.sync(x.B, x.A);
  x.A.exec(`S.title="Mine";svT=1;flush()`);
  x.A.exec(`openSheet(2)`);
  click4(x.A, "load");
  assert.equal(x.A.run("ED"), null);
});

test("8.1 the quiet reload does not happen while the emoji picker is open", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  A.exec('$("emo").hidden=false');
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.emit("window", "storage", { key: LS });
  assert.equal(A.run("S.title"), "Start");
});

test("8.2 after a failed save, another tab's save asks instead of replacing the edit on screen", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  A.exec(`globalThis.__o=localStorage.setItem;localStorage.setItem=()=>{throw new Error("full")}`);
  A.exec(`S.title="MY EDIT";svT=1;flush()`);
  assert.equal(A.run("SAVEFAIL"), true);
  A.exec(`localStorage.setItem=__o`);
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.emit("window", "storage", { key: LS });
  assert.equal(A.run("S.title"), "MY EDIT");
  assert.equal(A.run('$("cf").hidden'), false);
  // saving the edit as a copy clears the failure of the old trip, so home does not warn
  click4(A, "copy");
  assert.equal(A.run("SAVEFAIL"), false);
  A.exec("showHome()");
  assert.doesNotMatch(A.html(), /could not be saved/);
});

test("8.2 loading the other version after a failed save clears the failure; a failed copy keeps the message and the edit", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  A.exec(`globalThis.__o=localStorage.setItem;localStorage.setItem=()=>{throw new Error("full")}`);
  A.exec(`S.title="MY EDIT";svT=1;flush()`);
  A.exec(`localStorage.setItem=__o`);
  B.exec(`S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.emit("window", "storage", { key: LS });
  A.exec(`localStorage.setItem=()=>{throw new Error("full")}`);
  click4(A, "copy");
  assert.equal(A.run('$("cf").hidden'), false);
  assert.equal(A.run("S.title"), "MY EDIT");
  assert.equal(A.run("CONF"), true);
  A.exec(`localStorage.setItem=__o`);
  click4(A, "load");
  assert.equal(A.run("S.title"), "From B");
  assert.equal(A.run("SAVEFAIL"), false);
});

const shareHash = (t) => "#t=" + Buffer.from(JSON.stringify(t)).toString("base64url");

test("8.3 when flush itself finds the conflict, home and a shared link stay on the trip with the message; a second press asks", () => {
  const mk = () => {
    const r = two4({ ...trip([]), title: "Start" });
    r.B.exec(`S.title="From B";svT=1;flush()`);
    r.sync(r.B, r.A);
    r.A.exec(`S.title="Mine";svT=1;confirm=()=>{globalThis.__asked=(globalThis.__asked||0)+1;return false}`);
    return r.A;
  };
  let A = mk();
  A.exec("showHome()");
  assert.equal(A.run("document.body.className"), "trip");
  assert.equal(A.run('$("cf").hidden'), false);
  assert.equal(A.run("globalThis.__asked||0"), 0);
  A.exec("showHome()");
  assert.equal(A.run("globalThis.__asked"), 1);
  // opening another trip never drops the edit
  A = mk();
  A.exec("openTrip(2)");
  assert.equal(A.run("CUR"), 1);
  assert.equal(A.run("S.title"), "Mine");
  assert.equal(A.run('$("cf").hidden'), false);
  // a shared link: the trip stays, "Save mine as a copy" still copies this trip, and the address goes back to match the screen
  A = mk();
  A.ctx.location.hash = shareHash(trip([fl({})]));
  A.exec("route()");
  assert.equal(A.run("RO"), false);
  assert.equal(A.run("CUR"), 1);
  assert.equal(A.run("S.title"), "Mine");
  assert.equal(A.run('$("cf").hidden'), false);
  assert.equal(A.ctx.location.hash, "");
  // and a second press (the link opened again) asks
  A.ctx.location.hash = shareHash(trip([fl({})]));
  A.exec("route()");
  assert.equal(A.run("globalThis.__asked"), 1);
  assert.equal(A.ctx.location.hash, "");
});

// ============ 9. a connecting journey entered as one row ============
const arr9 = (f, t, dt, at) => { const app = load({ now: NOW }); return app.run(`(()=>{const l=${lit(fl({ f, t, dt, at }))};arrDate(l);return{a:l.a,h:hrs(l)}})()`); };

test("9. a one row connecting journey keeps its real date; real date line flights still land the day before", () => {
  let r = arr9("SYD", "JFK", "10:00", "21:00");
  assert.equal(r.a, "2027-03-10");
  assert.ok(Math.abs(r.h - 27) < 0.01, "SYD JFK " + r.h);
  r = arr9("BKK", "LAX", "10:00", "23:00");
  assert.equal(r.a, "2027-03-10");
  assert.ok(Math.abs(r.h - 28) < 0.01, "BKK LAX " + r.h);
  for (const [f, t, dt, at] of [["HND", "LAX", "00:05", "17:05"], ["HKG", "LAX", "00:05", "19:05"], ["HND", "JFK", "00:05", "22:00"], ["SIN", "SFO", "00:05", "22:00"], ["AKL", "HNL", "00:05", "22:00"]])
    assert.equal(arr9(f, t, dt, at).a, "2027-03-09", f + t);
});

// ============ 10. two timing gaps around the two-tab message ============
test("10. closing the tab right after an edit saves it, or asks first when the other tab changed the trip", () => {
  const { A, B, sync } = two4({ ...trip([]), title: "Start" });
  let asked = 0;
  const close = () => A.emit("window", "beforeunload", { preventDefault: () => { asked++; } });
  close();
  assert.equal(asked, 0, "nothing waiting: no question");
  A.exec(`S.title="Quick";svT=1`);
  close();
  assert.equal(asked, 0, "one tab: saved without a question");
  assert.equal(stored4(A)[0].title, "Quick");
  sync(A, B);
  B.exec(`openTrip(1);S.title="From B";svT=1;flush()`);
  sync(B, A);
  A.exec(`S.title="Mine";svT=1`);
  close();
  assert.equal(asked, 1, "the other tab changed it: the browser asks");
  assert.equal(stored4(A)[0].title, "From B");
  assert.equal(A.run("S.title"), "Mine");
});

test("10. a save still waiting when the message appears is cancelled, so the copy opens at once and home opens cleanly", () => {
  const mk = () => {
    const { A, B, sync } = two4({ ...trip([]), title: "Start" });
    B.exec(`S.title="From B";svT=1;flush()`);
    sync(B, A);
    A.exec(`S.title="Mine";SAVEFAIL=true;FAILID=1;svT=1`);
    A.emit("window", "storage", { key: LS });
    assert.equal(A.run('$("cf").hidden'), false);
    assert.equal(A.run("svT"), null);
    return A;
  };
  let A = mk();
  click4(A, "copy");
  assert.equal(A.run("S.title"), "Mine (copy)");
  assert.equal(A.run('$("cf").hidden'), true);
  A = mk();
  A.exec("confirm=()=>true;showHome()");
  assert.equal(A.run("document.body.className"), "home");
  assert.equal(A.run('$("cf").hidden'), true);
});
