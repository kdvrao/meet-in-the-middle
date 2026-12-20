// Release 2, T0: day-first dates in pasted bookings, fast parsing of crafted text, and no lost or misplaced saves.
// All bookings here are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, b64url } = require("./harness");

const app0 = load();
const parse = (txt) => app0.run(`parseTxt(${JSON.stringify(txt)},0)`);
const dateOf = (d) => { const r = parse(`DL 1234 ${d} SEA 10:45 AM ORD 4:00 PM`); return r.length ? r[0].d : null; };

// ---- (a) day-first dates ----------------------------------------------------------------------
test("dates: day-first forms with a year", () => {
  for (const d of ["5 Feb 2027", "05 February 2027", "Fri, 5 Feb 2027", "5-Feb-2027", "5th Feb 2027", "5 FEB 2027", "5 Feb, 2027", "Date:5 Feb 2027", "5-Feb-27"])
    assert.equal(dateOf(d), "2027-02-05", d);
  assert.equal(dateOf("1st September 2027"), "2027-09-01");
  assert.equal(dateOf("31 Dec 2027"), "2027-12-31");
});

test("dates: day-first without a year follows the same year rule as month-first", () => {
  for (const [a, b] of [["5 Feb", "Feb 5"], ["28 August", "August 28"], ["1 May", "May 1"], ["31 Dec", "Dec 31"]]) {
    assert.ok(dateOf(b), b);
    assert.equal(dateOf(a), dateOf(b), a);
  }
  // a time or a count right after the month is not the day
  assert.equal(parse("DL 1234 5 Feb 10:45 AM SEA 4:00 PM ORD")[0].d, dateOf("Feb 5"));
  assert.equal(dateOf("5 Feb\n2 passengers"), dateOf("Feb 5"));
});

test("dates: month-first and ISO forms are unchanged", () => {
  for (const d of ["Feb 5 2027", "Feb 5, 2027", "February 5th, 2027", "Feb. 5, 2027", "FEB 05 2027", "Fri, Feb 5, 2027", "DepartsFeb 5, 2027", "2027-02-05", "Feb 2027-02-05"])
    assert.equal(dateOf(d), "2027-02-05", d);
});

test("dates: a month followed by a year has no day", () => {
  assert.equal(dateOf("Feb 2027"), null);
  assert.equal(dateOf("February 2027"), null);
});

test("dates: impossible day-first dates are skipped", () => {
  for (const d of ["30 Feb 2027", "29 Feb 2027", "31-Apr-2027", "45 Jan 2027", "0 Jan 2027"]) assert.equal(dateOf(d), null, d);
  assert.equal(dateOf("29 Feb 2028"), "2028-02-29");
});

test("dates: flight numbers, times, prices and counts never become the day", () => {
  for (const d of ["Flight 101 Feb 5, 2027", "Flight 10 Feb 5, 2027", "2 bags Feb 5 2027", "Terminal 2 Feb 5 2027", "10:45 5 Feb 2027", "10:45 AM 5 Feb 2027", "10:45 Feb 5, 2027"])
    assert.equal(parse(`Trip 2027-02-05\nDL 1234 ${d} SEA 10:45 AM ORD 4:00 PM`)[0].d, "2027-02-05", d);
  for (const d of ["10:15 Feb 2027", "Flight 101 Feb 2027", "$15 Feb 2027", "$1,015 Feb 2027", "Gate B12 Feb 2027"]) {
    const ds = app0.run(`dates(${JSON.stringify(d)}).map(x=>x.d)`);
    assert.deepEqual(ds, [], d);
  }
  // the number belongs to the flight, also when it could be a day
  assert.equal(parse("DL 12 Feb 2027 SEA 10:45 AM ORD 4:00 PM").length, 0);
  assert.equal(parse("DL 12 Feb 5, 2027 SEA 10:45 AM ORD 4:00 PM")[0].d, "2027-02-05");
  assert.equal(parse("DL 12 5 Feb 2027 SEA 10:45 AM ORD 4:00 PM")[0].d, "2027-02-05");
});

test("dates: ordinary words are not day-first months", () => {
  const first = (d) => app0.run(`dates(${JSON.stringify(d)}).map(x=>x.d)`);
  assert.deepEqual(first("5 Marriott points, 2 Decks, under 2 may travel"), []);
  assert.deepEqual(first("Juneau 5 Feb 2027"), ["2027-02-05"]);
  assert.deepEqual(first("Mary 5 Feb 2027"), ["2027-02-05"]);
});

test("dates: all-number dates are still not guessed", () => {
  for (const d of ["05/02/2027", "5.2.2027", "05-02-2027"]) assert.equal(dateOf(d), null, d);
});

test("dates: a whole day-first booking imports, each flight with its own date", () => {
  const r = parse(`Fri, 5 Feb 2027
DL 1234 Seattle (SEA) 10:45 AM to Chicago (ORD) 4:00 PM
Mon, 8 Feb 2027
UA 567 Chicago (ORD) 09:10 to Seattle (SEA) 11:40
DEPARTS ON 12 FEB 2027 AC 88 SEA 13:00 ORD 18:00`);
  assert.deepEqual(r.map((l) => [l.fn, l.d]), [["DL1234", "2027-02-05"], ["UA567", "2027-02-08"], ["AC88", "2027-02-12"]]);
  const up = parse("DL 1234 DEPARTS ON 05 FEB 2027 SEA 10:45 ORD 16:00");
  assert.deepEqual(up.map((l) => [l.fn, l.d]), [["DL1234", "2027-02-05"]]);
});

// ---- (b) speed and size -----------------------------------------------------------------------
const timed = (txt) => { const t0 = process.hrtime.bigint(); const r = parse(txt); return { r, ms: Number(process.hrtime.bigint() - t0) / 1e6 }; };

test("speed: crafted pastes finish in under 1 second", () => {
  const fill = (s, n = 200000) => s.repeat(Math.ceil(n / s.length)).slice(0, n);
  const cases = {
    "Jan x 20000": "AB 12 " + "Jan".repeat(20000),
    "Jan to the cap": "AB 12 " + fill("Jan"),
    "5 Jan": "AB 12 " + fill("5 Jan "), "5Jan": "AB 12 " + fill("5Jan"), "5-Jan-": "AB 12 " + fill("5-Jan-"),
    digits: "AB 12 " + fill("5"), letters: "AB 12 " + fill("a"), spaces: "AB 12 5 Jan" + fill(" "), "Jan + spaces": "AB 12 " + fill("Jan" + " ".repeat(500)),
    "many flight numbers": fill("AB 12 "), "flights and dates": fill("AB 12 Jan 5 "), "flights and times": fill("AB 12 10:45 11:45 "),
  };
  for (const [name, txt] of Object.entries(cases)) { const { ms } = timed(txt); assert.ok(ms < 1000, `${name}: ${Math.round(ms)} ms`); }
});

const bigMail = (size) => {
  const noise = "Thank you for booking. Seat maps, bags and check in are in the app. Your fare may change until March. ";
  const a = "DL 1234 Fri, 5 Feb 2027 SEA 10:45 AM ORD 4:00 PM\n", b = "UA 567 Mon, Feb 8, 2027 ORD 9:10 AM SEA 11:40 AM\n";
  return (a + noise.repeat(Math.ceil(size / noise.length))).slice(0, size - b.length - 1) + "\n" + b;
};
test("speed: a 200 KB ordinary email still imports its flights", () => {
  const { r, ms } = timed(bigMail(200000));
  assert.deepEqual(r.map((l) => [l.fn, l.d]), [["DL1234", "2027-02-05"], ["UA567", "2027-02-08"]]);
  assert.ok(ms < 1000, ms + " ms");
});

// Updated for release 2 (T5): import is now two steps, Preview and then Add selected, so the test previews, reads the note in the
// preview, then adds. The cut at 200,000 characters and its message are unchanged; the message now sits in the preview.
test("cap: text over 200,000 characters is cut and the message says so", () => {
  const go = (txt) => {
    const app = load();
    app.exec(`S=clean(blank());norm();openSheet(-1);ED.txt=${JSON.stringify(txt)};$("sheet").onclick({target:{closest:()=>({id:"imp",dataset:{}}),dataset:{}}})`);
    const preview = app.run(`$("sheet").innerHTML`);
    app.exec(`$("sheet").onclick({target:{closest:()=>({id:"",dataset:{a:"pvadd"}}),dataset:{}}})`);
    return { n: app.run("S.l.length"), msg: app.run(`$("toast").textContent`), preview };
  };
  const exact = go(bigMail(200000));
  assert.equal(exact.n, 2);
  assert.doesNotMatch(exact.preview, /200,000/);
  const over = go(bigMail(200001) + "x");
  assert.equal(over.n, 2, "the flight that ends inside the limit is kept");
  assert.match(over.preview, /200,000 characters/);
  const far = go(bigMail(300000));
  assert.equal(far.n, 1);
  assert.match(far.preview, /200,000 characters/);
  assert.match(far.msg, /Added 1 flight/);
  const none = go("x ".repeat(150000));
  assert.equal(none.n, 0);
  assert.match(none.preview, /No flights found.*200,000 characters/s);
});
// ---- (c) pending saves ------------------------------------------------------------------------
const LS = "mitm.trips";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function two() {
  const s = app0.run("sample()");
  const app = load({ storage: { [LS]: JSON.stringify([{ id: 1, title: "One", data: { ...s, title: "One" }, updated: 1 }, { id: 2, title: "Two", data: { ...s, title: "Two" }, updated: 2 }]) } });
  app.writes = 0;
  const set = app.ctx.localStorage.setItem;
  app.ctx.localStorage.setItem = (k, v) => { app.writes++; set(k, v); };
  app.trips = () => JSON.parse(app.storage.get(LS));
  app.titles = () => app.trips().map((t) => [t.title, t.data.title]);
  app.edit = (title) => app.fire("scroll", "input", { id: "ttl", dataset: {}, value: title });
  app.exec("openTrip(1)");
  return app;
}
const EDITED = [["One edited", "One edited"], ["Two", "Two"]];
const leave = {
  "opening another trip": (app) => app.exec("openTrip(2)"),
  "the trips list": (app) => app.exec(`$("back").onclick()`),
  "a shared link": (app) => app.exec(`location.hash="#t=${b64url({ ...app0.run("sample()"), title: "Shared" })}";route()`),
  "a broken shared link": (app) => app.exec(`location.hash="#t=%%%";route()`),
  "pagehide": (app) => app.emit("window", "pagehide"),
  "hiding the page": (app) => { app.ctx.document.visibilityState = "hidden"; app.emit("document", "visibilitychange"); },
};
for (const [name, go] of Object.entries(leave)) {
  test(`save: a pending edit is kept by ${name}, in its own trip only`, async () => {
    const app = two();
    app.edit("One edited");
    go(app);
    assert.deepEqual(app.titles(), EDITED, "right away");
    assert.equal(app.writes, 1);
    await wait(500);
    assert.deepEqual(app.titles(), EDITED, "after the delay");
    assert.equal(app.writes, 1, "the old timer wrote again");
  });
  test(`save: ${name} does not rewrite storage when nothing was edited`, async () => {
    const app = two(), before = app.storage.get(LS);
    go(app);
    await wait(500);
    assert.equal(app.writes, 0);
    assert.equal(app.storage.get(LS), before);
  });
}

test("save: New trip straight after an edit keeps the edit and stores a clean new trip", async () => {
  const app = two();
  app.edit("One edited");
  app.exec(`showHome();$("nt").onclick()`);
  await wait(500);
  assert.deepEqual(app.titles(), [...EDITED, ["New trip", "New trip"]]);
});

test("save: reopening the same trip shows the pending edit", () => {
  const app = two();
  app.edit("One edited");
  app.exec("openTrip(1)");
  assert.equal(app.run("S.title"), "One edited");
});

test("save: a shared trip is never stored, and Save a copy adds only the copy", async () => {
  const app = two();
  app.edit("One edited");
  leave["a shared link"](app);
  app.edit("Changed while view only");
  app.emit("window", "pagehide");
  await wait(500);
  assert.deepEqual(app.titles(), EDITED);
  app.exec(`S.title="Shared";$("cpy").onclick()`);
  assert.deepEqual(app.titles(), [...EDITED, ["Shared", "Shared"]]);
  app.edit("Copy edited");
  app.exec("openTrip(2)");
  assert.deepEqual(app.titles(), [...EDITED, ["Copy edited", "Copy edited"]]);
});

test("save: becoming visible does not save early; the normal delay still saves once", async () => {
  const app = two();
  app.edit("One edited");
  app.emit("document", "visibilitychange");
  assert.equal(app.writes, 0);
  await wait(500);
  assert.equal(app.writes, 1);
  assert.deepEqual(app.titles(), EDITED);
  app.emit("window", "pagehide");
  assert.equal(app.writes, 1);
});

test("save: a trip deleted while an edit was pending does not come back", async () => {
  const app = two();
  app.edit("One edited");
  app.exec(`delTrip(1);showHome()`); // was storeAll(loadAll().filter(...)): the page now deletes through delTrip, the one delete function
  await wait(500);
  assert.deepEqual(app.titles(), [["Two", "Two"]]);
});
