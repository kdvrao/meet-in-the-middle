// Review round 3: no-flight trips draw/scrub/play the same days, opening a trip resets the view, impossible event dates are kept,
// clicks are not lost, "00:30 AM" imports.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./harness");

// "today" as the app sees it: the local calendar date (the app uses the viewer's own date). UTC failed here every evening in the Americas.
const today = () => { const d = new Date(); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
const blankTrip = (opts) => {
  const app = load(opts);
  app.exec(`S=clean(blank());norm();RO=false;CUR=null;enterTrip("");`);
  return app;
};
const addEvent = (app) => app.exec(`$("scroll").onclick({target:{id:"addev",closest:()=>null,dataset:{}}})`);
const dayCount = (app) => (app.el("strip").match(/class="dc/g) || []).length;
const field = (value, extra = {}) => ({ dataset: { e: "0", f: "d" }, value, ...extra });

// ---- G1 ---------------------------------------------------------------------------------------
test("G1: blank trip plus Add event draws 8+ days, scrubber reaches today+5, Play advances", () => {
  const app = blankTrip({ manualRaf: true });
  addEvent(app);
  assert.ok(dayCount(app) >= 8, "days drawn: " + dayCount(app));
  assert.ok(+app.run(`$("scrub").max`) >= today() + 5);
  app.exec(`$("scrub").value=${today() + 5};$("scrub").oninput({target:$("scrub")})`);
  assert.equal(Math.floor(app.run("T")), today() + 5, "scrubber snapped back");
  app.exec(`T=${today() + 1};$("play").onclick();tick(1000);tick(2000)`);
  assert.ok(app.run("T") > today() + 1.5, "Play did not move: " + app.run("T"));
});

test("G1: a single 2030 event: no 2-year notice, scrubber moves inside the drawn days", () => {
  const app = blankTrip();
  app.exec(`S.ev.push({n:"x",d:"2030-05-05",e:"2030-05-05",m:"p"});evChanged()`);
  assert.doesNotMatch(app.el("strip"), /Showing about/);
  assert.ok(dayCount(app) >= 8);
  const s0 = Date.UTC(2030, 4, 5) / 864e5;
  app.exec(`$("scrub").value=${s0 + 4};$("scrub").oninput({target:$("scrub")})`);
  assert.equal(Math.floor(app.run("T")), s0 + 4);
  assert.equal(+app.run(`$("scrub").min`), s0);
});

test("G1: removing or re-dating the event refreshes the scrubber limits", () => {
  const app = blankTrip();
  addEvent(app);
  const t = field("2030-05-05");
  app.fire("scroll", "input", t);
  assert.equal(+app.run(`$("scrub").min`), Date.UTC(2030, 4, 5) / 864e5);
  app.exec(`$("scroll").onclick({target:{closest:()=>null,dataset:{x:"0"}}})`);
  assert.equal(+app.run(`$("scrub").min`), today());
  assert.equal(+app.run(`$("scrub").max`), today() + 7);
});

// ---- G5 ---------------------------------------------------------------------------------------
test("G5: opening a new trip after a trip with flights resets T, scrubber and strip without waiting for an animation frame", () => {
  const app = load({ manualRaf: true });
  app.exec(`openTrip(1)`); // missing id: shows the home screen
  app.exec(`S=sample();norm();RO=false;CUR=null;enterTrip("")`);
  app.flushRaf();
  assert.ok(dayCount(app) > 8);
  app.exec(`showHome();$("nt").onclick()`); // New trip; frames not run yet
  assert.equal(Math.floor(app.run("T")), today() + 1);
  assert.equal(+app.run(`$("scrub").min`), today());
  assert.equal(+app.run(`$("scrub").max`), today() + 7);
  assert.equal(dayCount(app), 8);
  app.flushRaf();
  assert.equal(dayCount(app), 8);
});

test("G5: deleting the last flight resets the scrubber to the no-flight days", () => {
  const app = load();
  app.exec(`S=sample();S.ev=[];norm();RO=false;CUR=null;enterTrip("")`);
  app.exec(`S.l=[{...S.l[0]}];openSheet(0);$("sheet").onclick({target:{closest:()=>({dataset:{a:"del"}}),dataset:{}}})`);
  assert.equal(app.run("S.l.length"), 0);
  assert.equal(+app.run(`$("scrub").min`), today());
  assert.equal(+app.run(`$("scrub").max`), today() + 7);
  assert.ok(app.run("T") >= today() && app.run("T") <= today() + 7);
  assert.equal(dayCount(app), 8);
});

// ---- G2 / G3 ----------------------------------------------------------------------------------
test("G2: an impossible or half-typed event date (badInput) is not erased on focusout", () => {
  const app = blankTrip();
  addEvent(app);
  const before = app.run("S.ev[0].d");
  app.exec(`$("toast").textContent=""`);
  const t = field("", { validity: { badInput: true } });
  app.fire("scroll", "focusout", t);
  assert.equal(app.run("S.ev[0].d"), before);
  assert.equal(t.value, before, "field not restored");
  assert.match(app.run(`$("toast").textContent`), /isn't complete or doesn't exist/);
  app.fire("scroll", "focusout", field("", { validity: { badInput: false } }));
  assert.equal(app.run("S.ev[0].d"), "", "a truly empty field still clears");
});

test("G2: flight sheet date with badInput keeps Save disabled and shows a fitting message on focusout", () => {
  const app = load();
  app.exec(`openSheet(-1);ED.l.f="Seattle";ED.l.t="Chicago";ED.l.dt="09:00";ED.l.at="10:00";$("derr").hidden=true`);
  const t = { dataset: { f: "d" }, value: "", validity: { badInput: true } };
  app.fire("sheet", "input", t);
  assert.equal(app.run("!!ok()"), false);
  app.fire("sheet", "focusout", t);
  assert.equal(app.run(`$("derr").hidden`), false);
  assert.match(app.run(`$("derr").textContent`), /isn't complete or doesn't exist/);
});

test("G3: focusout redraws the strip only when the stored date changed", () => {
  const app = blankTrip();
  addEvent(app);
  app.exec(`globalThis.__n=0;const o=drawStrip;drawStrip=function(){__n++;return o()}`);
  app.fire("scroll", "focusout", field(app.run("S.ev[0].d")));
  app.fire("scroll", "focusout", field("1800-01-01"));
  app.fire("scroll", "focusout", field("", { validity: { badInput: true } }));
  assert.equal(app.run("__n"), 0, "strip was redrawn");
});

test("G3: a really cleared date redraws after the click, not during mouse down", async () => {
  const app = blankTrip();
  addEvent(app);
  app.exec(`globalThis.__n=0;const o=drawStrip;drawStrip=function(){__n++;return o()}`);
  app.fire("scroll", "focusout", field(""));
  assert.equal(app.run("__n"), 0, "redrew synchronously");
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(app.run("__n"), 1);
});

// ---- G4 ---------------------------------------------------------------------------------------
test("G4: 00:30 AM imports as 00:30; bad hours stay rejected", () => {
  const app = load();
  const go = (t1, t2) => app.run(`parseTxt(${JSON.stringify(`DL 1234 2027-02-05 SEA ${t1} ORD ${t2}`)},0)`);
  assert.equal(go("10:00 AM", "00:30 AM")[0].at, "00:30");
  assert.equal(go("10:00 AM", "0:30 AM")[0].at, "00:30");
  assert.equal(go("10:00 AM", "00:30 PM").length, 0);
  assert.equal(go("25:10 PM", "4:00 PM").length, 0);
  assert.equal(go("99:10 AM", "4:00 PM").length, 0);
});