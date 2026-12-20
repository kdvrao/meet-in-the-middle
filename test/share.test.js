// T7: safer share links. All trips here are made up.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load, b64url, HTML } = require("./harness");

const LS = "mitm.trips";
const MSG = "That link could not be opened. Ask for a new one.";
const SECRET = { fare: "Basic fare", px: 123.45, bk: "ABC123", note: "Made-up note", u: "https://example.test/booking" };
const EXTRA = { pd: "0", cu: "EUR", paidBy: "Sam", seat: "12A", passenger: "Made Up", secret: "xyzzy" }; // invented fields a later release might add

const flight = (over = {}) => ({ w: 2, f: "Seattle", t: "Chicago", d: "2027-02-05", a: "2027-02-05", dt: "09:00", at: "15:00", al: "Sample Air", fn: "SA100", ...SECRET, ...EXTRA, ...over });
const TRIP = () => ({
  title: "Made-up trip", tc: "#d5dae2", secret: "xyzzy", seat: "1A",
  p: [{ n: "Sam", c: "#007afc", e: "🧔", h: "Seattle", ...EXTRA }, { n: "Alex", c: "#34c759", e: "👩", h: "", ...EXTRA }],
  ev: [{ n: "Party", d: "2027-02-06", e: "2027-02-07", m: "🎉", ...EXTRA }],
  l: [flight(), flight({ w: 0, f: "Chicago", t: "Seattle", d: "2027-02-10", a: "2027-02-10", fn: "SA200" })],
});
const stored = (t) => ({ [LS]: JSON.stringify([{ id: 1, title: t.title, data: t, updated: 1 }]) });
const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const PRIVATE = ["fare", "px", "bk", "note", "u", "pd", "cu", "paidBy", "seat", "passenger", "secret"];
const hasAny = (o, keys) => keys.filter((k) => k in o);

// ---- the pure pieces ----

test("shareData by default is an allow list: no fares, booking, notes, links, and no invented field at any level", () => {
  const app = load();
  const d = app.run(`shareData(${lit(TRIP())},false)`);
  assert.deepEqual(Object.keys(d).sort(), ["ev", "hd", "l", "p", "tc", "title"]); // hd marks "details left out"
  assert.equal(d.title, "Made-up trip");
  assert.deepEqual(hasAny(d, PRIVATE), [], "trip level");
  for (const p of d.p) { assert.deepEqual(Object.keys(p).sort(), ["c", "e", "h", "n"]); }
  assert.equal(d.p[0].h, "Seattle");
  for (const v of d.ev) { assert.deepEqual(Object.keys(v).sort(), ["d", "e", "m", "n"]); }
  for (const l of d.l) { assert.deepEqual(Object.keys(l).sort(), ["a", "al", "at", "d", "dt", "f", "fn", "t", "w"]); }
  assert.deepEqual(d.l[0], { w: 2, f: "Seattle", t: "Chicago", d: "2027-02-05", a: "2027-02-05", dt: "09:00", at: "15:00", al: "Sample Air", fn: "SA100" });
  assert.ok(!/ABC123|Basic fare|123\.45|Made-up note|example\.test|xyzzy|12A/.test(JSON.stringify(d)));
});

test("shareData with the switch on adds only fare, px, bk, note, u, pd and cu; invented fields are still left out", () => { // T10: pd and cu are now details
  const app = load();
  const d = app.run(`shareData(${lit(TRIP())},true)`);
  assert.deepEqual(Object.keys(d).sort(), ["ev", "l", "p", "tc", "title"], "no hd marker when details are included");
  for (const l of d.l) assert.deepEqual(Object.keys(l).sort(), ["a", "al", "at", "bk", "cu", "d", "dt", "f", "fare", "fn", "note", "pd", "px", "t", "u", "w"]);
  assert.deepEqual([d.l[0].fare, d.l[0].px, d.l[0].bk, d.l[0].note, d.l[0].u, d.l[0].pd, d.l[0].cu], [SECRET.fare, SECRET.px, SECRET.bk, SECRET.note, SECRET.u, "0", "EUR"]);
  assert.deepEqual(hasAny(d, ["pd", "cu", "paidBy", "seat", "passenger", "secret"]), []);
  for (const p of d.p) assert.deepEqual(Object.keys(p).sort(), ["c", "e", "h", "n"]);
  for (const v of d.ev) assert.deepEqual(Object.keys(v).sort(), ["d", "e", "m", "n"]);
  assert.ok(!/xyzzy|12A|Made Up|"paidBy"/.test(JSON.stringify(d)));
});

test("shareData does not change the trip it is given", () => {
  const app = load();
  const before = JSON.stringify(TRIP());
  assert.equal(app.run(`(()=>{const t=${lit(TRIP())};shareData(t,false);shareData(t,true);return JSON.stringify(t)})()`), before);
});

test("makeLink uses the same format as before and opens through clean() with details empty, not 0 or undefined", () => {
  const app = load();
  const r = app.run(`makeLink(${lit(TRIP())},false,"https://example.test/x/")`);
  assert.equal(r.ok, true);
  assert.ok(r.url.startsWith("https://example.test/x/#t="));
  assert.ok(!/ABC123/.test(Buffer.from(r.url.slice(r.url.indexOf("#t=") + 3), "base64url").toString("utf8")));
  const o = app.run(`openHash(${JSON.stringify(r.url.slice(r.url.indexOf("#")))})`);
  assert.equal(o.ok, true);
  assert.equal(o.hidden, true);
  for (const l of o.trip.l) {
    assert.deepEqual([l.fare, l.bk, l.note, l.u], ["", "", "", ""]);
    assert.strictEqual(l.px, 0);
    assert.ok(!/undefined|null/.test(JSON.stringify(l)));
  }
  const full = app.run(`openHash("#t="+enc(shareData(${lit(TRIP())},true)))`);
  assert.equal(full.hidden, false);
  assert.deepEqual([full.trip.l[0].fare, full.trip.l[0].px, full.trip.l[0].bk, full.trip.l[0].note, full.trip.l[0].u], [SECRET.fare, SECRET.px, SECRET.bk, SECRET.note, SECRET.u]);
});

test("enc and dec keep their format: enc() with no argument is still the whole trip, and the link round trips", () => {
  const app = load();
  assert.deepEqual(app.run("dec(enc())"), app.run("S"));
  assert.deepEqual(app.run(`dec(enc(${lit({ title: "é 🧔" })}))`), { title: "é 🧔" });
});

test("old links open in full, exactly as clean() gives, and are not stripped", () => {
  const app = load();
  const old = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "old-trip.json"), "utf8"));
  const r = app.run(`openHash("#t=${b64url(old)}")`);
  assert.equal(r.ok, true);
  assert.equal(r.hidden, false, "an old link has no hd marker, so fares are not treated as hidden");
  assert.deepEqual(r.trip, app.run(`clean(${lit(old)})`));
  assert.ok(r.trip.l.some((l) => l.fare || l.bk || l.px), "the fixture really has details");
  // the very first version: no home cities, no times on some flights, no tc
  const first = { title: "First", l: [{ w: 1, f: "Seattle", t: "Chicago", d: "2027-02-05", a: "2027-02-05", px: 99, bk: "Z9" }] };
  const r1 = app.run(`openHash("#t=${b64url(first)}")`);
  assert.equal(r1.ok, true);
  assert.equal(r1.trip.l[0].px, 99);
  assert.equal(r1.trip.l[0].bk, "Z9");
});

test("an attack payload in a link is cleaned", () => {
  const app = load();
  const EVIL = `"><img src=x onerror=alert(1)>`;
  const t = { title: EVIL, tc: EVIL, p: [{ n: EVIL, c: EVIL, e: EVIL }, { n: "B", c: "#007afc", e: "x" }], ev: [{ n: EVIL, d: "2027-01-01", m: EVIL }], l: [{ ...flight({ u: "javascript:alert(1)", note: EVIL }), al: EVIL }] };
  const r = app.run(`openHash("#t=${b64url(t)}")`);
  assert.equal(r.ok, true);
  assert.equal(r.trip.tc, "#d5dae2");
  assert.equal(r.trip.p[0].c, "#007afc");
  assert.ok(!("secret" in r.trip) && !("secret" in r.trip.l[0]) && !("seat" in r.trip.p[0]));
});

const BAD = {
  "empty": "#t=",
  "no payload at all": "#x=1",
  "non-base64": "#t=%%%%",
  "base64 of a non-trip": "#t=" + b64url("null"),
  "base64 of text": "#t=" + b64url("hello"),
  "base64 of an array": "#t=" + b64url("[1,2]"),
  "base64 of a number": "#t=" + b64url("5"),
  "an object with no trip in it": "#t=" + b64url("{}"),
  "an object with unrelated keys": "#t=" + b64url({ foo: 1 }),
  "cut off": "#t=" + b64url(TRIP()).slice(0, 60),
  "cut off in the middle of a letter": "#t=" + b64url(TRIP()).slice(0, 61) + "_",
  "too large": "#t=" + "A".repeat(2000001),
};
for (const [name, h] of Object.entries(BAD)) {
  test(`openHash: a ${name} link gives the calm message`, () => {
    const app = load();
    const r = app.run(`openHash(${JSON.stringify(h)})`);
    assert.deepEqual(r, { ok: false, message: MSG });
  });
}

test("makeLink: a trip too large for a link gives a message and no link", () => {
  const app = load();
  const big = TRIP();
  big.l = Array.from({ length: 500 }, (_, i) => flight({ fn: "SA" + (1000 + i), al: "Sample Air ".repeat(80) }));
  const r = app.run(`makeLink(${lit(big)},true,"https://example.test/")`);
  assert.equal(r.ok, false);
  assert.match(r.message, /too (large|big)/i);
  assert.ok(!("url" in r));
  assert.equal(app.run(`makeLink(${lit(TRIP())},true,"https://example.test/")`).ok, true);
});

// ---- the page ----

const withHistory = (app) => app; // the harness history.replaceState clears the hash like a browser

for (const [name, h] of Object.entries(BAD)) {
  if (!h.startsWith("#t=")) continue; // an address that is not a share link at all just shows the home screen
  test(`page: a ${name} link shows the message on the home screen, leaves storage alone and clears the address`, () => {
    const app = withHistory(load({ storage: stored(TRIP()), hash: h }));
    const before = app.storage.get(LS);
    assert.ok(app.html().includes(MSG), "message on the home screen");
    assert.equal(app.body.className, "home");
    assert.equal(app.storage.get(LS), before);
    assert.equal(app.writes.length, 0);
    assert.equal(app.run("location.hash"), "", "bad address cleared");
    assert.equal(app.run("RO"), false);
    assert.ok(!/href\s*=\s*["']?[^"' >]*#t=/.test(app.html()));
  });
}

test("page: after a bad link a second, good link opens; the message is gone on a plain reload", () => {
  const app = withHistory(load({ storage: stored(TRIP()), hash: "#t=%%%%" }));
  assert.ok(app.html().includes(MSG));
  app.exec(`location.hash="#t="+enc(shareData(${lit(TRIP())},false));route()`);
  assert.equal(app.body.className, "trip ro");
  assert.equal(app.run("S.title"), "Made-up trip");
  const reload = load({ storage: stored(TRIP()) });
  assert.ok(!reload.html().includes(MSG));
  assert.equal(reload.body.className, "home");
});

test("page: the message is only on the screen that follows the bad link, not on the next visit to the list", () => {
  const app = withHistory(load({ storage: stored(TRIP()), hash: "#t=%%%%" }));
  app.exec("openTrip(1)");
  app.exec(`$("back").onclick()`);
  assert.ok(!app.html().includes(MSG));
});

test("page: the message is plain text, not markup, and the page does not throw on a hash like #t=<script>", () => {
  const app = withHistory(load({ hash: "#t=<script>alert(1)</script>" }));
  assert.ok(app.html().includes(MSG));
  assert.ok(!app.html().includes("<script>alert"));
});

const openOwn = (storage) => { const app = withHistory(load({ storage: storage || stored(TRIP()) })); app.exec("openTrip(1)"); return app; };
const fireSheet = (app, target) => app.fire("sheet", target.type || "change", { dataset: {}, closest: () => null, ...target });

test("opening a trip never puts trip data in the address", () => {
  const app = openOwn();
  assert.equal(app.run("location.hash"), "");
  assert.deepEqual(app.replaced, []);
  app.exec(`$("share").onclick()`);
  assert.equal(app.run("location.hash"), "", "the Share sheet must not touch the address either");
});

test("Share sheet: off by default, link has no private fields, switch on adds them, and the choice is not remembered", () => {
  const app = openOwn();
  app.exec(`$("share").onclick()`);
  const html = app.el("sheet");
  assert.match(html, /Include fares, who paid, booking details, notes and links/); // T10: the switch now also covers who paid
  assert.match(html, /anyone with the link/i);
  assert.match(html, /type="checkbox"[^>]*id="shdet"|id="shdet"[^>]*type="checkbox"/);
  assert.ok(!/id="shdet"[^>]*checked/.test(html), "off by default");
  const body = (u) => JSON.parse(Buffer.from(u.slice(u.indexOf("#t=") + 3), "base64url").toString("utf8"));
  let link = app.run(`$("shlink").value`);
  assert.ok(link.startsWith("https://example.test/meet-in-the-middle/#t="));
  assert.ok(!/ABC123|Basic fare|123\.45|Made-up note|example\.test\/booking|xyzzy/.test(JSON.stringify(body(link))));
  assert.deepEqual(hasAny(body(link).l[0], ["fare", "px", "bk", "note", "u"]), []);
  fireSheet(app, { id: "shdet", checked: true, type: "change" });
  link = app.run(`$("shlink").value`);
  assert.equal(body(link).l[0].bk, "ABC123");
  assert.equal(body(link).l[0].u, SECRET.u);
  assert.ok(!/xyzzy/.test(JSON.stringify(body(link))));
  fireSheet(app, { id: "shdet", checked: false, type: "change" });
  assert.equal(body(app.run(`$("shlink").value`)).l[0].bk, undefined);
  fireSheet(app, { id: "shdet", checked: true, type: "change" });
  app.exec(`closeSheet()`);
  app.exec(`$("share").onclick()`);
  assert.ok(!/id="shdet"[^>]*checked/.test(app.el("sheet")));
  assert.equal(body(app.run(`$("shlink").value`)).l[0].bk, undefined, "reopened: details off again");
});

test("Share sheet: a trip too large shows the message, and no link to copy", () => {
  const big = TRIP();
  big.l = Array.from({ length: 500 }, (_, i) => flight({ fn: "SA" + (1000 + i), al: "Sample Air ".repeat(80), note: "n".repeat(400) }));
  const app = openOwn(stored(big));
  app.exec(`$("share").onclick()`);
  fireSheet(app, { id: "shdet", checked: true, type: "change" });
  assert.equal(app.run(`$("shlink").value`), "");
  assert.match(app.run(`$("shmsg").textContent`), /too (large|big)/i);
  app.exec(`$("sheet").onclick({target:{closest:()=>({dataset:{a:"copy"}})}})`);
  assert.equal(app.run(`$("shmanw").hidden`) === false, false, "copying nothing shows no box");
});

test("Share sheet: when the browser refuses to copy, the link is shown in a box to copy by hand", async () => {
  const app = openOwn();
  app.exec(`$("share").onclick()`);
  const link = app.run(`$("shlink").value`);
  app.exec(`navigator.clipboard={writeText:()=>Promise.reject(new Error("no"))}`);
  app.exec(`$("sheet").onclick({target:{closest:()=>({dataset:{a:"copy"}})}})`);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(app.run(`$("shmanw").hidden`), false);
  assert.equal(app.run(`$("shman").value`), link);
  // a browser with no clipboard at all (or one that throws at once) does the same
  const app2 = openOwn();
  app2.exec(`$("share").onclick()`);
  app2.exec(`navigator.clipboard={writeText:()=>{throw new Error("no")}}`);
  app2.exec(`$("sheet").onclick({target:{closest:()=>({dataset:{a:"copy"}})}})`);
  assert.equal(app2.run(`$("shmanw").hidden`), false);
  const app3 = openOwn();
  app3.exec(`$("share").onclick()`);
  app3.exec(`$("sheet").onclick({target:{closest:()=>({dataset:{a:"copy"}})}})`);
  assert.equal(app3.run(`$("shmanw").hidden`), false);
});

test("Share sheet: a copy that works does not show the box", async () => {
  const app = openOwn();
  app.exec(`$("share").onclick()`);
  app.exec(`globalThis.__c=[];navigator.clipboard={writeText:t=>{__c.push(t);return Promise.resolve()}}`);
  app.exec(`$("sheet").onclick({target:{closest:()=>({dataset:{a:"copy"}})}})`);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(app.run(`__c.length`), 1);
  assert.equal(app.run(`__c[0]===$("shlink").value`), true);
  assert.notEqual(app.run(`$("shmanw").hidden`), false);
});

test("Share sheet: focus moves in, Escape closes it, focus returns to Share, and Escape does nothing when no sheet is open", async () => {
  const app = openOwn();
  app.exec(`globalThis.__f=[];$("shdet").focus=()=>__f.push("shdet");$("share").focus=()=>__f.push("share")`);
  app.emit("document", "keydown", { key: "Escape" });
  assert.equal(app.run("__f.length"), 0);
  app.exec(`$("share").onclick()`);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(app.run("__f"), ["shdet"], "focus moves into the sheet");
  assert.equal(app.run(`$("sheet").hidden`), false);
  app.emit("document", "keydown", { key: "a" });
  assert.equal(app.run(`$("sheet").hidden`), false, "other keys do not close it");
  app.emit("document", "keydown", { key: "Escape" });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(app.run(`$("sheet").hidden`), true);
  assert.deepEqual(app.run("__f"), ["shdet", "share"], "focus returns to the Share button");
});
// ---- the shared view ----

test("shared view without fares: no $0.00, no total tile, no price on the rows, no empty detail lines", () => {
  const app = load();
  const link = app.run(`"#t="+enc(shareData(${lit(TRIP())},false))`);
  const v = withHistory(load({ hash: link }));
  const side = v.el("scroll");
  assert.ok(!/\$\d/.test(side), "no money shown");
  assert.ok(!/total fares/.test(side), "no fare tile");
  assert.ok(!/undefined|NaN|null/.test(side));
  v.exec(`select({t:"l",k:0});drawSide()`);
  const open = v.el("scroll");
  assert.ok(!/ABC123|Basic fare|Made-up note|Open booking link/.test(open));
  assert.ok(!/class="rd"><div><\/div>/.test(open));
});

test("shared view with fares on, an old full link, and the owner's own view show the fare tile exactly as before", () => {
  const app = load();
  const withF = withHistory(load({ hash: app.run(`"#t="+enc(shareData(${lit(TRIP())},true))`) }));
  assert.match(withF.el("scroll"), /total fares/);
  assert.match(withF.el("scroll"), /€123\.45/); // T10: the fixture flights carry cu EUR, so their price shows with the euro mark
  const old = withHistory(load({ hash: "#t=" + b64url({ title: "Old", l: [{ w: 1, f: "Seattle", t: "Chicago", d: "2027-02-05", a: "2027-02-05" }] }) }));
  assert.match(old.el("scroll"), /total fares/, "an old link with no fares still shows $0.00 exactly as release 1 did");
  assert.match(old.el("scroll"), /\$0\.00/);
  const own = openOwn();
  assert.match(own.el("scroll"), /total fares/);
});

test("Save a copy from a link without details saves empty text, 0 for no price, never undefined", () => {
  const app = load();
  const link = app.run(`"#t="+enc(shareData(${lit(TRIP())},false))`);
  const v = withHistory(load({ hash: link }));
  v.exec(`$("cpy").onclick()`);
  const raw = v.storage.get(LS);
  assert.ok(!/undefined|ABC123/.test(raw));
  const saved = JSON.parse(raw)[0].data;
  for (const l of saved.l) { assert.deepEqual([l.fare, l.bk, l.note, l.u], ["", "", "", ""]); assert.strictEqual(l.px, 0); }
  // the saved copy is the owner's now: it shows its fare tile again and is editable
  assert.equal(v.run("RO"), false);
  assert.match(v.el("scroll"), /total fares/);
});

test("the Share button builds the link only through makeLink", () => {
  const src = HTML.replace(/<script src[^>]*><\/script>/g, "");
  assert.equal((src.match(/#t=/g) || []).length <= 2, true, "only route() and openShared() may name the format");
  assert.ok(!/\benc\(\)/.test(src), "the page must not call enc() on the whole trip");
  assert.ok(!/\benc\(S\)/.test(src));
});

// ---- review fixes ----

test("review 1: the Share sheet makes no backup promise and says each thing once", () => {
  const app = openOwn();
  app.exec(`$("share").onclick()`);
  const html = app.el("sheet");
  assert.ok(!/backup/i.test(html), "no backup promise");
  assert.equal((html.replace(/<div id="shmanw"[\s\S]*?<\/div>/, "").match(/class="hint"/g) || []).length, 1, "one hint");
  assert.equal((html.match(/anyone with the link/gi) || []).length, 1);
  assert.match(html, /as it is now/);
  const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8");
  assert.match(readme, /only a link made with the details switch on keeps every detail/);
  assert.ok(!/double as backups/i.test(readme));
});

const COPY = `$("sheet").onclick({target:{closest:()=>({dataset:{a:"copy"}})}})`;
const later = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const slowRefuse = (app) => app.exec(`globalThis.__rej=null;navigator.clipboard={writeText:()=>new Promise((_,rj)=>{__rej=rj})}`);

test("review 2: a refusal that comes back after the switch changed does not show the old link", async () => {
  const app = openOwn();
  app.exec(`$("share").onclick()`);
  fireSheet(app, { id: "shdet", checked: true, type: "change" });
  slowRefuse(app);
  app.exec(COPY);
  fireSheet(app, { id: "shdet", checked: false, type: "change" });
  app.exec(`__rej(new Error("no"))`);
  await later();
  assert.notEqual(app.run(`$("shmanw").hidden`), false);
  assert.equal(app.run(`$("shman").value`), "");
});

test("review 2: a refusal that comes back after the sheet closed shows nothing, and closing empties the box", async () => {
  const app = openOwn();
  app.exec(`$("share").onclick()`);
  slowRefuse(app);
  app.exec(COPY);
  app.exec(`closeSheet()`);
  app.exec(`__rej(new Error("no"))`);
  await later();
  assert.notEqual(app.run(`$("shmanw").hidden`), false);
  assert.equal(app.run(`$("shman").value`), "");
  // the box is emptied when the sheet closes and when the switch changes
  const a2 = openOwn();
  a2.exec(`$("share").onclick()`);
  a2.exec(`navigator.clipboard=undefined`);
  a2.exec(COPY);
  assert.notEqual(a2.run(`$("shman").value`), "");
  fireSheet(a2, { id: "shdet", checked: true, type: "change" });
  assert.equal(a2.run(`$("shman").value`), "");
  a2.exec(COPY);
  a2.exec(`closeSheet()`);
  assert.equal(a2.run(`$("shman").value`), "");
});

test("review 2: a refusal for the link still shown does show the box", async () => {
  const app = openOwn();
  app.exec(`$("share").onclick()`);
  slowRefuse(app);
  app.exec(COPY);
  app.exec(`__rej(new Error("no"))`);
  await later();
  assert.equal(app.run(`$("shmanw").hidden`), false);
});

test("review 3: the too-large message names the switch only when the switch is on", () => {
  const big = TRIP();
  big.l = Array.from({ length: 500 }, (_, i) => flight({ fn: "SA" + (1000 + i), al: "Sample Air ".repeat(80), note: "n".repeat(400) }));
  const app = load();
  const on = app.run(`makeLink(${lit(big)},true,"https://example.test/")`).message;
  const off = app.run(`makeLink(${lit(big)},false,"https://example.test/")`);
  assert.match(on, /turn off the switch or remove some flights, notes or links/i);
  if (!off.ok) assert.ok(!/switch/i.test(off.message));
  assert.match(app.run(`makeLink(${lit({ ...big, l: Array.from({ length: 500 }, (_, i) => flight({ fn: "S" + i, al: "Sample Air ".repeat(80) })).map((l) => ({ ...l, fare: "", bk: "", note: "", u: "", px: 0 })) })},false,"https://example.test/")`).message || "x", /too large/i);
  const own = openOwn(stored(big));
  own.exec(`$("share").onclick()`);
  fireSheet(own, { id: "shdet", checked: true, type: "change" });
  assert.match(own.run(`$("shmsg").textContent`), /turn off the switch/i);
});

test("review 3: with the switch off a too-large trip keeps the plain message", () => {
  const big = TRIP();
  big.l = Array.from({ length: 500 }, (_, i) => flight({ fn: "SA" + (1000 + i), al: "Sample Air ".repeat(200), dt: "09:00" }));
  const off = load().run(`makeLink(${lit(big)},false,"https://example.test/")`);
  assert.equal(off.ok, false);
  assert.equal(off.message, "This trip is too large for a link. Remove some flights, events or notes and try again.");
});

test("review 4: a bad link closes an open sheet and does not move focus; a good link closes it too", async () => {
  for (const [name, h, ok] of [["bad", "#t=%%%%", false], ["good", null, true]]) {
    const app = openOwn();
    app.exec(`globalThis.__f=[];$("addfl").focus=()=>__f.push("addfl");$("share").focus=()=>__f.push("share")`);
    app.exec(`$("share").onclick()`);
    await later();
    assert.equal(app.run(`$("sheet").hidden`), false);
    const hash = h || "#t=" + app.run(`enc(shareData(${lit(TRIP())},false))`);
    app.exec(`__f.length=0;location.hash=${JSON.stringify(hash)};route()`);
    await later();
    assert.equal(app.run(`$("sheet").hidden`), true, name + ": sheet closed");
    assert.equal(app.run(`SHARING`), false);
    if (!ok) { assert.ok(app.html().includes(MSG)); assert.deepEqual(app.run("__f"), [], "no focus moved to a hidden control"); }
    else assert.equal(app.run("RO"), true);
  }
});

test("review 4: an open flight editor is closed by a link, its unsaved typing is dropped, and the trip is not changed", () => {
  const app = openOwn();
  const before = app.storage.get(LS);
  app.exec(`openSheet(0);ED.l.fn="TYPED"`);
  app.exec(`location.hash="#t=%%%%";route()`);
  assert.equal(app.run(`$("sheet").hidden`), true);
  assert.equal(app.run(`ED`), null);
  assert.equal(app.storage.get(LS), before);
});

test("review 5: hd:1 drops detail fields a crafted link carries, in the view and in Save a copy", () => {
  const crafted = { ...TRIP(), hd: 1 };
  const app = load();
  const r = app.run(`openHash("#t=${b64url(crafted)}")`);
  assert.equal(r.hidden, true);
  for (const l of r.trip.l) { assert.deepEqual([l.fare, l.bk, l.note, l.u], ["", "", "", ""]); assert.strictEqual(l.px, 0); }
  const v = load({ hash: "#t=" + b64url(crafted) });
  assert.ok(!/ABC123|Basic fare|Made-up note|\$123/.test(v.el("scroll")));
  v.exec(`$("cpy").onclick()`);
  assert.ok(!/ABC123|Basic fare|Made-up note|example\.test\/booking|123\.45/.test(v.storage.get(LS)));
});

test("review 6: openShared goes through openHash", () => {
  const app = load();
  app.exec(`openShared(${JSON.stringify(b64url({ ...TRIP(), hd: 1 }))})`);
  assert.equal(app.run("FH"), true);
  assert.equal(app.run("S.l[0].bk"), "");
  assert.throws(() => load().exec(`openShared(${JSON.stringify(b64url("{}"))})`));
  assert.throws(() => load().exec(`openShared("%%%")`));
});

test("review 7: Tab and Shift+Tab stay inside the sheet when focus is on plain text", () => {
  const app = openOwn();
  app.exec(`$("share").onclick()`);
  app.exec(`globalThis.__log=[];globalThis.__els=["a","b","c"].map(n=>({n,disabled:false,closest:()=>null,focus(){__log.push(n);document.activeElement=this}}));$("sheet").querySelectorAll=()=>__els`);
  const key = (extra) => { app.exec(`globalThis.__pd=0`); app.ctx.__log.length = 0; app.emit("document", "keydown", { key: "Tab", preventDefault: () => { app.ctx.__pd = 1; }, ...extra }); return [app.run("__log"), app.run("__pd")]; };
  app.exec(`document.activeElement={}`); // plain text in the sheet
  assert.deepEqual(key({}), [["a"], 1]);
  app.exec(`document.activeElement={}`);
  assert.deepEqual(key({ shiftKey: true }), [["c"], 1]);
  app.exec(`document.activeElement=__els[2]`);
  assert.deepEqual(key({}), [["a"], 1]);
  app.exec(`document.activeElement=__els[0]`);
  assert.deepEqual(key({ shiftKey: true }), [["c"], 1]);
  app.exec(`document.activeElement=__els[1]`);
  assert.deepEqual(key({}), [[], 0], "inside: the browser moves focus");
});