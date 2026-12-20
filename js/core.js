const day=s=>Math.floor(Date.parse(s)/DAY);
const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const hm=s=>{const[h,m]=(s||"").split(":");return h===undefined||h===""||isNaN(+h)?null:+h+(+m||0)/60};
const t12=s=>{const h=hm(s);if(h===null)return"";const a=Math.floor(h),m=Math.round((h-a)*60);return((a+11)%12+1)+":"+String(m).padStart(2,"0")+" "+(a<12?"AM":"PM")};
const sh=s=>t12(s).replace(" AM","a").replace(" PM","p");
const dfm=o=>{const f=new Intl.DateTimeFormat("en",o);return d=>isNaN(d)?"Invalid Date":f.format(d)};/* one formatter, reused: building one per call was the slow part of drawing long trips */
const fdf=dfm({weekday:"short",month:"short",day:"numeric",timeZone:"UTC"}),fd=s=>fdf(new Date(day(s)*DAY));
const dur=h=>Math.floor(h)+"h "+String(Math.round((h%1)*60)).padStart(2,"0")+"m";
const nf=new Intl.NumberFormat("en",{minimumFractionDigits:2,maximumFractionDigits:2}),money=n=>"$"+nf.format(Number(n||0));
let S=sample();
function norm(){S.ev=S.ev||[];S.l=S.l||[];S.title=S.title||"Our trip";S.tc=S.tc||"#d5dae2";if(!S.p||S.p.length!==2)S.p=sample().p;S.p.forEach((p,i)=>{p.c=p.c||["#007afc","#34c759"][i];p.e=p.e||["🧔","👩"][i];p.n=p.n||["You","Partner"][i]});S.ev.forEach(v=>{v.m=v.m||"📌"})}
/* clean(): the only way untrusted trip data (share links, saved trips) gets into S. Builds a fresh object from known fields only. */
const HEXC=/^#[0-9a-fA-F]{6}$/,TM24=/^([01]\d|2[0-3]):[0-5]\d$/,LINKOK=/^https?:\/\/[^\s<>"`\\]+$/i,MAXL=500,MAXE=500,MAXD=750;
const dte=v=>{if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return"";const y=+v.slice(0,4);if(y<1900||y>2200)return"";const t=Date.parse(v+"T00:00:00Z");return isFinite(t)&&new Date(t).toISOString().slice(0,10)===v?v:""};
const tim=v=>typeof v==="string"&&TM24.test(v)?v:"";
const FLKEYS=new Set(["w","f","t","d","a","dt","at","al","fn","fare","px","bk","note","u","pd","cu"]);/* every flight field clean() keeps */
/* Who paid and currency. pd: "0" or "1" (the person's position, so a rename or a colour change keeps the right payer) or "s" (split). cu: a currency code that is a key of CURSYM.
   A flight with no payer and no currency has NO pd and NO cu key at all (not empty ones), so an old trip cleans to exactly what it did before. A price with no cu is a plain "$" amount, never assumed to be US dollars. */
const CURSYM={USD:"US$",CAD:"CA$",EUR:"€",GBP:"£",AUD:"A$",MXN:"MX$"},CURNAME={USD:"US dollar",CAD:"Canadian dollar",EUR:"Euro",GBP:"British pound",AUD:"Australian dollar",MXN:"Mexican peso"};
const goodCu=v=>typeof v==="string"&&Object.prototype.hasOwnProperty.call(CURSYM,v),goodPd=v=>v==="0"||v==="1"||v==="s";
/* rep (optional, used when reading a backup): {fl,ev,tx} counters for what clean() leaves out, flights and events dropped and texts shortened or emptied. Without it clean() behaves exactly as before. */
function clean(raw,rep){
if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("Not a trip");
const str=(v,n)=>{if(typeof v==="string"||typeof v==="number"){const s=String(v);if(rep&&s.length>n)rep.tx++;return s.slice(0,n)}if(rep&&v!==undefined&&v!==null)rep.tx++;return""};
const lnk=v=>{const s=str(v,Infinity);if(s.length<=4000)return s;if(rep)rep.tx++;return""};
const gone=(v,r)=>{if(rep&&v!==undefined&&v!==null&&v!==""&&!r)rep.tx++;return r};/* a value that was given but is not valid: counted */
const dd=v=>gone(v,dte(v)),tt=v=>gone(v,tim(v));
const own=o=>o&&typeof o==="object"&&!Array.isArray(o)?o:{};
const hex=(v,d)=>{const r=typeof v==="string"&&HEXC.test(v)?v:"";gone(v,r);return r||d};
const city=placeKey;
const D=sample().p,DC=["#007afc","#34c759"],DN=["You","Partner"],DE=["🧔","👩"];
const out={title:str(raw.title,1000)||"Our trip",tc:hex(raw.tc,"#d5dae2"),p:[],ev:[],l:[]};
const rp=Array.isArray(raw.p)&&raw.p.length===2?raw.p:null;if(rep&&raw.p!==undefined&&!rp)rep.tx++;
out.p=rp?rp.map((p,i)=>{if(rep&&!(p&&typeof p==="object"&&!Array.isArray(p)))rep.tx++;p=own(p);return{n:str(p.n,1000)||DN[i],c:hex(p.c,DC[i]),e:str(p.e,20)||DE[i],h:gone(p.h,placeKey(p.h))}}):D.map(p=>({...p,h:""}));
if(rep&&raw.ev!==undefined&&raw.ev!==null&&!Array.isArray(raw.ev))rep.ev++;/* given but not a list: its events cannot be read */
if(Array.isArray(raw.ev)){if(rep&&raw.ev.length>MAXE)rep.ev+=raw.ev.length-MAXE;for(const v0 of raw.ev.slice(0,MAXE)){if(!v0||typeof v0!=="object"||Array.isArray(v0)){if(rep)rep.ev++;continue}const v=v0,d=dd(v.d);out.ev.push({n:str(v.n,1000),d,e:dd(v.e)||d,m:str(v.m,20)||"📌"})}}
if(rep&&raw.l!==undefined&&raw.l!==null&&!Array.isArray(raw.l))rep.fl++;
if(Array.isArray(raw.l)){if(rep&&raw.l.length>MAXL)rep.fl+=raw.l.length-MAXL;for(const l0 of raw.l.slice(0,MAXL)){const l=own(l0),f=city(l.f),t=city(l.t),d=dte(l.d);if(![0,1,2].includes(l.w)||!f||!t||!d){if(rep)rep.fl++;continue}
if(rep)for(const k of Object.keys(l))if(!FLKEYS.has(k))rep.tx++;/* a field a newer version added: this one cannot keep it */
const px=typeof l.px==="number"||(typeof l.px==="string"&&l.px.trim()!=="")?Number(l.px):0,u=lnk(l.u),pxo=isFinite(px)&&Math.abs(px)<=1e9?px:0;if(rep&&pxo!==px)rep.tx++;
const o={w:l.w,f,t,d,a:dd(l.a)||d,dt:tt(l.dt),at:tt(l.at),al:str(l.al,1000),fn:str(l.fn,1000),fare:str(l.fare,1000),px:pxo,bk:str(l.bk,1000),note:str(l.note,5000),u};
const pd=gone(l.pd,goodPd(l.pd)?l.pd:""),cu=gone(l.cu,goodCu(l.cu)?l.cu:"");if(pd)o.pd=pd;if(cu)o.cu=cu;
out.l.push(o)}}
return out}
/* ---- money ----
   fmtMoney: no currency is the plain "$" of old trips; a currency has its own mark (US$, CA$, €, £, A$, MX$). Same two decimals.
   fareTotals: one entry per money group, no conversion: first the plain "$" amounts, then each currency in CURSYM order. A group with no priced flight is left out;
   with nothing priced at all there is one plain $0.00, as before. The plain total is the old plain sum (so old trips show the same number); a currency total is whole cents.
   paySummary: who paid, in whole cents per group. A split flight is half each; when the amount in cents is odd, the FIRST person takes the extra cent (so the two halves add up to the cent).
   A priced flight with no payer is "none", so p[0]+p[1]+none is always the group's total in cents. It gives [] unless some priced flight has a payer. It never works out who owes whom. */
const fmtMoney=(n,cu)=>(goodCu(cu)?CURSYM[cu]:"$")+nf.format(Number(n||0));
const MGROUPS=[""].concat(Object.keys(CURSYM));
function fareTotals(legs){const g=new Map();for(const l of legs||[]){const px=+l.px||0;if(!px)continue;const k=goodCu(l.cu)?l.cu:"",e=g.get(k)||{cu:k,total:0,cents:0};e.total+=px;e.cents+=Math.round(px*100);g.set(k,e)}
const r=MGROUPS.filter(k=>g.has(k)).map(k=>{const e=g.get(k);return{cu:k,total:k?e.cents/100:e.total}});return r.length?r:[{cu:"",total:0}]}
function paySummary(legs){const g=new Map();let any=false;for(const l of legs||[]){const px=+l.px||0;if(!px)continue;const k=goodCu(l.cu)?l.cu:"",c=Math.round(px*100),e=g.get(k)||{cu:k,p:[0,0],none:0,total:0};g.set(k,e);e.total+=c;
if(l.pd==="0"){e.p[0]+=c;any=true}else if(l.pd==="1"){e.p[1]+=c;any=true}else if(l.pd==="s"){const lo=Math.floor(c/2);e.p[0]+=c-lo;e.p[1]+=lo;any=true}else e.none+=c}
return any?MGROUPS.filter(k=>g.has(k)).map(k=>g.get(k)):[]}
/* the currency a new flight starts with: the one on the most recent flight that has one, else none */
function lastCurrency(legs){for(let i=(legs||[]).length-1;i>=0;i--)if(goodCu(legs[i].cu))return legs[i].cu;return""}
/* ---- places ----
   A place key is either one of the 17 old city names (kept forever, they are in saved trips and links) or an exact airport code from js/airports.js.
   place(key) gives {key,code,city,country,area,lat,lon,tz,cid} or null. cid names the city (city, area, country), so JFK, LGA and EWR are one city
   and Portland, Oregon is not Portland, Maine. The index is rebuilt if the list changes length (tests push rows). */
let PIDX=null;
function pidx(){const n=AIRPORTS.length;if(PIDX&&PIDX.n===n)return PIDX;
const by=new Map(),legacy=new Map(),zl=new Map(),list=[],alias=new Set(),cnt=new Map(),main=new Set(MAIN),
fold=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/['\u2019`.]/g,"").replace(/[^a-z0-9]+/g," ").trim();/* accents, capitals, punctuation and extra spaces do not matter */
for(const r of AIRPORTS){const cid=fold([r[1],r[6]||"",r[2]].join("|"));cnt.set(cid,(cnt.get(cid)||0)+1)}
for(const r of AIRPORTS){const[code,city,country,lat,lon,tz,area,name,words]=r;
const cid=fold([city,area||"",country].join("|")),p={key:code,code,city,country,area:area||"",name:name||"",multi:cnt.get(cid)>1,main:main.has(code),lat,lon,tz,cid},
ka=(Object.prototype.hasOwnProperty.call(COUNTRYALIAS,country)?COUNTRYALIAS[country]:[]).map(fold),e=String(words||"").split(";").map(fold).filter(Boolean);ka.forEach(k=>alias.add(k));
by.set(code,p);list.push({p,c:code.toLowerCase(),y:fold(city),n:fold(name||""),e,k:fold(country),ka,w:fold([city,name||"",e.join(" "),country,area||""].join(" ")).replace(/^/," ")});const z=zl.get(tz)||[0,0,zl.size];z[0]+=lon;z[1]++;zl.set(tz,z)}
for(const k of Object.keys(LEGACY)){const b=by.get(LEGACY[k]);if(b)legacy.set(k,{...b,key:k})}
const all=new Map([...legacy,...by]);return PIDX={n,by,legacy,all,zl,list,fold,alias}}
const PI=()=>PIDX&&PIDX.n===AIRPORTS.length?PIDX:pidx();
const place=key=>typeof key==="string"?PI().all.get(key)||null:null;
const pc=key=>{const p=place(key);return p?p.code:""},cn=key=>{const p=place(key);return p?p.city:""};
/* a place for a person to read: the city, and for an airport code the code as well (the old names stay as they were) */
const nm=key=>{const p=place(key);return p?(/^[A-Z]{3}$/.test(key)?p.city+" ("+p.code+")":p.city):""};
/* "Missing your airport?": a plain link that a person clicks to open a new GitHub issue. The address is this one constant. Nothing from the app or the trip is ever added to it, because the issue page is public. */
const MISSING_AIRPORT_URL="https://github.com/kdvrao/meet-in-the-middle/issues/new?title="+encodeURIComponent("Missing airport")+"&body="+encodeURIComponent("Airport code:\nCity:\nCountry:\n\nThis page is public. Please do not add trip details, names or booking codes.");
/* searchAirports(): the query is folded (capitals, accents, punctuation and extra spaces do not matter). Ranking: exact code, code start, city or airport name start,
   country start or a country word (usa, uk, uae), then the airport's other search words, then the start of any word, then (3 or more letters only) any part
   of a word, then any part ignoring spaces ("la guardia"). A country word like "usa" lists only that country. Inside one rank the main airport of a city comes first. */
function searchAirports(q,limit=8){if(typeof q!=="string")return[];const I=PI();q=I.fold(q.slice(0,60));
limit=Number.isFinite(limit)?Math.max(0,Math.min(50,Math.floor(limit))):8;if(!q||!limit)return[];
const ns=q.replace(/ /g,""),L=ns.length,al=I.alias.has(q),T=[[],[],[],[],[],[],[],[]];
for(const x of I.list){let t=-1;
if(x.c===q)t=0;else if(x.c.startsWith(q))t=1;else if(x.y.startsWith(q)||(x.n&&x.n.startsWith(q)))t=2;else if(x.k.startsWith(q)||x.ka.includes(q))t=3;
else if(!al){if(x.e.some(s=>s.startsWith(q)))t=4;else if(x.w.includes(" "+q))t=5;else if(L>=3&&x.w.includes(q))t=6;else if(L>=3&&x.w.replace(/ /g,"").includes(ns))t=7}
if(t>=0)T[t].push(x.p)}
return T.flatMap(a=>[...a.filter(p=>p.main),...a.filter(p=>!p.main)]).slice(0,limit)}/* ---- time zones ----
   tzOffsetMin(tz,t): the zone's offset from UTC in minutes at the instant t (ms). One formatter per zone and one answer per zone and 15 minutes, both kept in
   maps that only ever hold zones of the airport list (so a link cannot add entries) and are emptied when the answer map reaches OFFMAX.
   A zone the browser rejects tries an old or new spelling, then falls back to the whole hours that fit the longitude (no daylight time is guessed). */
const TZC=new Map(),OFFC=new Map(),OFFMAX=4096,TZALT={"Asia/Kolkata":"Asia/Calcutta","Asia/Calcutta":"Asia/Kolkata","Europe/Kiev":"Europe/Kyiv","Europe/Kyiv":"Europe/Kiev","Asia/Ho_Chi_Minh":"Asia/Saigon","Asia/Saigon":"Asia/Ho_Chi_Minh","Asia/Yangon":"Asia/Rangoon","Asia/Rangoon":"Asia/Yangon"};
function tzFmt(tz){let f=TZC.get(tz);if(f!==undefined)return f;f=null;
for(const z of[tz,Object.prototype.hasOwnProperty.call(TZALT,tz)?TZALT[tz]:""]){if(!z)continue;try{f=new Intl.DateTimeFormat("en-US",{timeZone:z,hourCycle:"h23",year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric",second:"numeric"});break}catch(e){f=null}}
TZC.set(tz,f);return f}
function tzOffsetMin(tz,t){const z=PI().zl.get(tz);if(!z||!isFinite(t))return 0;
const k=z[2]*3e7+Math.floor(t/9e5)+1.5e7,c=OFFC.get(k);if(c!==undefined)return c;/* one number per zone and 15 minutes (any year from 1 to 2800 fits) */
const f=tzFmt(tz);let o=Math.round(z[0]/z[1]/15)*60;
if(f)try{const p={};for(const x of f.formatToParts(t))p[x.type]=+x.value;o=Math.round((Date.UTC(p.year,p.month-1,p.day,p.hour%24,p.minute,p.second)-Math.floor(t/1e3)*1e3)/6e4)}catch(e){}
if(OFFC.size>=OFFMAX)OFFC.clear();OFFC.set(k,o);return o}
/* the offset (minutes) that turns a wall clock time into UTC. naive is the wall clock time written as if it were UTC (ms).
   Before and after the day, the offset may differ. If only one reading of the wall clock fits, that one. In a repeated hour: the first.
   In a skipped hour (no reading fits): the offset in effect before, which moves the time forward by the gap (02:30 becomes 03:30). */
function offsetFor(naive,tz){const a=tzOffsetMin(tz,naive-864e5),b=tzOffsetMin(tz,naive+864e5);if(a===b)return a;
const u1=naive-a*6e4,u2=naive-b*6e4,v1=tzOffsetMin(tz,u1)===a,v2=tzOffsetMin(tz,u2)===b;return v1&&v2?(u1<u2?a:b):v2&&!v1?b:a}
function localToUtc(dateISO,hhmm,tz){const h=hm(hhmm),n=day(dateISO)*DAY+Math.round((h===null?0:h)*60)*6e4;return n-offsetFor(n,tz)*6e4}
/* abs(): the flight's take off (or landing) in UTC hours. Offset hours of the place's own clock on that date; no place gives UTC. */
function offH(l,end){const h=hm(end?l.at:l.dt),p=place(end?l.t:l.f);return p?offsetFor(Math.round((day(end?l.a:l.d)*24+(h===null?(end?14:9):h))*60)*6e4,p.tz)/60:0}
function abs(l,end){const h=hm(end?l.at:l.dt);return day(end?l.a:l.d)*24+(h===null?(end?14:9):h)-offH(l,end)}
function hrs(l){const d=abs(l,0);let a=abs(l,1);if(a<=d)a=d+2;return a-d}
/* derived(): everything computed from the flight list (reference time zone, each flight's window, order, each person's legs, date range).
   S is changed in place in many places, so the cache is checked against the flights' own values every time it is asked for and
   rebuilt when anything differs. It is never invalidated by hand, so it cannot go stale. Loops over flights should call derived() once. */
let DV=null;
function derived(){const L=S.l,n=L.length;let D=DV;
if(D&&D.L===L&&D.legs.length===n){let ok=true;for(let i=0;i<n;i++){const l=L[i],s=D.sig[i];if(l!==D.legs[i]||l.w!==s[0]||l.f!==s[1]||l.t!==s[2]||l.d!==s[3]||l.a!==s[4]||l.dt!==s[5]||l.at!==s[6]){ok=false;break}}if(ok)return D}
const legs=L.slice(),sig=legs.map(l=>[l.w,l.f,l.t,l.d,l.a,l.dt,l.at]);
let r=0;if(n){let best=day(legs[0].d);r=offH(legs[0],0);for(const l of legs){const d=day(l.d);if(d<best){best=d;r=offH(l,0)}}}
const w=new Map();for(const l of legs){const d=abs(l,0)+r;w.set(l,[d/24,(d+hrs(l))/24])}
const by=(a,b)=>w.get(a)[0]-w.get(b)[0],sorted=legs.slice().sort(by),no=new Map(sorted.map((l,i)=>[l,i+1]));
const per=[0,1].map(i=>legs.filter(l=>l.w===i||l.w===2).sort(by));
let full=null,cut=false,rg=null;
if(n){let lo=Infinity,hi=-Infinity;for(const x of w.values()){lo=Math.min(lo,x[0]);hi=Math.max(hi,x[1])}
full=[Math.floor(lo)-1,Math.floor(hi)+1];rg=full;
if(full[1]-full[0]>MAXD){cut=true;/* too long to draw: keep the MAXD-day stretch that holds the most flight starts */
const st=sorted.map(l=>Math.floor(w.get(l)[0])).filter(isFinite);let bi=0,bc=0;
for(let i=0,j=0;i<st.length;i++){while(st[j]<st[i]-MAXD+2)j++;if(i-j+1>bc){bc=i-j+1;bi=j}}
rg=bc?[st[bi]-1,st[bi]-1+MAXD]:[full[0],full[0]+MAXD]}}
return DV={L,legs,sig,r,w,sorted,no,per,full,cut,rg}}
const ref=()=>derived().r;
function win(l){const D=derived();return D.w.get(l)||(()=>{const d=abs(l,0)+D.r;return[d/24,(d+hrs(l))/24]})()}
function legsOf(i){return derived().per[i]||[]}
/* whereIn(): where person i is at time t. With a home h set, the person is at home until the first flight takes off (no travel is invented to the departure city). */
function whereIn(D,i,t,h){const L=D.per[i];if(!L||!L.length)return h?{city:h}:null;let city=L[0].f;
if(h&&t<D.w.get(L[0])[0])return{city:h};
for(const l of L){const[d,a]=D.w.get(l);if(t>=a)city=l.t;else if(t>=d)return{leg:l,p:(t-d)/(a-d)};else break}return{city}}
function where(i,t){return whereIn(derived(),i,t,"")}
/* a place key: an old city name or an exact airport code, else "" (used for flights and for the optional home city) */
const placeKey=v=>place(v)?v:"";
/* the same city, not the same code: LGA, JFK and EWR are one city; the same name in another state or country is not */
const sameCity=(a,b)=>{const p=place(a),q=place(b);return !!p&&!!q&&p.cid===q.cid};
const homeOf=i=>placeKey(S.p[i]&&S.p[i].h);
const whereAt=(i,t)=>whereIn(derived(),i,t,homeOf(i));
const needsHome=i=>!homeOf(i)&&!legsOf(i).length&&legsOf(1-i).length>0;
/* daysTogether(): the only place that counts days together. A day counts when both people end it in the same city and neither is in the air (or both are on the same flight).
   perDay covers the days a..b (what the strip draws); total counts the trip's own days (the whole flight range, even past the 750-day drawing limit).
   A trip with no flights has no days together. trip is the open trip S. The result is cached on everything it depends on. */
let DTC=null;
function daysTogether(trip,a,b){const D=derived(),h0=homeOf(0),h1=homeOf(1),n=trip.l.length,c=DTC;
if(c&&c.D===D&&c.h0===h0&&c.h1===h1&&c.n===n&&c.a===a&&c.b===b)return c.r;
const f=n?D.full:null,lo=f?Math.min(a,f[0]):a,hi=f?Math.max(b,f[1]):b,perDay=[];let total=0;
/* one pass: for rising t, k = flights that have taken off, q = the first flight not yet landed. The place at the end of a day is the same as whereIn() gives:
   the first flight in the air (its destination), else the last landed flight's destination, else home or the first departure city. Cost: days + flights. */
const walk=(i,h)=>{const L=D.per[i]||[],W=L.map(l=>D.w.get(l));let k=0,q=0;
return t=>{if(!L.length)return[h,null];while(k<W.length&&W[k][0]<=t)k++;while(q<W.length&&W[q][1]<=t)q++;return q<k?[L[q].t,L[q]]:[k?L[k-1].t:(h||L[0].f),null]}};
const e0=walk(0,h0),e1=walk(1,h1);
for(let d=lo;d<=hi;d++){const inV=d>=a&&d<=b,inF=f&&d>=f[0]&&d<=f[1];if(!inV&&!inF)continue;
/* c0 and c1 are the cities shown (a flight in the air shows its destination); x0 and x1 are the flights in the air at the end of the day, or null */
const[c0,x0]=e0(d+.9999),[c1,x1]=e1(d+.9999),together=!!n&&sameCity(c0,c1)&&x0===x1;/* in the air at the end of the day is not together, unless both are on the same flight */
if(together&&inF)total++;if(inV)perDay.push({n:d,together,c0,c1})}
const r={perDay,total};DTC={D,h0,h1,n,a,b,r};return r}
/* range(): the days the scrubber, play and the strip cover. Longer than MAXD days is cut to the busiest MAXD-day stretch (stored flights are untouched). */
/* no flights: today..today+7 joined with the event days when that fits in MAXD, otherwise the days from the first event (at least 8, at most MAXD+1) */
/* today and the clock. "Today" is the viewer's own calendar date (not UTC), as a day number like day(). The clock is the page's Date (the tests fix it). */
const localDay=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY;
/* milliseconds from d to the next local midnight (the day after, built from the calendar, so a 23 or 25 hour day is right) */
const msToNextDay=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+1)-d;
function noFl(){const n=localDay(new Date()),E=S.ev.map(v=>[day(v.d),Math.max(day(v.d),day(v.e||v.d))]).filter(x=>isFinite(x[0])&&isFinite(x[1]));
if(!E.length)return{a:n,b:n+7,cut:false};const lo=Math.min(n,...E.map(x=>x[0])),hi=Math.max(n+7,...E.map(x=>x[1]));
if(hi-lo<=MAXD)return{a:lo,b:hi,cut:false};const a=Math.min(...E.map(x=>x[0])),b=Math.max(...E.map(x=>x[1]),a+7);return b-a>MAXD?{a,b:a+MAXD,cut:true}:{a,b,cut:false}}
function range(){if(!S.l.length){const r=noFl();return[r.a,r.b]}
return derived().rg}
/* countdown(): from the perDay list of daysTogether() (so it can never disagree with the days together number) and today's day number.
   {kind:"now",left}: today is a day together; left counts today and the days together right after it, so the last day is 1.
   {kind:"future",days}: the next day together is that many days away (at least 1). null: nothing is left (past trip, never together, empty trip). */
function countdown(perDay,today){let i=perDay.findIndex(d=>d.together&&d.n>=today);if(i<0)return null;const f=perDay[i];
if(f.n>today)return{kind:"future",days:f.n-today};
let left=0;while(i<perDay.length&&perDay[i].together&&perDay[i].n===today+left){left++;i++}return{kind:"now",left}}
const countdownText=c=>!c?"":c.kind==="future"?"Together in "+c.days+(c.days===1?" day":" days"):c.left===1?"Together now, last day":"Together now, "+c.left+" days left";
/* the countdown for the open trip: the days together count over the trip's own days, the same days the days together number counts */
function countdownNow(today){const D=derived();if(!S.l.length||!D.full)return null;return countdown(daysTogether(S,D.full[0],D.full[1]).perDay,today)}
/* the time to open a trip at: today when the trip has flights and today is inside its days, else the first day after the start (a trip with no flights has no trip days, so it opens as before) */
function initialT(today){const[a,b]=range();return S.l.length&&today>=a&&today<=b?today+.5:a+1}
const fmtT=t=>new Date(t*DAY).toLocaleString("en",{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"UTC"});
const iso=n=>new Date(n*DAY).toISOString().slice(0,10);
/* arrDate(): the arrival date from the two time zones. The day before the departure is tried first, but only for a real date line flight:
   both times given, the take off zone at least 12 hours ahead of the landing zone, and a duration of up to 24 hours (HND 00:05 to LAX 17:05 lands the day before, in 10 hours).
   Every other flight is as it always was: the first of the departure day, the day after, two days after that gives a positive duration. */
/* the day before is only believed if the trip could be flown: the great-circle distance over the duration is at most 1,200 km/h (a connecting journey in one row, SYD 10:00 to JFK 21:00, is 27 hours, not 3) */
function gcKm(a,b){const r=Math.PI/180,x=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2;return 12742*Math.asin(Math.sqrt(x))}
function arrDate(l){const n0=day(l.d),b=iso(n0-1);l.a=iso(n0);
if(l.dt&&l.at&&dte(b)){l.a=b;const u=abs(l,1)-abs(l,0),pf=place(l.f),pt=place(l.t);if(u>0&&u<=24&&offH(l,0)-offH(l,1)>=12&&pf&&pt&&gcKm(pf,pt)/u<=1200)return;l.a=iso(n0)}
let n=n0;while(abs(l,1)<=abs(l,0)&&n<n0+2){n++;l.a=iso(n)}}
function span(){const D=derived(),[a,b]=range(),E0=S.ev.map(v=>({v,s0:day(v.d),e0:Math.max(day(v.d),day(v.e||v.d))})).filter(x=>isFinite(x.s0)&&isFinite(x.e0)).sort((p,q)=>p.s0-q.s0);
let a2=Math.min(a,...E0.map(x=>x.s0)),b2=Math.max(b,...E0.map(x=>x.e0)),cut=D.cut;
if(!S.l.length){a2=a;b2=b;cut=noFl().cut}/* no flights: range() already holds the days drawn */
else if(b2-a2>MAXD){a2=a;b2=b;cut=true}/* never draw more than about MAXD days; event bars are clamped to what is drawn */
return{a,b,a2,b2,cut,E0}}
const AL={AC:"Air Canada",DL:"Delta",UA:"United",AA:"American",WN:"Southwest",B6:"JetBlue",AS:"Alaska",F9:"Frontier",NK:"Spirit",WS:"WestJet",BA:"British Airways",AF:"Air France",LH:"Lufthansa"};
/* Airport codes that are also ordinary words or short forms in capitals (FOR, CAN, DAY, SAT, SEA, AUS, MEX ...). In pasted text such a code counts only with a clear sign:
   in brackets, or right next to a time. Every other code in the list counts anywhere in a flight line, as before. */
const WORDY=new Set("ACC ADD AUS BOG BUD CAN CPT DAY DEL DUB FAT FOR HAM HER IND KIN LAS LED LIT LOS MAD MAN MEX MID NAP OAK ONT PER PIT POS ROC SAN SAT SEA SIN VIE".split(" "));
const sure=(s,i)=>/\($/.test(s.slice(Math.max(0,i-3),i))||/^\)/.test(s.slice(i+3,i+5))||/^[\s,]{0,2}\d{1,2}:\d\d/.test(s.slice(i+3,i+14))||/\d{1,2}:\d\d\s?(?:[AaPp][Mm])?[\s,]{0,2}$/.test(s.slice(Math.max(0,i-16),i));
const MN="Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec",RMO="(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])",MAXT=200000;
/* every date in the text, in order: {index,end,d}; d is "" for an impossible date. Each word is visited once, so the time stays linear. */
function dates(s,now){const NOW=now===undefined?Date.now():+now,out=[],tok=/(\d{4}-\d{2}-\d{2})|[a-z]+/gi,mon=new RegExp(MN,"i"),real=new RegExp("^"+RMO,"i"),next=new RegExp("(?:[^\\S\\r\\n]{1,3}|-)"+RMO,"iy");
const mf=/\.?(\s+)(?!\d{4}(?!\d|:\d)|\d{1,2}:\d)(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/iy;/* after the month: day, year. Never a 4-digit year or a time as the day */
const yr=/\.?(?:(?:,?\s+|[-\/])?((?:19|20|21)\d\d|2200)(?!\d|:\d)|[-\/](\d\d)(?![\d:])|(\d\d)(?![\d:]))/y;/* after a day-first month: 2027, -27, /2027 or glued on (05FEB27) */
const mk=(y,mo,n)=>{const Y=new Date(NOW).getUTCFullYear();let d=Date.UTC(+y||Y,mo,n);if(!y&&d<NOW-30*DAY)d=Date.UTC(Y+1,mo,n);const x=new Date(d);return x.getUTCMonth()===mo&&x.getUTCDate()===n?x.toISOString().slice(0,10):""};
let end=0;for(let m;m=tok.exec(s);){if(m[1]){end=tok.lastIndex;out.push({index:m.index,end,d:m[1]});continue}
const j=m[0].search(mon);if(j<0)continue;const i=m.index+j,e=tok.lastIndex,mo=MN.split("|").findIndex(x=>x.toLowerCase()===s.slice(i,i+3).toLowerCase()),isM=real.test(m[0]);
mf.lastIndex=e;let f=mf.exec(s);if(f&&!isM&&!f[3]){next.lastIndex=mf.lastIndex;if(next.test(s))f=null}/* "Juneau 5 Feb": the 5 belongs to Feb */
if(isM&&(!f||(/[\r\n]/.test(f[1])&&!f[3]))){/* day-first. The number must stand alone on the same line: not part of a time, price, range or flight number */
const c=s.slice(Math.max(0,m.index-16),m.index),b=c.match(/(\d{1,2})(?:st|nd|rd|th)?(?:[^\S\r\n]{1,3}|[-\/])?$/i),p=b?c.slice(0,b.index):"",fl=p.match(/(?:^|\W)([A-Z][A-Z0-9]|[0-9][A-Z])\s?$/);
if(b&&m.index-c.length+b.index>=end&&!/[\w$+]$|\d[:.,\/-]$/.test(p)&&!(fl&&!/^(AM|PM|ON)$/.test(fl[1]))){yr.lastIndex=e;const y=yr.exec(s);
if(y||m[0]!=="may"){end=tok.lastIndex=y?yr.lastIndex:e;out.push({index:m.index-c.length+b.index,end,d:mk(y&&(y[1]||"20"+(y[2]||y[3])),mo,+b[1])});continue}}}
if(f){end=tok.lastIndex=mf.lastIndex;out.push({index:i,end,d:mk(f[3],mo,+f[2])})}}return out}
const to24=(h,m,ap)=>{h=+h;if(ap){ap=ap.toLowerCase();if((h>=1&&h<=12)||(h===0&&ap==="am"))h=h%12+(ap==="pm"?12:0);else if(!(ap==="pm"&&h>12&&h<24))return""}return String(h).padStart(2,"0")+":"+m};
const onMo=new RegExp("^(?:[^\\S\\r\\n]{1,3}|-)"+RMO,"i");/* "ON 05 FEB" is a date, not flight ON05 */
const TR=/\b(\d{1,2}):(\d{2})\s?([AaPp][Mm])?/g;
function parseTxt(t,who){parseTxt.skipped=0;
const F=[...t.matchAll(/\b([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{2,4})\b/g)].filter(m=>!/^(AM|PM)$/.test(m[1])&&!(m[1]==="ON"&&onMo.test(t.slice(m.index+m[0].length,m.index+m[0].length+16)))),out=[],DS=dates(t);let di=0;
F.forEach((m,i)=>{const st=m.index,en=i+1<F.length?F[i+1].index:t.length;let ch=t.slice(st,en);while(di<DS.length&&DS[di].index<st)di++;
const here=[];for(let x=di;x<DS.length&&DS[x].index<en;x++)if(DS[x].end<=en)here.push(DS[x]);const t0=[...ch.matchAll(TR)];
if(t0.length>1){const cut=here.find(x=>x.index-st>t0[1].index);if(cut)ch=ch.slice(0,cut.index-st)}
let ap=[...ch.matchAll(/\b[A-Z]{3}\b/g)].filter(x=>place(x[0])&&(!WORDY.has(x[0])||sure(ch,x.index))).map(x=>x[0]);ap=ap.filter((c,j)=>c!==ap[j-1]);
if(ap.length<2){const pos=[];for(const n of Object.keys(LEGACY)){const j=ch.toLowerCase().indexOf(n.toLowerCase());if(j>=0)pos.push([j,LEGACY[n]])}pos.sort((a,b)=>a[0]-b[0]);ap=pos.map(x=>x[1])}
const tm=[...ch.matchAll(TR)];const own=here.find(x=>!tm.length||x.index-st<tm[0].index);
const prev=DS[di-1]&&DS[di-1].end>st?DS[di-2]:DS[di-1],d=(own||prev||{d:""}).d;/* its own date, else the last one before it */
if(tm.length<2||!dte(d))return;if(ap.length<2){parseTxt.skipped++;return}/* a dated flight with two times but no two airports we know is counted, so the import message can say so */const px=ch.match(/\$\s?([\d,]+\.\d{2})/);
const l={w:who,f:ap[0],t:ap[1],d,a:d,dt:to24(tm[0][1],tm[0][2],tm[0][3]),at:to24(tm[1][1],tm[1][2],tm[1][3]),al:AL[m[1]]||"",fn:m[1]+m[2],fare:"",px:px?parseFloat(px[1].replace(/,/g,"")):0,bk:"",note:"",u:""};
if(!tim(l.dt)||!tim(l.at))return;/* an impossible time (24:10, 9:75) or date (2027-99-05) skips this flight */
if(l.f&&l.t&&l.f!==l.t){arrDate(l);out.push(l)}});return out}
/* ---- import with a preview ----
   parseImport(text,who,now) reads pasted text and stores nothing. It returns {found,unread,more,cut}:
   found: one entry per flight number that has an airport or two times: {flight,line,src,check,why,notes,extra}.
     flight is a complete-looking flight object, but a field it could not read stays "" and why[f|t|d] says what is missing, so the page can list it and let a person fix it.
     check is "Check the date. ..." when the text allows two readings of the date; src is the text the date came from; extra is days added by "+1" or "next day".
   unread: flight numbers with a date or a time but no airport at all, {line,reason}. more: there were over IMPMAX flights. cut: the text was longer than MAXT.
   A date is never guessed: 05/02/2027 (day or month first) is left empty with a check message. "05 Feb 27" keeps its reading (Feb 27) but is marked. */
const IMPMAX=2000,NOTCODE=new Set("MON TUE WED THU FRI SUN JAN FEB APR JUN JUL SEP OCT NOV USD CAD EUR GBP AUD MXN THE AND PDF ETA NON TKT REF PNR GMT UTC EST PST CST MST EDT PDT CDT MDT LCL ARR DEP AIR".split(" "));
const vd=(y,mo,d)=>{const x=new Date(Date.UTC(y,mo,d));return x.getUTCFullYear()===y&&x.getUTCMonth()===mo&&x.getUTCDate()===d?x.toISOString().slice(0,10):""};
const dm=s=>+s.slice(8)+" "+MN.split("|")[+s.slice(5,7)-1]+" "+s.slice(0,4);
/* all-number dates with a 4-digit year: 05/02/2027, 5.2.2027, 5-2-2027, 2027/02/05. Two readings (day first or month first) both possible: d is "" and amb holds both. */
function numDates(s){const out=[],re=/(?<![\w\/.:-])(?:(\d{1,2})([\/.-])(\d{1,2})\2(\d{4})|(\d{4})([\/.])(\d{1,2})\6(\d{1,2}))(?![\w:\/]|[.-]\d)/g;
for(let m;m=re.exec(s);){const index=m.index,end=index+m[0].length;
if(m[5]){out.push({index,end,d:vd(+m[5],+m[7]-1,+m[8])});continue}
const A=+m[1],B=+m[3],y=+m[4],r1=vd(y,B-1,A),r2=vd(y,A-1,B);
out.push(r1&&r2&&r1!==r2?{index,end,d:"",amb:[r1,r2]}:{index,end,d:r1||r2})}return out}
/* the text a date came from, and a "Check the date" message when it can be read two ways ("05 Feb 27": Feb 27, or 5 Feb 2027) */
function dcheck(t,e){let src=t.slice(e.index,Math.min(e.end,e.index+40));const say=(a,b)=>"Check the date. "+src+" could be "+dm(a)+" or "+dm(b)+".";
if(e.amb)return{src,check:say(e.amb[0],e.amb[1])};
const m=e.d&&/^[A-Za-z]+\.?\s+(\d{1,2})(?:st|nd|rd|th)?$/.exec(t.slice(e.index,e.end));
if(m){const pre=t.slice(Math.max(0,e.index-8),e.index),b=/(\d{1,2})(?:st|nd|rd|th)?(?:[^\S\r\n]{1,3}|-)$/.exec(pre);
if(b&&!/[\w$+:.,\/-]$/.test(pre.slice(0,b.index))){const alt=vd(2000+ +m[1],+e.d.slice(5,7)-1,+b[1]);src=pre.slice(b.index)+t.slice(e.index,e.end);if(alt&&alt!==e.d)return{src,check:say(e.d,alt)}}}
return{src,check:""}}
const LCITY=Object.keys(LEGACY).map(n=>[n,n.toLowerCase()]);
const routeNear=(s,i)=>/^\s*(?:-+>?|\u2013|\u2014|\u2192|>|[Tt][Oo])\s*[A-Z]{3}\b/.test(s.slice(i+3,i+16))||/[A-Z]{3}\s*(?:-+>?|\u2013|\u2014|\u2192|>|[Tt][Oo])\s*$/.test(s.slice(Math.max(0,i-16),i));
function parseImport(text,who,now){const raw=typeof text==="string"?text:"",cut=raw.length>MAXT,t=raw.slice(0,MAXT),w=[0,1,2].includes(who)?who:2,NOW=now&&isFinite(+now)?+now:Date.now(),found=[],unread=[];let more=false;
const DS=[...dates(t,NOW),...numDates(t)].sort((p,q)=>p.index-q.index);
const F=[...t.matchAll(/\b([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{2,4})\b/g)].filter(m=>!/^(AM|PM)$/.test(m[1])&&!(m[1]==="ON"&&onMo.test(t.slice(m.index+m[0].length,m.index+m[0].length+16))));let di=0;
const show=s=>{s=s.slice(0,300).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]+/g," ").replace(/\s+/g," ").trim();return s.length>80?s.slice(0,80)+"\u2026":s};
F.forEach((m,i)=>{const st=m.index,en=i+1<F.length?F[i+1].index:t.length;let ch=t.slice(st,en);while(di<DS.length&&DS[di].index<st)di++;
if(found.length>=IMPMAX){more=true;return}
const here=[];for(let x=di;x<DS.length&&DS[x].index<en;x++)if(DS[x].end<=en)here.push(DS[x]);const t0=[...ch.matchAll(TR)];
if(t0.length>1){const c=here.find(x=>x.index-st>t0[1].index);if(c)ch=ch.slice(0,c.index-st)}
const tm=[...ch.matchAll(TR)],own=here.find(x=>!tm.length||x.index-st<tm[0].index),prev=DS[di-1]&&DS[di-1].end>st?DS[di-2]:DS[di-1],D=own||prev||null;
/* airports: codes first; a code we do not know counts only with a sign (brackets, next to a time, or in a route like XYZ-PHX). A city name is used only when the line has no code at all. */
const hs=here.filter(x=>x.end<=st+ch.length);let hp=0,ap=[];
for(const x of ch.matchAll(/\b[A-Z]{3}\b/g)){const c=x[0],pos=st+x.index;while(hp<hs.length&&hs[hp].end<=pos)hp++;if(hp<hs.length&&hs[hp].index<=pos)continue;/* a month in a date is not an airport */
if(place(c)){if(!WORDY.has(c)||sure(ch,x.index))ap.push({c})}else if(!NOTCODE.has(c)&&(sure(ch,x.index)||routeNear(ch,x.index)))ap.push({c,unk:true})}
ap=ap.filter((x,j)=>!j||x.c!==ap[j-1].c);
if(!ap.length){const low=ch.toLowerCase(),pos=[];for(const[n,ln]of LCITY){const j=low.indexOf(ln);if(j>=0)pos.push({j,c:LEGACY[n],amb:!!(place(LEGACY[n])||{}).multi})}pos.sort((p,q)=>p.j-q.j);ap=pos}
const line=show(ch.slice(0,300).replace(/\n[^\S\n]*[A-Za-z ]{0,12}$/,""));/* the words that start the next line ("Flight UA 321") are not part of this one */
if(!ap.length&&tm.length<2){if((own||tm.length)&&unread.length<20)unread.push({line,reason:"No airports found"});return}
const why={},notes=[],fl={f:"",t:""};
["f","t"].forEach((k,j)=>{const x=ap[j];if(!x)why[k]=ap.length?"Only one airport found":"No airports found";else if(x.unk)why[k]="Unknown airport "+x.c;else if(x.amb)why[k]="Which airport? Use a code";else fl[k]=x.c});
if(ap.length>2)notes.push("More than two airports in this line. Check From and To.");
const px=ch.match(/\$\s?([\d,]+\.\d{2})/),pxn=px?parseFloat(px[1].replace(/,/g,"")):0;
const dt=tm[0]?to24(tm[0][1],tm[0][2],tm[0][3]):"",at=tm[1]?to24(tm[1][1],tm[1][2],tm[1][3]):"";
if(!tm.length)notes.push("No times found. They stay empty.");else if(tm.length===1)notes.push("No arrival time found. It stays empty.");else if(tm.length>2)notes.push("More than two times in this line. Check them.");
if(tm[0]&&!tim(dt))notes.push("The departure time is not valid, so it stays empty.");if(tm[1]&&!tim(at))notes.push("The arrival time is not valid, so it stays empty.");
let extra=0;if(tm[1]){const e1=tm[1].index+tm[1][0].length,nx=/^[\s(,]{0,3}(?:\+\s?(\d)\b|(?:next|following)\s+day|day\s?\+\s?(\d)\b)/i.exec(ch.slice(e1,e1+24));if(nx)extra=Math.min(3,nx[1]!==undefined?+nx[1]:nx[2]!==undefined?+nx[2]:1)}
let d="",src="",check="";
if(D){const c=dcheck(t,D);src=c.src;check=c.check;if(D.d){if(dte(D.d))d=D.d;else why.d="Date out of range"}else if(D.amb)why.d=check;else why.d="That date does not exist";if(!own&&D)notes.push("The date was taken from earlier in the text.")}else why.d="No date found";
found.push({flight:{w,f:fl.f,t:fl.t,d,a:d,dt:tim(dt),at:tim(at),al:AL[m[1]]||"",fn:m[1]+m[2],fare:"",px:isFinite(pxn)&&pxn<1e9?pxn:0,bk:"",note:"",u:""},line,src,check,why,notes,extra})});
return{found,unread,more,cut}}
/* the flight as it will be stored: arrival date from the time zones, and "+1" or "next day" from the text */
function importFlight(l,extra){const o={...l};o.a=o.d;if(!dte(o.d))return o;
if(o.dt&&o.at&&place(o.f)&&place(o.t))arrDate(o);const n=day(o.d)+(+extra||0);if(extra>0&&day(o.a)<n)o.a=iso(n);return o}/* a "+1" in the text decides; otherwise the zones do, and that can be the day before */
/* what still stops a found flight from being added; [] means it is complete. why holds the reasons parseImport gave. */
function importIssues(l,why){const w=why||{},o=[],a=place(l.f),b=place(l.t);
if(!a)o.push(w.f||"From airport missing");if(!b)o.push(w.t||"To airport missing");if(a&&b&&a.code===b.code)o.push("From and To are the same");
if(!dte(l.d))o.push(w.d||"Date missing");return o}
/* is this flight (complete) already in list: same flight number and date, or same route, date and time. Spaces and capitals in the number do not matter. */
const fnk=s=>String(s||"").replace(/\s+/g,"").toUpperCase();
function dupOf(l,list){const fn=fnk(l.fn),f=pc(l.f),t=pc(l.t);for(const x of list)if((fn&&fnk(x.fn)===fn&&x.d===l.d)||(f&&t&&pc(x.f)===f&&pc(x.t)===t&&x.d===l.d&&(x.dt||"")===(l.dt||"")))return true;return false}
const enc=(o=S)=>btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const dec=h=>JSON.parse(decodeURIComponent(escape(atob(h.replace(/-/g,"+").replace(/_/g,"/")))));
/* ---- share links ----
   shareData(): what a link carries. It is an ALLOW list: it names every field it sends and nothing else, so a field added to a trip later
   (who paid, a currency, anything) stays out of links until someone adds it here on purpose.
   By default a link has: title, together colour, each person's name, colour, emoji and home city, each event's name, dates and emoji, and
   each flight's person, route, dates, times, airline and number. With includeDetails it also has each flight's fare (text), px (the price number), pd (who paid), cu (currency), bk (booking), note and u (link).
   hd:1 says "details were left out", so the shared view shows no fare tile instead of $0.00. Old links have no hd and show exactly what they always did. */
const SHARE_FLIGHT=["w","f","t","d","a","dt","at","al","fn"],SHARE_DETAIL=["fare","px","bk","note","u","pd","cu"],SHARE_PERSON=["n","c","e","h"],SHARE_EVENT=["n","d","e","m"];
const pick=(o,keys)=>{const r={};if(o&&typeof o==="object")for(const k of keys)if(Object.prototype.hasOwnProperty.call(o,k)&&o[k]!==undefined)r[k]=o[k];return r};
function shareData(trip,includeDetails){const t=trip||{},fk=includeDetails?SHARE_FLIGHT.concat(SHARE_DETAIL):SHARE_FLIGHT;
const out={title:t.title,tc:t.tc,p:(Array.isArray(t.p)?t.p:[]).map(p=>pick(p,SHARE_PERSON)),ev:(Array.isArray(t.ev)?t.ev:[]).map(v=>pick(v,SHARE_EVENT)),l:(Array.isArray(t.l)?t.l:[]).map(l=>pick(l,fk))};
if(!includeDetails)out.hd=1;return out}
const BADLINK="That link could not be opened. Ask for a new one.",MAXLINK=100000,MAXOPEN=2000000;
/* the one place that builds a link. A trip too large for a link gives a message, never a cut-off link. */
function makeLink(trip,includeDetails,base){const u=base+"#t="+enc(shareData(trip,includeDetails));
return u.length>MAXLINK?{ok:false,message:includeDetails?"This trip is too large for a link with fares, booking details, notes and links. Turn off the switch or remove some flights, notes or links.":"This trip is too large for a link. Remove some flights, events or notes and try again."}:{ok:true,url:u}}
/* the one place that reads a link from the address. Never throws. hidden is true when the link says details were left out. */
function openHash(h){const bad={ok:false,message:BADLINK};
try{if(typeof h!=="string"||!h.startsWith("#t="))return bad;const p=h.slice(3);if(!p||p.length>MAXOPEN||!/^[A-Za-z0-9_+\/=-]+$/.test(p))return bad;
const raw=dec(p);if(!raw||typeof raw!=="object"||Array.isArray(raw)||!["title","p","l","ev"].some(k=>k in raw))return bad;
const hidden=raw.hd===1,trip=clean(raw);/* a link that says details were left out cannot carry any: drop them so the view and Save a copy agree */if(hidden)trip.l.forEach(l=>{l.fare=l.bk=l.note=l.u="";l.px=0;delete l.pd;delete l.cu});
return{ok:true,trip,hidden}}catch(e){return bad}}
/* ---- backups ----
   A backup file holds EVERY saved trip with EVERY field. It is NOT built from the share-link allow list: makeBackup copies the stored entries as they are,
   so a field a later version adds is in the file too. Reading a file goes through clean(), like a link.
   Limits: a browser keeps about 5 million characters per site, which is at most 5.24M x 3 bytes = 15.7 MB as UTF-8; the file limit is 20 MB, so a backup made from a full
   store can always be read back. The trip limit is 30,000: the smallest entry the app writes (a blank trip) is 201 characters, so about 25,950 fit in a full store of 5.24M characters, and storage runs out before this number does.
   makeBackup refuses to make a file that parseBackup would refuse, so the app never makes a backup it cannot restore. */
const BK_MAXBYTES=20*1024*1024,BK_MAXTRIPS=30000,BK_BIG="That file is too large to be a backup of this app.",BK_BAD="That file is not a backup of this app.";
const plainObj=o=>!!o&&typeof o==="object"&&!Array.isArray(o);
/* the one check for "is this a trip": used when making a backup and when reading one, so a file the app makes can always be read back */
const isTripEntry=e=>plainObj(e)&&plainObj(e.data)&&["title","p","l","ev"].some(k=>Object.prototype.hasOwnProperty.call(e.data,k));
function utf8len(s){let n=0;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);if(c<128)n++;else if(c<2048)n+=2;else if(c>=0xD800&&c<0xDC00&&i+1<s.length&&(s.charCodeAt(i+1)&0xFC00)===0xDC00){n+=4;i++}else n+=3}return n}
/* the saved trips from the stored text: {ok,items}; ok is false when the whole text is damaged (not an array) */
function readStored(text){if(text===null||text===undefined||text==="")return{ok:true,items:[]};try{const a=JSON.parse(text);return Array.isArray(a)?{ok:true,items:a}:{ok:false,items:[]}}catch(e){return{ok:false,items:[]}}}
const BK_DAMAGED="Your saved trips could not be read, so no backup was made.";
const BK_TOOBIG=" Nothing was changed and your trips are still saved in this browser. To keep a copy of a large trip, use Share with the details switch on and keep that link.";
function makeBackup(text,now){const st=readStored(text);if(!st.ok)return{ok:false,message:BK_DAMAGED};
const good=st.items.filter(isTripEntry),left=st.items.length-good.length;
if(!good.length)return{ok:false,message:left?"None of your saved trips could be read, so no backup was made.":"You have no saved trips to back up."};
if(good.length>BK_MAXTRIPS)return{ok:false,message:"You have "+good.length+" trips, more than one backup file can hold ("+BK_MAXTRIPS+")."+BK_TOOBIG};
let out;try{out=JSON.stringify({format:"mitm-backup",version:1,exported:(now||new Date()).toISOString(),trips:good})}catch(e){return{ok:false,message:BK_DAMAGED}}
if(utf8len(out)>BK_MAXBYTES)return{ok:false,message:"Your trips are too large for one backup file."+BK_TOOBIG};
return{ok:true,text:out,count:good.length,skipped:left}}
const pad2=n=>String(n).padStart(2,"0");
const dayStamp=d=>d.getFullYear()+"-"+pad2(d.getMonth()+1)+"-"+pad2(d.getDate());
const backupName=d=>"meet-in-the-middle-backup-"+dayStamp(d)+".json",unreadableName=d=>"meet-in-the-middle-unreadable-"+dayStamp(d)+".txt",icsName=d=>"meet-in-the-middle-"+dayStamp(d)+".ics";
/* ---- calendar file ----
   toIcs(trip,stamp) builds an .ics text from flights and events. It reads an ALLOW list of fields (who, from, to, dates, times, airline, flight number; event name, dates, emoji; person names)
   and nothing else, so fares, prices, booking codes, notes, links and any field added later never reach the file.
   A flight with both times is a timed entry in UTC (localToUtc, the instants the map uses). One time, no time, or an arrival that is not after the take off: an all-day entry that says the times are missing.
   Every text is cleaned (newlines and control characters cannot start a new property), escaped and folded at 75 bytes.
   UID: a hash (not readable) of who, route, dates, times and flight number, plus a count for identical flights, @mitm.invalid. The same flight keeps its UID, so a calendar updates it.
   Changing the date, time, route or number makes a new UID: there is no server, so the old entry stays in the calendar until it is deleted by hand. */
const icsText=s=>String(s??"").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,"").replace(/\r\n|\r|\u0085|\u2028|\u2029/g,"\n").replace(/\t/g," ").replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g,"").replace(/[\\;,]/g,"\\$&").replace(/\n/g,"\\n");
function icsFold(line){const o=[];let cur="",n=0;for(const ch of line){const c=ch.codePointAt(0),b=c<128?1:c<2048?2:c<65536?3:4;if(n+b>75){o.push(cur);cur=" ";n=1}cur+=ch;n+=b}o.push(cur);return o.join("\r\n")}
function icsHash(s){let a=0xdeadbeef,b=0x41c6ce57,c=0x9e3779b9,d=0x85ebca6b;for(let i=0;i<s.length;i++){const k=s.charCodeAt(i);a=Math.imul(a^k,2654435761);b=Math.imul(b^k,1597334677);c=Math.imul(c^k,2246822507);d=Math.imul(d^k,3266489909)}
a=Math.imul(a^(b>>>15),2246822507)^Math.imul(c^(d>>>13),3266489909);b=Math.imul(b^(c>>>15),2246822507)^Math.imul(d^(a>>>13),3266489909);c=Math.imul(c^(d>>>15),2246822507)^Math.imul(a^(b>>>13),3266489909);d=Math.imul(d^(a>>>15),2246822507)^Math.imul(b^(c>>>13),3266489909);
return[a,b,c,d].map(x=>(x>>>0).toString(16).padStart(8,"0")).join("")}
const icsUtc=ms=>new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g,""),icsDay=s=>s.replace(/-/g,""),icsNext=s=>new Date((day(s)+1)*DAY).toISOString().slice(0,10);
const icsWho=(t,w)=>{const nm=i=>{const n=Array.from(String((t.p&&t.p[i]&&t.p[i].n)||(i?"Partner":"You")));return n.length>40?n.slice(0,40).join("")+"…":n.join("")};return w===2?nm(0)+" and "+nm(1):nm(w===0?0:1)};
function toIcs(trip,stamp){const t=trip||{},st=stamp instanceof Date&&isFinite(stamp)?stamp:new Date(),seen=new Map(),L=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Meet in the Middle//Calendar file//EN","CALSCALE:GREGORIAN"],ds="DTSTAMP:"+icsUtc(st.getTime()),
uid=k=>{const j=JSON.stringify(k),n=seen.get(j)||0;seen.set(j,n+1);return"mitm-"+icsHash(j+"#"+n)+"@mitm.invalid"},
add=(id,rows)=>{L.push("BEGIN:VEVENT","UID:"+id,ds);for(const r of rows)if(r)L.push(r);L.push("END:VEVENT")},
tx=(name,v)=>v?name+":"+icsText(v):"",when=(d,h)=>fd(d)+(h?" "+t12(h):"");
for(const l of Array.isArray(t.l)?t.l:[]){if(!l||!dte(l.d))continue;const a=dte(l.a)||l.d,pf=place(l.f),pt=place(l.t),cf=pf?pf.code:String(l.f||""),ct=pt?pt.code:String(l.t||""),
s=l.dt&&l.at&&pf?localToUtc(l.d,l.dt,pf.tz):NaN,e=l.dt&&l.at&&pt?localToUtc(a,l.at,pt.tz):NaN,timed=isFinite(s)&&isFinite(e)&&e>s,no=!timed&&!(l.dt&&l.at),
title=(l.fn?String(l.fn):"Flight")+" "+cf+" to "+ct+" ("+icsWho(t,l.w)+")"+(timed?"":no?" - times missing":" - times do not add up"),
desc=["Who: "+icsWho(t,l.w),l.al?"Airline: "+l.al:"",l.fn?"Flight: "+l.fn:"","Route: "+(pf?pf.city+" ("+pf.code+")":cf)+" to "+(pt?pt.city+" ("+pt.code+")":ct),
"Departs: "+when(l.d,l.dt)+(l.dt?"":" (time missing)"),"Arrives: "+when(a,l.at)+(l.at?"":" (time missing)"),timed?"Times are local to each airport.":no?"Times missing: add them in the app to get exact times.":"The times do not add up (the arrival is not after the take off), so this entry has no times.","Made with Meet in the Middle. Fares, booking codes, notes and links are not included."].filter(Boolean).map(icsText).join("\\n");
add(uid(["f",l.w,l.f,l.t,l.d,a,l.dt||"",l.at||"",l.fn||""]),[timed?"DTSTART:"+icsUtc(s):"DTSTART;VALUE=DATE:"+icsDay(l.d),timed?"DTEND:"+icsUtc(e):"DTEND;VALUE=DATE:"+icsDay(icsNext(a>l.d?a:l.d)),"SUMMARY:"+icsText(title),
"LOCATION:"+icsText(pf?(pf.name?pf.city+" "+pf.name:pf.city)+" ("+pf.code+")":cf),"DESCRIPTION:"+desc])}
for(const v of Array.isArray(t.ev)?t.ev:[]){if(!v||!dte(v.d))continue;const e=dte(v.e)||v.d;
add(uid(["e",v.n||"",v.d,e,v.m||""]),["DTSTART;VALUE=DATE:"+icsDay(v.d),"DTEND;VALUE=DATE:"+icsDay(icsNext(e>v.d?e:v.d)),"SUMMARY:"+icsText([v.m,v.n||"Event"].filter(Boolean).join(" "))])}
L.push("END:VCALENDAR");return L.map(icsFold).join("\r\n")+"\r\n"}
/* the update time to keep: a positive whole-ish number not in the future, otherwise 0 (the caller then uses the time of the restore) */
const bkUpdated=(u,now)=>typeof u==="number"&&isFinite(u)&&u>0&&u<=now?Math.floor(u):0;
/* what a restore leaves out, in words. l is {fl,ev,tx}; past picks "were left out" over "will be left out". "" when nothing is lost. */
function lossText(l,past){if(!l||!(l.fl||l.ev||l.tx))return"";const a=[];if(l.fl)a.push(l.fl+(l.fl===1?" flight":" flights"));if(l.ev)a.push(l.ev+(l.ev===1?" event":" events"));const o=[];
if(a.length)o.push(a.join(" and ")+" could not be read and "+(past?(l.fl+l.ev===1?"was":"were"):"will be")+" left out.");
if(l.tx)o.push(l.tx+(l.tx===1?" text was":" texts were")+" shortened or emptied.");return o.join(" ")+" Keep the file."}
/* never throws. ok: {trips:[{title,updated,data,lost}] already cleaned, skipped}. Entries that cannot be read are counted, never guessed at. */
function parseBackup(text,now){try{if(typeof text!=="string")return{ok:false,message:BK_BAD};if(text.length>BK_MAXBYTES)return{ok:false,message:BK_BIG};
if(text.charCodeAt(0)===0xFEFF)text=text.slice(1);if(!text.trim())return{ok:false,message:"That file is empty."};
let raw;try{raw=JSON.parse(text)}catch(e){return{ok:false,message:BK_BAD}}
if(!plainObj(raw)||raw.format!=="mitm-backup"||typeof raw.version!=="number"||!Number.isInteger(raw.version)||raw.version<1||!Array.isArray(raw.trips))return{ok:false,message:BK_BAD};
if(raw.version>1)return{ok:false,message:"This backup was made by a newer version of the app."};
if(raw.trips.length>BK_MAXTRIPS)return{ok:false,message:"This file has more than "+BK_MAXTRIPS+" trips, so it is not a backup made by this app."};
const trips=[];let skipped=0;
for(const e of raw.trips){if(!isTripEntry(e)){skipped++;continue}
try{const lost={fl:0,ev:0,tx:0},data=clean({...e.data,title:e.title},lost);trips.push({title:data.title,updated:bkUpdated(e.updated,now),data,lost})}catch(x){skipped++}}
if(!trips.length)return{ok:false,message:raw.trips.length?"None of the trips in that file could be read.":"That backup has no trips."};
return{ok:true,trips,skipped}}catch(e){return{ok:false,message:BK_BAD}}}
/* same cleaned content and title is "the same trip", whatever the id and update time. dup: "here" (already saved), "file" (repeated in the file) or "". */
function planRestore(incoming,existing){const seen=new Set();for(const t of existing||[]){if(!plainObj(t)||!plainObj(t.data))continue;try{seen.add(JSON.stringify(clean({...t.data,title:t.title})))}catch(e){}}
return incoming.map(t=>{const k=JSON.stringify(t.data);let dup="";if(seen.has(k))dup="here";else if(seen.has("f"+k))dup="file";if(!dup)seen.add("f"+k);return{...t,dup}})}
/* a trip id not used by any entry of items, counting up from now */
function freshId(items,now){const used=new Set(items.filter(plainObj).map(t=>String(t.id)));let id=now;while(used.has(String(id)))id++;return id}
/* text is the stored text read just now. Gives the new stored text with the new trips appended as copies with new unique ids; nothing is overwritten or removed. No text when there is nothing to add. */
function mergeRestore(text,incoming,now){const st=readStored(text);if(!st.ok)return{ok:false,message:"Your saved trips could not be read, so nothing was added."};
const list=st.items.slice(),used=new Set(list.filter(plainObj).map(t=>String(t.id)));let id=now,added=0;
for(const t of planRestore(incoming,st.items)){if(t.dup)continue;while(used.has(String(id)))id++;used.add(String(id));list.push({id,title:t.title,data:t.data,updated:t.updated||now});added++}
return added?{ok:true,added,text:JSON.stringify(list)}:{ok:true,added:0}}/* Map: the pure maths of the world map. The page only draws. Longitudes are wrapped around a centre so a trip over the date line is drawn the short way. */
/* Phone readability: the map is always drawn vbWidth (900) units wide, so on a 375px phone one unit is 0.42px. This is the font size, in units, that shows at least minPx on screen. It is never below minPx units (a wide screen keeps the old size) and a width that is 0, negative or not a number gives minPx too. */
const labelUnits=(vbWidth,clientWidth,minPx=11)=>{const v=+vbWidth,c=+clientWidth;if(!(v>0&&c>0)||!isFinite(v)||!isFinite(c))return minPx;const u=minPx*v/c;return isFinite(u)?Math.max(minPx,u):minPx};
const mercY=la=>Math.log(Math.tan(Math.PI/4+Math.max(-85,Math.min(85,la))*Math.PI/360));
/* offset in degrees of lon from lon0, in [-180,180) */
function wrapLon(lon,lon0){const d=lon-lon0;if(!Number.isFinite(d))return 0;if(d>=-180&&d<180)return d;return((d+180)%360+360)%360-180}
/* every way to cut the circle at a gap between two longitudes: {gap, c} where c is the centre of the arc that is left. Biggest gap first; on a tie the cut at the date line (no wrap) comes first. */
function arcCenters(lons){const v=(lons||[]).filter(Number.isFinite).map(x=>wrapLon(x,0)).sort((a,b)=>a-b),n=v.length;if(!n)return[{gap:360,c:0}];
const o=[{gap:v[0]+360-v[n-1],c:(v[0]+v[n-1])/2}];for(let i=0;i+1<n;i++){const c=(v[i]+v[i+1]+360)/2;o.push({gap:v[i+1]-v[i],c:c>=180?c-360:c})}
return o.map((x,i)=>({x,i})).sort((a,b)=>b.x.gap-a.x.gap||a.i-b.i).map(e=>e.x)}
/* the centre of the smallest arc that holds every longitude (a trip that does not cross the date line gets exactly its middle) */
function centerLon(lons){return arcCenters(lons)[0].c}
/* places: [{lat,lon}]. x is degrees from lon0, y is Mercator, latitude clamped to 75, never smaller than a 14 degree by .2 window.
   legs (optional): [[placeA,placeB],...]. A flight whose two ends are more than 180 degrees apart on the map has to be drawn in two pieces, so among the centres that
   show the places about equally well (the arc at most 20 degrees wider) the one that splits the fewest flights wins; the smallest arc wins a tie. It depends on places and flights only. */
function mapBounds(places,legs){const ps=(places||[]).filter(p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lon));let lon0=centerLon(ps.map(p=>p.lon));
const ls=(legs||[]).filter(l=>l&&l[0]&&l[1]&&Number.isFinite(l[0].lon)&&Number.isFinite(l[1].lon));
if(ls.length&&ps.length>2){const cs=arcCenters(ps.map(p=>p.lon)),top=cs[0].gap;
const splits=c=>{let n=0;for(const l of ls)if(Math.abs(wrapLon(l[0].lon,c)-wrapLon(l[1].lon,c))>180)n++;return n};
let best=splits(lon0);for(let i=1;i<cs.length&&i<5&&best&&cs[i].gap>=top-20;i++){const s=splits(cs[i].c);if(s<best){best=s;lon0=cs[i].c}}}
let minX=0,maxX=0,minY=0,maxY=0;if(ps.length){const xs=ps.map(p=>wrapLon(p.lon,lon0)),ys=ps.map(p=>mercY(Math.max(-75,Math.min(75,p.lat))));minX=Math.min(...xs);maxX=Math.max(...xs);minY=Math.min(...ys);maxY=Math.max(...ys)}
const MX=.25/(Math.PI/180),MY=.2;if(maxX-minX<MX){const c=(minX+maxX)/2;minX=c-MX/2;maxX=c+MX/2}if(maxY-minY<MY){const c=(minY+maxY)/2;minY=c-MY/2;maxY=c+MY/2}
return{lon0,minX,maxX,minY,maxY}}/* One SVG path for all the land. fx(offset degrees)->x and fy(lat)->y in map units; win is the box a person can ever look at.
   Each ring is made continuous (no jump across the date line) and drawn once in each of 3 neighbouring worlds, so the edge is never bare.
   A ring copy that is wholly outside win is skipped, and so is a point that rounds to the same spot as the one before it. */
function landPath(land,lon0,fx,fy,win){let d="",pts=0,rings=0,skipped=0;const wd=fx(360)-fx(0),xs=[],ys=[];
for(const r of land){const n=r.length>>1;if(n<3)continue;let prev=r[0],o=wrapLon(prev,lon0),mnx=Infinity,mxx=-Infinity,mny=Infinity,mxy=-Infinity;
for(let i=0;i<n;i++){const lo=r[2*i];if(i){let e=lo-prev;if(e>180)e-=360;else if(e<-180)e+=360;o+=e;prev=lo}
const x=fx(o),y=fy(r[2*i+1]);xs[i]=x;ys[i]=y;if(x<mnx)mnx=x;if(x>mxx)mxx=x;if(y<mny)mny=y;if(y>mxy)mxy=y}
if(!(mnx<=mxx&&mny<=mxy)){skipped+=3;continue}
for(let s=-1;s<=1;s++){const ox=s*wd;if(mxx+ox<win.x0||mnx+ox>win.x1||mxy<win.y0||mny>win.y1){skipped++;continue}
let last="",m=0;for(let i=0;i<n;i++){const p=(xs[i]+ox).toFixed(1)+" "+ys[i].toFixed(1);if(p!==last){d+=(m?"L":"M")+p;last=p;m++}}
d+="Z";pts+=m;rings++}}
return{d,pts,rings,skipped}}
