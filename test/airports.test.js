// T3: the airport list, place keys, search, and old trips. All trips here are made up.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("./harness");

const FIX = path.join(__dirname, "fixtures");
const OLD = JSON.parse(fs.readFileSync(path.join(FIX, "old-trip.json"), "utf8"));
const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);
const lit = (o) => "JSON.parse(" + JSON.stringify(JSON.stringify(o)) + ")";
const app = load({ now: NOW });
const ROWS = app.run("AIRPORTS");
const LEG = app.run("LEGACY");
const OLDC = app.run("C");
const byCode = new Map(ROWS.map((r) => [r[0], r]));

// Great-circle distance, written here on its own so the test does not trust the app.
const km = (a, b) => {
  const R = Math.PI / 180, dl = (b[4] - a[4]) * R, p1 = a[3] * R, p2 = b[3] * R;
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
// The offset a zone has on 15 January 2027, worked out in the test with Intl.
const janOffsetH = (tz) => {
  const t = Date.UTC(2027, 0, 15, 12, 0, 0);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(t).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - t) / 36e5;
};

test("every airport row is well formed: unique sorted codes, real positions, a zone Intl accepts, a sane offset", () => {
  assert.ok(ROWS.length >= 250 && ROWS.length <= 320, "about 250 to 300 airports, got " + ROWS.length);
  const seen = new Set();
  let prev = "";
  for (const r of ROWS) {
    const [code, city, country, lat, lon, tz, area, name, words] = r;
    assert.match(code, /^[A-Z]{3}$/, code);
    assert.ok(!seen.has(code), "duplicate " + code); seen.add(code);
    assert.ok(code > prev, "not sorted by code at " + code); prev = code;
    assert.ok(r.length >= 6 && r.length <= 9, code + " has " + r.length + " fields");
    for (const s of [city, country, tz]) assert.ok(typeof s === "string" && s.length > 0 && /^[\x20-\x7e]+$/.test(s), code + " text");
    if (area) assert.match(area, /^[A-Z]{2,3}$/, code + " area");
    for (const s of [name, words]) assert.ok(s === undefined || (typeof s === "string" && /^[\x20-\x7e]*$/.test(s)), code + " name or words");
    assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90, code + " lat");
    assert.ok(Number.isFinite(lon) && lon >= -180 && lon <= 180, code + " lon");
    assert.doesNotThrow(() => new Intl.DateTimeFormat("en", { timeZone: tz }), code + " " + tz);
    const off = janOffsetH(tz);
    assert.ok(Math.abs(off * 15 - lon) <= 45, `${code}: January offset ${off}h does not fit longitude ${lon}`);
  }
  // spellings that only the newest browsers know are not used (older ones reject them)
  const NEWNAMES = ["Europe/Kyiv", "America/Ciudad_Juarez", "America/Nuuk", "Pacific/Kanton", "Asia/Yangon"];
  for (const r of ROWS) assert.ok(!NEWNAMES.includes(r[5]), r[0] + " uses a very new zone name");
});

test("no two airports sit at nearly the same point", () => {
  for (let i = 0; i < ROWS.length; i++) for (let j = i + 1; j < ROWS.length; j++) {
    assert.ok(km(ROWS[i], ROWS[j]) > 8, `${ROWS[i][0]} and ${ROWS[j][0]} are only ${km(ROWS[i], ROWS[j]).toFixed(1)} km apart`);
  }
});

test("known distances between 16 airport pairs are within 3 percent", () => {
  const PAIRS = [["JFK", "LAX", 3974], ["LHR", "JFK", 5540], ["LHR", "CDG", 344], ["SYD", "AKL", 2155], ["DXB", "LHR", 5494], ["SIN", "SYD", 6301],
    ["LAX", "HNL", 4113], ["ORD", "ATL", 975], ["AMS", "FRA", 365], ["JNB", "CPT", 1263], ["LAX", "SFO", 543], ["MIA", "JFK", 1757],
    ["PEK", "HKG", 1970], ["FRA", "JFK", 6200], ["HKG", "SIN", 2587], ["ORD", "LAX", 2808]];
  for (const [a, b, want] of PAIRS) {
    const got = km(byCode.get(a), byCode.get(b));
    assert.ok(Math.abs(got - want) / want <= 0.03, `${a}-${b}: ${got.toFixed(0)} km, expected about ${want}`);
  }
});

test("the airports the brief names are all there, with overseas and island coverage", () => {
  const NEED = "PHX LGA JFK EWR DCA IAD BWI SFO OAK SJC MDW ORD HOU IAH DAL DFW FLL MIA HNL OGG KOA LIH ANC SJU ATL LAX SEA DEN BOS YYZ YUL YVR YYC MEX CUN PTY HAV NAS BOG LIM GRU EZE SCL LHR CDG AMS FRA MAD FCO IST DXB DOH TLV CAI JNB NBO LOS CMN DEL BOM SIN BKK HKG PEK PVG NRT HND ICN SYD MEL AKL".split(" ");
  for (const c of NEED) assert.ok(byCode.has(c), c + " is missing");
  const countries = new Set(ROWS.map((r) => r[2]));
  for (const c of ["United States", "Canada", "Mexico", "Brazil", "Argentina", "United Kingdom", "Germany", "Japan", "India", "China", "Australia", "New Zealand", "South Africa", "Egypt", "Kenya", "United Arab Emirates", "Puerto Rico"]) assert.ok(countries.has(c), c);
});

test("the 17 old city names resolve to the same codes as before, and PHX, LGA and JFK are distinct places", () => {
  assert.deepStrictEqual(Object.keys(LEG).sort(), Object.keys(OLDC).sort());
  for (const n of Object.keys(OLDC)) {
    assert.strictEqual(LEG[n], OLDC[n][3], n);
    const p = app.run(`place(${JSON.stringify(n)})`);
    assert.strictEqual(p.code, OLDC[n][3], n);
    assert.strictEqual(p.key, n);
    assert.ok(Math.abs(p.lat - OLDC[n][0]) < 0.5 && Math.abs(p.lon - OLDC[n][1]) < 0.5, n + " stays near its old position");
  }
  const [phx, lga, jfk] = ["PHX", "LGA", "JFK"].map((c) => app.run(`place("${c}")`));
  assert.deepStrictEqual([phx.code, lga.code, jfk.code], ["PHX", "LGA", "JFK"]);
  assert.strictEqual(phx.tz, "America/Phoenix");
  assert.notStrictEqual(lga.lat + "," + lga.lon, jfk.lat + "," + jfk.lon);
  assert.strictEqual(lga.city, "New York");
  assert.strictEqual(app.run('place("EWR").city'), "New York");
  assert.strictEqual(app.run('place("lga")'), null);
  assert.strictEqual(app.run('place("ZZZ")'), null);
  for (const k of ["__proto__", "constructor", "toString", "hasOwnProperty", "", " LGA", "LGA ", 5, null, ["LGA"], {}])
    assert.strictEqual(app.run(`place(${JSON.stringify(k)})`), null, JSON.stringify(k));
});

test("one city is one city: LGA, JFK, EWR and legacy New York match; the same name in another state or country does not", () => {
  const same = (a, b) => app.run(`sameCity(${JSON.stringify(a)},${JSON.stringify(b)})`);
  assert.ok(same("LGA", "JFK") && same("JFK", "EWR") && same("New York", "JFK") && same("New York", "LGA"));
  assert.ok(same("Washington DC", "IAD") && same("Washington DC", "DCA") && same("Houston", "HOU") && same("Dallas", "DAL") && same("Chicago", "MDW"));
  assert.ok(same("Seattle", "Seattle"));
  assert.ok(!same("PDX", "PWM"), "Portland, Oregon is not Portland, Maine");
  assert.ok(!same("BHX", "BHM"), "Birmingham, England is not Birmingham, Alabama");
  assert.ok(!same("SJC", "SJO"), "San Jose, California is not San Jose, Costa Rica");
  assert.ok(!same("MHT", "MAN"), "Manchester, New Hampshire is not Manchester, England");
  assert.ok(!same("LGA", "BOS") && !same("", "") && !same("LGA", "") && !same("LGA", "ZZZ") && !same("ZZZ", "ZZZ"));
  assert.ok(!same("JFK", "SFO"));
});

test("a legacy name and its airport draw one pin, and two airports of one city draw two", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean({p:[{n:"Sam"},{n:"Alex"}],l:[{w:0,f:"New York",t:"Seattle",d:"2027-03-01"},{w:1,f:"JFK",t:"Seattle",d:"2027-03-02"},{w:1,f:"LGA",t:"BOS",d:"2027-03-05"}]});norm();`);
  assert.deepStrictEqual(a.run("pinKeys()"), ["JFK", "SEA", "LGA", "BOS"]);
});

test("search: exact code first, then code prefix, city prefix, then any part of city or country; trimmed and case-blind", () => {
  const s = (q, n) => app.run(`searchAirports(${JSON.stringify(q)}${n !== undefined ? "," + n : ""}).map(p=>p.code)`);
  assert.strictEqual(s("lga")[0], "LGA");
  assert.strictEqual(s("  LGA  ")[0], "LGA");
  assert.strictEqual(s("phoenix")[0], "PHX");
  assert.strictEqual(s("PhOeNiX")[0], "PHX");
  const tok = s("tok");
  assert.ok(tok.includes("HND") && tok.includes("NRT"), "tok finds Tokyo: " + tok);
  assert.deepStrictEqual(s(""), []);
  assert.deepStrictEqual(s("   "), []);
  assert.strictEqual(s("los")[0], "LOS", "a whole code beats a city that starts with the same letters");
  assert.ok(s("los").indexOf("LAX") > 0 && s("los").indexOf("LAX") < 8, "Los Angeles is found by 'los'");
  assert.ok(s("sea").indexOf("SEA") === 0);
  assert.ok(s("new").slice(0, 3).every((c) => ["JFK", "LGA", "EWR"].includes(c)) || s("new").includes("JFK"), "new finds New York");
  assert.ok(s("japan").includes("NRT"), "country search");
  assert.ok(s("united states").length === 8 && s("united states", 3).length === 3, "limit");
  assert.strictEqual(s("york").includes("JFK"), true, "a part of the city name");
  assert.deepStrictEqual(s("zzzzzz"), []);
  assert.deepStrictEqual(s("sao paulo").sort().slice(0, 2), ["CGH", "GRU"]);
  assert.ok(s("sao")[0] === "CGH" || s("sao")[0] === "GRU");
  assert.ok(s("x".repeat(100000)).length === 0);
  for (const bad of [null, undefined, 5, {}, ["lga"]]) assert.deepStrictEqual(app.run(`searchAirports(${JSON.stringify(bad)})`), [], String(bad));
  assert.deepStrictEqual(s("a", 0), [], "limit 0");
  assert.ok(s("a", 1000).length <= 50, "limit is capped");
});

test("search finds what people type: airport names, metro words, country words, punctuation and spacing", () => {
  const s = (q) => app.run(`searchAirports(${JSON.stringify(q)}).map(p=>p.code)`);
  const first = (q, code) => assert.strictEqual(s(q)[0], code, `${q} -> ${s(q)}`);
  const has = (q, code) => assert.ok(s(q).includes(code), `${q} -> ${s(q)}`);
  first("newark", "EWR"); first("heathrow", "LHR"); first("laguardia", "LGA"); first("la guardia", "LGA"); first("kennedy", "JFK");
  first("dulles", "IAD"); first("reagan", "DCA"); first("gatwick", "LGW"); first("stansted", "STN"); first("o'hare", "ORD"); first("ohare", "ORD");
  first("midway", "MDW"); first("hobby", "HOU"); first("intercontinental", "IAH"); first("love field", "DAL"); first("narita", "NRT"); first("haneda", "HND");
  first("charles de gaulle", "CDG"); first("orly", "ORY"); first("schiphol", "AMS"); first("fiumicino", "FCO"); first("malpensa", "MXP"); first("linate", "LIN");
  first("incheon", "ICN"); first("gimpo", "GMP"); first("pudong", "PVG"); first("hongqiao", "SHA"); first("changi", "SIN"); first("pearson", "YYZ");
  first("trudeau", "YUL"); first("logan", "BOS"); first("sky harbor", "PHX"); first("st louis", "STL"); first("st. louis", "STL"); first("  ST   LOUIS ", "STL");
  first("new jersey", "EWR"); first("hartsfield", "ATL"); first("city airport".split(" ")[0] === "city" ? "lcy" : "", "LCY");
  assert.ok(s("nyc").slice(0, 3).sort().join() === "EWR,JFK,LGA" && s("nyc")[0] === "JFK", "nyc: " + s("nyc"));
  assert.ok(s("bay area").slice(0, 3).sort().join() === "OAK,SFO,SJC", "bay area: " + s("bay area"));
  has("cincinnati kentucky", "CVG"); first("cincinnati kentucky", "CVG");
  // washington is DCA and IAD first; BWI is only a low match
  assert.ok(s("washington").slice(0, 2).sort().join() === "DCA,IAD" && s("washington").includes("BWI") && s("washington").indexOf("BWI") >= 2, "washington: " + s("washington"));
  // country words, and two letter queries never match inside a word
  for (const q of ["usa", "US", "america", "united states"]) assert.ok(s(q).length === 8 && app.run(`searchAirports(${JSON.stringify(q)},50).every(p=>p.country==="United States"||p.country==="Puerto Rico"||p.country==="Guam")`) || app.run(`searchAirports(${JSON.stringify(q)},50).every(p=>p.country==="United States")`), q + ": " + s(q));
  assert.ok(app.run('searchAirports("usa",50).every(p=>p.country==="United States")'), "usa lists only the United States");
  for (const q of ["uk", "england", "scotland", "britain"]) assert.ok(app.run(`searchAirports(${JSON.stringify(q)},50).length>=8&&searchAirports(${JSON.stringify(q)},50).every(p=>p.country==="United Kingdom")`), q);
  assert.ok(app.run('searchAirports("uae",50).every(p=>p.country==="United Arab Emirates")') && s("uae").includes("DXB"));
  assert.ok(!s("uk").some((c) => ["FUK", "HKT", "MKE"].includes(c)));
  assert.deepStrictEqual(app.run('searchAirports("ow",50).map(p=>p.code)'), [], "two letters never match the middle of a word");
  // the main airport of a city comes first, and an exact code still beats everything
  const order = (q, codes) => { const r = s(q).filter((c) => codes.includes(c)); assert.deepStrictEqual(r, codes, q + ": " + s(q)); };
  order("new york", ["JFK", "EWR", "LGA"].sort((a, b) => (a === "JFK" ? -1 : b === "JFK" ? 1 : a < b ? -1 : 1)));
  order("london", ["LHR", "LCY", "LGW", "LTN", "STN"].filter((c) => app.run(`!!place("${c}")`)));
  order("chicago", ["ORD", "MDW"]); order("tokyo", ["HND", "NRT"]); order("paris", ["CDG", "ORY"]);
  assert.strictEqual(s("lcy")[0], "LCY"); assert.strictEqual(s("mdw")[0], "MDW"); assert.strictEqual(s("ory")[0], "ORY");
});

test("results name the airport when a city has more than one, and everything is escaped", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean(sample());norm();openSheet(-1);$("sheet").oninput({target:{dataset:{ap:"f"},value:"newark"}})`);
  assert.match(a.el("lb-f"), /<b>EWR<\/b> New York, Newark/);
  a.exec(`$("sheet").oninput({target:{dataset:{ap:"f"},value:"seattle"}})`);
  assert.doesNotMatch(a.el("lb-f"), /Sea-Tac/, "a city with one airport shows no airport name");
  a.exec(`AIRPORTS.push(["QQX","City","<b>Land</b>",1,1,"UTC","","<img src=x onerror=1>","<i>w</i>"]);AIRPORTS.push(["QQY","City","<b>Land</b>",2,2,"UTC","","Other",""]);$("sheet").oninput({target:{dataset:{ap:"f"},value:"img"}})`);
  assert.doesNotMatch(a.el("lb-f"), /<img|<i>/i);
  assert.match(a.el("lb-f"), /City, &lt;img/);
});
test("clean() keeps flights whose from and to are an old city name or an exact airport code, and drops the rest", () => {
  const a = load({ now: NOW });
  const flights = (f, t) => a.run(`clean({l:[{w:0,f:${JSON.stringify(f)},t:${JSON.stringify(t)},d:"2027-02-05"}]}).l.map(l=>[l.f,l.t])`);
  assert.deepStrictEqual(flights("LGA", "PHX"), [["LGA", "PHX"]]);
  assert.deepStrictEqual(flights("Seattle", "LGA"), [["Seattle", "LGA"]]);
  assert.deepStrictEqual(flights("New York", "JFK"), [["New York", "JFK"]]);
  for (const bad of ["LGA<script>", "ZZZ", "lga", "__proto__", "constructor", " LGA", "LGA ", "PH", "PHXX", "", 5, null, ["LGA"], { a: 1 }, "x".repeat(100000)]) {
    assert.deepStrictEqual(flights(bad, "PHX"), [], "from " + JSON.stringify(bad).slice(0, 30));
    assert.deepStrictEqual(flights("PHX", bad), [], "to " + JSON.stringify(bad).slice(0, 30));
  }
});

test("home city: an old city name or an airport code is kept, anything else is empty", () => {
  const a = load({ now: NOW });
  const h = (v) => a.run(`clean({p:[{n:"Sam",h:${JSON.stringify(v)}},{n:"Alex"}]}).p[0].h`);
  assert.strictEqual(h("Denver"), "Denver");
  assert.strictEqual(h("PHX"), "PHX");
  for (const bad of ["phx", "ZZZ", "<img onerror=1>", "__proto__", 5, null, " PHX", "PHX<b>"]) assert.strictEqual(h(bad), "", JSON.stringify(bad));
});

test("old trips: every flight keeps its places, dates and times exactly", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean(${lit(OLD)});norm()`);
  const got = a.run("S.l");
  OLD.l.forEach((o, i) => {
    assert.strictEqual(got[i].f, o.f);
    assert.strictEqual(got[i].t, o.t);
    assert.strictEqual(got[i].d, o.d);
    assert.strictEqual(got[i].dt, o.dt || "");
    assert.strictEqual(got[i].at, o.at || "");
    assert.strictEqual(got[i].a, o.a || o.d);
  });
  // opening a trip never writes storage
  assert.deepStrictEqual(a.writes, []);
});

test("the flight sheet puts From and To in searchable pickers with labels and listbox roles", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean(sample());norm();openSheet(-1);`);
  const html = a.el("sheet");
  for (const f of ["f", "t"]) {
    assert.match(html, new RegExp(`<input[^>]*id="ap-${f}"[^>]*role="combobox"`), f);
    assert.match(html, new RegExp(`role="combobox"[^>]*aria-controls="lb-${f}"`), f);
    assert.match(html, new RegExp(`<ul[^>]*id="lb-${f}"[^>]*role="listbox"`), f);
    assert.match(html, new RegExp(`<label[^>]*for="ap-${f}"`), f);
  }
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /<select[^>]*data-f="[ft]"/);
  assert.doesNotMatch(html, /data-f="f"|data-f="t"/, "a data-f on the picker would store the typed text as a place");
});

test("picker: typing lists airports escaped, picking sets the key, leaving with unmatched text keeps the old airport and says so", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean(sample());norm();openSheet(-1);ED.l.f="PHX";ED.l.t="";renderSheet();`);
  const type = (f, v) => a.exec(`$("ap-${f}").value=${JSON.stringify(v)};$("sheet").oninput({target:{dataset:{ap:"${f}"},value:${JSON.stringify(v)}}})`);
  type("t", "lga");
  assert.match(a.el("lb-t"), /role="option"/);
  assert.match(a.el("lb-t"), />LGA</);
  assert.match(a.el("lb-t"), /New York/);
  a.exec(`$("sheet").onkeydown({key:"ArrowDown",target:{dataset:{ap:"t"}},preventDefault(){},stopPropagation(){}})`);
  a.exec(`$("sheet").onkeydown({key:"Enter",target:{dataset:{ap:"t"}},preventDefault(){},stopPropagation(){}})`);
  assert.strictEqual(a.run("ED.l.t"), "LGA");
  assert.match(a.run('$("ap-t").value'), /LGA/);
  // unmatched text: the old airport stays and a short message says so
  a.exec(`$("toast").textContent=""`);
  type("t", "qqqq");
  a.exec(`cbBlur("t")`);
  assert.strictEqual(a.run("ED.l.t"), "LGA");
  assert.match(a.run('$("ap-t").value'), /LGA/);
  assert.match(a.run('$("toast").textContent'), /Kept LGA/);
  // nothing chosen keeps Save disabled
  a.exec(`ED.l.f="";ED.l.t="";ED.l.d="2027-03-01";ED.l.dt="09:00";ED.l.at="10:00";`);
  assert.strictEqual(a.run("!!ok()"), false);
  // hostile text never reaches the page as markup
  type("f", "<img src=x onerror=alert(1)>");
  assert.doesNotMatch(a.el("lb-f"), /<img/i);
});

test("picker: the list text is escaped even when a row holds markup", () => {
  const a = load({ now: NOW });
  a.exec(`AIRPORTS.push(["QQX","<img src=x onerror=alert(1)>","<b>Land</b>",1,1,"UTC"]);S=clean(sample());norm();openSheet(-1);$("sheet").oninput({target:{dataset:{ap:"f"},value:"img"}})`);
  const html = a.el("lb-f");
  assert.match(html, /role="option"/);
  assert.doesNotMatch(html, /<img|<b>Land/i);
  assert.match(html, /&lt;img/);
});

test("picker keys: arrows wrap, Escape closes only the list, Tab takes the lit result, a typed code is taken on leaving, an emptied home is cleared", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean(sample());norm();openSheet(-1);ED.l.f="PHX";ED.l.t="";renderSheet();`);
  const key = (f, k) => a.run(`(()=>{const e={key:${JSON.stringify(k)},target:{dataset:{ap:"${f}"}},stopped:false,prevented:false,preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true}};$("sheet").onkeydown(e);return{stopped:e.stopped,prevented:e.prevented,a:CB["${f}"]&&CB["${f}"].a,n:CB["${f}"]&&CB["${f}"].r.length}})()`);
  const type = (f, v) => a.exec(`$("ap-${f}").value=${JSON.stringify(v)};$("sheet").oninput({target:{dataset:{ap:"${f}"},value:${JSON.stringify(v)}}})`);
  type("t", "new");
  const n = key("t", "ArrowDown").n;
  assert.ok(n >= 3);
  assert.strictEqual(key("t", "ArrowUp").a, n - 1, "up from the first wraps to the last");
  assert.strictEqual(key("t", "ArrowDown").a, 0, "down from the last wraps to the first");
  assert.match(a.el("lb-t"), /aria-selected="true"/);
  // Escape with the list open closes it and does not reach the page (which would close the sheet)
  const esc = key("t", "Escape");
  assert.ok(esc.stopped && esc.prevented);
  assert.strictEqual(a.el("lb-t"), "");
  // Escape with the list closed is left alone so the sheet can close
  assert.strictEqual(key("t", "Escape").stopped, false);
  // Tab takes the lit result and does not stop the focus moving on
  type("t", "phoe");
  key("t", "ArrowDown");
  const tab = key("t", "Tab");
  assert.strictEqual(tab.prevented, false);
  assert.strictEqual(a.run("ED.l.t"), "PHX");
  // leaving the box with a typed code takes it; leaving with nothing useful keeps the old one
  type("t", "lga");
  a.exec('cbBlur("t")');
  assert.strictEqual(a.run("ED.l.t"), "LGA");
  type("t", "zz");
  a.exec('cbBlur("t")');
  assert.strictEqual(a.run("ED.l.t"), "LGA");
  // Enter with no lit result takes the first match
  type("f", "sea");
  key("f", "Enter");
  assert.strictEqual(a.run("ED.l.f"), "SEA");
  // home: picking stores the code, and leaving the box empty clears it
  a.exec('S.p[0].h="";drawSide();cbPick("h0","LGA")');
  assert.strictEqual(a.run("S.p[0].h"), "LGA");
  a.exec('$("ap-h0").value="";cbBlur("h0")');
  assert.strictEqual(a.run("S.p[0].h"), "");
});

test("airports beyond North America get correct positions on the current map and draw with no errors", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean({p:[{n:"Sam"},{n:"Alex"}],l:[{w:0,f:"SYD",t:"LHR",d:"2027-06-01",dt:"10:00",at:"06:00",a:"2027-06-02"},{w:1,f:"LAX",t:"NRT",d:"2027-06-03",dt:"11:00",at:"15:00",a:"2027-06-04"},{w:1,f:"NRT",t:"SIN",d:"2027-06-06",dt:"09:00",at:"15:00"}]});norm();enterTrip("");`);
  assert.doesNotThrow(() => a.exec("sync(true);for(let k=0;k<20;k++){T=range()[0]+k;sync(false)}drawMid();drawStrip();drawSide()"));
  const x = (c) => a.run(`px(${JSON.stringify(c)})`);
  for (const c of ["SYD", "LHR", "LAX", "NRT", "SIN", "New York"]) assert.ok(x(c).every(Number.isFinite), c);
  // east is to the right and north is up. This trip crosses the date line, so the map is centered on the middle of its arc (T4): London, Tokyo, then Los Angeles on the far right
  assert.ok(x("LHR")[0] < x("NRT")[0] && x("NRT")[0] < x("LAX")[0]);
  assert.ok(x("LHR")[1] < x("SIN")[1] && x("SIN")[1] < x("SYD")[1]);
  assert.match(a.el("mid"), /data-c="NRT"/);
  assert.match(a.el("mid"), /data-c="SYD"/);
  assert.doesNotMatch(a.html(), /NaN|undefined|Infinity/);
});

test("swap still works with codes and legacy names", () => {
  const a = load({ now: NOW });
  a.exec(`S=clean(sample());norm();openSheet(-1);ED.l.f="PHX";ED.l.t="New York";$("sheet").onclick({target:{closest:()=>({dataset:{a:"swap"}}),dataset:{}}})`);
  assert.deepStrictEqual(a.run("[ED.l.f,ED.l.t]"), ["New York", "PHX"]);
});

test("every use of a place in the page goes through place(): no C[...] lookups are left in the page or core", () => {
  const { SCRIPTS } = require("./harness");
  for (const s of SCRIPTS.filter((x) => !x.src || /core\.js/.test(x.src))) assert.doesNotMatch(s.code, /\bC\[/);
});

test("pasting: a code in the list is used exactly, an unknown flight is counted, and ordinary capital words are not airports", () => {
  const a = load({ now: NOW });
  const go = (t) => a.run(`(()=>{const r=parseTxt(${JSON.stringify(t)},0);return{r:r.map(l=>[l.f,l.t,l.dt,l.at]),skipped:parseTxt.skipped}})()`);
  assert.deepStrictEqual(go("DL 1234 2027-02-05 LGA 10:00 AM PHX 4:00 PM").r, [["LGA", "PHX", "10:00", "16:00"]]);
  assert.deepStrictEqual(go("DL 1234 2027-02-05 JFK 10:00 AM SEA 4:00 PM").r, [["JFK", "SEA", "10:00", "16:00"]]);
  // a flight with a code that is not in the list is not lost silently
  const u = go("DL 1234 2027-02-05 XYZ 10:00 AM ORD 4:00 PM");
  assert.deepStrictEqual(u.r, []);
  assert.strictEqual(u.skipped, 1);
  const two = go("DL 1234 2027-02-05 LGA 10:00 AM PHX 4:00 PM\nDL 1235 2027-02-06 XYZ 10:00 AM ORD 4:00 PM\nDL 1236 2027-02-07 QQQ 10:00 AM ORD 4:00 PM");
  assert.strictEqual(two.r.length, 1);
  assert.strictEqual(two.skipped, 2);
  // the count is for this paste only
  assert.strictEqual(go("nothing here").skipped, 0);
  // ordinary words in capitals that are also airport codes only count with a time or brackets next to them
  const risky = ["FOR", "CAN", "DAY", "MAN", "SIN", "MAD", "PER", "PIT", "SAT", "SEA", "AUS", "MEX", "IND", "LAS", "NAP", "LIT", "MAR"];
  for (const w of risky) {
    const bare = go(`DL 1234 2027-02-05 ${w} IS THE GATE. ORD 10:00 AM TO 4:00 PM`);
    assert.ok(!bare.r.some((x) => x[0] === w || x[1] === w), w + " in a sentence is not an airport");
  }
  assert.deepStrictEqual(go("DL 1234 2027-02-05 SEA 10:00 AM ORD 4:00 PM").r, [["SEA", "ORD", "10:00", "16:00"]]);
  assert.deepStrictEqual(go("DL 1234 2027-02-05 Depart Madrid (MAD) 10:00 AM arrive Dallas (DFW) 4:00 PM").r, [["MAD", "DFW", "10:00", "16:00"]]);
  // a risky word never turns a sentence into an airport on its own, and never more often than the 17 old codes did
  const WORDS = "THE AND FOR NEW YOU ONE DAY SEA CAN ALL ARE BUT NOT HER WAS ONE OUR OUT HOW ITS MAY WHO USE TWO SIX TEN FLY SKY AIR BAG ARR DEP NON FRI SAT SUN MON TUE WED THU JAN FEB MAR APR JUN JUL AUG SEP OCT NOV DEC ETA PNR ADT PER VIA MAN SIN MAD PIT LIT NAP GUM FAR BAR SAN LAS DEL".split(" ");
  const wordy = a.run("[...WORDY]");
  for (const w of WORDS) if (byCode.has(w)) assert.ok(wordy.includes(w), w + " is a common word and an airport code, so it must be in WORDY");
  for (const w of wordy) assert.ok(byCode.has(w), w + " in WORDY is not an airport");
});
