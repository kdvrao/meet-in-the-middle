// T8: backup and restore. All trips here are made up. People keep their only copy of their trips in storage,
// so most of these tests prove that nothing is lost, changed or half written.
const test = require("node:test");
const assert = require("node:assert");
const { load } = require("./harness");

const LS = "mitm.trips";
const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);
const EXTRA = { pd: "0", cu: "EUR", seat: "12A", secret: "xyzzy" }; // invented fields a later release might add
const flight = (over = {}) => ({ w: 2, f: "Seattle", t: "Chicago", d: "2027-02-05", a: "2027-02-05", dt: "09:00", at: "15:00", al: "Sample Air", fn: "SA100", fare: "Basic fare", px: 123.45, bk: "ABC123", note: "Made-up note", u: "https://example.test/booking", ...over });
const trip = (title = "Made-up trip", over = {}) => ({
  title, tc: "#d5dae2",
  p: [{ n: "Sam", c: "#007afc", e: "🧔", h: "Seattle" }, { n: "Alex", c: "#34c759", e: "👩", h: "" }],
  ev: [{ n: "Party", d: "2027-02-06", e: "2027-02-07", m: "🎉" }],
  l: [flight(), flight({ w: 0, f: "Chicago", t: "Seattle", d: "2027-02-10", a: "2027-02-10", fn: "SA200" })], ...over,
});
const entry = (id, t, updated = id) => ({ id, title: t.title, data: t, updated });
const store = (arr) => ({ [LS]: JSON.stringify(arr) });
const make = (app, text) => { app.ctx.IN = text; return app.run(`makeBackup(IN,new Date(${NOW}))`); };
const parse = (app, text) => { app.ctx.IN = text; return app.run(`parseBackup(IN,${NOW})`); };
const file = (trips, over = {}) => JSON.stringify({ format: "mitm-backup", version: 1, exported: "2027-01-15T12:00:00.000Z", trips, ...over });

// ---- making a backup ----

test("makeBackup keeps every stored field, including invented ones at every level, and builds from the stored text", () => {
  const t = trip("Made-up trip", { secret: "top", p: [{ n: "Sam", c: "#007afc", e: "🧔", h: "Seattle", ...EXTRA }, { n: "Alex", c: "#34c759", e: "👩", h: "" }], ev: [{ n: "Party", d: "2027-02-06", e: "2027-02-07", m: "🎉", ...EXTRA }], l: [flight(EXTRA)] });
  const e = { ...entry(11, t, 22), futureField: { a: [1, 2, { b: "kept" }] } };
  const app = load();
  const r = make(app, JSON.stringify([e]));
  assert.equal(r.ok, true);
  assert.equal(r.count, 1);
  assert.equal(r.skipped, 0);
  const b = JSON.parse(r.text);
  assert.equal(b.format, "mitm-backup");
  assert.equal(b.version, 1);
  assert.equal(b.exported, "2027-01-15T12:00:00.000Z");
  assert.deepEqual(b.trips, [e], "the whole stored entry, nothing dropped, nothing invented");
  for (const s of ["ABC123", "Basic fare", "123.45", "Made-up note", "example.test", "xyzzy", "12A", "kept"]) assert.ok(r.text.includes(s), s);
});

test("making a backup never writes to storage and a pending edit is saved first", () => {
  const app = load({ storage: store([entry(5, trip("Old title"))]) });
  app.exec(`openTrip(5);S.title="Edited title";save()`);
  const before = app.storage.get(LS);
  assert.ok(before.includes("Old title"), "the edit is only pending");
  app.exec(`globalThis.URL={createObjectURL:()=>"blob:x",revokeObjectURL(){}};globalThis.Blob=class{constructor(p){this.p=p}};document.createElement=()=>({style:{},click(){},remove(){}});document.body.appendChild=()=>{}`);
  app.exec(`doBackup()`);
  assert.ok(app.storage.get(LS).includes("Edited title"), "flushed first");
  const w = app.writes.length;
  app.exec(`doBackup()`);
  assert.equal(app.writes.length, w, "a second backup writes nothing");
});

test("makeBackup leaves out unreadable entries and says how many", () => {
  const good = entry(1, trip("Good one"));
  const app = load();
  const r = make(app, JSON.stringify([good, null, "text", 7, [1], { id: 2, title: "No data" }, { id: 3, title: "Bad data", data: "oops" }, { id: 4, title: "Array data", data: [] }]));
  assert.equal(r.ok, true);
  assert.equal(r.count, 1);
  assert.equal(r.skipped, 7);
  assert.deepEqual(JSON.parse(r.text).trips, [good]);
});

test("makeBackup refuses damaged storage, an empty list and a list with nothing readable, with no file text", () => {
  const app = load();
  for (const bad of ["{not json", "42", '{"a":1}', "null", "[1,2"]) {
    const r = make(app, bad);
    assert.equal(r.ok, false, bad);
    assert.equal(r.text, undefined, "no file is offered");
    assert.match(r.message, /could not be read/i);
  }
  for (const empty of [null, "", "[]"]) {
    const r = make(app, empty);
    assert.equal(r.ok, false);
    assert.match(r.message, /no saved trips/i);
  }
  const r = make(app, JSON.stringify([null, "x"]));
  assert.equal(r.ok, false);
  assert.match(r.message, /None of your saved trips could be read/);
});

test("a backup the app could not restore is never made: over the trip limit or the size limit, and the advice never says delete trips", () => {
  const app = load();
  const mini = (i) => ({ id: i + 1, title: "T", data: { title: "T" }, updated: 1 });
  const r = make(app, JSON.stringify(Array.from({ length: 30001 }, (_, i) => mini(i))));
  assert.equal(r.ok, false);
  assert.match(r.message, /30000/);
  assert.match(r.message, /Nothing was changed/);
  assert.ok(!/delete/i.test(r.message), r.message);
  assert.equal(make(app, JSON.stringify(Array.from({ length: 30000 }, (_, i) => mini(i)))).ok, true);
  const big = [entry(1, trip("Big", { l: [flight({ note: "x".repeat(5000) })], pad: "y".repeat(21 * 1024 * 1024) }))];
  const r2 = make(app, JSON.stringify(big));
  assert.equal(r2.ok, false);
  assert.match(r2.message, /too large/i);
  assert.ok(!/delete/i.test(r2.message), r2.message);
  assert.match(r2.message, /still saved in this browser/);
  assert.match(r2.message, /Share/);
});

test("the trip limit is high enough that browser storage runs out first (5.24M characters / smallest trip the app writes)", () => {
  const app = load();
  const small = app.run(`(()=>{const d=blank();return JSON.stringify({id:1700000000000,title:d.title,data:d,updated:1700000000000}).length})()`);
  const limit = app.run("BK_MAXTRIPS");
  // a stored list is a JSON array: one comma per trip
  const fit = Math.floor(5242880 / (small + 1));
  assert.ok(limit >= fit, limit + " trips >= the " + fit + " that fit (smallest entry " + small + " chars)");
});

test("250 trips make a backup and come back whole; a file at the trip limit is read in good time", () => {
  const app = load();
  const arr = Array.from({ length: 250 }, (_, i) => entry(1000 + i, trip("Trip " + i), 5000 + i));
  const made = make(app, JSON.stringify(arr));
  assert.equal(made.ok, true);
  assert.equal(made.count, 250);
  app.ctx.F = made.text;
  const r = app.run(`(()=>{const p=parseBackup(F,${NOW});const m=mergeRestore("[]",p.trips,${NOW});return{n:p.trips.length,added:m.added,list:JSON.parse(m.text).length}})()`);
  assert.deepEqual(r, { n: 250, added: 250, list: 250 });
  // at the limit
  const mini = (i) => ({ id: i + 1, title: "Trip " + i, data: { title: "Trip " + i, tc: "#d5dae2", p: [{ n: "Sam", c: "#007afc", e: "🧔", h: "" }, { n: "Alex", c: "#34c759", e: "👩", h: "" }], ev: [], l: [] }, updated: 1 + i });
  const maxText = file(Array.from({ length: 30000 }, (_, i) => mini(i)));
  const t0 = Date.now();
  app.ctx.F = maxText;
  const q = app.run(`(()=>{const p=parseBackup(F,${NOW});const plan=planRestore(p.trips,[]);const m=mergeRestore("[]",p.trips,${NOW});return{n:p.trips.length,plan:plan.length,added:m.added,len:m.text.length}})()`);
  const ms = Date.now() - t0;
  assert.deepEqual([q.n, q.plan, q.added], [30000, 30000, 30000]);
  assert.ok(ms < 8000, "30000 trips took " + ms + " ms");
  console.log("30000 trips parse+plan+merge: " + ms + " ms, " + maxText.length + " bytes");
});
test("the app can always restore a backup it made: a full browser store of the largest characters fits the limit", () => {
  // Browsers hold about 5 million characters per site. Three bytes per character (Chinese text) is the worst case for the file: 5.24M x 3 = 15.7 MB, under the 20 MB limit.
  const app = load();
  const note = "字".repeat(5000);
  const big = (n) => trip("Largest " + n, { l: Array.from({ length: 500 }, (_, i) => flight({ d: "2027-03-01", a: "2027-03-01", fn: "F" + i, note, al: "字".repeat(1000), bk: "字".repeat(1000), fare: "字".repeat(1000), u: "https://example.test/" + "a".repeat(3900) })) });
  const arr = [entry(1, big(1))];
  const stored = JSON.stringify(arr);
  assert.ok(stored.length > 5.2e6 && stored.length < 8e6, "more than a browser would store: " + stored.length);
  app.ctx.IN = stored;
  const t0 = Date.now();
  const r = app.run(`(()=>{const r=makeBackup(IN,new Date(${NOW}));if(!r.ok)return{ok:false,m:r.message};globalThis.OUT=r.text;const p=parseBackup(OUT,${NOW});return{ok:true,bytes:utf8len(OUT),back:p.ok&&p.trips.length,skipped:p.skipped,limit:BK_MAXBYTES}})()`);
  assert.equal(r.ok, true, r.m);
  assert.ok(r.bytes <= r.limit, r.bytes + " <= " + r.limit);
  assert.equal(r.back, 1);
  assert.equal(r.skipped, 0);
  assert.ok(r.bytes > 12e6, "the test really is near the worst case: " + r.bytes);
  assert.ok(Date.now() - t0 < 5000);
});

test("backupName uses the local date and no names", () => {
  const app = load();
  assert.equal(app.run(`backupName(new Date(2027,0,5,23,59))`), "meet-in-the-middle-backup-2027-01-05.json");
  assert.equal(app.run(`backupName(new Date(2027,11,31,0,1))`), "meet-in-the-middle-backup-2027-12-31.json");
});

// ---- reading a file ----

test("round trip: every trip comes back with the same cleaned content, fares and notes included", () => {
  const trips = [entry(1, trip("One")), entry(2, trip("Two", { tc: "#ff0000" }))];
  const app = load();
  const made = make(app, JSON.stringify(trips));
  const r = parse(app, made.text);
  assert.equal(r.ok, true);
  assert.equal(r.trips.length, 2);
  assert.equal(r.skipped, 0);
  assert.deepEqual(r.trips[0].data.l[0], { w: 2, f: "Seattle", t: "Chicago", d: "2027-02-05", a: "2027-02-05", dt: "09:00", at: "15:00", al: "Sample Air", fn: "SA100", fare: "Basic fare", px: 123.45, bk: "ABC123", note: "Made-up note", u: "https://example.test/booking" });
  assert.equal(r.trips[0].data.p[0].h, "Seattle");
  assert.equal(r.trips[0].data.ev[0].n, "Party");
  assert.equal(r.trips[1].data.tc, "#ff0000");
  assert.equal(r.trips[0].title, "One");
  assert.equal(r.trips[0].updated, 1);
});

test("a BOM and Windows line endings still work", () => {
  const app = load();
  const text = JSON.stringify(JSON.parse(file([entry(1, trip("One"))])), null, 2).replace(/\n/g, "\r\n");
  assert.equal(parse(app, "\uFEFF" + text).ok, true);
  assert.equal(parse(app, text).ok, true);
});

test("hostile and wrong files give a calm message, never throw, and are fast", () => {
  const app = load();
  const deep = "[".repeat(100000) + "]".repeat(100000);
  const cases = {
    empty: "", spaces: "   \n", notJson: "hello", binary: "\u0000\u0001\u0002PK\u0003\u0004\ufffd\ufffd", html: "<script>alert(1)</script>",
    array: "[]", number: "42", nul: "null", str: '"x"',
    wrongFormat: file([], { format: "other" }), noFormat: JSON.stringify({ trips: [] }),
    tripsNumber: file(42), tripsObject: file({ a: 1 }), tripsNull: file(null),
    versionString: file([], { version: "1" }), versionZero: file([], { version: 0 }), versionFraction: file([], { version: 1.5 }),
    deep, deepInTrips: '{"format":"mitm-backup","version":1,"trips":[' + '{"data":'.repeat(20000) + "1" + "}".repeat(20000) + "]}",
    huge: "x".repeat(21 * 1024 * 1024),
    tooMany: file(Array.from({ length: 30001 }, (_, i) => ({ id: i, title: "T", data: { title: "T" }, updated: 1 }))),
    noTrips: file([]),
  };
  for (const [name, text] of Object.entries(cases)) {
    const t0 = Date.now();
    const r = parse(app, text);
    assert.equal(r.ok, false, name);
    assert.equal(typeof r.message, "string", name);
    assert.ok(r.message.length > 5 && r.message.length < 200, name);
    assert.ok(Date.now() - t0 < 1000, name + " took " + (Date.now() - t0));
  }
  assert.equal(parse(app, file([], { version: 2 })).message, "This backup was made by a newer version of the app.");
  assert.equal(parse(app, file([], { version: 99 })).message, "This backup was made by a newer version of the app.");
});

test("bad entries are skipped and counted, and __proto__ and constructor keys do nothing", () => {
  const app = load();
  const proto = '{"title":"P","data":{"title":"P","__proto__":{"polluted":1,"title":"inherited"},"constructor":{"prototype":{"polluted":2}},"l":[{"__proto__":{"fn":"X"},"w":2,"f":"Seattle","t":"Chicago","d":"2027-02-05"}]}}';
  const text = '{"format":"mitm-backup","version":1,"trips":[' + [proto, "null", "7", '"x"', "[]", '{"title":"No data"}', '{"title":"Str","data":"abc"}', JSON.stringify(entry(9, trip("Fine")))].join(",") + "]}";
  const r = parse(app, text);
  assert.equal(r.ok, true);
  assert.equal(r.trips.length, 2);
  assert.equal(r.skipped, 6);
  assert.equal(r.trips[0].title, "P");
  assert.equal(r.trips[0].data.l.length, 1);
  assert.equal(r.trips[0].data.l[0].fn, "");
  assert.equal(app.run(`({}).polluted===undefined&&Object.prototype.polluted===undefined`), true);
  assert.deepEqual(app.run(`Object.keys(parseBackup(IN,${NOW}).trips[0].data).sort()`), ["ev", "l", "p", "tc", "title"]);
});

test("everything goes through clean(): script in titles stays text, bad dates, colours and extra fields are cleaned", () => {
  const app = load();
  const evil = trip('<img src=x onerror=alert(1)>"</script>', { tc: "red", extra: 1, l: [flight({ d: "2027-13-45" }), flight({ f: "Nowhere" }), flight()] });
  const r = parse(app, file([{ id: 1, title: evil.title, data: evil, updated: 1, evil: "<b>" }]));
  assert.equal(r.ok, true);
  const d = r.trips[0].data;
  assert.equal(d.tc, "#d5dae2");
  assert.equal(d.l.length, 1);
  assert.equal("extra" in d, false);
  assert.equal(d.title, '<img src=x onerror=alert(1)>"</script>', "kept as typed; escaped when shown");
});

// ---- planning and merging ----

test("planRestore marks a trip that is already saved or repeated in the file, whatever the id and update time", () => {
  const app = load();
  const existing = [entry(1, trip("Same")), entry(2, trip("Other"))];
  const inc = [
    { title: "Same", updated: 999, data: trip("Same") },
    { title: "Same", updated: 5, data: trip("Same", { tc: "#ff0000" }) }, // different content
    { title: "New", updated: 5, data: trip("New") },
    { title: "New", updated: 6, data: trip("New") }, // repeat in the file
    { title: "Other title", updated: 5, data: trip("Other") }, // title is part of identity: title taken from the entry
  ];
  app.ctx.IN = JSON.stringify(existing);
  app.ctx.INC = JSON.stringify(inc.map((t) => ({ id: 77, title: t.title, data: t.data, updated: t.updated })));
  const plan = app.run(`(()=>{const p=parseBackup('{"format":"mitm-backup","version":1,"trips":'+INC+'}',${NOW});return planRestore(p.trips,JSON.parse(IN)).map(t=>t.dup)})()`);
  assert.deepEqual(plan, ["here", "", "", "file", ""]);
});

test("mergeRestore appends copies with unique new ids, keeps old ones byte for byte as data, keeps the original update time", () => {
  const app = load();
  const existing = [entry(NOW, trip("A"), 100), { id: NOW + 1, title: "Keep me", data: trip("Keep me", { secret: "xyzzy" }), updated: 200, futureField: 1 }];
  const inc = [1, 2, 3].map((i) => entry(NOW, trip("In " + i), 5000 + i));
  inc.push(entry(1, trip("In 4"), "bad"), entry(1, trip("In 5"), NOW + 1e9), entry(1, trip("In 6"), -5));
  app.ctx.IN = JSON.stringify(existing);
  const r = app.run(`(()=>{const p=parseBackup('{"format":"mitm-backup","version":1,"trips":'+${JSON.stringify(JSON.stringify(inc))}+'}',${NOW});const m=mergeRestore(IN,p.trips,${NOW});return{ok:m.ok,added:m.added,list:JSON.parse(m.text)}})()`);
  assert.equal(r.ok, true);
  assert.equal(r.added, 6);
  assert.deepEqual(r.list.slice(0, 2), existing, "existing trips unchanged");
  const ids = r.list.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  assert.ok(ids.every((i) => Number.isInteger(i)));
  assert.deepEqual(r.list.slice(2).map((t) => t.updated), [5001, 5002, 5003, NOW, NOW, NOW], "valid dates kept, bad or future ones become now");
  assert.deepEqual(r.list.slice(2).map((t) => t.title), ["In 1", "In 2", "In 3", "In 4", "In 5", "In 6"]);
  assert.equal(r.list[2].data.l[0].bk, "ABC123");
});

test("restoring the same file twice adds nothing the second time", () => {
  const app = load();
  const text = file([entry(1, trip("One")), entry(2, trip("Two"))]);
  app.ctx.IN = "[]";
  app.ctx.F = text;
  const r = app.run(`(()=>{const p=parseBackup(F,${NOW});const m1=mergeRestore(IN,p.trips,${NOW});const m2=mergeRestore(m1.text,parseBackup(F,${NOW}).trips,${NOW}+5);return{a:m1.added,b:m2.added,text2:m2.text===undefined,n:JSON.parse(m1.text).length}})()`);
  assert.equal(r.a, 2);
  assert.equal(r.b, 0);
  assert.equal(r.text2, true, "nothing to write");
  assert.equal(r.n, 2);
});

test("mergeRestore refuses damaged existing storage instead of replacing it", () => {
  const app = load();
  app.ctx.F = file([entry(1, trip("One"))]);
  for (const bad of ["{oops", "42", "null"]) {
    app.ctx.IN = bad;
    const r = app.run(`mergeRestore(IN,parseBackup(F,${NOW}).trips,${NOW})`);
    assert.equal(r.ok, false, bad);
    assert.match(r.message, /nothing was added/i);
  }
});

// ---- the page ----

const btn = (a) => ({ closest: (s) => (s === "button" ? { dataset: { a } } : null), dataset: {} });
const click = (app, a) => app.fire("sheet", "click", btn(a));
const stubDownload = (app) => app.exec(`globalThis.DL=[];globalThis.URL={createObjectURL:b=>{DL.push({blob:b});return "blob:test"},revokeObjectURL:u=>DL.push({revoked:u})};globalThis.Blob=class{constructor(p,o){this.parts=p;this.type=o&&o.type}};document.createElement=t=>{const a={tag:t,style:{},click(){DL.push({click:a.download,href:a.href})},remove(){}};return a};document.body.appendChild=()=>{}`);

test("home has both buttons, the privacy note and a status line, also with no trips", () => {
  for (const storage of [{}, store([entry(1, trip("One"))])]) {
    const app = load({ storage });
    const h = app.html();
    assert.ok(/id="bk"[^>]*>Back up trips</.test(h));
    assert.ok(/id="rs"[^>]*>Restore from a file</.test(h));
    assert.ok(/including fares, booking codes and notes/.test(h) && /private/.test(h));
    assert.ok(/id="bkmsg"[^>]*role="status"/.test(h));
    assert.ok(/type="file"/.test(h) && /aria-label="Backup file"/.test(h));
  }
});

test("Back up trips downloads a Blob link named by date, releases the URL, and changes no storage", () => {
  const app = load({ now: NOW, storage: store([entry(1, trip("One"))]) });
  stubDownload(app);
  app.ctx.__timers = [];
  const realST = app.ctx.setTimeout;
  app.ctx.setTimeout = (fn, ms, ...a) => { app.ctx.__timers.push({ fn, ms }); return 0; };
  const before = app.storage.get(LS), w = app.writes.length;
  app.fire("bk", "click", {});
  app.ctx.setTimeout = realST;
  const dl = app.run("DL");
  assert.ok(dl.some((x) => x.click && /^meet-in-the-middle-backup-\d{4}-\d{2}-\d{2}\.json$/.test(x.click)));
  assert.ok(dl.some((x) => x.href === "blob:test"));
  assert.ok(dl.some((x) => x.blob), "made with a Blob");
  assert.equal(app.storage.get(LS), before);
  assert.equal(app.writes.length, w);
  assert.match(app.run(`$("bkmsg").textContent`), /1 trip/);
  assert.ok(!/One/.test(app.run("DL.map(x=>x.click||'').join()")), "file name has no trip title");
  assert.ok(!app.run("DL").some((x) => x.revoked), "not released at once");
  const t = app.ctx.__timers.filter((x) => x.ms >= 60000);
  assert.equal(t.length, 1, "released after a wait of 60 seconds or more");
  t[0].fn();
  assert.ok(app.run("DL").some((x) => x.revoked === "blob:test"), "URL released");
});

test("Back up trips with no trips or damaged storage says so and offers no file", () => {
  for (const [storage, re] of [[{}, /no saved trips/i], [{ [LS]: "{damaged" }, /could not be read/i]]) {
    const app = load({ storage });
    stubDownload(app);
    app.fire("bk", "click", {});
    assert.deepEqual(app.run("DL"), [], "no download");
    assert.match(app.run(`$("bkmsg").textContent`), re);
  }
});

test("Back up with some unreadable trips says how many were left out", () => {
  const app = load({ now: NOW, storage: { [LS]: JSON.stringify([entry(1, trip("One")), null, "x"]) } });
  stubDownload(app);
  app.fire("bk", "click", {});
  assert.match(app.run(`$("bkmsg").textContent`), /1 trip.*2 .*left out/i);
});

const readFile = (app, text) => { app.exec(`startRestore(${JSON.stringify(text)})`); };

test("the restore summary shows counts, escaped titles and at most 100 rows, before anything is stored", () => {
  const trips = [entry(1, trip("Fresh <b>one</b>")), entry(2, trip("Saved already")), ...Array.from({ length: 118 }, (_, i) => entry(10 + i, trip("Row " + i)))];
  const app = load({ storage: store([entry(50, trip("Saved already"))]) });
  const before = app.storage.get(LS), w = app.writes.length;
  readFile(app, file(trips).replace(/\]\}$/, ',null,{"title":"x","data":5}]}'));
  const h = app.el("sheet");
  assert.equal(app.run(`$("sheet").hidden`), false);
  assert.ok(h.includes("Fresh &lt;b&gt;one&lt;/b&gt;") && !h.includes("<b>one</b>"));
  assert.ok(!/Already here/.test(h), "already-here rows come after the new ones, so with 119 new trips they are past the 100 shown");
  assert.ok((h.match(/<li/g) || []).length <= 101, "at most 100 rows plus a note");
  assert.match(h, />Add 119 trips</);
  assert.match(h, /This file has 120 trips/);
  assert.match(h, /2 could not be read and will be skipped/);
  assert.match(h, /1 is already here/);
  assert.match(h, /data-a="close"[^>]*>Cancel</);
  assert.equal(app.storage.get(LS), before, "nothing stored yet");
  assert.equal(app.writes.length, w);
  assert.match(h, /role="dialog"/);
});

test("Cancel and Escape store nothing and close the sheet", () => {
  const app = load({ storage: store([entry(50, trip("Saved"))]) });
  const before = app.storage.get(LS);
  readFile(app, file([entry(1, trip("New"))]));
  click(app, "close");
  assert.equal(app.run(`$("sheet").hidden`), true);
  readFile(app, file([entry(1, trip("New"))]));
  assert.equal(app.run(`$("sheet").hidden`), false);
  app.emit("document", "keydown", { key: "Escape" });
  assert.equal(app.run(`$("sheet").hidden`), true);
  assert.equal(app.storage.get(LS), before);
});

test("Add stores the new trips and leaves every old trip as it was; a second restore adds nothing", () => {
  const old = [entry(NOW - 10, trip("Old A"), 111), entry(NOW - 9, trip("Old B"), 222)];
  const app = load({ now: NOW, storage: store(old) });
  const f = file([entry(1, trip("New A"), 333), entry(2, trip("New B"), 444)]);
  readFile(app, f);
  click(app, "rsadd");
  const list = JSON.parse(app.storage.get(LS));
  assert.deepEqual(list.slice(0, 2), old);
  assert.equal(list.length, 4);
  assert.deepEqual(list.slice(2).map((t) => [t.title, t.updated]), [["New A", 333], ["New B", 444]]);
  assert.equal(new Set(list.map((t) => t.id)).size, 4);
  assert.match(app.html(), /Added 2 trips/);
  readFile(app, f);
  assert.match(app.el("sheet"), /Already here/);
  assert.ok(!/data-a="rsadd"/.test(app.el("sheet")), "nothing to add, no Add button");
  assert.equal(JSON.parse(app.storage.get(LS)).length, 4);
});

test("a full browser store keeps existing trips exactly as they were and says nothing was added", () => {
  const old = JSON.stringify([entry(7, trip("Precious"))], null, 1); // odd spacing: must stay byte for byte
  const app = load({ now: NOW, storage: { [LS]: old } });
  app.ctx.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  readFile(app, file([entry(1, trip("New"))]));
  assert.doesNotThrow(() => click(app, "rsadd"));
  assert.equal(app.storage.get(LS), old);
  assert.match(app.run(`$("bkmsg").textContent`), /Nothing was added/);
  assert.match(app.run(`$("bkmsg").textContent`), /unchanged|still/i);
});

test("trips another tab saved between the summary and Add are not lost", () => {
  const app = load({ now: NOW, storage: store([entry(1, trip("Mine"))]) });
  readFile(app, file([entry(2, trip("Restored"))]));
  const other = entry(NOW, trip("From another tab"));
  app.storage.set(LS, JSON.stringify([entry(1, trip("Mine")), other]));
  click(app, "rsadd");
  const titles = JSON.parse(app.storage.get(LS)).map((t) => t.title);
  assert.deepEqual(titles, ["Mine", "From another tab", "Restored"]);
  const ids = JSON.parse(app.storage.get(LS)).map((t) => t.id);
  assert.equal(new Set(ids).size, 3);
});

test("a trip another tab already restored is not added twice", () => {
  const app = load({ now: NOW, storage: store([]) });
  readFile(app, file([entry(2, trip("Restored"))]));
  app.storage.set(LS, JSON.stringify([entry(99, trip("Restored"))]));
  click(app, "rsadd");
  assert.equal(JSON.parse(app.storage.get(LS)).length, 1);
});

test("a bad or hostile file shows a calm message, leaves storage byte-identical and does not open a sheet", () => {
  const raw = JSON.stringify([entry(1, trip("Mine"))]);
  const app = load({ storage: { [LS]: raw } });
  for (const text of ["", "garbage", "\u0000\u0001", file([], { version: 2 }), "[]", file(5)]) {
    app.exec(`$("sheet").hidden=true`);
    assert.doesNotThrow(() => readFile(app, text));
    assert.equal(app.run(`$("sheet").hidden`), true);
    assert.ok(app.run(`$("bkmsg").textContent`).length > 5);
    assert.equal(app.storage.get(LS), raw);
  }
});

test("choosing a file: too big is refused before reading; the input is cleared so the same file can be chosen again", async () => {
  const app = load({ storage: store([entry(1, trip("Mine"))]) });
  let read = 0;
  const mk = (size, text) => ({ size, text: () => { read++; return Promise.resolve(text); } });
  app.exec(`$("sheet").hidden=true`);
  const input = app.ctx.document.getElementById("rsf");
  input.files = [mk(21 * 1024 * 1024, "x")];
  input.value = "C:\\fakepath\\b.json";
  app.fire("rsf", "change", {});
  assert.equal(read, 0, "not read");
  assert.equal(input.value, "", "cleared");
  assert.match(app.run(`$("bkmsg").textContent`), /too large/i);
  input.files = [mk(100, file([entry(2, trip("New"))]))];
  input.value = "C:\\fakepath\\b.json";
  app.fire("rsf", "change", {});
  assert.equal(input.value, "");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(read, 1);
  assert.equal(app.run(`$("sheet").hidden`), false);
  input.files = [{ size: 5, text: () => Promise.reject(new Error("io")) }];
  app.exec(`$("sheet").hidden=true`);
  app.fire("rsf", "change", {});
  await new Promise((r) => setTimeout(r, 20));
  assert.match(app.run(`$("bkmsg").textContent`), /could not be read/i);
});

test("Restore from a file opens the file chooser and a restored trip opens normally", () => {
  const app = load({ now: NOW, storage: {} });
  let clicked = 0;
  app.ctx.document.getElementById("rsf").click = () => { clicked++; };
  app.fire("rs", "click", {});
  assert.equal(clicked, 1);
  readFile(app, file([entry(1, trip("Opened"), 5)]));
  click(app, "rsadd");
  const id = JSON.parse(app.storage.get(LS))[0].id;
  app.exec(`openTrip(${id})`);
  assert.equal(app.run("S.title"), "Opened");
  assert.equal(app.run("S.l[0].bk"), "ABC123");
});

test("the page text and styles meet the phone rules", () => {
  const { HTML } = require("./harness");
  assert.ok(/\.bkp\{[^}]*flex-wrap:wrap/.test(HTML), "buttons wrap on narrow screens");
  assert.ok(/\.bkp button\{[^}]*min-height:44px/.test(HTML));
  assert.ok(/<script src="js\/core\.js\?v=\d+">/.test(HTML));
});

// ---- review round: nothing silently dropped, safe reads, damaged storage, odd entries ----

const OLD = JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "fixtures", "old-trip.json"), "utf8"));
const lostOf = (app, t) => { app.ctx.F = file([{ id: 1, title: t.title, data: t, updated: 1 }]); return app.run(`parseBackup(F,${NOW}).trips[0].lost`); };

test("parseBackup counts what clean() leaves out: flights, events, shortened or emptied texts", () => {
  const app = load();
  assert.deepEqual(lostOf(app, trip("A", { l: [flight(), flight({ f: "ZZZ" }), flight({ w: 9 }), flight({ d: "nope" }), null, 5] })), { fl: 5, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, trip("A", { ev: [{ n: "ok", d: "2027-02-06", e: "2027-02-06", m: "x" }, null, 7, "x"] })), { fl: 0, ev: 3, tx: 0 });
  assert.deepEqual(lostOf(app, trip("A", { l: [flight({ note: "n".repeat(5001) })] })), { fl: 0, ev: 0, tx: 1 });
  assert.deepEqual(lostOf(app, trip("A", { l: [flight({ u: "https://example.test/" + "a".repeat(4000) })] })), { fl: 0, ev: 0, tx: 1 });
  assert.deepEqual(lostOf(app, trip("A".repeat(1001))), { fl: 0, ev: 0, tx: 1 });
  assert.deepEqual(lostOf(app, trip("A", { l: Array.from({ length: 600 }, () => flight()) })), { fl: 100, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, trip("A", { l: [flight({ fare: { a: 1 } })] })), { fl: 0, ev: 0, tx: 1 });
  assert.deepEqual(lostOf(app, trip("A", { l: [flight({ dt: "9am" })] })), { fl: 0, ev: 0, tx: 1 });
  assert.deepEqual(lostOf(app, trip("A", { ev: [{ n: "x", d: "2027-13-40", e: "", m: "x" }] })), { fl: 0, ev: 0, tx: 1 });
});

test("harmless normalising is not reported: old fixtures, the 17 old city names, defaults, missing optional fields", () => {
  const app = load();
  assert.deepEqual(lostOf(app, OLD), { fl: 0, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, app.run("sample()")), { fl: 0, ev: 0, tx: 0 });
  const names = app.run("Object.keys(LEGACY)");
  assert.equal(names.length, 17);
  assert.deepEqual(lostOf(app, trip("Names", { l: names.map((n, i) => flight({ f: n, t: names[(i + 1) % 17] })) })), { fl: 0, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, { title: "Bare" }), { fl: 0, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, { title: "Missing colours", p: [{ n: "A" }, { n: "B" }], l: [{ w: 2, f: "Seattle", t: "Chicago", d: "2027-02-05" }] }), { fl: 0, ev: 0, tx: 0 });
  assert.equal(app.run(`lossText({fl:0,ev:0,tx:0},false)`), "");
});

test("lossText says plainly what was left out", () => {
  const app = load();
  assert.equal(app.run(`lossText({fl:1,ev:0,tx:0},false)`), "1 flight could not be read and will be left out. Keep the file.");
  assert.equal(app.run(`lossText({fl:2,ev:1,tx:0},true)`), "2 flights and 1 event could not be read and were left out. Keep the file.");
  assert.equal(app.run(`lossText({fl:0,ev:0,tx:3},false)`), "3 texts were shortened or emptied. Keep the file.");
  assert.equal(app.run(`lossText({fl:1,ev:0,tx:1},false)`), "1 flight could not be read and will be left out. 1 text was shortened or emptied. Keep the file.");
});

test("the summary shows what is left out on the row, also on Already here rows, and in total; the final message repeats it", () => {
  const same = trip("Same", { l: [flight(), flight({ f: "ZZZ" })] });
  const other = trip("Other", { l: [flight({ note: "n".repeat(5001) })] });
  const app = load({ now: NOW, storage: store([entry(50, trip("Same", { l: [flight()] }))]) });
  readFile(app, file([entry(1, same), entry(2, other)]));
  const h = app.el("sheet");
  assert.match(h, /<b>Other<\/b>[^]*?1 text was shortened or emptied\. Keep the file\./);
  assert.match(h, /<b>Same<\/b>[^]*?1 flight could not be read and will be left out/);
  assert.match(h, /In this file: 1 flight could not be read and will be left out\. 1 text was shortened or emptied\. Keep the file\./);
  click(app, "rsadd");
  const m = app.html();
  assert.match(m, /Added \d+ trips?\. 1 flight could not be read and was left out\. 1 text was shortened or emptied\. Keep the file\./);
});

test("the summary lists new trips first and the ones already here after them", () => {
  const old = Array.from({ length: 13 }, (_, i) => entry(100 + i, trip("Old " + i)));
  const app = load({ now: NOW, storage: store(old) });
  readFile(app, file([...old.map((e) => entry(1, e.data)), entry(2, trip("Brand new"))]));
  const h = app.el("sheet");
  assert.ok(h.indexOf("Brand new") < h.indexOf("Old 0"), "new first");
  assert.ok(h.indexOf("Brand new") < h.indexOf("Already here"));
});

test("a stored entry with empty data is counted as left out, never put in a file that cannot be restored", () => {
  const app = load();
  const r = make(app, JSON.stringify([entry(1, trip("Good")), { id: 2, title: "Empty", data: {} }, { id: 3, title: "Odd", data: { x: 1 } }]));
  assert.equal(r.ok, true);
  assert.equal(r.count, 1);
  assert.equal(r.skipped, 2);
  assert.equal(parse(app, r.text).skipped, 0, "the file restores without skips");
  assert.equal(make(app, JSON.stringify([{ id: 2, title: "Empty", data: {} }])).ok, false);
});

test("blocked storage (getItem throws) says the saved trips could not be read, not that the file is bad", () => {
  const app = load({ storage: {} });
  app.ctx.localStorage.getItem = () => { throw new Error("SecurityError"); };
  app.exec(`$("sheet").hidden=true`);
  readFile(app, file([entry(1, trip("New"))]));
  assert.equal(app.run(`$("sheet").hidden`), true);
  assert.match(app.run(`$("bkmsg").textContent`), /Your saved trips could not be read/);
  assert.ok(!/file/i.test(app.run(`$("bkmsg").textContent`)));
  stubDownload(app);
  app.fire("bk", "click", {});
  assert.match(app.run(`$("bkmsg").textContent`), /Your saved trips could not be read/);
  assert.deepEqual(app.run("DL"), []);
});

test("a slow read cannot replace an open flight editor or Share sheet", async () => {
  const app = load({ storage: store([entry(1, trip("Mine"))]) });
  app.exec(`$("sheet").hidden=true`);
  let done;
  const slow = new Promise((r) => { done = r; });
  const input = app.ctx.document.getElementById("rsf");
  input.files = [{ size: 10, text: () => slow }];
  app.fire("rsf", "change", {});
  app.exec(`openSheet(-1)`); // the editor opens before the file is read
  const editor = app.el("sheet");
  assert.equal(app.run(`$("sheet").hidden`), false);
  done(file([entry(2, trip("Late"))]));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(app.el("sheet"), editor, "the editor is untouched");
  assert.ok(!/Restore trips/.test(app.el("sheet")));
  // a slow read that fails does not write its message over anything either
  app.exec(`closeSheet(true);$("bkmsg").textContent="";$("sheet").hidden=true`);
  let fail;
  input.files = [{ size: 10, text: () => new Promise((_, rej) => { fail = rej; }) }];
  app.fire("rsf", "change", {});
  app.exec(`$("sheet").hidden=false`);
  fail(new Error("io"));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(app.run(`$("bkmsg").textContent`), "");
  // and when the home screen is not showing
  app.exec(`$("sheet").hidden=true;openTrip(1)`);
  input.files = [{ size: 10, text: () => Promise.resolve(file([entry(3, trip("Later"))])) }];
  app.fire("rsf", "change", {});
  app.exec(`openTrip(1)`);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(app.run(`$("sheet").hidden`), true);
});

test("two picks resolving in reverse order: only the latest pick is used", async () => {
  const app = load({ storage: store([entry(1, trip("Mine"))]) });
  app.exec(`$("sheet").hidden=true`);
  const input = app.ctx.document.getElementById("rsf");
  let r1, r2;
  input.files = [{ size: 10, text: () => new Promise((r) => { r1 = r; }) }];
  app.fire("rsf", "change", {});
  input.files = [{ size: 10, text: () => new Promise((r) => { r2 = r; }) }];
  app.fire("rsf", "change", {});
  r2(file([entry(2, trip("Second pick"))]));
  await new Promise((r) => setTimeout(r, 20));
  assert.match(app.el("sheet"), /Second pick/);
  r1(file([entry(3, trip("First pick"))]));
  await new Promise((r) => setTimeout(r, 20));
  assert.match(app.el("sheet"), /Second pick/);
  assert.ok(!/First pick/.test(app.el("sheet")), "the earlier pick does not replace the later one");
});

test("state is cleared when the sheet closes: Add after Cancel does nothing", () => {
  const app = load({ now: NOW, storage: store([entry(7, trip("Mine"))]) });
  const before = app.storage.get(LS);
  readFile(app, file([entry(2, trip("New"))]));
  assert.equal(app.run("BKUP"), true);
  assert.equal(app.run("RSP!==null"), true);
  click(app, "close");
  assert.equal(app.run("BKUP"), false);
  assert.equal(app.run("RSP"), null);
  click(app, "rsadd");
  assert.equal(app.storage.get(LS), before);
});

test("after Add, the message says how many entries in the file could not be read and were skipped", () => {
  const app = load({ now: NOW, storage: {} });
  readFile(app, file([entry(1, trip("One")), null, 5]));
  click(app, "rsadd");
  assert.match(app.html(), /Added 1 trip\. 2 could not be read and were skipped\./);
  readFile(app, file([entry(1, trip("Two")), null]));
  click(app, "rsadd");
  assert.match(app.html(), /Added 1 trip\. 1 could not be read and was skipped\./);
});

test("a failed save is remembered: the home screen and the backup message say so, and a later save clears it", () => {
  const app = load({ now: NOW, storage: store([entry(5, trip("T"))]) });
  stubDownload(app);
  app.exec(`openTrip(5);S.title="Changed";save()`);
  const real = app.ctx.localStorage.setItem;
  app.ctx.localStorage.setItem = () => { throw new Error("Quota"); };
  app.exec(`flush()`);
  assert.equal(app.run("SAVEFAIL"), true);
  app.exec(`showHome()`);
  assert.match(app.html(), /Your last change could not be saved\./);
  app.fire("bk", "click", {});
  assert.match(app.run(`$("bkmsg").textContent`), /Your last change could not be saved and is not in this file\./);
  app.ctx.localStorage.setItem = real;
  app.exec(`openTrip(5);S.title="Again";save();flush()`);
  assert.equal(app.run("SAVEFAIL"), false);
  app.exec(`showHome()`);
  assert.ok(!/Your last change could not be saved/.test(app.html()));
  app.fire("bk", "click", {});
  assert.ok(!/not in this file/.test(app.run(`$("bkmsg").textContent`)));
});

const DAMAGED = "[{\"id\":1,\"title\":\"Precious\",\"data\":{\"l\":[{\"bk\":\"ABC123\"";
const copies = (app) => [...app.storage.keys()].filter((k) => k.startsWith("mitm.trips.damaged-"));

test("damaged storage: the home screen says the saved trips could not be read, not 'Start your first trip'", () => {
  const app = load({ storage: { [LS]: DAMAGED } });
  const h = app.html();
  assert.match(h, /Your saved trips could not be read/);
  assert.ok(!/Start your first trip/.test(h));
  assert.equal(app.storage.get(LS), DAMAGED, "showing the home screen writes nothing");
  assert.ok(!app.writes.length);
});

test("damaged storage: New trip, See an example and Save a copy first keep the raw text under mitm.trips.damaged-<time>, once", () => {
  for (const how of ["nt", "ex", "cpy"]) {
    const app = load({ now: NOW, storage: { [LS]: DAMAGED } });
    if (how === "cpy") app.exec(`showShared(sample(),false)`);
    app.fire(how, "click", {});
    const c = copies(app);
    assert.equal(c.length, 1, how);
    assert.equal(app.storage.get(c[0]), DAMAGED, how + ": the copy is the raw text");
    assert.equal(JSON.parse(app.storage.get(LS)).length, 1, how + ": the new list holds the new trip");
    // the damaged text comes back (another tab, an old restore): same text is not copied twice, and the old copy is never touched
    app.storage.set(LS, DAMAGED);
    app.exec(`showHome()`);
    app.fire(how === "cpy" ? "nt" : how, "click", {});
    assert.equal(copies(app).length, 1, how + ": no second copy of the same text");
    assert.equal(app.storage.get(c[0]), DAMAGED);
    // different damaged text gets its own copy, never overwriting the first
    app.storage.set(LS, DAMAGED + "!!");
    app.exec(`showHome()`);
    app.fire("nt", "click", {});
    assert.equal(copies(app).length, 2);
    assert.equal(app.storage.get(c[0]), DAMAGED);
  }
});

test("damaged storage: if the safety copy cannot be made nothing is written, and it says so", () => {
  const app = load({ now: NOW, storage: { [LS]: DAMAGED } });
  app.ctx.localStorage.setItem = () => { throw new Error("Quota"); };
  app.fire("nt", "click", {});
  assert.equal(app.storage.get(LS), DAMAGED);
  assert.equal(copies(app).length, 0);
  assert.match(app.html(), /could not be read, and a safety copy could not be made, so nothing was changed\./);
});

test("damaged storage: delete and autosave never write over it", () => {
  const app = load({ now: NOW, storage: { [LS]: DAMAGED } });
  const w = app.writes.length;
  app.exec(`CUR=5;RO=false;S=sample();svT=1;flush()`);
  assert.equal(app.storage.get(LS), DAMAGED);
  assert.equal(app.writes.length, w);
  assert.equal(app.run("SAVEFAIL"), true);
  app.exec(`delTrip(1)`);
  assert.equal(app.storage.get(LS), DAMAGED, "delete does not write over it either");
});

test("damaged storage: restoring a backup keeps a copy first, then adds the trips", () => {
  const app = load({ now: NOW, storage: { [LS]: DAMAGED } });
  readFile(app, file([entry(1, trip("Back again"))]));
  assert.equal(app.run(`$("sheet").hidden`), false, "the summary opens");
  click(app, "rsadd");
  assert.equal(copies(app).length, 1);
  assert.equal(app.storage.get(copies(app)[0]), DAMAGED);
  assert.equal(JSON.parse(app.storage.get(LS))[0].title, "Back again");
});

test("an odd entry (null, text, number) in the stored list does not break saving or deleting other trips, and stays where it is", () => {
  const list = [null, entry(5, trip("Mine")), "text", 7, entry(6, trip("Other"))];
  const app = load({ now: NOW, storage: store(list) });
  app.exec(`openTrip(5);S.title="Edited";save();flush()`);
  let out = JSON.parse(app.storage.get(LS));
  assert.equal(out[0], null);
  assert.equal(out[1].title, "Edited");
  assert.deepEqual(out.slice(2, 4), ["text", 7]);
  app.exec(`showHome()`);
  app.exec(`delTrip(6)`);
  out = JSON.parse(app.storage.get(LS));
  assert.deepEqual(out.map((x) => (x && x.id) || x), [null, 5, "text", 7]);
});

// ---- T9 leftovers from T8 (A1 to A4) ----

test("A1: parseBackup also counts a list that is not a list, a person that is not an object, an invalid colour and flight fields this version does not know", () => {
  const app = load();
  const sum = (l) => l.fl + l.ev + l.tx;
  assert.deepEqual(lostOf(app, { title: "A", l: "oops" }), { fl: 1, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, { title: "A", l: { 0: {} } }), { fl: 1, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, { title: "A", ev: 5 }), { fl: 0, ev: 1, tx: 0 });
  assert.deepEqual(lostOf(app, { title: "A", ev: "x", l: "y" }), { fl: 1, ev: 1, tx: 0 });
  const p = trip("A").p;
  assert.equal(sum(lostOf(app, trip("A", { p: [null, p[1]] }))), 1);
  assert.equal(sum(lostOf(app, trip("A", { p: ["x", 7] }))), 2);
  assert.deepEqual(lostOf(app, trip("A", { tc: "red" })), { fl: 0, ev: 0, tx: 1 });
  assert.deepEqual(lostOf(app, trip("A", { p: [{ ...p[0], c: "blue" }, p[1]] })), { fl: 0, ev: 0, tx: 1 });
  assert.deepEqual(lostOf(app, trip("A", { p: [{ ...p[0], c: 5 }, p[1]] })), { fl: 0, ev: 0, tx: 1 });
  // T10: pd (who paid) and cu (currency) are fields this version knows, so a backup that has them reports nothing lost; "seat" below stays unknown
  assert.deepEqual(lostOf(app, trip("A", { l: [flight({ pd: "0", cu: "EUR" })] })), { fl: 0, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, trip("A", { l: [flight({ seat: "12A" }), flight({ seat: "3C" })] })), { fl: 0, ev: 0, tx: 2 });
});

test("A1: nothing is reported for ordinary trips: old fixtures, the share marker hd, empty colours, stored entries and every field the app writes", () => {
  const app = load();
  assert.deepEqual(lostOf(app, OLD), { fl: 0, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, { ...trip("Shared"), hd: 1 }), { fl: 0, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, trip("Blank colours", { tc: "", p: [{ n: "A", c: "", e: "", h: "" }, { n: "B", c: null }] })), { fl: 0, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, trip("Upper case colours", { tc: "#D5DAE2", p: [{ n: "A", c: "#AABBCC" }, { n: "B", c: "#007afc" }] })), { fl: 0, ev: 0, tx: 0 });
  assert.deepEqual(lostOf(app, trip("All fields", { l: [flight({ fare: "x", px: 1, bk: "y", note: "n", u: "https://example.test/" })] })), { fl: 0, ev: 0, tx: 0 });
  // a trip as the app itself stores it, after a real save
  const a2 = load({ now: NOW, storage: {} });
  a2.exec(`addToStore(newTrip(sample()))`);
  const stored = JSON.parse(a2.storage.get(LS))[0];
  assert.deepEqual(lostOf(app, stored.data), { fl: 0, ev: 0, tx: 0 });
  // a trip as the app clean()s it (every key it writes) is not reported either
  assert.deepEqual(lostOf(app, JSON.parse(a2.run(`JSON.stringify(clean(${JSON.stringify(stored.data)}))`))), { fl: 0, ev: 0, tx: 0 });
});

const failed = (app, id = 5) => { app.exec(`openTrip(${id});S.title="Changed";save()`); const real = app.ctx.localStorage.setItem; app.ctx.localStorage.setItem = () => { throw new Error("Quota"); }; app.exec(`flush()`); app.ctx.localStorage.setItem = real; };

test("A2: the 'last change could not be saved' warning goes away when that trip is deleted, opened again or saved, and stays for another trip", () => {
  const two = () => load({ now: NOW, storage: store([entry(5, trip("Five")), entry(6, trip("Six"))]) });
  let app = two(); failed(app);
  assert.equal(app.run("SAVEFAIL"), true);
  app.exec(`delTrip(6)`);
  assert.equal(app.run("SAVEFAIL"), true, "another trip deleted: still warns");
  app.exec(`openTrip(6);showHome()`);
  assert.equal(app.run("SAVEFAIL"), true, "another trip opened: still warns");
  assert.match(app.html(), /Your last change could not be saved/);
  app.exec(`delTrip(5)`);
  assert.equal(app.run("SAVEFAIL"), false, "the failed trip is deleted");
  app.exec(`showHome()`);
  assert.ok(!/Your last change could not be saved/.test(app.html()));
  app = two(); failed(app);
  app.exec(`showHome();openTrip(5)`);
  assert.equal(app.run("SAVEFAIL"), false, "opened again");
  app = two(); failed(app);
  app.exec(`S.title="Fixed";save();flush()`);
  assert.equal(app.run("SAVEFAIL"), false, "saved");
  // another trip saving fine does not hide the warning about the one that failed
  app = two(); failed(app);
  app.exec(`showHome();openTrip(6);S.title="Six edit";save();flush()`);
  assert.equal(app.run("SAVEFAIL"), true);
});

test("A3: unreadable stored text can be downloaded as a .txt, and the wording does not promise a safety copy", () => {
  const app = load({ now: NOW, storage: { [LS]: DAMAGED } });
  stubDownload(app);
  const h = app.html();
  assert.match(h, /id="ud"[^>]*>Download the unreadable data</);
  assert.ok(!/a copy of the unreadable data is kept first\./.test(h), "no flat promise");
  assert.match(h, /tries to keep a copy/);
  app.fire("ud", "click", {});
  const dl = app.run("DL");
  assert.equal(dl[0].blob.parts[0], DAMAGED);
  assert.match(dl[0].blob.type, /^text\/plain/);
  assert.match(dl[1].click, /^meet-in-the-middle-unreadable-\d{4}-\d{2}-\d{2}\.txt$/);
  assert.equal(app.storage.get(LS), DAMAGED, "nothing written");
  assert.ok(!app.writes.length);
  assert.equal(app.run(`unreadableName(new Date(2027,0,5))`), "meet-in-the-middle-unreadable-2027-01-05.txt");
  // a readable store has no such button
  assert.ok(!/id="ud"/.test(load({ storage: store([entry(1, trip("Fine"))]) }).html()));
  // a blocked store (getItem throws) says so instead of making an empty file
  const b = load({ storage: { [LS]: DAMAGED } });
  stubDownload(b);
  b.ctx.localStorage.getItem = () => { throw new Error("SecurityError"); };
  b.fire("ud", "click", {});
  assert.deepEqual(b.run("DL"), []);
  assert.match(b.run(`$("bkmsg").textContent`), /could not be read/);
});

test("A4: autosave of a trip that is no longer in storage says so, counts as a failed save and does not add the trip back", () => {
  const app = load({ now: NOW, storage: store([entry(5, trip("Mine"))]) });
  app.exec(`openTrip(5)`);
  app.storage.set(LS, "[]"); // deleted in another tab
  const w = app.writes.length;
  app.exec(`S.title="Edited";save();flush()`);
  assert.equal(app.run(`$("sv").textContent`), "This trip is no longer saved on this device");
  assert.equal(app.run("SAVEFAIL"), true);
  assert.equal(app.storage.get(LS), "[]", "not added back");
  assert.equal(app.writes.length, w);
  app.exec(`showHome()`);
  assert.match(app.html(), /Your last change could not be saved/);
  // a normal save still says Saved
  const ok = load({ now: NOW, storage: store([entry(5, trip("Mine"))]) });
  ok.exec(`openTrip(5);S.title="E";save();flush()`);
  assert.equal(ok.run(`$("sv").textContent`), "Saved on this device");
  assert.equal(ok.run("SAVEFAIL"), false);
});