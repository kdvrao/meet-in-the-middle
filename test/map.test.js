// T4: the map works worldwide (real land outlines, the short way over the date line, no jumps, labels that do not sit on each other).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("./harness");

const NOW = Date.UTC(2027, 0, 10);
const trip = (flights) => `S=clean({p:[{n:"Sam"},{n:"Alex"}],l:${JSON.stringify(flights)}});norm();enterTrip("");`;
const fl = (w, f, t, d, dt = "10:00", at = "13:00", a) => ({ w, f, t, d, dt, at, ...(a ? { a } : {}) });
const NA = [fl(0, "JFK", "LAX", "2027-06-01"), fl(1, "ATL", "SEA", "2027-06-03"), fl(0, "LAX", "DEN", "2027-06-05")];
const PACIFIC = [fl(0, "LAX", "NRT", "2027-06-01", "10:00", "15:00", "2027-06-02"), fl(1, "SYD", "LAX", "2027-06-03", "11:00", "06:00")];
const AROUND = [fl(0, "JFK", "LHR", "2027-06-01"), fl(0, "LHR", "SIN", "2027-06-03"), fl(0, "SIN", "SYD", "2027-06-05"), fl(0, "SYD", "LAX", "2027-06-07"), fl(0, "LAX", "JFK", "2027-06-09")];
const open = (flights) => { const a = load({ now: NOW }); a.exec(trip(flights)); return a; };

// ---- pure helpers ------------------------------------------------------------------------------
test("centerLon takes the middle of the smallest arc, so the Pacific is not the long way round", () => {
  const a = load({ now: NOW });
  const c = (l) => a.run(`centerLon(${JSON.stringify(l)})`);
  assert.ok(Math.abs(c([-118.4, 140.4])) > 160, "LAX and NRT center near the date line: " + c([-118.4, 140.4]));
  assert.equal(c([-100, -70]), -85); // no wrap: exactly the middle, as before
  assert.equal(c([42]), 42);
  assert.equal(c([]), 0);
  assert.equal(c([NaN, 10, Infinity]), 10);
});

test("wrapLon gives the offset from the centre in [-180,180)", () => {
  const a = load({ now: NOW });
  const w = (l, c) => a.run(`wrapLon(${l},${c})`);
  assert.equal(w(179, -179), -2);
  assert.equal(w(-179, 179), 2);
  assert.equal(w(10, 0), 10);
  assert.equal(w(-180, 0), -180);
  assert.equal(w(180, 0), -180); // the half-open end
  for (const l of [-540, -360, -181, 0, 179.9, 360, 1e9]) for (const c of [-170, 0, 170]) { const v = w(l, c); assert.ok(v >= -180 && v < 180, `${l} ${c} ${v}`); }
  assert.equal(w(NaN, 0), 0);
});

test("mapBounds: arcs under 180 degrees for the date line, fits for the other trips, no NaN for nothing", () => {
  const a = load({ now: NOW });
  const b = (ks) => a.run(`mapBounds(${JSON.stringify(ks)}.map(place))`);
  const lax = b(["LAX", "NRT"]);
  assert.ok(lax.maxX - lax.minX < 180, "LAX to NRT is the short arc");
  for (const ks of [["SYD", "LAX"], ["LHR", "SYD"], ["GRU", "JNB"], ["AKL", "LHR"], ["ATL"], ["JFK", "LHR", "SIN", "SYD", "LAX"], []]) {
    const r = b(ks);
    for (const k of ["lon0", "minX", "maxX", "minY", "maxY"]) assert.ok(Number.isFinite(r[k]), ks + " " + k);
    assert.ok(r.maxX - r.minX < 360 && r.maxX >= r.minX && r.maxY >= r.minY, ks.join());
    assert.ok(r.maxX - r.minX >= 14.3 && r.maxY - r.minY >= 0.2 - 1e-12, "a minimum span: " + ks.join());
  }
  const syd = b(["SYD", "LAX"]);
  assert.ok(syd.maxX - syd.minX < 180, "SYD to LAX is the short way too");
  assert.ok(b(["LHR", "SYD"]).maxX - b(["LHR", "SYD"]).minX < 160);
  // latitude is clamped to 75
  const pole = a.run(`mapBounds([{lat:89,lon:0},{lat:-89,lon:0}])`);
  assert.ok(Number.isFinite(pole.minY) && Number.isFinite(pole.maxY) && pole.maxY < 4 && pole.minY > -4);
});

// ---- old trips look the same -------------------------------------------------------------------
// The code of the old fitMap/PRJ, run on the same page, to compare pixel by pixel.
const OLD = `(keys)=>{const my=la=>Math.log(Math.tan(Math.PI/4+la*Math.PI/360)),R=Math.PI/180;
const lo=keys.map(c=>place(c).lon),ys=keys.map(c=>my(place(c).lat));
const mnx=Math.min(...lo),mxx=Math.max(...lo),mny=Math.min(...ys),mxy=Math.max(...ys);
const r=$("map").getBoundingClientRect(),sc=W/(r.width||W),mob=matchMedia("(max-width:820px)").matches,ul=(mob?0:404)*sc,ub=($("dock").offsetHeight+32)*sc,ut=(mob?64:76)*sc,M=60*sc;
const sx=Math.max((mxx-mnx)*R,.25),sy=Math.max(mxy-mny,.2);
const k=Math.min((W-ul-2*M)/sx,(H-ub-ut-2*M)/sy),cx=(mnx+mxx)/2*R,cy=(mny+mxy)/2;
return keys.map(c=>{const p=place(c);return[(ul+W)/2+(p.lon*R-cx)*k,(ut+H-ub)/2-(my(p.lat)-cy)*k]})}`;

test("North America trips: px() is the same as before, to a billionth of a pixel", () => {
  for (const flights of [NA, [fl(0, "JFK", "LAX", "2027-06-01")], [fl(0, "Boston", "Miami", "2027-06-01"), fl(1, "Seattle", "Denver", "2027-06-02")]]) {
    const a = open(flights);
    const keys = [...new Set(flights.flatMap((f) => [f.f, f.t]))];
    const old = a.run(`(${OLD})(${JSON.stringify(keys)})`);
    const now = keys.map((k) => a.run(`px(${JSON.stringify(k)})`));
    keys.forEach((k, i) => { assert.ok(Math.abs(old[i][0] - now[i][0]) < 1e-6 && Math.abs(old[i][1] - now[i][1]) < 1e-6, `${k}: ${old[i]} vs ${now[i]}`); });
  }
});

// ---- the world ---------------------------------------------------------------------------------
test("Pacific flights take the short way, centered near the date line; every city is on screen", () => {
  const a = open(PACIFIC);
  const x = (c) => a.run(`px("${c}")`);
  const lon0 = a.run("LIM.lon0");
  assert.ok(Math.abs(lon0) > 150, "centre near the date line: " + lon0);
  assert.ok(x("NRT")[0] < x("LAX")[0] && x("SYD")[0] < x("LAX")[0], "Asia and Australia are left of America");
  assert.ok(Math.abs(x("NRT")[0] - x("LAX")[0]) < 450, "short way: " + (x("NRT")[0] - x("LAX")[0]));
  for (const c of ["LAX", "NRT", "SYD"]) { const p = x(c); assert.ok(p[0] > 0 && p[0] < 900 && p[1] > 0 && p[1] < a.run("H"), c + " " + p); }
});

test("long flights fit: LHR to SYD, GRU to JNB, AKL to LHR, and a trip around the world shows every city", () => {
  const cases = [[["LHR", "SYD"]], [["GRU", "JNB"]], [["AKL", "LHR"]], [["JFK", "LHR"], ["LHR", "SIN"], ["SIN", "SYD"], ["SYD", "LAX"], ["LAX", "JFK"]]];
  for (const legs of cases) {
    const a = open(legs.map(([f, t], i) => fl(i % 2, f, t, "2027-06-0" + (i + 1))));
    const cities = [...new Set(legs.flat())];
    for (const c of cities) { const p = a.run(`px("${c}")`); assert.ok(p.every(Number.isFinite), c); assert.ok(p[0] >= 0 && p[0] <= 900 && p[1] >= 0 && p[1] <= a.run("H"), `${legs.join("|")} ${c} ${p}`); assert.match(a.el("mid"), new RegExp(`data-c="${c}"`)); }
  }
});

test("a trip with no flights and no home opens on a sensible view with no NaN", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean({p:[{n:"Sam"},{n:"Alex"}],l:[]});norm();enterTrip("");sync(true);`);
  assert.doesNotMatch(a.html(), /NaN|Infinity|undefined/);
  assert.deepEqual(a.run("[VIEW.x,VIEW.y,VIEW.w,VIEW.h].every(Number.isFinite)"), true);
  a.exec(`S=clean({p:[{n:"Sam",h:"NRT"},{n:"Alex"}],l:[]});norm();fitKey="";drawMap(true)`);
  assert.doesNotMatch(a.html(), /NaN|Infinity|undefined/);
});

// ---- the land ----------------------------------------------------------------------------------
test("js/land.js is world land in the old format, and the page never loads from .factory", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "land.js"), "utf8");
  assert.match(src, /^(\/\/[^\n]*\n)?const LAND=\[\[/);
  const a = load({ now: NOW });
  const r = a.run(`(()=>{let lo=[1e9,1e9],hi=[-1e9,-1e9],pts=0,odd=0,bad=0,wide=0;for(const g of LAND){if(g.length%2||g.length<6)odd++;let mn=1e9,mx=-1e9;for(let i=0;i<g.length;i+=2){const x=g[i],y=g[i+1];if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90)bad++;lo=[Math.min(lo[0],x),Math.min(lo[1],y)];hi=[Math.max(hi[0],x),Math.max(hi[1],y)];mn=Math.min(mn,x);mx=Math.max(mx,x);pts++}if(mx-mn>=359)wide++}return{rings:LAND.length,pts,odd,bad,wide,lo,hi}})()`);
  assert.equal(r.odd, 0); assert.equal(r.bad, 0);
  assert.equal(r.wide, 0, "no ring goes all the way round the world (no Antarctica band)");
  assert.ok(r.lo[0] <= -179 && r.hi[0] >= 179, "all longitudes: " + r.lo + " " + r.hi);
  assert.ok(r.lo[1] > -70, "no Antarctica, so no filled band at the bottom: " + r.lo[1]);
  assert.ok(r.rings > 500 && r.pts > 15000);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"), /\.factory/);
  assert.match(fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8"), /Map data: Natural Earth, public domain/);
});

const parse = (d) => d.split("Z").filter(Boolean).map((s) => s.split(/(?=[ML])/).map((t) => t.slice(1).trim().split(" ").map(Number)));

test("no land streaks across the map and no gaps at the date line", () => {
  const a = open(PACIFIC);
  const ppd = a.run("LIM.ppd"); // pixels per degree
  const maxJump = a.run(`(()=>{let m=0;for(const g of LAND){const n=g.length/2;for(let i=0;i<n;i++){let d=Math.abs(g[2*i]-g[2*((i+1)%n)]);if(d>180)d=360-d;m=Math.max(m,d)}}return m})()`);
  const rings = parse(a.run("LANDP"));
  assert.ok(rings.length > 300);
  let worst = 0;
  for (const r of rings) for (let i = 1; i < r.length; i++) worst = Math.max(worst, Math.abs(r[i][0] - r[i - 1][0]));
  assert.ok(worst <= maxJump * ppd + 0.2, `streak: ${worst} px but the biggest real edge is ${maxJump * ppd}`);
  // the seam: every raw point on the date line is drawn on one vertical line, so the two sides meet
  const seam = a.run(`(()=>{const w=wrapLon(180,LIM.lon0);return fx(w)})()`);
  const raw = a.run("LAND.reduce((s,g)=>{for(let i=0;i<g.length;i+=2)if(Math.abs(g[i])===180)s++;return s},0)");
  const wide = a.run(`landPath(LAND,LIM.lon0,fx,fy,{x0:-1e9,x1:1e9,y0:-1e9,y1:1e9}).d`);
  let onSeam = 0; for (const r of parse(wide)) for (const p of r) if (Math.abs(p[0] - seam) < 0.06 || Math.abs(p[0] - seam - 360 * ppd) < 0.06 || Math.abs(p[0] - seam + 360 * ppd) < 0.06) onSeam++;
  assert.ok(onSeam >= raw && raw > 0, `${onSeam} points on the seam, ${raw} on the date line in the data`);
});

test("the land is built once: panning, zooming, scrubbing and playing do not rebuild it", () => {
  const a = open(PACIFIC);
  a.exec("var LPC=0;var _lp=landPath;landPath=function(...x){LPC++;return _lp(...x)}");
  const before = a.run("[fitKey,LIM.lon0,LANDP.length]");
  a.exec(`const[a0,b0]=range();for(let i=0;i<40;i++){T=a0+(b0-a0)*i/40;sync(false)}
    for(let i=0;i<15;i++){setView(VIEW.x+9,VIEW.y-4,VIEW.w*.97,1);zoomAt(500,300,.9,true);zoomAt(500,300,1.2,true)}
    playing=true;for(let i=0;i<20;i++){T+=.3;sync(false)}playing=false;`);
  assert.equal(a.run("LPC"), 0, "landPath ran again");
  assert.deepEqual(a.run("[fitKey,LIM.lon0,LANDP.length]"), before, "the centre moved");
  // a change of places does change it (and rebuilds once)
  a.exec(`S.l.push(clean({p:[{n:"a"},{n:"b"}],l:[{w:0,f:"LHR",t:"CDG",d:"2027-06-10",dt:"10:00",at:"12:00"}]}).l[0]);norm();fitKey="";drawMap(true)`);
  assert.equal(a.run("LPC"), 1);
  assert.notEqual(a.run("LIM.lon0"), before[1]);
});

test("pan and zoom limits: every place is reachable, world view and city level are both possible", () => {
  for (const flights of [NA, PACIFIC, AROUND, [fl(0, "JFK", "LGA", "2027-06-01")]]) {
    const a = open(flights);
    const keys = [...new Set(flights.flatMap((f) => [f.f, f.t]))];
    for (const k of keys) { const p = a.run(`px("${k}")`); assert.ok(p[0] >= a.run("LIM.x0") && p[0] <= a.run("LIM.x1") && p[1] >= a.run("LIM.y0") && p[1] <= a.run("LIM.y1"), "reach " + k); }
    assert.ok(a.run("LIM.minW") <= 900 / 30 + 1e-9, "city level");
    assert.ok(a.run("LIM.maxW") >= 900 * 1.6 - 1e-9);
    assert.ok(a.run("LIM.maxW") >= 360 * a.run("LIM.ppd") * 0.99, "the whole world fits in the widest view");
    a.exec("setView(0,0,1e9)"); assert.equal(a.run("VIEW.w"), a.run("LIM.maxW"));
    a.exec("setView(0,0,1e-9)"); assert.equal(a.run("VIEW.w"), a.run("LIM.minW"));
    a.exec("setView(-1e12,-1e12,100)"); assert.ok(a.run("VIEW.x+VIEW.w/2") >= a.run("LIM.x0") - 1e-6 && a.run("VIEW.y+VIEW.h/2") >= a.run("LIM.y0") - 1e-6);
    a.exec("setView(1e12,1e12,100)"); assert.ok(a.run("VIEW.x+VIEW.w/2") <= a.run("LIM.x1") + 1e-6 && a.run("VIEW.y+VIEW.h/2") <= a.run("LIM.y1") + 1e-6);
    // the land is drawn at least as far as a person can look
    assert.ok(a.run("LANDP.length") > 1000);
  }
  const a = open(PACIFIC);
  assert.match(a.html(), /vector-effect="non-scaling-stroke"/, "the land outline stays one pixel wide at every zoom");
});

test("land build: time, points and what is skipped (measured)", () => {
  for (const [name, flights] of [["North America", NA], ["Pacific", PACIFIC], ["one city (widest world)", [fl(0, "JFK", "LGA", "2027-06-01")]]]) {
    const a = open(flights);
    const t0 = process.hrtime.bigint();
    const r = a.run(`(()=>{let o;for(let i=0;i<10;i++)o=landPath(LAND,LIM.lon0,fx,fy,LIM.land);return{pts:o.pts,rings:o.rings,skipped:o.skipped,chars:o.d.length}})()`);
    r.ms = Number(process.hrtime.bigint() - t0) / 1e7;
    console.log(`land ${name}: ${r.ms} ms, ${r.pts} points, ${r.rings} rings drawn, ${r.skipped} ring copies skipped, ${r.chars} chars`);
    assert.ok(r.ms < 120, "build too slow: " + r.ms);
    assert.ok(r.pts > 1000 && r.chars < 1.5e6);
    assert.ok(r.skipped > 0, "something outside the reach is skipped");
  }
});

// ---- labels ------------------------------------------------------------------------------------
function labels(html) {
  return html.split('<g data-c="').slice(1).map((g) => {
    const c = g.slice(0, g.indexOf('"'));
    const [, tx, ty, z] = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(g);
    const [, rx, ry, rw] = /<rect x="([-\d.e]+)" y="([-\d.e]+)" width="([-\d.e]+)" height="24" rx="12" fill="#fff"\/>/.exec(g);
    return { c, z: +z, x0: +tx / +z + +rx, x1: +tx / +z + +rx + +rw, y0: +ty / +z + +ry, y1: +ty / +z + +ry + 24, lead: /class="lead"/.test(g) };
  });
}
const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

test("labels of nearby airports (JFK, LGA, EWR) do not sit on each other, and each stays tied to its point", () => {
  const a = open([fl(0, "JFK", "LAX", "2027-06-01"), fl(1, "LGA", "SEA", "2027-06-02"), fl(0, "EWR", "JFK", "2027-06-04")]);
  a.exec("drawMid()");
  const L = labels(a.el("mid"));
  assert.ok(["JFK", "LGA", "EWR", "LAX", "SEA"].every((c) => L.some((l) => l.c === c)));
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!overlap(L[i], L[j]), `${L[i].c} and ${L[j].c} overlap`);
  assert.ok(L.filter((l) => l.lead).length >= 2, "moved labels keep a line to their point");
  assert.ok(L.filter((l) => !l.lead).length >= 3);
  // while playing the places do not change, so no label moves
  const pos = () => JSON.stringify(labels(a.el("mid")).map((l) => [l.c, l.y0, l.x0 - 0]).sort());
  const p0 = pos();
  a.exec(`const[a0,b0]=range();for(let i=0;i<25;i++){T=a0+(b0-a0)*i/25;sync(false);drawMid()}`);
  const strip = (s) => JSON.stringify(JSON.parse(s).map(([c, y]) => [c, y]));
  assert.equal(strip(pos()), strip(p0));
  assert.doesNotMatch(a.html(), /NaN/);
});

test("labels stay apart on a world trip too, and 500 flights between far places stay quick", () => {
  const a = open(AROUND);
  a.exec("drawMid()");
  const L = labels(a.el("mid"));
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!overlap(L[i], L[j]), `${L[i].c} and ${L[j].c}`);
  const pairs = [["LAX", "NRT"], ["SYD", "LHR"], ["GRU", "JNB"], ["AKL", "JFK"], ["SIN", "SEA"]];
  const many = Array.from({ length: 500 }, (_, i) => { const [f, t] = pairs[i % 5]; return fl(i % 2, i % 2 ? t : f, i % 2 ? f : t, "2027-06-01"); });
  const t0 = Date.now();
  const b = load({ now: NOW });
  b.exec(`S=clean({p:[{n:"Sam"},{n:"Alex"}],l:${JSON.stringify(many)}});norm();enterTrip("");sync(true);for(let i=0;i<10;i++){T+=.7;sync(false)}drawMid()`);
  assert.ok(Date.now() - t0 < 2500, "500 flights too slow: " + (Date.now() - t0));
  assert.ok(b.run("S.l.length") <= 500);
  assert.doesNotMatch(b.html(), /NaN|Infinity/);
  assert.ok(b.run("LANDP.length") < 1.5e6, "land path stays bounded");
});

// ---- a flight that goes off one edge and comes back on the other --------------------------------
const K = (a) => a.run('S.l.findIndex(l=>l.f==="LHR"&&l.t==="SIN")');
const mid = (a) => a.el("mid");

test("LHR to SIN in the round-the-world trip is drawn the short way, in two pieces", () => {
  const a = open(AROUND);
  const k = K(a), e = a.run(`ends(S.l[${k}])`), wd = a.run("LIM.wd");
  const [x0, y0, x1, y1, sh] = e;
  assert.ok(sh !== 0, "this flight is split");
  assert.ok(Math.abs(x1 - x0) < wd / 2, "short way: " + (x1 - x0) + " of world " + wd);
  assert.ok(x1 > x0, "LHR to SIN is east, so the first piece leaves to the right");
  const sin = a.run('px("SIN")'), lhr = a.run('px("LHR")');
  assert.equal(x0, lhr[0]);
  assert.ok(Math.abs(x1 + sh - sin[0]) < 1e-9 && Math.abs(x1 - (sin[0] - sh)) < 1e-9);
  // piece 2 is piece 1 moved one world, and it ends at SIN
  const num = (s) => s.match(/-?\d+(\.\d+)?(e-?\d+)?/g).map(Number);
  const d0 = num(a.run(`pathD(S.l[${k}])`)), d1 = num(a.run(`pathD(S.l[${k}],${sh})`));
  d0.forEach((v, i) => assert.ok(Math.abs(d1[i] - v - (i % 2 === 0 ? sh : 0)) < 1e-9));
  assert.ok(Math.abs(d1[4] - sin[0]) < 1e-6 && Math.abs(d1[5] - sin[1]) < 1e-6, "the second piece ends at SIN");
  // every other flight of the trip is a single piece
  assert.equal(a.run("S.l.filter(l=>ends(l)[4]).length"), 1);
  // the sides of the fitted view leave room for the route to leave and come back
  for (const c of ["JFK", "LHR", "SIN", "SYD", "LAX"]) { const p = a.run(`px("${c}")`); assert.ok(p[0] >= a.run("LIM.vx0") + 60 && p[0] <= a.run("LIM.vx1") - 60, c + " " + p[0]); }
});

test("the plane follows the short path: one marker, on the piece inside the main world, switching once", () => {
  const a = open(AROUND);
  const k = K(a);
  const wx0 = a.run("LIM.wx0"), wx1 = a.run("LIM.wx1");
  const xs = [];
  for (let i = 1; i <= 10; i++) {
    a.exec(`{const w=win(S.l[${k}]);T=w[0]+(w[1]-w[0])*${i}/11;sync(false)}`);
    const dyn = a.el("dyn");
    assert.equal((dyn.match(/M-13 0L-5-3\.5/g) || []).length, 1, "one plane at step " + i);
    const [, x, y] = /<g transform="translate\(([-\d.e]+) ([-\d.e]+)\) rotate/.exec(dyn);
    assert.ok(+x >= wx0 && +x < wx1, `inside the main world: ${x}`);
    xs.push(+x);
  }
  const jumps = xs.filter((x, i) => i && Math.abs(x - xs[i - 1]) > a.run("LIM.wd") / 2).length;
  assert.equal(jumps, 1, "it crosses the edge exactly once");
  assert.ok(xs[0] > a.run("px('LHR')[0]") && xs[9] < a.run("px('SIN')[0]"), "starts east of London, on the right, and arrives on the left");
  // on the way: x only goes right until the edge, then only right again from the left edge
  const b = xs.findIndex((x, i) => i && Math.abs(x - xs[i - 1]) > a.run("LIM.wd") / 2);
  for (let i = 1; i < 10; i++) if (i !== b) assert.ok(xs[i] > xs[i - 1], "moves east");
  assert.doesNotMatch(a.html(), /NaN/);
});

test("one badge inside the view and one selection target for both pieces", () => {
  const a = open(AROUND);
  const k = K(a);
  a.exec("drawMid()");
  const m = mid(a);
  const g = [...m.matchAll(new RegExp(`<g data-k="${k}" transform="translate\\(([-\\d.e]+) ([-\\d.e]+)\\) scale\\(([-\\d.e]+)\\)`, "g"))];
  assert.equal(g.length, 1, "one badge");
  const x = +g[0][1];
  assert.ok(x >= a.run("LIM.vx0") && x <= a.run("LIM.vx1"), "badge inside the fitted view: " + x);
  assert.equal((m.match(new RegExp(`<path d="[^"]*" data-k="${k}"`, "g")) || []).length, 2, "two pieces, both select flight " + k);
  assert.equal((m.match(/class="flow"/g) || []).length, a.run("S.l.length") + 1);
  // two arrowheads for the split flight, both the same way round
  const ar = [...m.matchAll(/rotate\(([-\d.e]+)\) scale/g)].map((q) => +q[1]);
  assert.equal(ar.length, a.run("S.l.length") + 1);
  // clicking a piece selects the flight
  a.exec(`select({t:"l",k:${k}})`);
  assert.deepEqual(a.run("SEL"), { t: "l", k });
  assert.match(mid(a), /stroke-width="7"|stroke-width="3\.5"/);
});

test("the centre avoids splitting flights when another centre shows the places as well", () => {
  const a = load({ now: NOW });
  const P = [-120, 0, 120].map((lon) => ({ lat: 10, lon }));
  const none = a.run(`mapBounds(${JSON.stringify(P)})`);
  assert.equal(none.lon0, 0, "no flights: the usual centre");
  const legs = [[P[0], P[2]]];
  const b = a.run(`mapBounds(${JSON.stringify(P)},${JSON.stringify(legs)})`);
  assert.notEqual(b.lon0, 0);
  const off = (lon) => a.run(`wrapLon(${lon},${b.lon0})`);
  assert.ok(Math.abs(off(-120) - off(120)) <= 180, "that flight is no longer split");
  assert.ok(b.maxX - b.minX <= none.maxX - none.minX + 20);
  // a clearly worse centre is never taken: places 0, 100, 200 (gaps 100,100,160)
  const Q = [0, 100, 200].map((lon) => ({ lat: 0, lon }));
  const c = a.run(`mapBounds(${JSON.stringify(Q)},${JSON.stringify([[Q[0], Q[2]]])})`);
  assert.ok(c.maxX - c.minX <= 200 + 1e-9);
  // only places and flights matter: the same answer twice
  assert.deepEqual(a.run(`mapBounds(${JSON.stringify(P)},${JSON.stringify(legs)})`), b);
});

test("trips with no split flight render exactly as before (North America and LAX to NRT)", () => {
  const crypto = require("node:crypto");
  const h = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16);
  const snap = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "map-snapshot.json"), "utf8"));
  for (const [name, flights] of [["na", NA], ["pacific", PACIFIC]]) {
    const a = open(flights);
    assert.equal(a.run("S.l.filter(l=>ends(l)[4]).length"), 0);
    a.exec("sync(true)");
    const [lo, hi] = a.run("range()");
    for (let i = 0; i <= 8; i++) {
      a.exec(`T=${lo + (hi - lo) * i / 8};sync(false);drawMid()`);
      assert.deepEqual([h(a.el("mid")), h(a.el("dyn"))], snap[name][i], `${name} step ${i}`);
    }
    assert.equal(h(a.run("LANDP")), snap[name + "Land"]);
  }
});

test("500 flights that all need splitting stay quick and bounded", () => {
  const many = Array.from({ length: 500 }, (_, i) => (i % 2 ? fl(i % 2, "SIN", "LHR", "2027-06-01") : fl(0, "LHR", "SIN", "2027-06-01")));
  const t0 = Date.now();
  const b = load({ now: NOW });
  b.exec(`S=clean({p:[{n:"Sam"},{n:"Alex"}],l:${JSON.stringify(many.concat([fl(0, "LAX", "JFK", "2027-06-01"), fl(0, "SYD", "LAX", "2027-06-01"), fl(0, "JFK", "SYD", "2027-06-01")]))}});norm();enterTrip("");sync(true);for(let i=0;i<10;i++){T+=.7;sync(false)}drawMid()`);
  assert.ok(Date.now() - t0 < 3000, "too slow: " + (Date.now() - t0));
  assert.doesNotMatch(b.html(), /NaN|Infinity/);
});
// ---- real layouts: the free map area at the sizes people really use --------------------------------
// numbers measured in a real browser: the map fills the window, the bottom panel (dock) is 185 to 187 high, the side panel is open on a wide screen
const SIZES = { "1042x841": [1042, 841, 187, false], "1280x800": [1280, 800, 187, false], "375x812": [375, 812, 185, true] };
const SYDLHRLAX = [fl(0, "SYD", "LHR", "2027-06-01"), fl(0, "LHR", "LAX", "2027-06-03")];
const SPREAD = [fl(0, "ANC", "JFK", "2027-06-01"), fl(0, "JFK", "LHR", "2027-06-02"), fl(0, "LHR", "DXB", "2027-06-03"), fl(0, "DXB", "SIN", "2027-06-04"), fl(0, "SIN", "SYD", "2027-06-05")];
function sized(flights, size) {
  const [w, h, dock, mob] = SIZES[size];
  const a = open(flights);
  a.ctx.matchMedia = () => ({ matches: mob });
  a.exec(`$("map").getBoundingClientRect=()=>({width:${w},height:${h},left:0,top:0,right:${w},bottom:${h}});$("dock").offsetHeight=${dock};sizeMap(false);sync(true);drawMid()`);
  const sc = 900 / w, ul = (mob ? 0 : 404) * sc, ub = (dock + 32) * sc, ut = (mob ? 64 : 76) * sc;
  return { a, free: 900 - ul, ul, ub, ut, H: a.run("H") };
}

test("the fitted view shows about one world across the free area, with every city inside it, at real sizes", () => {
  for (const size of Object.keys(SIZES)) {
    for (const [name, flights, split] of [["world", AROUND, true], ["SYD-LHR-LAX", SYDLHRLAX, true], ["spread over 280 degrees", SPREAD, false], ["North America", NA, false], ["Pacific", PACIFIC, false]]) {
      const { a, free, ul, ub, ut, H } = sized(flights, size);
      const wd = a.run("LIM.wd"), tag = `${name} at ${size}`;
      assert.equal(a.run("S.l.some(l=>ends(l)[4]!==0)"), split, tag);
      assert.ok(wd >= free / 1.15 - 1e-6, `${tag}: the world is only ${wd} wide in a free width of ${free}`);
      if (split) assert.ok(wd <= free + 1e-6, `${tag}: more than one world is not wanted: ${wd} of ${free}`);
      for (const c of new Set(flights.flatMap((f) => [f.f, f.t]))) {
        const [x, y] = a.run(`px("${c}")`);
        assert.ok(x >= ul && x <= 900 && y >= ut && y <= H - ub, `${tag}: ${c} at ${x},${y} is outside the free area x ${ul}..900, y ${ut}..${H - ub}`);
      }
      assert.doesNotMatch(a.html(), /NaN/);
    }
  }
});

test("the split trip at real sizes: the route can be seen leaving one edge and returning on the other, and label lines stay short", () => {
  for (const size of Object.keys(SIZES)) {
    const { a, free, ul, ub, ut, H } = sized(AROUND, size);
    const k = K(a), [x0, , x1, , sh] = a.run(`ends(S.l[${k}])`);
    assert.ok(sh !== 0);
    const vx0 = a.run("LIM.vx0"), vx1 = a.run("LIM.vx1");
    assert.ok(x1 > vx1 - 40 || x1 > x0, "leaves to the right");
    // pieces: the first goes past the right edge of the free area, the second starts left of the first city
    assert.ok(x1 > 900 - 1 || x1 > a.run("px('SIN')[0]"), "the first piece ends beyond SIN's place");
    const L = labels(mid(a));
    for (const l of L) assert.ok(l.y1 * 1 <= a.run("LIM.vy1") + 1 && l.y0 >= a.run("LIM.vy0") - 1, `${size}: label ${l.c} is outside the free height (${l.y0}..${l.y1})`);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!overlap(L[i], L[j]), `${size}: ${L[i].c}/${L[j].c}`);
    const lines = [...mid(a).matchAll(/class="lead" d="M0 0L([-\d.e]+) ([-\d.e]+)"/g)].map((m) => Math.hypot(+m[1], +m[2]));
    for (const d of lines) assert.ok(d <= 110, `${size}: a label line is ${d} long`);
    void free; void ul; void ub; void ut; void H; void x0;
  }
});

test("a deep pile of labels goes above or beside the pin instead, with short lines", () => {
  const a = open([fl(0, "JFK", "LAX", "2027-06-01"), fl(1, "LGA", "LGB", "2027-06-02"), fl(0, "EWR", "SNA", "2027-06-04"), fl(1, "PHL", "BUR", "2027-06-05"), fl(0, "JFK", "ONT", "2027-06-06"), fl(1, "LGA", "SAN", "2027-06-07")]);
  a.exec("drawMid()");
  const L = labels(mid(a));
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) assert.ok(!overlap(L[i], L[j]), `${L[i].c}/${L[j].c}`);
  const lines = [...mid(a).matchAll(/class="lead" d="M0 0L([-\d.e]+) ([-\d.e]+)"/g)].map((m) => Math.hypot(+m[1], +m[2]));
  assert.ok(lines.length >= 3);
  for (const d of lines) assert.ok(d <= 110, "line too long: " + d);
  assert.equal(L.length, 10);
});