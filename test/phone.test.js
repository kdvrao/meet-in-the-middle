// T11: phone readability. The map is drawn 900 units wide whatever the screen, so on a 375px phone one unit is 0.42px and every label was about 5px tall.
// labelUnits() gives the size that shows at least 11px; the map multiplies its label sizes by it. Desktop output is unchanged (map.test.js keeps the snapshot).
// The page rules (taps, font sizes, safe areas, toast, status pill, reduced motion) are checked on the CSS text; the screenshots in the report are the visual proof.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, HTML } = require("./harness");

const NOW = Date.UTC(2027, 0, 10);
const fl = (w, f, t, d, dt = "10:00", at = "13:00", extra = {}) => ({ w, f, t, d, dt, at, ...extra });
const NY = [fl(0, "JFK", "LAX", "2027-06-01"), fl(1, "LGA", "SEA", "2027-06-02"), fl(0, "EWR", "JFK", "2027-06-04")];
const AROUND = [fl(0, "JFK", "LHR", "2027-06-01"), fl(0, "LHR", "SIN", "2027-06-03"), fl(0, "SIN", "SYD", "2027-06-05"), fl(0, "SYD", "LAX", "2027-06-07"), fl(0, "LAX", "JFK", "2027-06-09")];
const SAMPLE = [fl(0, "ORD", "SEA", "2027-02-05"), fl(1, "SEA", "DEN", "2027-02-06"), fl(0, "DEN", "ORD", "2027-02-13")];
const trip = (flights) => `S=clean({p:[{n:"Sam"},{n:"Alex"}],l:${JSON.stringify(flights)}});norm();enterTrip("");`;

// a page whose map is w by h pixels, as in a real browser (the stub otherwise says 1000 by 700)
function at(flights, w, h, dock = 185) {
  const a = load({ now: NOW });
  a.ctx.matchMedia = () => ({ matches: w <= 820 });
  a.exec(trip(flights));
  a.exec(`$("map").getBoundingClientRect=()=>({width:${w},height:${h},left:0,top:0,right:${w},bottom:${h}});$("dock").offsetHeight=${dock};sizeMap(false);sync(true);drawMid()`);
  return a;
}
const SIZES = [[375, 812], [320, 640], [768, 1024]];

// ---- labelUnits ------------------------------------------------------------------------------------
test("labelUnits gives the font size, in map units, that shows at least 11px", () => {
  const a = load({ now: NOW });
  const u = (...x) => a.run(`labelUnits(${x.join(",")})`);
  assert.ok(u(900, 375) >= 26.4 - 1e-9, "900 units on 375px: " + u(900, 375));
  assert.ok(Math.abs(u(900, 375) - 26.4) < 1e-9);
  assert.ok(Math.abs(u(900, 320) - 30.9375) < 1e-9, "320px: " + u(900, 320));
  assert.equal(u(900, 1280), 11, "a wide screen keeps the old size, it is never smaller");
  assert.equal(u(900, 900), 11);
  assert.equal(u(900, 1042), 11);
  assert.ok(Math.abs(u(900, 375, 14) - 33.6) < 1e-9, "another minimum");
  assert.ok(u(900, 375) * 375 / 900 >= 11 - 1e-9, "on screen it is at least 11px");
});

test("labelUnits falls back to the old size when the width is unknown or silly", () => {
  const a = load({ now: NOW });
  const u = (...x) => a.run(`labelUnits(${x.join(",")})`);
  for (const bad of [0, -5, "NaN", "Infinity", "undefined", "null"]) assert.equal(u(900, bad), 11, "client width " + bad);
  for (const bad of [0, -900, "NaN", "Infinity", "undefined"]) assert.equal(u(bad, 375), 11, "view width " + bad);
  assert.equal(u(900, "'375'"), 26.4);
  for (const v of [u(900, 0.0001), u(1e-9, 375), u(900, 1e-300)]) assert.ok(Number.isFinite(v) && v >= 11);
});

// ---- map text, pins and badges at phone sizes ----------------------------------------------------------
// every <g ... scale(s)> in the map: its text sizes and hit rectangles, in screen pixels
function groups(a, id) {
  const cw = a.run("CW"), vw = a.run("VIEW.w"), pxu = cw / vw;
  return [...a.el(id).matchAll(/<g ([^>]*)transform="translate\(([-\d.e]+) ([-\d.e]+)\)(?: rotate\([-\d.e]+\))? scale\(([-\d.e]+)\)"[^>]*>([\s\S]*?)<\/g>/g)].map((m) => {
    const s = +m[4];
    return {
      attrs: m[1], x: +m[2], y: +m[3], s, body: m[5],
      fonts: [...m[5].matchAll(/font-size="([\d.]+)"/g)].map((f) => +f[1] * s * pxu),
      hits: [...m[5].matchAll(/<rect [^>]*?width="([\d.]+)" height="([\d.]+)"[^>]*fill="transparent"/g)].map((r) => [+r[1] * s * pxu, +r[2] * s * pxu]),
    };
  });
}
// pin labels: the white pills (height 24 in the group's own units)
function pills(a) {
  const cw = a.run("CW"), vw = a.run("VIEW.w"), vx = a.run("VIEW.x"), pxu = cw / vw;
  return groups(a, "mid").filter((g) => /data-c=/.test(g.attrs)).map((g) => {
    const m = /<rect x="([-\d.e]+)" y="([-\d.e]+)" width="([-\d.e]+)" height="24" rx="12" fill="#fff"\/>/.exec(g.body);
    const c = /data-c="([^"]*)"/.exec(g.attrs)[1], t = /<text [^>]*>([\s\S]*?)<\/text>/.exec(g.body)[1];
    return { c, text: t.replace(/<[^>]+>/g, ""), x0: g.x + +m[1] * g.s, x1: g.x + (+m[1] + +m[3]) * g.s, y0: g.y + +m[2] * g.s, y1: g.y + (+m[2] + 24) * g.s, px: (x) => (x - vx) * pxu, g };
  });
}
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

test("every map text is at least 11px tall on a phone, and the desktop size is unchanged", () => {
  for (const [name, flights] of [["NY", NY], ["around", AROUND], ["sample", SAMPLE]]) {
    for (const [w, h] of SIZES) {
      const a = at(flights, w, h);
      a.exec(`select({t:"l",k:0});drawMid();T=win(S.l[0])[0]+.1;sync(false)`);
      const all = [...groups(a, "mid"), ...groups(a, "dyn")];
      const fonts = all.flatMap((g) => g.fonts);
      assert.ok(fonts.length > 5, `${name} ${w}: some text was found`);
      for (const f of fonts) assert.ok(f >= 11 - 1e-6, `${name} at ${w}px: a text is ${f.toFixed(2)}px`);
    }
    // 1280 and 1000: the old sizes, the scale is exactly the zoom (so nothing moved)
    for (const [w, h] of [[1280, 800], [1000, 700]]) {
      const a = at(flights, w, h);
      assert.equal(a.run("UKS"), 1);
      const z = a.run("Z()");
      for (const g of groups(a, "mid")) assert.equal(g.s, z, `${name} ${w}: scale ${g.s} is not the zoom ${z}`);
    }
  }
});

test("pins and flight badges have a hit area of at least 32px on a phone", () => {
  for (const [w, h] of SIZES) {
    const a = at(NY.concat(AROUND), w, h);
    const g = groups(a, "mid");
    const pins = g.filter((x) => /data-c=/.test(x.attrs)), badges = g.filter((x) => /data-k=/.test(x.attrs));
    assert.ok(pins.length >= 7 && badges.length >= 5, `${w}: pins ${pins.length} badges ${badges.length}`);
    for (const p of pins) assert.ok(p.hits.some(([x, y]) => x >= 32 - 1e-6 && y >= 32 - 1e-6), `${w}: a pin hit area is ${JSON.stringify(p.hits)}`);
    for (const b of badges) assert.ok(b.hits.some(([x, y]) => x >= 32 - 1e-6 && y >= 32 - 1e-6), `${w}: a badge hit area is ${JSON.stringify(b.hits)}`);
    // the line you tap to select a flight is at least 32px wide
    const wide = [...a.el("mid").matchAll(/data-k="\d+" fill="none" stroke="transparent" stroke-width="([\d.e-]+)"/g)].map((m) => +m[1] * a.run("CW") / a.run("VIEW.w"));
    assert.ok(wide.length && wide.every((x) => x >= 32 - 1e-6), `${w}: ${wide}`);
  }
});

test("labels use the bigger size without sitting on each other, under the dock or under the map buttons", () => {
  for (const [name, flights] of [["NY", NY], ["around", AROUND], ["sample", SAMPLE]]) {
    for (const [w, h] of SIZES.slice(0, 2)) {
      const a = at(flights, w, h);
      const L = pills(a), vy1 = a.run("LIM.vy1"), vy0 = a.run("LIM.vy0");
      assert.ok(L.length >= 3, `${name} ${w}`);
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!overlap(L[i], L[j]), `${name} ${w}: ${L[i].c} and ${L[j].c} overlap`);
      for (const l of L) {
        assert.ok(l.y1 <= vy1 + 1 && l.y0 >= vy0 - 1, `${name} ${w}: ${l.c} is outside the free height ${l.y0}..${l.y1} of ${vy0}..${vy1}`);
        const x0 = l.px(l.x0), x1 = l.px(l.x1), y0 = l.y0 * w / 900, y1 = l.y1 * w / 900;
        assert.ok(!(x1 > w - 60 && y0 < 156 && y1 > 0 && x1 > x0), `${name} ${w}: ${l.c} sits under the map buttons (${x0}..${x1}, ${y0}..${y1})`);
        assert.ok(x0 >= -1 && x1 <= w + 1, `${name} ${w}: ${l.c} runs off the side (${x0}..${x1})`);
      }
      assert.doesNotMatch(a.html(), /NaN|Infinity/);
    }
  }
});

test("crowded labels on a phone show the code only; the full name stays for screen readers, and a selected pin shows it", () => {
  const a = at(NY, 375, 812);
  const L = pills(a);
  const short = L.filter((l) => !/ /.test(l.text.trim()));
  assert.ok(short.length >= 2, "crowded pins show just the code: " + L.map((l) => l.text));
  for (const l of short) assert.match(l.g.attrs + l.g.body, new RegExp(`aria-label="[^"]*${l.c}[^"]*"`), l.c + " keeps its name for screen readers");
  assert.ok(L.some((l) => /aria-label="New York/.test(l.g.attrs)), "the full city is in the label");
  // selecting a pin shows the full name
  a.exec(`select({t:"c",c:"JFK"});drawMid()`);
  assert.match(pills(a).find((l) => l.c === "JFK").text, /JFK New York/);
  // a trip that is not crowded keeps full names
  const b = at([fl(0, "ATL", "SEA", "2027-06-01")], 375, 812);
  assert.ok(pills(b).every((l) => / /.test(l.text.trim())), "two far apart pins keep the full label: " + pills(b).map((l) => l.text));
  // on a desktop nothing is ever shortened, however crowded
  const d = at(NY, 1000, 700);
  assert.ok(pills(d).every((l) => / /.test(l.text.trim())));
  assert.doesNotMatch(d.el("mid"), /aria-label/);
});

test("a round-the-world trip at 375px: bigger labels do not cover the map (they shorten, and never overlap)", () => {
  const a = at(AROUND, 375, 812);
  const L = pills(a);
  assert.equal(L.length, 5);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!overlap(L[i], L[j]), `${L[i].c}/${L[j].c}`);
  const area = L.reduce((s, l) => s + (l.x1 - l.x0) * (l.y1 - l.y0), 0), free = (a.run("LIM.vx1") - a.run("LIM.vx0")) * (a.run("LIM.vy1") - a.run("LIM.vy0"));
  assert.ok(area < free * 0.2, "labels take under a fifth of the free map: " + (area / free).toFixed(3));
  assert.doesNotMatch(a.html(), /NaN|Infinity/);
});

test("the bigger size follows the screen: a resize or a turn recalculates the labels and leaves the view and the time alone", () => {
  const a = at(NY, 1000, 700);
  assert.equal(a.run("UKS"), 1);
  a.exec("setView(100,60,500);T=range()[0]+2.3");
  const v0 = a.run("VIEW"), t0 = a.run("T");
  // same shape (so the fit does not change), half the width: labels grow, nothing else moves
  a.exec(`$("map").getBoundingClientRect=()=>({width:500,height:350,left:0,top:0,right:500,bottom:350});sizeMap(false)`);
  assert.ok(Math.abs(a.run("UKS") - 1.8) < 1e-9, "UKS " + a.run("UKS"));
  assert.deepEqual(a.run("VIEW"), v0, "the view did not move");
  assert.equal(a.run("T"), t0, "the time did not move");
  const fonts = groups(a, "mid").flatMap((g) => g.fonts);
  assert.ok(fonts.length && fonts.every((f) => f >= 11 - 1e-6), "text is bigger after the resize: " + fonts);
  // and back
  a.exec(`$("map").getBoundingClientRect=()=>({width:1000,height:700,left:0,top:0,right:1000,bottom:700});sizeMap(false)`);
  assert.equal(a.run("UKS"), 1);
  assert.deepEqual(a.run("VIEW"), v0);
  assert.equal(a.run("T"), t0);
});

// ---- the page's own rules ------------------------------------------------------------------------------
// a small reader for the page's one <style>: [{media, sel, body}] where media is the text of the @media(...) around it ("" for none)
function rules(css) {
  const out = [];
  const walk = (s, media) => {
    let i = 0;
    while (i < s.length) {
      const o = s.indexOf("{", i);
      if (o < 0) break;
      let d = 1, j = o + 1;
      while (j < s.length && d) { if (s[j] === "{") d++; else if (s[j] === "}") d--; j++; }
      const head = s.slice(i, o).replace(/\/\*[\s\S]*?\*\//g, "").trim(), body = s.slice(o + 1, j - 1);
      if (head.startsWith("@media")) walk(body, head.replace(/\s+/g, ""));
      else if (!head.startsWith("@")) for (const sel of head.split(",")) out.push({ media: media, sel: sel.trim(), body });
      i = j;
    }
  };
  walk(css.replace(/\/\*[\s\S]*?\*\//g, ""), "");
  return out;
}
const CSS = rules(/<style>([\s\S]*?)<\/style>/.exec(HTML)[1]);
const ON = (media) => CSS.filter((r) => r.media === media);
const PH = "@media(max-width:820px)", NARROW = "@media(max-width:520px)";
const prop = (r, p) => { const m = new RegExp("(?:^|;)\\s*" + p + "\\s*:\\s*([^;]+)").exec(r.body); return m ? m[1].trim() : null; };
const find = (media, sel, p) => ON(media).filter((r) => r.sel === sel && prop(r, p) !== null).map((r) => prop(r, p));
const lum = (h) => { const n = parseInt(h.slice(1), 16), f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255); };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const root = (name) => /:root\{([^}]*)\}/.exec(HTML)[1].match(new RegExp("--" + name + ":(#[0-9a-fA-F]{6})"))[1];

test("every input, select and textarea is at least 16px on a phone, so iPhones do not zoom in", () => {
  const r = ON(PH).filter((x) => /^input|^select$|^textarea$/.test(x.sel) && prop(x, "font-size") !== null);
  assert.ok(r.length, "a phone rule for inputs");
  const last = r[r.length - 1];
  assert.match(prop(last, "font-size"), /^16px\s*!important$/, "the last word is 16px and important, so no older rule can win");
  assert.ok(/^input:not\(\[type=checkbox\]\):not\(\[type=range\]\)/.test(last.sel) || r.some((x) => /^input:not\(\[type=checkbox\]\):not\(\[type=range\]\)/.test(x.sel)));
  assert.ok(ON(PH).some((x) => x.sel === "select" && prop(x, "font-size") === "16px!important"), "select too");
  assert.ok(ON(PH).some((x) => x.sel === "textarea" && prop(x, "font-size") === "16px!important"), "textarea too");
  // the page title box is a heading, it stays big
  assert.ok(/not\(\.ttl\)/.test(last.sel));
  // the CSS is the same list the page really has: no rule sets a smaller size with !important
  assert.equal(CSS.filter((x) => /!important/.test(prop(x, "font-size") || "") && !/16px/.test(prop(x, "font-size"))).length, 0);
});

test("small controls get a 44px hit area on a phone, and the desktop look is not touched", () => {
  // every control below is in the phone block only
  const need = [".x", ".rt button", ".bar2 button", ".seg button", ".act button", ".act2 button", ".lk", "summary", ".em", ".emo button", "#showside", ".rd button", ".tc .x"];
  for (const s of need) assert.ok(ON(PH).some((r) => r.sel === s && /min-height:\s*44px|height:\s*44px/.test(r.body)), s + " is 44px high on a phone");
  assert.ok(ON(PH).some((r) => r.sel === ".x" && /min-width:\s*44px/.test(r.body)), ".x is 44px wide");
  // small round controls keep their look and grow only the area you can tap
  for (const s of [".pe::after", ".sw::after"]) assert.ok(ON(PH).some((r) => r.sel === s && /inset:\s*-/.test(r.body)), s);
  assert.ok(ON(PH).some((r) => r.sel === ".evb" && /height:\s*44px/.test(r.body) && /border:\s*11px solid transparent/.test(r.body) && /background-clip:\s*padding-box/.test(r.body)), "the event bar in the strip keeps its 22px look inside a 44px box");
  assert.ok(ON(PH).some((r) => /\.sl\b/.test(r.sel) && /height:\s*44px/.test(r.body)), "the time slider is 44px high");
  // the one global rule for these did not change on desktop: still a 12px close mark
  assert.equal(find("", ".x", "font-size")[0], "22px");
  assert.equal(find("", ".sw", "width")[0], "20px");
  assert.equal(find("", ".pe", "width")[0], "28px");
});

test("the status pill shows both people: it wraps, stacks on a narrow screen and stays clear of both button columns", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean({p:[{n:"Maximilian Bartholomew Featherstonehaugh-Smythe"},{n:"Alexandrina Wolfeschlegelsteinhausenbergerdorff"}],l:${JSON.stringify([fl(2, "JFK", "LAX", "2027-06-01", "10:00", "13:00", { fn: "Extremely Long Airlines 12345" })])}});norm();enterTrip("");T=win(S.l[0])[0]+.1;sync(false)`);
  const s = a.el("stat");
  assert.match(s, /Maximilian Bartholomew Featherstonehaugh-Smythe/);
  assert.match(s, /Alexandrina Wolfeschlegelsteinhausenbergerdorff/);
  assert.equal((s.match(/class="st"/g) || []).length, 2, "one line for each person");
  assert.doesNotMatch(s, /…|\.\.\./, "nothing is cut by the script");
  // the base rule no longer cuts the text off
  const base = CSS.filter((r) => r.media === "" && r.sel === ".pill");
  assert.ok(base.length && base.every((r) => !/text-overflow:\s*ellipsis/.test(r.body) && !/white-space:\s*nowrap/.test(r.body)), "no ellipsis, no nowrap on the pill");
  assert.ok(ON("").some((r) => r.sel === ".st" && /(display:\s*inline-flex|display:\s*flex)/.test(r.body)));
  // on a phone it sits between the left button and the map buttons, whatever the names
  const ph = ON(PH).filter((r) => r.sel === ".pill");
  assert.ok(ph.length && ph.some((r) => /right:\s*(calc\([^;]*\)|\d+px)/.test(r.body) && /left:/.test(r.body) && /transform:\s*none/.test(r.body)), "left and right edges are set, so it cannot run under the + button");
  assert.ok(ph.some((r) => /border-radius:\s*(1\d|2\d)px/.test(r.body)), "a stacked pill is not a capsule");
  assert.ok(ON(NARROW).some((r) => /^\.pill/.test(r.sel) || /^\.st/.test(r.sel)), "a narrow rule for the pill");
  assert.ok(ON(NARROW).some((r) => r.sel === ".st" && /display:\s*flex/.test(r.body)), "stacked at under 520px");
});

test("event dates keep the whole day on a narrow screen: the two dates get their own row", () => {
  const r = ON(NARROW).filter((x) => x.sel === ".ev");
  assert.ok(r.length, "a narrow rule for .ev");
  assert.match(r.map((x) => x.body).join(";"), /grid-template-columns:\s*44px minmax\(0,1fr\) minmax\(0,1fr\) 44px/);
  assert.ok(ON(NARROW).some((x) => x.sel === ".ev input[data-f=d]" && /grid-column:\s*1\/3/.test(x.body)) && ON(NARROW).some((x) => x.sel === ".ev input[data-f=e]" && /grid-column:\s*3\/5/.test(x.body)), "each date gets half of the row");
  assert.ok(ON(NARROW).some((x) => x.sel === ".ev input[type=date]" && /grid-row:\s*2/.test(x.body)), "dates in row 2");
  assert.ok(ON(NARROW).some((x) => x.sel === ".ev .evn" && /grid-column:\s*2/.test(x.body)), "the name next to the emoji");
});

test("the toast stays off the controls on a phone: it sits at the top, and the sheets leave room for it", () => {
  const t = ON(PH).filter((r) => /\.toast$/.test(r.sel));
  assert.ok(t.length >= 3, "a phone toast rule, one for the open panel and one for an open sheet");
  const dock = t.find((r) => r.sel === ".toast");
  assert.match(dock.body, /bottom:\s*calc\(var\(--db,185px\) \+ 16px/, "by default it sits just above the dock, whatever the dock height");
  assert.ok(t.some((r) => /:has\(\.side\.open\)/.test(r.sel) && /top:/.test(r.body) && /bottom:\s*auto/.test(r.body)), "with the panel open it moves to the top, above the panel");
  assert.ok(t.some((r) => /:has\(\.sheet:not\(\[hidden\]\)\)/.test(r.sel) && /top:/.test(r.body) && /bottom:\s*auto/.test(r.body)), "with a sheet open it uses the free strip at the top");
  // toast() tells the css how tall the dock is
  const a = load({ now: NOW });
  a.exec(`$("toast").style.setProperty=(k,v)=>{globalThis.TV=[k,v]};$("dock").offsetHeight=190;toast("Hello")`);
  assert.deepEqual(a.run("TV"), ["--db", "190px"]);
  assert.ok(ON(PH).some((r) => r.sel === ".sheet" && /padding(-top)?:\s*[^;]*(5|6)\d px|padding(-top)?:[^;]*calc\(/.test(r.body.replace(/\s/g, " "))), "sheets keep a strip free at the top");
  // the desktop toast did not move
  assert.equal(find("", ".toast", "bottom")[0], "204px");
});

test("notch and home bar: fixed controls keep clear of the safe areas, and the tall panel follows the browser bar", () => {
  const all = HTML.match(/env\(safe-area-inset-[a-z]+/g) || [];
  for (const side of ["top", "bottom", "left", "right"]) assert.ok(all.some((x) => x.endsWith(side)), side + " inset is used");
  for (const sel of [".side", ".dock", ".mc", "#showside", ".pill", ".chip", ".fcall", ".toast"]) assert.ok(CSS.some((r) => r.sel === sel && /env\(safe-area-inset/.test(r.body)) || ON(PH).some((r) => r.sel.startsWith(sel) && /env\(safe-area-inset/.test(r.body)), sel + " uses a safe area");
  // vh stays as the fallback, dvh comes after it
  const side = ON(PH).filter((r) => r.sel === ".side").map((r) => r.body).join(";");
  assert.match(side, /height:\s*min\(\d+vh,\s*\d+px\);[^}]*height:\s*min\(\d+dvh,\s*\d+px\)/, "vh then dvh");
  assert.ok(/viewport-fit=cover/.test(HTML));
});

test("with reduced motion set there is no slow transition left, and Play still works", () => {
  const rm = ON("@media(prefers-reduced-motion:reduce)").map((r) => r.sel + "{" + r.body + "}").join("\n");
  for (const s of [".toast", ".tb", ".flow", ".side", ".card"]) assert.ok(rm.includes(s), s + " is handled");
  assert.match(rm, /\.toast[^{]*\{[^}]*transition:\s*none/);
  // gliding is switched off in the script and the view jumps
  const a = at(NY, 375, 812);
  a.exec("RM.matches=true;setView(100,60,500)");
  a.exec("glide(0,0,900)");
  assert.deepEqual(a.run("[VIEW.x,VIEW.y,VIEW.w,TGT]"), [0, 0, 900, null], "no animation target, the view is already there");
  // Play moves the time and the map, as ever
  a.ctx.requestAnimationFrame = () => 0;
  a.exec("RM.matches=true;T=range()[0];sync(false);playing=true;last=0");
  const t0 = a.run("T");
  a.exec("tick(100);tick(1100);playing=false");
  assert.ok(a.run("T") > t0, "Play still advances the time");
});

test("small grey text is at least 4.5 to 1 on every panel colour it sits on", () => {
  const bgs = ["void", "panel", "raised", "over"].map(root);
  for (const fg of ["ash", "fog", "silver"]) for (const b of bgs) assert.ok(ratio(root(fg), b) >= 4.5, `${fg} on ${b}: ${ratio(root(fg), b).toFixed(2)}`);
  // blue text (links, Add event, today) is lighter than the button blue; the button blue stays
  const link = root("link");
  for (const b of bgs) assert.ok(ratio(link, b) >= 4.5, `link on ${b}: ${ratio(link, b).toFixed(2)}`);
  assert.equal(root("blue"), "#ff8068", "the button colour is coral");
  // the small Today tag is white on the deeper blue
  const tdl = ON("").find((r) => r.sel === ".tdl");
  assert.match(tdl.body, /background:\s*var\(--deep\)/);
  assert.ok(ratio("#ffffff", root("deep")) >= 4.5);
  // the strip day under a selected flight: grey text on the blue wash
  const bl = (c, a, b) => c.map((v, i) => v * (1 - a) + b[i] * a);
  const wash = bl([0x15, 0x1a, 0x2e], 0.18, [0x4d, 0xb4, 0xf5]).map(Math.round);
  const hex = "#" + wash.map((v) => v.toString(16).padStart(2, "0")).join("");
  assert.ok(ratio(root("ash"), hex) >= 4.5, "ash on the selected-day wash: " + ratio(root("ash"), hex).toFixed(2));
  assert.equal(find("", "a", "color")[0], "var(--link)");
  assert.equal(find("", ".lk", "color")[0], "var(--link)");
});

// ---- speed -------------------------------------------------------------------------------------------
test("a trip with many flights stops the endless dash animation, a normal trip keeps it", () => {
  const many = Array.from({ length: 200 }, (_, i) => fl(i % 2, i % 2 ? "SIN" : "LAX", i % 2 ? "LAX" : "SIN", "2027-06-01"));
  const big = load({ now: NOW });
  big.exec(trip(many));
  big.exec("sync(true)");
  assert.match(big.el("map"), /<svg [^>]*class="still"/, "many flights: the dashes stand still");
  const small = at(NY, 1000, 700);
  assert.doesNotMatch(small.el("map"), /class="still"/, "a normal trip animates as before");
  assert.ok(CSS.some((r) => r.sel === ".still .flow" && /animation:\s*none/.test(r.body)));
});

test("playing redraws only what changed: a new day moves the outline in the strip, a plane taking off lights a row, neither rebuilds the panel", () => {
  const a = at(NY, 1000, 700);
  a.exec(`globalThis.N={side:0,strip:0};{const s=drawSide,t=drawStrip;drawSide=function(){N.side++;return s.apply(this,arguments)};drawStrip=function(){N.strip++;return t.apply(this,arguments)}}
$("strip").querySelector=q=>{const m=/data-n="(-?\\d+)"/.exec(q);if(m)globalThis.LAST=m[1];return m?{dataset:{n:m[1]},classList:{add(){},remove(){}},offsetLeft:0,offsetWidth:0}:null}`);
  const days = new Set(), act = new Set();
  a.exec(`{const[lo,hi]=range();for(let i=0;i<=300;i++){T=lo+(hi-lo)*i/300;sync(false);globalThis.DAYS=(globalThis.DAYS||[]).concat(Math.floor(T));globalThis.ACT=(globalThis.ACT||[]).concat(active())}}`);
  for (const d of a.run("DAYS")) days.add(d);
  for (const x of a.run("ACT")) act.add(x);
  assert.ok(days.size >= 5 && act.size >= 4, "the run crossed days " + days.size + " and changes of who is in the air " + act.size);
  assert.equal(a.run("N.side"), 0, "the panel was not rebuilt");
  assert.equal(a.run("N.strip"), 0, "the strip was not rebuilt");
  assert.equal(a.run("LAST"), String(a.run("Math.floor(T)")), "the outline moved to the day being shown");
  // a day that is not drawn (here the stub has no such cell) still draws the strip
  const b = at(NY, 1000, 700);
  b.exec(`globalThis.N={strip:0};{const t=drawStrip;drawStrip=function(){N.strip++;return t.apply(this,arguments)}}{const[lo,hi]=range();T=lo+1;sync(false);T=hi-1;sync(false)}`);
  assert.ok(b.run("N.strip") >= 1, "falls back to drawing the strip");
});

test("a drawn frame does not make the browser measure the dock again", () => {
  const a = at(NY, 1000, 700);
  a.exec(`globalThis.READS=0;Object.defineProperty($("dock"),"offsetHeight",{get(){READS++;return 185}})`);
  a.exec("select({t:\"l\",k:0})");
  a.exec("{const w=win(S.l[0]);T=w[0]+.001;sync(false);READS=0;for(let i=1;i<=60;i++){T=w[0]+(w[1]-w[0])*i/62;sync(false)}}");
  assert.ok(a.run("READS") <= 1, "the dock height was read " + a.run("READS") + " times in 60 frames");
  assert.match(a.el("fcall"), /Close/, "the card is still there");
});
