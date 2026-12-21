// R3-T1: the first-visit home screen and link previews. All trips are made up.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("./harness");

const LS = "mitm.trips";
const t1 = { title: "Made-up trip", tc: "#d5dae2", p: [{ n: "Sam", c: "#007afc", e: "🧔", h: "Seattle" }, { n: "Alex", c: "#34c759", e: "👩", h: "" }], ev: [], l: [] };
const one = JSON.stringify([{ id: 1, title: t1.title, data: t1, updated: 1 }]);
const page = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("the home screen says what the app is and that it is free, with or without trips", () => {
  for (const storage of [{}, { [LS]: one }]) {
    const h = load({ storage }).html();
    assert.ok(h.includes("See both of your trips on one map"));
    assert.ok(h.includes("For couples, friends and family in different cities. Add each other's flights, count the days until you're together, and share it with one link."));
    assert.ok(h.includes("Free. No account. Your trips stay on this device."));
    assert.ok(h.includes("Meet in the Middle"));
    assert.ok(!h.includes("Plan trips between the people you miss"));
  }
});

test("the empty box is short and does not repeat the headline line", () => {
  const h = load({ storage: {} }).html();
  assert.ok(h.includes("No trips yet. </b>") || h.includes("No trips yet.</b> Start one, or look at the example first."));
  assert.ok(!h.includes("Start your first trip") && !h.includes("Trips are saved in this browser"));
});

test("with no trips, backup and restore sit behind a 'Back up or restore' button; with trips or damaged storage they show", () => {
  const empty = load({ storage: {} }).html();
  assert.match(empty, /id="bkt"[^>]*aria-expanded="false"[^>]*aria-controls="bkbox"[^>]*>Back up or restore</);
  assert.match(empty, /id="bkbox" hidden>/);
  for (const storage of [{ [LS]: one }, { [LS]: "{damaged" }]) {
    const h = load({ storage }).html();
    assert.ok(!/id="bkt"/.test(h));
    assert.ok(!/id="bkbox" hidden/.test(h));
    assert.ok(/id="bk"/.test(h) && /id="rs"/.test(h));
  }
  assert.ok(load({ storage: { [LS]: "{damaged" } }).html().includes("Your saved trips could not be read"));
});

test("the 'Back up or restore' button reveals and hides the backup box and keeps aria-expanded true to it", () => {
  const app = load({ storage: {} });
  app.exec(`globalThis.R=[]`);
  app.exec(`$("bkbox").hidden=true`);
  app.exec(`$("bkt").setAttribute=(k,v)=>{R.push(k+"="+v)}`);
  app.run(`$("bkt").onclick()`);
  assert.equal(app.run(`$("bkbox").hidden`), false);
  app.run(`$("bkt").onclick()`);
  assert.equal(app.run(`$("bkbox").hidden`), true);
  assert.deepEqual(app.run("R"), ["aria-expanded=true", "aria-expanded=false"]);
});

test("link preview tags are in the head, og.png is 1200x630 and small, and robots and the CSP are unchanged", () => {
  const head = page.slice(0, page.indexOf("</head>"));
  for (const s of ['property="og:type" content="website"', 'property="og:title" content="Meet in the Middle"', 'property="og:url" content="https://kdvrao.github.io/meet-in-the-middle/"', 'property="og:image" content="https://kdvrao.github.io/meet-in-the-middle/og.png"', 'property="og:image:width" content="1200"', 'property="og:image:height" content="630"', 'property="og:image:alt"', 'name="twitter:card" content="summary_large_image"', 'name="robots" content="noindex"', "default-src 'self'; script-src 'self' 'unsafe-inline'"]) assert.ok(head.includes(s), s);
  const d = /property="og:description" content="([^"]+)"/.exec(head);
  assert.ok(d && d[1].length < 160, "og:description under 160 characters");
  const png = fs.readFileSync(path.join(__dirname, "..", "og.png"));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.ok(png.length < 300 * 1024);
});
