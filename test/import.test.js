// T5: paste an itinerary, PREVIEW the flights, fix or untick, then add. Made-up data only.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./harness");

const NOWMS = Date.UTC(2026, 11, 20); // "today" for these tests: 20 Dec 2026
const a = load({ now: NOWMS });
const imp = (text, who = 2) => a.run(`parseImport(${JSON.stringify(text)},${who},new Date(${NOWMS}))`);
const one = (text) => imp(text).found[0];
const sheet = (app) => app.run(`$("sheet").innerHTML`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- parseImport: what is found ------------------------------------------------------------------
const SAMPLE = [
  "Your trip. Booking ref QXZ7WP",
  "AS 55 PHX 07:00 AM -> LAX 08:10 AM",
  "Outbound UA 321 Fri 05 Feb 2027 PHX 08:15 AM -> LGA 4:30 PM",
  "Return UA 322 Mon 08 Feb 2027 LGA 10:00 AM -> PHX 1:20 PM",
  "DL 400 Sat 13 Feb 2027 (XYZ) 09:00 -> (PHX) 11:00",
  "BA 77 12 Mar 2027 New York 10:00 -> Boston 12:00",
].join("\n");

test("a made-up itinerary: two good flights, and three that need a fix are listed with reasons", () => {
  const r = imp(SAMPLE, 2);
  assert.deepEqual(r.found.map((x) => x.flight.fn), ["AS55", "UA321", "UA322", "DL400", "BA77"]);
  const [as, o, ret, dl, ba] = r.found.map((x) => x.flight);
  assert.deepEqual([o.f, o.t, o.d, o.dt, o.at, o.w], ["PHX", "LGA", "2027-02-05", "08:15", "16:30", 2]);
  assert.deepEqual([ret.f, ret.t, ret.d, ret.dt, ret.at], ["LGA", "PHX", "2027-02-08", "10:00", "13:20"]);
  assert.equal(as.d, "", "no date in the text: nothing is filled in");
  assert.match(r.found[0].why.d, /date/i);
  assert.equal(dl.f, "");
  assert.equal(r.found[3].why.f, "Unknown airport XYZ");
  assert.equal(dl.t, "PHX");
  assert.equal(ba.f, "");
  assert.equal(r.found[4].why.f, "Which airport? Use a code");
  assert.equal(ba.t, "BOS");
  assert.equal(r.found[1].line.slice(0, 6), "UA 321");
  assert.deepEqual(r.found[1].check, "");
});

test("an unknown code is not swapped for the city named next to it", () => {
  const f = one("UA 100 2027-03-01 Phoenix (XYZ) 08:00 -> LGA 12:00");
  assert.equal(f.flight.f, "");
  assert.equal(f.why.f, "Unknown airport XYZ");
  assert.equal(f.flight.t, "LGA");
});

test("empty and odd input gives nothing and does not throw", () => {
  for (const t of ["", "   ", "no flights here at all", "UA 12", "Booked 3 Jan 2027, ref AB1234"]) {
    const r = imp(t);
    assert.equal(r.found.length, 0, JSON.stringify(t));
  }
  assert.deepEqual(a.run(`parseImport(null,2,new Date(${NOWMS})).found`), []);
  assert.deepEqual(a.run(`parseImport(undefined,9,"x").found`), []);
});

test("who is flying is kept; a bad value means both", () => {
  assert.equal(one("UA 100 2027-03-01 PHX 08:00 LGA 12:00").flight.w, 2);
  assert.equal(imp("UA 100 2027-03-01 PHX 08:00 LGA 12:00", 0).found[0].flight.w, 0);
  assert.equal(imp("UA 100 2027-03-01 PHX 08:00 LGA 12:00", 7).found[0].flight.w, 2);
});

test("year comes from the date given, not from the real clock", () => {
  const f = one("UA 100 5 Mar PHX 08:00 LGA 12:00").flight;
  assert.equal(f.d, "2027-03-05"); // today is 20 Dec 2026, so 5 March is next year
  const g = a.run(`parseImport("UA 100 5 Dec PHX 08:00 LGA 12:00",2,new Date(${Date.UTC(2026, 5, 1)})).found[0].flight.d`);
  assert.equal(g, "2026-12-05");
});

// ---- dates ---------------------------------------------------------------------------------------------
test("day-first dates: 05FEB2027, 05FEB27, 5/Feb/2027 and 05-Feb-27", () => {
  for (const d of ["05FEB2027", "05FEB27", "5/Feb/2027", "05-Feb-27", "5 February 2027", "2027-02-05"]) {
    const x = one(`UA 94 ${d} PHX 08:00 LGA 10:00`);
    assert.equal(x.flight.d, "2027-02-05", d);
    assert.equal(x.check, "", d + " is clear");
  }
});

test("'05 Feb 27' reads as Feb 27 but is marked Check the date, with the text it came from", () => {
  const x = one("UA 90 05 Feb 27 PHX 08:00 LGA 10:00");
  assert.equal(x.flight.d, "2027-02-27");
  assert.equal(x.src, "05 Feb 27");
  assert.match(x.check, /^Check the date/);
  assert.match(x.check, /27 Feb 2027/);
  assert.match(x.check, /5 Feb 2027/);
});

test("all-number dates are never guessed: 05/02/2027 is listed with no date and Check the date", () => {
  const x = one("UA 91 05/02/2027 PHX 08:00 LGA 10:00");
  assert.equal(x.flight.d, "");
  assert.equal(x.src, "05/02/2027");
  assert.match(x.check, /^Check the date/);
  assert.match(x.check, /5 Feb 2027/);
  assert.match(x.check, /2 May 2027/);
  assert.match(x.why.d, /^Check the date/);
  // only one reading is possible: filled in, no mark
  const day = one("UA 92 25/02/2027 PHX 08:00 LGA 10:00");
  assert.equal(day.flight.d, "2027-02-25");
  assert.equal(day.check, "");
  const mon = one("UA 93 02/25/2027 PHX 08:00 LGA 10:00");
  assert.equal(mon.flight.d, "2027-02-25");
  const same = one("UA 93 05/05/2027 PHX 08:00 LGA 10:00");
  assert.equal(same.flight.d, "2027-05-05");
  assert.equal(same.check, "");
  assert.equal(one("UA 93 31/02/2027 PHX 08:00 LGA 10:00").flight.d, "");
  assert.match(one("UA 93 31/02/2027 PHX 08:00 LGA 10:00").why.d, /does not exist/);
});

test("a date out of range and a date taken from an earlier line are explained", () => {
  assert.match(one("UA 95 1850-01-01 PHX 08:00 LGA 10:00").why.d, /out of range/i);
  const r = imp("Trip date 2027-03-01\nUA 96 PHX 08:00 LGA 10:00");
  assert.equal(r.found[0].flight.d, "2027-03-01");
  assert.ok(r.found[0].notes.some((n) => /earlier/i.test(n)), r.found[0].notes.join("|"));
});

test("old parseTxt still reads old-style dates the same way (the new date forms only add)", () => {
  const go = (t) => a.run(`parseTxt(${JSON.stringify(t)},0).map(l=>[l.fn,l.d,l.f,l.t,l.dt,l.at])`);
  assert.deepEqual(go("DL 1234 Fri, 5 Feb 2027 SEA 10:45 AM ORD 4:00 PM"), [["DL1234", "2027-02-05", "SEA", "ORD", "10:45", "16:00"]]);
  assert.deepEqual(go("DL 1234 05FEB2027 SEA 10:45 ORD 16:00"), [["DL1234", "2027-02-05", "SEA", "ORD", "10:45", "16:00"]]);
  assert.equal(a.run(`dates("Feb 5",${Date.UTC(2025, 0, 1)})[0].d`), "2025-02-05", "dates() takes the clock as a second argument");
});

// ---- times and overnight ------------------------------------------------------------------------------
test("missing times stay empty with a note", () => {
  const none = one("UA 96 2027-03-01 PHX LGA");
  assert.deepEqual([none.flight.dt, none.flight.at, none.flight.a], ["", "", "2027-03-01"]);
  assert.ok(none.notes.some((n) => /time/i.test(n)));
  const half = one("UA 96 2027-03-01 PHX 08:00 LGA");
  assert.deepEqual([half.flight.dt, half.flight.at], ["08:00", ""]);
  assert.ok(half.notes.some((n) => /arriv/i.test(n)));
});

test("overnight: +1, next day, and arrival earlier once time zones are applied", () => {
  const arr = (text, extra) => a.run(`(()=>{const x=parseImport(${JSON.stringify(text)},2,new Date(${NOWMS})).found[0];return[x.extra,importFlight(x.flight,x.extra).a]})()`);
  assert.deepEqual(arr("UA 97 2027-03-01 SFO 11:00 PM -> JFK 7:00 AM +1", 1), [1, "2027-03-02"]);
  assert.deepEqual(arr("UA 97 2027-03-01 SFO 11:00 PM -> JFK 7:00 AM (+1)", 1), [1, "2027-03-02"]);
  assert.deepEqual(arr("UA 97 2027-03-01 SFO 11:00 PM -> JFK 7:00 AM next day", 1), [1, "2027-03-02"]);
  assert.deepEqual(arr("UA 97 2027-03-01 LAX 11:00 AM -> NRT 3:00 PM", 0), [0, "2027-03-02"]);
  assert.deepEqual(arr("UA 97 2027-03-01 PHX 08:00 -> LGA 16:00", 0), [0, "2027-03-01"]);
  assert.equal(a.run(`importFlight({f:"PHX",t:"LGA",d:"2027-03-01",dt:"",at:"",a:""},1).a`), "2027-03-02", "+1 with no times");
});

test("more than two times or airports in one line gets a note to check", () => {
  const x = one("UA 98 2027-03-01 PHX 07:30 boarding 08:00 -> LGA 16:00 via DEN");
  assert.ok(x.notes.some((n) => /more than two/i.test(n)), x.notes.join("|"));
});

// ---- problems and duplicates (pure) --------------------------------------------------------------------
test("importIssues lists what is missing and clears when the flight is complete", () => {
  const x = one("DL 400 2027-02-13 (XYZ) 09:00 -> (PHX) 11:00");
  assert.deepEqual(a.run(`importIssues(${JSON.stringify(x.flight)},${JSON.stringify(x.why)})`), ["Unknown airport XYZ"]);
  assert.deepEqual(a.run(`importIssues({...${JSON.stringify(x.flight)},f:"LAX"},${JSON.stringify(x.why)})`), []);
  assert.deepEqual(a.run(`importIssues({...${JSON.stringify(x.flight)},f:"PHX"},{})`), ["From and To are the same"]);
  assert.deepEqual(a.run(`importIssues({f:"PHX",t:"LGA",d:""},{})`), ["Date missing"]);
});

test("dupOf: same flight number and date, or same route, date and time", () => {
  const l = { f: "PHX", t: "LGA", d: "2027-02-05", dt: "08:15", at: "16:30", fn: "UA321" };
  const has = (flight, list) => a.run(`dupOf(${JSON.stringify(flight)},${JSON.stringify(list)})`);
  assert.equal(has(l, [{ ...l, f: "ATL", fn: "UA 321" }]), true, "same number and date, spaces and case do not matter");
  assert.equal(has({ ...l, fn: "" }, [{ ...l, fn: "DL1" }]), true, "same route, date and time");
  assert.equal(has({ ...l, fn: "" }, [{ ...l, fn: "DL1", dt: "09:00" }]), false);
  assert.equal(has(l, [{ ...l, fn: "UA322", d: "2027-02-06" }]), false);
  assert.equal(has(l, [{ ...l, f: "New York", fn: "X1" }]), false, "a different airport is not the same flight");
  assert.equal(has({ ...l, f: "JFK", fn: "" }, [{ ...l, f: "New York", fn: "" }]), true, "an old city name counts as its airport");
});

// ---- speed and hostile text -----------------------------------------------------------------------------
test("200,000 characters of hostile text stay under a second", () => {
  const cases = {
    flightNumbers: "UA 12 ".repeat(40000),
    manyFlights: "UA 1234 2027-03-01 PHX 08:00 LGA 10:00\n".repeat(6000),
    oneLongLine: "XYZ ".repeat(50000),
    numericDates: "05/02/2027 ".repeat(18000),
    months: "5 Feb ".repeat(33000),
    codesAndTimes: "UA 12 (ABC) 1:00 PM ".repeat(10000),
    cities: ("UA 12 New York Boston " + "a".repeat(30)).repeat(3500),
    oneChunk: "UA 12 " + "PHX 1:00 AM 05/02/2027 05FEB27 ".repeat(6500),
    spaces: "UA 12" + " ".repeat(190000) + "PHX 08:00 LGA 09:00",
  };
  for (const [name, t] of Object.entries(cases)) {
    const s = Date.now();
    const r = imp(t.slice(0, 200000));
    const ms = Date.now() - s;
    assert.ok(ms < 1000, name + " took " + ms + " ms");
    assert.ok(r.found.length <= 2000, name);
  }
});

test("text over 200,000 characters is cut and says so", () => {
  assert.equal(a.run(`parseImport("x".repeat(200001),2,new Date(${NOWMS})).cut`), true);
  assert.equal(a.run(`parseImport("x".repeat(200000),2,new Date(${NOWMS})).cut`), false);
});

test("the quoted source line is cut to about 80 characters and has no control characters", () => {
  const x = one("UA 100 2027-03-01 PHX 08:00 LGA 10:00 " + "word ".repeat(100) + "\u202e\u0007");
  assert.ok(x.line.length <= 81, x.line.length + "");
  assert.doesNotMatch(x.line, /[\u0000-\u001f\u202e]/);
});

// ---- the sheet: preview, fix, add ----------------------------------------------------------------------
function open(txt, setup = "") {
  const app = load({ now: NOWMS });
  app.exec(`S=clean(blank());norm();${setup};openSheet(-1);ED.txt=${JSON.stringify(txt)}`);
  return app;
}
const click = (app, id, a_) => app.exec(`$("sheet").onclick({target:{closest:()=>({id:${JSON.stringify(id || "")},dataset:{a:${JSON.stringify(a_ || "")}}}),dataset:{}}})`);
const TWO = "UA 321 Fri 05 Feb 2027 PHX 08:15 AM -> LGA 4:30 PM\nUA 322 Mon 08 Feb 2027 LGA 10:00 AM -> PHX 1:20 PM";

test("Preview stores nothing; Add selected adds only the ticked flights", async () => {
  const app = open(TWO);
  const w0 = app.writes.length;
  click(app, "imp");
  assert.equal(app.run("S.l.length"), 0);
  assert.equal(app.writes.length, w0, "nothing written by the preview");
  assert.equal(app.run("ED.pv.items.length"), 2);
  assert.equal(app.run("pvCount()"), 2, "all on by default");
  assert.match(sheet(app), /Flights found/);
  assert.match(sheet(app), /Add 2 flights/);
  app.exec("pvTick(1,false)");
  assert.equal(app.run("pvCount()"), 1);
  assert.match(app.run(`$("pvact").innerHTML`), /Add 1 flight\b/);
  click(app, "", "pvadd");
  assert.deepEqual(app.run("S.l.map(l=>l.fn)"), ["UA321"]);
  assert.equal(app.run("ED"), null, "the sheet closes after adding");
  assert.match(app.run(`$("toast").textContent`), /Added 1 flight/);
});

test("the button is disabled at zero selected and Add does nothing then", () => {
  const app = open(TWO);
  click(app, "imp");
  app.exec("pvTick(0,false);pvTick(1,false)");
  assert.equal(app.run("pvCount()"), 0);
  assert.match(app.run(`$("pvact").innerHTML`), /<button[^>]*data-a="pvadd"[^>]*disabled[^>]*>Add selected<\/button>|<button[^>]*disabled[^>]*data-a="pvadd"[^>]*>Add selected<\/button>/);
  click(app, "", "pvadd");
  assert.equal(app.run("S.l.length"), 0);
  assert.notEqual(app.run("ED"), null, "the sheet stays open");
});

test("Cancel, Escape and the close button store nothing; Back to text keeps the text", () => {
  // Escape runs closeSheet() (the page's keydown handler), so it is tested through that function
  for (const how of ["cancel", "x", "esc"]) {
    const app = open(TWO);
    const w0 = app.writes.length;
    click(app, "imp");
    assert.notEqual(app.run("ED"), null);
    if (how === "esc") app.exec(`closeSheet()`); else click(app, "", "close");
    assert.equal(app.run("S.l.length"), 0, how);
    assert.equal(app.writes.length, w0, how);
    assert.equal(app.run("ED"), null, how);
  }
  const app = open(TWO);
  click(app, "imp");
  click(app, "", "pvback");
  assert.equal(app.run("ED.pv"), null);
  assert.equal(app.run("ED.txt"), TWO);
  assert.ok(sheet(app).includes("UA 321 Fri 05 Feb 2027"), "the text is back in the box");
  assert.equal(app.run("S.l.length"), 0);
});

test("no pasted text is saved anywhere except the fields of the flights added", () => {
  const trip = JSON.stringify([{ id: "t1", title: "Test", data: { title: "Test", p: [], ev: [], l: [] }, updated: 1 }]);
  const app = load({ now: NOWMS, storage: { "mitm.trips": trip } });
  app.exec(`CUR="t1";STAMP=1;S=clean(blank());norm();openSheet(-1);ED.txt=${JSON.stringify("SECRETWORD Outbound " + TWO + " SECRETTAIL")}`);
  click(app, "imp");
  click(app, "", "pvadd");
  app.exec("flush()");
  const saved = [...app.storage.values()].join("\n");
  assert.doesNotMatch(saved, /SECRETWORD|SECRETTAIL|Outbound|4:30/);
  assert.match(saved, /UA321/);
  assert.equal(app.run("S.l.length"), 2);
});

test("the choice of who is flying applies to all and is shown in the preview", () => {
  const app = open(TWO);
  app.exec("ED.l.w=1");
  click(app, "imp");
  assert.match(sheet(app), /Flying: /);
  assert.match(sheet(app), /Partner/);
  click(app, "", "pvadd");
  assert.deepEqual(app.run("S.l.map(l=>l.w)"), [1, 1]);
  const both = open(TWO);
  click(both, "imp");
  click(both, "", "pvadd");
  assert.deepEqual(both.run("S.l.map(l=>l.w)"), [2, 2]);
});

test("a flight with a problem is listed, cannot be ticked, and can be fixed in place", () => {
  const app = open("AS 55 PHX 07:00 AM -> LAX 08:10 AM\nDL 400 Sat 13 Feb 2027 (XYZ) 09:00 -> (PHX) 11:00");
  click(app, "imp");
  assert.equal(app.run("pvCount()"), 0);
  assert.match(sheet(app), /Unknown airport XYZ/);
  assert.match(sheet(app), /No date found/);
  click(app, "", "pvadd");
  assert.equal(app.run("S.l.length"), 0, "an incomplete flight is never added");
  assert.match(sheet(app), /disabled/);
  // fix: pick From for DL 400 (row 1), a date for AS 55 (row 0)
  app.exec(`pvEditToggle(1)`);
  assert.match(sheet(app), /id="pve-1"/);
  assert.match(app.run(`$("pve-1").innerHTML`), /id="ap-p1f"/);
  assert.match(app.run(`$("pve-1").innerHTML`), /id="ap-p1t"/);
  assert.match(app.run(`$("pve-1").innerHTML`), /data-pvf="d"/);
  app.exec(`cbPick("p1f","LAX")`);
  assert.equal(app.run("pvCount()"), 1, "complete now, so it is ticked");
  app.exec(`pvField(0,"d","2027-03-02")`);
  assert.equal(app.run("pvCount()"), 2);
  assert.doesNotMatch(app.run(`$("pvh-0").innerHTML`), /No date/);
  click(app, "", "pvadd");
  assert.deepEqual(app.run("S.l.map(l=>[l.fn,l.f,l.t,l.d])"), [["AS55", "PHX", "LAX", "2027-03-02"], ["DL400", "LAX", "PHX", "2027-02-13"]]);
});

test("fixing the date clears the Check the date mark; times can be edited and emptied", () => {
  const app = open("UA 91 05/02/2027 PHX 08:00 LGA 10:00");
  click(app, "imp");
  assert.match(sheet(app), /Check the date/);
  assert.match(sheet(app), /05\/02\/2027/, "the text the date came from is shown");
  assert.equal(app.run("pvCount()"), 0);
  app.exec(`pvField(0,"d","2027-02-05");pvField(0,"at","")`);
  assert.equal(app.run("pvCount()"), 1);
  assert.doesNotMatch(app.run(`$("pvh-0").innerHTML`), /Check the date/);
  click(app, "", "pvadd");
  assert.deepEqual(app.run("S.l.map(l=>[l.d,l.dt,l.at,l.a])"), [["2027-02-05", "08:00", "", "2027-02-05"]]);
});

test("an overnight flight shows 'arrives next day' and is stored with the later arrival date", () => {
  const app = open("UA 97 2027-03-01 SFO 11:00 PM -> JFK 7:00 AM +1");
  click(app, "imp");
  assert.match(sheet(app), /arrives next day/i);
  click(app, "", "pvadd");
  assert.deepEqual(app.run("S.l.map(l=>[l.d,l.a])"), [["2027-03-01", "2027-03-02"]]);
});

test("a flight already in the trip is marked and unticked, and so is a repeat in the text", () => {
  const app = open(TWO + "\nUA 321 Fri 05 Feb 2027 PHX 08:15 AM -> LGA 4:30 PM");
  app.exec(`S.l.push({w:2,f:"LGA",t:"PHX",d:"2027-02-08",a:"2027-02-08",dt:"10:00",at:"13:20",al:"",fn:"UA 322",fare:"",px:0,bk:"",note:"",u:""})`);
  click(app, "imp");
  assert.deepEqual(app.run("ED.pv.items.map(x=>x.on)"), [true, false, false]);
  assert.equal(sheet(app).match(/Already in this trip/g).length, 1);
  assert.equal(sheet(app).match(/Listed twice in the text/g).length, 1);
  assert.deepEqual(app.run("ED.pv.items.map(x=>x.rep)"), [false, false, true]);
  click(app, "", "pvadd");
  assert.deepEqual(app.run("S.l.map(l=>l.fn)"), ["UA 322", "UA321"]);
});

test("the limit of flights per trip is explained and nothing partial is added", () => {
  const fill = `S.l=Array.from({length:499},(_,i)=>({w:2,f:"PHX",t:"LGA",d:"2028-01-01",a:"2028-01-01",dt:"08:00",at:"12:00",al:"",fn:"ZZ"+(100+i),fare:"",px:0,bk:"",note:"",u:""}))`;
  const app = open(TWO, fill);
  click(app, "imp");
  assert.equal(app.run("pvCount()"), 2);
  click(app, "", "pvadd");
  assert.equal(app.run("S.l.length"), 499, "none of the two were added");
  assert.match(app.run(`$("toast").textContent`), /500 flights/);
  assert.match(app.run(`$("pverr").textContent`), /500 flights.*2/);
  app.exec("pvTick(1,false)");
  click(app, "", "pvadd");
  assert.equal(app.run("S.l.length"), 500);
});

test("at most 100 rows are shown, with a clear line about the rest", () => {
  const txt = Array.from({ length: 150 }, (_, i) => `UA ${100 + i} ${new Date(Date.UTC(2027, 2, 1 + i)).toISOString().slice(0, 10)} PHX 08:00 LGA 10:00`).join("\n");
  const app = open(txt);
  click(app, "imp");
  assert.equal(app.run("ED.pv.items.length"), 100);
  assert.match(sheet(app), /Showing the first 100 of 150/);
  click(app, "", "pvadd");
  assert.equal(app.run("S.l.length"), 100);
});

test("the 200,000 character cut is stated in the preview", () => {
  const app = open(TWO + "\n" + "x ".repeat(110000));
  click(app, "imp");
  assert.match(sheet(app), /first 200,000 characters/);
  const none = open("x ".repeat(150000));
  click(none, "imp");
  assert.match(sheet(none), /No flights found/);
  assert.match(sheet(none), /first 200,000 characters/);
});

test("hostile text is escaped everywhere in the preview, including the quoted line", () => {
  const app = open(`UA 100 2027-03-01 <img src=x onerror=alert(1)> PHX 08:00 LGA 10:00 "><script>alert(2)</script> 'q'\nUA 101 2027-03-01 (<iframe>) 1:00 PM`);
  click(app, "imp");
  const h = app.run(`$("sheet").innerHTML`);
  assert.doesNotMatch(h, /<img|<script|<iframe|onerror=alert\(1\)>/);
  assert.match(h, /&lt;img/);
});

test("focus moves to the preview heading, and to the text box on Back", async () => {
  const app = open(TWO);
  app.exec(`$("pvh").focus=()=>{globalThis.__focus="pvh"};$("txt").focus=()=>{globalThis.__focus="txt"}`);
  click(app, "imp");
  await wait(20);
  assert.equal(app.exec("globalThis.__focus"), "pvh");
  click(app, "", "pvback");
  await wait(20);
  assert.equal(app.exec("globalThis.__focus"), "txt");
});

test("labels are real: the heading is named, the rows have checkboxes with labels, the result is announced", () => {
  const app = open(TWO);
  click(app, "imp");
  const h = app.run(`$("sheet").innerHTML`);
  assert.match(h, /<h2 id="pvh" tabindex="-1"/);
  assert.match(h, /role="status"/);
  assert.match(h, /<label[^>]*class="pvt"[^>]*>\s*<input type="checkbox"/);
  assert.match(h, /aria-expanded="false"/);
  assert.match(h, /data-pvedit="0"/);
  assert.match(h, /Fri, Feb 5, 2027/, "date with weekday");
  assert.match(h, /8:15 AM/);
  assert.match(h, /UA321/);
  assert.match(h, /PHX/);
});

test("the page still has the Preview step and no one-step import button text", () => {
  const app = open(TWO);
  const h = app.run(`$("sheet").innerHTML`);
  assert.match(h, /Preview flights/);
  assert.doesNotMatch(h, /Import flights/);
});
