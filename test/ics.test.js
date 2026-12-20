// T9: the calendar file. toIcs(trip, stamp) is pure; the button is checked through the page script.
const test = require("node:test");
const assert = require("node:assert");
const { load, HTML } = require("./harness");

const STAMP = Date.UTC(2027, 0, 15, 12, 30, 45);
const flight = (over = {}) => ({ w: 1, f: "SEA", t: "ORD", d: "2027-02-05", a: "2027-02-05", dt: "09:00", at: "15:00", al: "Sample Air", fn: "SA101", ...over });
const trip = (over = {}) => ({ title: "Made-up trip", tc: "#d5dae2", p: [{ n: "You", c: "#007afc", e: "x", h: "" }, { n: "Partner", c: "#34c759", e: "y", h: "" }], ev: [], l: [], ...over });
const ics = (app, t, stamp = STAMP) => { app.ctx.TRIP = t; return app.run(`toIcs(TRIP,new Date(${stamp}))`); };
const unfold = (s) => s.replace(/\r\n /g, "");
const lines = (s) => unfold(s).split("\r\n");
const events = (s) => unfold(s).split("BEGIN:VEVENT\r\n").slice(1).map((e) => e.split("END:VEVENT")[0]);
const prop = (ev, name) => { const m = new RegExp("^" + name + "[;:](.*)$", "m").exec(ev.replace(/\r\n/g, "\n")); return m ? m[0] : null; };

test("a timed flight gets exact UTC start and end from the airports' own time zones, the same instants the map uses", () => {
  const app = load();
  const out = ics(app, trip({ l: [flight()] }));
  const [e] = events(out);
  assert.equal(prop(e, "DTSTART"), "DTSTART:20270205T170000Z"); // Seattle 09:00 PST
  assert.equal(prop(e, "DTEND"), "DTEND:20270205T210000Z"); // Chicago 15:00 CST
  // the same instants as the map's own maths
  app.ctx.TRIP = trip({ l: [flight()] });
  const map = app.run(`(()=>{S=clean(TRIP);return [abs(S.l[0],0)*36e5,abs(S.l[0],1)*36e5]})()`);
  assert.equal(map[0], Date.UTC(2027, 1, 5, 17));
  assert.equal(map[1], Date.UTC(2027, 1, 5, 21));
});

test("a flight into a clock-change gap moves forward by the gap, like the map", () => {
  const app = load();
  const out = ics(app, trip({ l: [flight({ f: "JFK", t: "ORD", d: "2027-03-14", a: "2027-03-14", dt: "02:30", at: "09:00" })] }));
  const [e] = events(out);
  assert.equal(prop(e, "DTSTART"), "DTSTART:20270314T073000Z"); // 02:30 does not exist, 03:30 EDT
  assert.equal(prop(e, "DTEND"), "DTEND:20270314T140000Z"); // 09:00 CDT
});

test("a flight across the date line", () => {
  const app = load();
  const [e] = events(ics(app, trip({ l: [flight({ f: "NRT", t: "LAX", d: "2027-06-10", a: "2027-06-10", dt: "17:00", at: "11:00" })] })));
  assert.equal(prop(e, "DTSTART"), "DTSTART:20270610T080000Z");
  assert.equal(prop(e, "DTEND"), "DTEND:20270610T180000Z");
  const [e2] = events(ics(app, trip({ l: [flight({ f: "LAX", t: "AKL", d: "2027-06-10", a: "2027-06-12", dt: "22:00", at: "06:00" })] })));
  assert.equal(prop(e2, "DTSTART"), "DTSTART:20270611T050000Z");
  assert.equal(prop(e2, "DTEND"), "DTEND:20270611T180000Z"); // 2027-06-12 06:00 NZST = 06-11 18:00Z
});

test("the file has CRLF line endings, a calendar wrapper, a version, a product id and a DTSTAMP on every entry", () => {
  const app = load();
  const out = ics(app, trip({ l: [flight(), flight({ dt: "" })], ev: [{ n: "Dinner", d: "2027-02-06", e: "2027-02-06", m: "x" }] }));
  assert.ok(out.endsWith("\r\n"));
  assert.ok(!/(^|[^\r])\n/.test(out), "no bare line feed");
  const L = out.split("\r\n");
  assert.equal(L[0], "BEGIN:VCALENDAR");
  assert.equal(L[1], "VERSION:2.0");
  assert.match(L[2], /^PRODID:-\/\/.+\/\/EN$/);
  assert.equal(L[L.length - 2], "END:VCALENDAR");
  const ev = events(out);
  assert.equal(ev.length, 3);
  for (const e of ev) assert.match(prop(e, "DTSTAMP"), /^DTSTAMP:20270115T123045Z$/);
});

test("an empty trip gives a valid, empty calendar", () => {
  const app = load();
  assert.equal(ics(app, trip()), "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Meet in the Middle//Calendar file//EN\r\nCALSCALE:GREGORIAN\r\nEND:VCALENDAR\r\n");
});

test("a flight with one time or none is an all-day entry that says times are missing, with an exclusive end date", () => {
  const app = load();
  for (const over of [{ dt: "" }, { at: "" }, { dt: "", at: "" }]) {
    const [e] = events(ics(app, trip({ l: [flight({ ...over, d: "2027-02-05", a: "2027-02-06" })] })));
    assert.equal(prop(e, "DTSTART"), "DTSTART;VALUE=DATE:20270205");
    assert.equal(prop(e, "DTEND"), "DTEND;VALUE=DATE:20270207", "arrival day 02-06, so the exclusive end is 02-07");
    assert.match(prop(e, "SUMMARY"), /times missing/i);
    assert.match(prop(e, "DESCRIPTION"), /times missing/i);
  }
});

test("a flight whose times give zero or negative length does not make an invalid entry", () => {
  const app = load();
  for (const over of [{ at: "09:00" }, { at: "03:00" }, { a: "2027-02-04" }]) {
    const out = ics(app, trip({ l: [flight(over)] }));
    const [e] = events(out);
    const s = /DTSTART[^:]*:(\d{8}(T\d{6}Z)?)/.exec(e), n = /DTEND[^:]*:(\d{8}(T\d{6}Z)?)/.exec(e);
    assert.ok(s && n);
    assert.equal(s[2] === undefined, n[2] === undefined, "both dates or both date-times");
    assert.ok(n[1] > s[1], "end after start: " + s[1] + " " + n[1]);
  }
});

test("all-day events: exclusive end date, an unnamed event is called Event, an old emoji is kept", () => {
  const app = load();
  const out = ics(app, trip({ ev: [{ n: "Concert", d: "2027-03-01", e: "2027-03-03", m: "🎵" }, { n: "", d: "2027-03-31", e: "2027-03-31", m: "" }, { n: "Plain", d: "2027-12-31", e: "2027-12-31", m: "" }, { n: "No date", d: "", e: "", m: "" }] }));
  const ev = events(out);
  assert.equal(ev.length, 3, "an event with no date cannot be placed and is left out");
  assert.equal(prop(ev[0], "DTSTART"), "DTSTART;VALUE=DATE:20270301");
  assert.equal(prop(ev[0], "DTEND"), "DTEND;VALUE=DATE:20270304");
  assert.equal(prop(ev[0], "SUMMARY"), "SUMMARY:🎵 Concert");
  assert.equal(prop(ev[1], "SUMMARY"), "SUMMARY:Event");
  assert.equal(prop(ev[1], "DTEND"), "DTEND;VALUE=DATE:20270401");
  assert.equal(prop(ev[2], "DTEND"), "DTEND;VALUE=DATE:20280101");
});

test("flight title, location and description", () => {
  const app = load();
  const [e] = events(ics(app, trip({ l: [flight()] })));
  assert.equal(prop(e, "SUMMARY"), "SUMMARY:SA101 SEA to ORD (Partner)");
  assert.equal(prop(e, "LOCATION"), "LOCATION:Seattle Sea-Tac (SEA)");
  const d = prop(e, "DESCRIPTION").replace(/\\n/g, "\n").replace(/\\,/g, ",");
  assert.match(d, /Airline: Sample Air/);
  assert.match(d, /Flight: SA101/);
  assert.match(d, /Seattle \(SEA\) to Chicago \(ORD\)/);
  assert.match(d, /Departs: Fri, Feb 5 9:00 AM/);
  assert.match(d, /Arrives: Fri, Feb 5 3:00 PM/);
  // when both fly, both are named; person 0 is named too
  assert.match(prop(events(ics(app, trip({ l: [flight({ w: 2 })] })))[0], "SUMMARY"), /\(You and Partner\)/);
  assert.match(prop(events(ics(app, trip({ l: [flight({ w: 0 })] })))[0], "SUMMARY"), /\(You\)$/);
  // an old city name works and a missing flight number still gives a useful title
  assert.equal(prop(events(ics(app, trip({ l: [flight({ f: "Seattle", t: "Chicago", fn: "" })] })))[0], "SUMMARY"), "SUMMARY:Flight SEA to ORD (Partner)");
});

test("the description times are exactly what the app shows (t12 and fd)", () => {
  const app = load();
  app.ctx.TRIP = trip({ l: [flight({ dt: "00:05", at: "23:45", a: "2027-02-06" })] });
  const want = app.run(`[fd("2027-02-05")+" "+t12("00:05"),fd("2027-02-06")+" "+t12("23:45")]`);
  const d = prop(events(ics(app, app.ctx.TRIP))[0], "DESCRIPTION").replace(/\\,/g, ",");
  assert.ok(d.includes("Departs: " + want[0]), d);
  assert.ok(d.includes("Arrives: " + want[1]), d);
});

test("only an allow list is used: fares, prices, booking codes, notes, links and invented fields never appear", () => {
  const app = load();
  const secret = { fare: "FARE-SECRET", px: 987654, bk: "BOOKCODE-SECRET", note: "NOTE-SECRET", u: "https://example.test/LINK-SECRET", pd: "PAID-SECRET", cu: "EUR", seat: "SEAT-SECRET", extra: "EXTRA-SECRET" };
  const t = trip({ l: [flight(secret)], ev: [{ n: "Dinner", d: "2027-02-06", e: "2027-02-06", m: "x", note: "EVNOTE-SECRET", u: "https://example.test/EVLINK" }] });
  t.secretTop = "TOP-SECRET";
  t.p[0].pd = "PERSON-SECRET";
  const out = ics(app, t);
  for (const s of ["SECRET", "987654", "example.test", "EUR", "https"]) assert.ok(!out.includes(s), s);
});

test("header injection through a title, name or airline is impossible", () => {
  const app = load();
  const bad = "x\r\nBEGIN:VALARM\nATTACH:https://evil.test/a\rACTION:AUDIO\u2028END:VALARM\u0085ATTACH:y";
  const t = trip({ l: [flight({ al: bad, fn: bad })], ev: [{ n: bad, d: "2027-02-06", e: "2027-02-06", m: bad }] });
  t.p[1].n = bad;
  t.title = bad;
  const out = ics(app, t);
  const L = lines(out);
  assert.ok(!L.some((x) => /^(BEGIN:VALARM|ATTACH|ACTION|END:VALARM)/.test(x)), "no injected property");
  assert.deepEqual(L.filter((x) => /^(BEGIN|END):/.test(x)), ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "END:VEVENT", "BEGIN:VEVENT", "END:VEVENT", "END:VCALENDAR"], "only the wanted wrappers");
  // every physical line is a property, a wrapper or a fold
  const raw = out.split("\r\n");
  for (const x of raw.slice(0, -1)) assert.match(x, /^( [^]*|[A-Z][A-Z-]*([;:][^]*)?)$/);
});

test("control characters are removed and text is escaped: backslash, semicolon, comma, newline", () => {
  const app = load();
  const [e] = events(ics(app, trip({ ev: [{ n: "A, B; C\\D\nE\u0000F\u0007G\tH", d: "2027-02-06", e: "2027-02-06", m: "" }] })));
  assert.equal(prop(e, "SUMMARY"), "SUMMARY:A\\, B\\; C\\\\D\\nEFG H");
  const out = ics(app, trip({ ev: [{ n: "x\u001by\u007fz\ud800w", d: "2027-02-06", e: "2027-02-06", m: "" }] }));
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(out));
  assert.ok(out.includes("SUMMARY:xyzw"));
});

test("lines are folded at 75 bytes without splitting a character, and unfold to the original", () => {
  const app = load();
  const name = "Ünï😀cødé ".repeat(20).slice(0, 200) + "👩‍👩‍👧‍👦" + "界".repeat(60);
  const out = ics(app, trip({ ev: [{ n: name, d: "2027-02-06", e: "2027-02-06", m: "🎉" }], l: [flight({ al: name })] }));
  for (const x of out.split("\r\n")) {
    assert.ok(Buffer.byteLength(x, "utf8") <= 75, "too long: " + Buffer.byteLength(x, "utf8"));
    assert.ok(!x.includes("\ufffd"));
    assert.equal(Buffer.from(x, "utf8").toString("utf8"), x);
  }
  assert.ok(out.split("\r\n").some((x) => x.startsWith(" ")), "something was folded");
  const e = events(out)[1]; // flights come first, then events
  assert.equal(prop(e, "SUMMARY"), "SUMMARY:🎉 " + name.replace(/,/g, "\\,"));
});

test("the same flight keeps its UID, two identical flights differ, different flights differ, and the UID shows no content", () => {
  const app = load();
  const uid = (t, i = 0) => /^UID:(.*)$/m.exec(events(ics(app, t))[i])[1];
  const t = trip({ l: [flight(), flight(), flight({ fn: "SA102" }), flight({ dt: "10:00" }), flight({ d: "2027-02-06" }), flight({ w: 0 })], ev: [{ n: "Dinner", d: "2027-02-06", e: "2027-02-06", m: "x" }] });
  const a = ics(app, t, STAMP), b = ics(app, t, STAMP + 86400000 * 40);
  const ids = (s) => events(s).map((e) => /^UID:(.*)$/m.exec(e)[1]);
  assert.deepEqual(ids(a), ids(b), "a later export keeps the UIDs");
  assert.equal(new Set(ids(a)).size, ids(a).length, "all different");
  for (const id of ids(a)) assert.match(id, /^mitm-[0-9a-f]{32}@mitm\.invalid$/);
  // renaming the trip, the people or adding a note does not change a UID
  const t2 = JSON.parse(JSON.stringify(t));
  t2.title = "Renamed"; t2.p[1].n = "Someone else"; t2.l[0].note = "x"; t2.l[0].fare = "y";
  assert.deepEqual(ids(ics(app, t2)), ids(a));
  // changing the date or the time makes a new entry (the old one stays in the calendar: there is no server to tell it)
  const moved = trip({ l: [flight({ d: "2027-02-07", a: "2027-02-07" })] });
  assert.notEqual(uid(moved), uid(trip({ l: [flight()] })));
  assert.notEqual(uid(trip({ l: [flight({ dt: "10:00" })] })), uid(trip({ l: [flight()] })));
  assert.ok(!/SA101|SEA|ORD|Partner/i.test(uid(trip({ l: [flight()] }))));
});

test("500 flights and 500 events finish quickly and keep unique UIDs", () => {
  const app = load();
  const t = trip({ l: Array.from({ length: 500 }, (_, i) => flight({ d: "2027-0" + (1 + (i % 9)) + "-1" + (i % 9), a: "2027-0" + (1 + (i % 9)) + "-1" + (i % 9), fn: "SA" + i })), ev: Array.from({ length: 500 }, (_, i) => ({ n: "Event " + i, d: "2027-05-05", e: "2027-05-06", m: "x" })) });
  app.ctx.TRIP = t;
  const t0 = Date.now();
  const out = app.run(`toIcs(TRIP,new Date(${STAMP}))`);
  assert.ok(Date.now() - t0 < 2000, "took " + (Date.now() - t0));
  const ids = events(out).map((e) => /^UID:(.*)$/m.exec(e)[1]);
  assert.equal(ids.length, 1000);
  assert.equal(new Set(ids).size, 1000);
});

test("the file name and type: meet-in-the-middle-YYYY-MM-DD.ics, no trip title", () => {
  const app = load();
  assert.equal(app.run(`icsName(new Date(2027,0,5))`), "meet-in-the-middle-2027-01-05.ics");
  assert.equal(app.run(`backupName(new Date(2027,0,5))`), "meet-in-the-middle-backup-2027-01-05.json");
});

// ---- the button ----
const clickIcs = (app) => app.fire("scroll", "click", { id: "ics", dataset: {}, closest: () => null });
const stub = (app) => app.exec(`globalThis.DL=[];globalThis.URL={createObjectURL:b=>{DL.push({blob:b.parts[0],type:b.type});return "blob:test"},revokeObjectURL(){}};globalThis.Blob=class{constructor(p,o){this.parts=p;this.type=o&&o.type}};document.createElement=t=>{const a={tag:t,style:{},click(){DL.push({click:a.download})},remove(){}};return a};document.body.appendChild=()=>{}`);

test("the Calendar file button sits with Share, downloads the file, and says what is left out and that it does not update by itself", () => {
  assert.match(HTML, /<button class="lk" id="addev">Add event<\/button><h3>Calendar<\/h3><button id="ics">Calendar file<\/button>/, "a Calendar section after Add event");
  assert.ok(/<div class="foot"><button class="p" id="addfl">Add flight<\/button><button id="share">Share<\/button><\/div>/.test(HTML), "the footer has only Add flight and Share");
  const app = load({ now: STAMP, storage: { "mitm.trips": JSON.stringify([{ id: 5, title: "T", data: trip({ l: [flight({ bk: "BOOKCODE-SECRET" })] }), updated: 5 }]) } });
  stub(app);
  app.exec(`openTrip(5)`);
  clickIcs(app);
  const dl = app.run("DL");
  assert.equal(dl[0].type, "text/calendar;charset=utf-8");
  assert.match(dl[0].blob, /^BEGIN:VCALENDAR\r\n/);
  assert.ok(!dl[0].blob.includes("BOOKCODE"));
  assert.match(dl[1].click, /^meet-in-the-middle-\d{4}-\d{2}-\d{2}\.ics$/);
  assert.ok(!dl[1].click.includes("T"), "no trip title in the name");
  const msg = app.run(`$("toast").textContent`);
  assert.match(msg, /fares, booking codes, notes and links are left out/i);
  assert.ok(HTML.includes("Flights and events only: no fares, booking codes, notes or links. It does not update by itself. If a flight changes, delete the old entry and download again."));
});

test("an empty trip says why instead of downloading, and a view-only shared trip can download", () => {
  const app = load({ now: STAMP, storage: { "mitm.trips": JSON.stringify([{ id: 5, title: "T", data: trip(), updated: 5 }]) } });
  stub(app);
  app.exec(`openTrip(5)`);
  clickIcs(app);
  assert.deepEqual(app.run("DL"), []);
  assert.match(app.run(`$("toast").textContent`), /Add a flight or an event first/);
  app.exec(`showShared(clean(${JSON.stringify(trip({ l: [flight()] }))}),false)`);
  assert.equal(app.run("RO"), true);
  clickIcs(app);
  assert.equal(app.run("DL").length, 2);
  // the Calendar section is in the scrolling panel, so the footer can stay hidden in view-only trips, as before
  assert.match(HTML, /\.ro \.foot,/);
  assert.ok(app.el("scroll").includes('id="ics"'), "the view-only panel has the button");
});

test("a download that fails says so and changes nothing", () => {
  const app = load({ now: STAMP, storage: { "mitm.trips": JSON.stringify([{ id: 5, title: "T", data: trip({ l: [flight()] }), updated: 5 }]) } });
  app.exec(`openTrip(5)`);
  const before = app.storage.get("mitm.trips");
  app.exec(`globalThis.URL={createObjectURL(){throw new Error("no")}}`);
  clickIcs(app);
  assert.match(app.run(`$("toast").textContent`), /could not make the file/i);
  assert.equal(app.storage.get("mitm.trips"), before);
});

test("the page makes no network calls and the CSP is unchanged", () => {
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "js", "core.js"), "utf8")));
  assert.ok(HTML.includes(`content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'none'; base-uri 'none'"`));
});
