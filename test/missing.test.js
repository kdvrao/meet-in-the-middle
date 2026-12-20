// T12: "Missing your airport?" is a plain link to a new GitHub issue. Nothing from the app goes into the address.
// Also: the city card keeps clear of the map buttons on narrow phones, and the map SVG does not hide what is inside it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, HTML } = require("./harness");

const NOW = Date.UTC(2027, 0, 10);
const URL_RE = /^https:\/\/github\.com\/kdvrao\/meet-in-the-middle\/issues\/new\?title=[^&"<>\s]+&body=[^&"<>\s]+$/;
const sheet = (a) => a.run(`$("sheet").innerHTML`);
const type = (a, f, v) => a.exec(`$("ap-${f}").value=${JSON.stringify(v)};$("sheet").oninput({target:{dataset:{ap:"${f}"},value:${JSON.stringify(v)}}})`);
const opened = (setup = "") => {
  const a = load({ now: NOW });
  a.exec(`S=clean(sample());norm();${setup};openSheet(-1)`);
  return a;
};

test("the link address is one fixed constant with an encoded title and body, and a public-page warning", () => {
  const a = load({ now: NOW });
  const u = a.run("MISSING_AIRPORT_URL");
  assert.match(u, URL_RE);
  const q = new URL(u).searchParams;
  assert.deepEqual([...q.keys()].sort(), ["body", "title"]);
  assert.ok(q.get("title").length > 5 && q.get("title").length < 80);
  assert.match(q.get("body"), /code/i);
  assert.match(q.get("body"), /city/i);
  assert.match(q.get("body"), /country/i);
  assert.ok(q.get("body").includes("This page is public. Please do not add trip details, names or booking codes."));
  assert.ok(q.get("body").length < 400);
});

test("the picker has an empty hidden note next to its list, never inside it, and no link in the page until a search finds nothing", () => {
  const a = opened();
  const h = sheet(a);
  for (const f of ["f", "t"]) {
    assert.match(h, new RegExp(`<ul class="lb" id="lb-${f}"[^>]*hidden></ul><p class="miss" id="ms-${f}" hidden></p>`), "after the list, not inside it");
  }
  assert.doesNotMatch(h, /<a /, "no link at all while nothing is missing");
  type(a, "t", "zzqx");
  const u = a.run("MISSING_AIRPORT_URL");
  const m = a.el("ms-t");
  assert.ok(m.includes(`<a href="${u}" target="_blank" rel="noopener noreferrer">`), "plain link");
  assert.match(m, /Missing your airport\? Ask for it on GitHub/);
  assert.match(m, /free GitHub account/);
  assert.match(m, /public/);
  assert.match(m, /new tab/, "announced as opening a new tab");
  assert.equal(a.el("lb-t").includes("<a "), false, "not inside the listbox");
  assert.doesNotMatch(a.el("lb-t"), /Missing your airport/);
  assert.equal(a.el("ms-f"), "", "the other picker is untouched");
});

test("it shows only when a search finds nothing, and the typed text is kept", () => {
  const a = opened(`S.l=[]`);
  const hid = (f) => a.run(`$("ms-${f}").hidden`);
  type(a, "t", "lga");
  assert.equal(hid("t"), true, "results: hidden");
  type(a, "t", "zzqx");
  assert.equal(hid("t"), false, "no match: shown");
  assert.equal(a.run('$("ap-t").value'), "zzqx", "the typed text is still in the box");
  type(a, "t", "");
  assert.equal(hid("t"), true, "empty box: hidden");
  type(a, "t", "zzqx");
  a.exec(`$("sheet").onkeydown({key:"Escape",target:{dataset:{ap:"t"}},preventDefault(){},stopPropagation(){}})`);
  assert.equal(hid("t"), true, "Escape closes it with the list");
  type(a, "t", "zzqx");
  a.exec(`$("sheet").onkeydown({key:"ArrowDown",target:{dataset:{ap:"t"}},preventDefault(){},stopPropagation(){}});$("sheet").onkeydown({key:"Enter",target:{dataset:{ap:"t"}},preventDefault(){},stopPropagation(){}})`);
  assert.equal(a.run('ED.l.t'), "", "arrows and Enter do nothing with no results");
  assert.equal(hid("t"), false);
  a.exec("cbBlur('t')");
  assert.equal(hid("t"), true, "leaving the box closes it");
});

test("nothing typed or from the trip reaches the address, whatever is typed and whichever trip is open", () => {
  const u0 = load({ now: NOW }).run("MISSING_AIRPORT_URL");
  for (const [setup, txt] of [["", "zzqx"], ["S.title='Secret trip';S.p[0].n='Zed'", "Zed Secret 4X9QPL"], ["S=clean({title:'Other',p:[{n:'Q'},{n:'R'}],l:[]});norm()", "<img src=x>&body=hack"]]) {
    const a = opened(setup);
    type(a, "t", txt);
    assert.equal(a.run("MISSING_AIRPORT_URL"), u0);
    assert.ok(a.el("ms-t").includes(`href="${u0}"`));
    const all = a.html();
    assert.equal((all.match(/href="[^"]*"/g) || []).filter((x) => /github/.test(x)).every((x) => x === `href="${u0}"`), true);
    assert.doesNotMatch(all, /issues\/new[^"]*(Secret|Zed|zzqx|hack|4X9QPL)/i);
  }
  // the page's own code never builds the address from anything else
  assert.equal((HTML.match(/issues\/new/g) || []).length, 0, "the address lives in core.js only");
  const core = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "js", "core.js"), "utf8");
  assert.equal((core.match(/issues\/new/g) || []).length, 1);
});

test("a tap or Tab onto the link does not close the list or lose the typed text", () => {
  const a = opened();
  type(a, "t", "zzqx");
  const ms = (s) => (/\.miss/.test(s) ? {} : null);
  // focus moves from the box to the link: no blur handling
  a.fire("sheet", "focusout", { dataset: { ap: "t" } }, { relatedTarget: { closest: ms } });
  assert.equal(a.run('$("ap-t").value'), "zzqx");
  assert.equal(a.run('$("ms-t").hidden'), false);
  assert.equal(a.run("ED.l.t"), "", "nothing was picked");
  // a press on the link keeps focus in the box (like a press on a result)
  let stopped = false;
  a.fire("sheet", "mousedown", {}, { target: { closest: ms }, preventDefault() { stopped = true; } });
  assert.equal(stopped, true);
  stopped = false;
  a.fire("sheet", "pointerdown", {}, { target: { closest: ms }, preventDefault() { stopped = true; } });
  assert.equal(stopped, true);
  // a real blur elsewhere still closes it
  a.fire("sheet", "focusout", { dataset: { ap: "t" } }, { relatedTarget: { closest: () => null } });
  assert.equal(a.run('$("ms-t").hidden'), true);
});

test("the import preview shows the link next to an unknown airport, and only then", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean(blank());norm();openSheet(-1);ED.txt=${JSON.stringify("DL 400 Sat 13 Feb 2027 (XYZ) 09:00 -> (PHX) 11:00")};pvStart()`);
  const h = sheet(a);
  const u = a.run("MISSING_AIRPORT_URL");
  assert.match(h, /Unknown airport XYZ/);
  assert.ok(h.includes(`<a href="${u}" target="_blank" rel="noopener noreferrer">`));
  assert.match(h, /Missing your airport\? Ask for it on GitHub/);
  assert.doesNotMatch(h, /Which airport/);
  const b = load({ now: NOW });
  b.exec(`S=clean(blank());norm();openSheet(-1);ED.txt=${JSON.stringify("UA 321 Fri 05 Feb 2027 PHX 08:15 AM -> LGA 4:30 PM")};pvStart()`);
  assert.doesNotMatch(sheet(b), /Missing your airport/);
  assert.doesNotMatch(sheet(b), /<a /);
});

test("the home screen and the open trip (side panel, home city boxes) have no such link until a picker or preview needs it", () => {
  const a = load({ now: NOW });
  assert.doesNotMatch(a.html(), /Missing your airport/);
  a.exec(`S=clean(sample());norm();enterTrip("")`);
  assert.doesNotMatch(a.html(), /Missing your airport|issues\/new/);
});

test("CSS: the note is 44px high on phones and wraps; the city card keeps clear of the map buttons", () => {
  assert.match(HTML, /\.miss\{[^}]*overflow-wrap:anywhere/);
  assert.match(HTML, /@media\(max-width:820px\)\{[^]*?\.miss a\{[^}]*min-height:44px/);
  // the city and flight cards: from the left edge to the right of the + and - buttons, not centred with a minimum width
  const phone = /\/\* phones and small tablets[^]*?\r?\n\}\r?\n@media\(max-width:520px\)/.exec(HTML)[0];
  const rule = /(?:^|[,\n}])\.chip\{([^}]*right:calc\(60px[^}]*)\}/.exec(phone);
  assert.ok(rule, "a phone rule gives the chip a right edge clear of the map buttons");
  assert.match(rule[1], /transform:none/);
  assert.match(rule[1], /min-width:0/);
  assert.match(rule[1], /left:max\(8px/);
  assert.match(rule[1], /max-width:none/);
});

test("the map SVG is a labelled group, not an image that hides its contents", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean(sample());norm();enterTrip("")`);
  const svg = a.el("map");
  assert.match(svg, /^<svg [^>]*role="group"[^>]*aria-label="Trip map\./);
  assert.doesNotMatch(svg.slice(0, svg.indexOf(">")), /role="img"/);
});
