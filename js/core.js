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
function clean(raw){
if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("Not a trip");
const str=(v,n)=>typeof v==="string"||typeof v==="number"?String(v).slice(0,n):"";
const lnk=v=>{const s=str(v,Infinity);return s.length<=4000?s:""};
const own=o=>o&&typeof o==="object"&&!Array.isArray(o)?o:{};
const hex=(v,d)=>typeof v==="string"&&HEXC.test(v)?v:d;
const city=placeKey;
const D=sample().p,DC=["#007afc","#34c759"],DN=["You","Partner"],DE=["🧔","👩"];
const out={title:str(raw.title,1000)||"Our trip",tc:hex(raw.tc,"#d5dae2"),p:[],ev:[],l:[]};
const rp=Array.isArray(raw.p)&&raw.p.length===2?raw.p:null;
out.p=rp?rp.map((p,i)=>{p=own(p);return{n:str(p.n,1000)||DN[i],c:hex(p.c,DC[i]),e:str(p.e,20)||DE[i],h:placeKey(p.h)}}):D.map(p=>({...p,h:""}));
if(Array.isArray(raw.ev))for(const v0 of raw.ev.slice(0,MAXE)){if(!v0||typeof v0!=="object"||Array.isArray(v0))continue;const v=v0,d=dte(v.d);out.ev.push({n:str(v.n,1000),d,e:dte(v.e)||d,m:str(v.m,20)||"📌"})}
if(Array.isArray(raw.l))for(const l0 of raw.l.slice(0,MAXL)){const l=own(l0),f=city(l.f),t=city(l.t),d=dte(l.d);if(![0,1,2].includes(l.w)||!f||!t||!d)continue;
const px=typeof l.px==="number"||(typeof l.px==="string"&&l.px.trim()!=="")?Number(l.px):0,u=lnk(l.u);
out.l.push({w:l.w,f,t,d,a:dte(l.a)||d,dt:tim(l.dt),at:tim(l.at),al:str(l.al,1000),fn:str(l.fn,1000),fare:str(l.fare,1000),px:isFinite(px)&&Math.abs(px)<=1e9?px:0,bk:str(l.bk,1000),note:str(l.note,5000),u})}
return out}
function abs(l,end){const h=hm(end?l.at:l.dt);return day(end?l.a:l.d)*24+(h===null?(end?14:9):h)-C[end?l.t:l.f][2]}
function hrs(l){const d=abs(l,0);let a=abs(l,1);if(a<=d)a=d+2;return a-d}
/* derived(): everything computed from the flight list (reference time zone, each flight's window, order, each person's legs, date range).
   S is changed in place in many places, so the cache is checked against the flights' own values every time it is asked for and
   rebuilt when anything differs. It is never invalidated by hand, so it cannot go stale. Loops over flights should call derived() once. */
let DV=null;
function derived(){const L=S.l,n=L.length;let D=DV;
if(D&&D.L===L&&D.legs.length===n){let ok=true;for(let i=0;i<n;i++){const l=L[i],s=D.sig[i];if(l!==D.legs[i]||l.w!==s[0]||l.f!==s[1]||l.t!==s[2]||l.d!==s[3]||l.a!==s[4]||l.dt!==s[5]||l.at!==s[6]){ok=false;break}}if(ok)return D}
const legs=L.slice(),sig=legs.map(l=>[l.w,l.f,l.t,l.d,l.a,l.dt,l.at]);
let r=0;if(n){let best=day(legs[0].d);r=C[legs[0].f][2];for(const l of legs){const d=day(l.d);if(d<best){best=d;r=C[l.f][2]}}}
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
/* home city: optional, a known city name or "" */
const placeKey=v=>typeof v==="string"&&Object.prototype.hasOwnProperty.call(C,v)?v:"";
const sameCity=(a,b)=>a!==""&&a===b;
const homeOf=i=>placeKey(S.p[i]&&S.p[i].h);
const whereAt=(i,t)=>whereIn(derived(),i,t,homeOf(i));
const needsHome=i=>!homeOf(i)&&!legsOf(i).length&&legsOf(1-i).length>0;
/* daysTogether(): the only place that counts days together. A day counts when both people end it in the same city.
   perDay covers the days a..b (what the strip draws); total counts the trip's own days (the whole flight range, even past the 750-day drawing limit).
   A trip with no flights has no days together. trip is the open trip S. The result is cached on everything it depends on. */
let DTC=null;
function daysTogether(trip,a,b){const D=derived(),h0=homeOf(0),h1=homeOf(1),n=trip.l.length,c=DTC;
if(c&&c.D===D&&c.h0===h0&&c.h1===h1&&c.n===n&&c.a===a&&c.b===b)return c.r;
const f=n?D.full:null,lo=f?Math.min(a,f[0]):a,hi=f?Math.max(b,f[1]):b,perDay=[];let total=0;
/* one pass: for rising t, k = flights that have taken off, q = the first flight not yet landed. The place at the end of a day is the same as whereIn() gives:
   the first flight in the air (its destination), else the last landed flight's destination, else home or the first departure city. Cost: days + flights. */
const walk=(i,h)=>{const L=D.per[i]||[],W=L.map(l=>D.w.get(l));let k=0,q=0;
return t=>{if(!L.length)return h;while(k<W.length&&W[k][0]<=t)k++;while(q<W.length&&W[q][1]<=t)q++;return q<k?L[q].t:k?L[k-1].t:(h||L[0].f)}};
const e0=walk(0,h0),e1=walk(1,h1);
for(let d=lo;d<=hi;d++){const inV=d>=a&&d<=b,inF=f&&d>=f[0]&&d<=f[1];if(!inV&&!inF)continue;
const c0=e0(d+.9999),c1=e1(d+.9999),together=!!n&&sameCity(c0,c1);
if(together&&inF)total++;if(inV)perDay.push({n:d,together,c0,c1})}
const r={perDay,total};DTC={D,h0,h1,n,a,b,r};return r}
/* range(): the days the scrubber, play and the strip cover. Longer than MAXD days is cut to the busiest MAXD-day stretch (stored flights are untouched). */
/* no flights: today..today+7 joined with the event days when that fits in MAXD, otherwise the days from the first event (at least 8, at most MAXD+1) */
function noFl(){const n=Math.floor(Date.now()/DAY),E=S.ev.map(v=>[day(v.d),Math.max(day(v.d),day(v.e||v.d))]).filter(x=>isFinite(x[0])&&isFinite(x[1]));
if(!E.length)return{a:n,b:n+7,cut:false};const lo=Math.min(n,...E.map(x=>x[0])),hi=Math.max(n+7,...E.map(x=>x[1]));
if(hi-lo<=MAXD)return{a:lo,b:hi,cut:false};const a=Math.min(...E.map(x=>x[0])),b=Math.max(...E.map(x=>x[1]),a+7);return b-a>MAXD?{a,b:a+MAXD,cut:true}:{a,b,cut:false}}
function range(){if(!S.l.length){const r=noFl();return[r.a,r.b]}
return derived().rg}
const fmtT=t=>new Date(t*DAY).toLocaleString("en",{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"UTC"});
const iso=n=>new Date(n*DAY).toISOString().slice(0,10);
function arrDate(l){let n=day(l.d);l.a=iso(n);while(abs(l,1)<=abs(l,0)&&n<day(l.d)+2){n++;l.a=iso(n)}}
function span(){const D=derived(),[a,b]=range(),E0=S.ev.map(v=>({v,s0:day(v.d),e0:Math.max(day(v.d),day(v.e||v.d))})).filter(x=>isFinite(x.s0)&&isFinite(x.e0)).sort((p,q)=>p.s0-q.s0);
let a2=Math.min(a,...E0.map(x=>x.s0)),b2=Math.max(b,...E0.map(x=>x.e0)),cut=D.cut;
if(!S.l.length){a2=a;b2=b;cut=noFl().cut}/* no flights: range() already holds the days drawn */
else if(b2-a2>MAXD){a2=a;b2=b;cut=true}/* never draw more than about MAXD days; event bars are clamped to what is drawn */
return{a,b,a2,b2,cut,E0}}
const AL={AC:"Air Canada",DL:"Delta",UA:"United",AA:"American",WN:"Southwest",B6:"JetBlue",AS:"Alaska",F9:"Frontier",NK:"Spirit",WS:"WestJet",BA:"British Airways",AF:"Air France",LH:"Lufthansa"};
const MN="Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec",RMO="(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])",MAXT=200000;
/* every date in the text, in order: {index,end,d}; d is "" for an impossible date. Each word is visited once, so the time stays linear. */
function dates(s){const out=[],tok=/(\d{4}-\d{2}-\d{2})|[a-z]+/gi,mon=new RegExp(MN,"i"),real=new RegExp("^"+RMO,"i"),next=new RegExp("(?:[^\\S\\r\\n]{1,3}|-)"+RMO,"iy");
const mf=/\.?(\s+)(?!\d{4}(?!\d|:\d)|\d{1,2}:\d)(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?/iy;/* after the month: day, year. Never a 4-digit year or a time as the day */
const yr=/\.?(?:(?:,?\s+|-)((?:19|20|21)\d\d|2200)(?!\d|:\d)|-(\d\d)(?![\d:]))/y;/* after a day-first month: 2027 or -27 */
const mk=(y,mo,n)=>{let d=Date.UTC(+y||new Date().getUTCFullYear(),mo,n);if(!y&&d<Date.now()-30*DAY)d=Date.UTC(new Date().getUTCFullYear()+1,mo,n);const x=new Date(d);return x.getUTCMonth()===mo&&x.getUTCDate()===n?x.toISOString().slice(0,10):""};
let end=0;for(let m;m=tok.exec(s);){if(m[1]){end=tok.lastIndex;out.push({index:m.index,end,d:m[1]});continue}
const j=m[0].search(mon);if(j<0)continue;const i=m.index+j,e=tok.lastIndex,mo=MN.split("|").findIndex(x=>x.toLowerCase()===s.slice(i,i+3).toLowerCase()),isM=real.test(m[0]);
mf.lastIndex=e;let f=mf.exec(s);if(f&&!isM&&!f[3]){next.lastIndex=mf.lastIndex;if(next.test(s))f=null}/* "Juneau 5 Feb": the 5 belongs to Feb */
if(isM&&(!f||(/[\r\n]/.test(f[1])&&!f[3]))){/* day-first. The number must stand alone on the same line: not part of a time, price, range or flight number */
const c=s.slice(Math.max(0,m.index-16),m.index),b=c.match(/(\d{1,2})(?:st|nd|rd|th)?(?:[^\S\r\n]{1,3}|-)$/i),p=b?c.slice(0,b.index):"",fl=p.match(/(?:^|\W)([A-Z][A-Z0-9]|[0-9][A-Z])\s?$/);
if(b&&m.index-c.length+b.index>=end&&!/[\w$+]$|\d[:.,\/-]$/.test(p)&&!(fl&&!/^(AM|PM|ON)$/.test(fl[1]))){yr.lastIndex=e;const y=yr.exec(s);
if(y||m[0]!=="may"){end=tok.lastIndex=y?yr.lastIndex:e;out.push({index:m.index-c.length+b.index,end,d:mk(y&&(y[1]||"20"+y[2]),mo,+b[1])});continue}}}
if(f){end=tok.lastIndex=mf.lastIndex;out.push({index:i,end,d:mk(f[3],mo,+f[2])})}}return out}
function parseTxt(t,who){const byCode={};for(const[n,v]of Object.entries(C))byCode[v[3]]=n;
const to24=(h,m,ap)=>{h=+h;if(ap){ap=ap.toLowerCase();if((h>=1&&h<=12)||(h===0&&ap==="am"))h=h%12+(ap==="pm"?12:0);else if(!(ap==="pm"&&h>12&&h<24))return""}return String(h).padStart(2,"0")+":"+m};
const onMo=new RegExp("^(?:[^\\S\\r\\n]{1,3}|-)"+RMO,"i");/* "ON 05 FEB" is a date, not flight ON05 */
const F=[...t.matchAll(/\b([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{2,4})\b/g)].filter(m=>!/^(AM|PM)$/.test(m[1])&&!(m[1]==="ON"&&onMo.test(t.slice(m.index+m[0].length,m.index+m[0].length+16)))),out=[],DS=dates(t);let di=0;
const TR=/\b(\d{1,2}):(\d{2})\s?([AaPp][Mm])?/g;
F.forEach((m,i)=>{const st=m.index,en=i+1<F.length?F[i+1].index:t.length;let ch=t.slice(st,en);while(di<DS.length&&DS[di].index<st)di++;
const here=[];for(let x=di;x<DS.length&&DS[x].index<en;x++)if(DS[x].end<=en)here.push(DS[x]);const t0=[...ch.matchAll(TR)];
if(t0.length>1){const cut=here.find(x=>x.index-st>t0[1].index);if(cut)ch=ch.slice(0,cut.index-st)}
let ap=[...ch.matchAll(/\b[A-Z]{3}\b/g)].map(x=>x[0]).filter(c=>byCode[c]);ap=ap.filter((c,j)=>c!==ap[j-1]);
if(ap.length<2){const pos=[];for(const n of Object.keys(C)){const j=ch.toLowerCase().indexOf(n.toLowerCase());if(j>=0)pos.push([j,C[n][3]])}pos.sort((a,b)=>a[0]-b[0]);ap=pos.map(x=>x[1])}
const tm=[...ch.matchAll(TR)];const own=here.find(x=>!tm.length||x.index-st<tm[0].index);
const prev=DS[di-1]&&DS[di-1].end>st?DS[di-2]:DS[di-1],d=(own||prev||{d:""}).d;/* its own date, else the last one before it */
if(ap.length<2||tm.length<2||!dte(d))return;const px=ch.match(/\$\s?([\d,]+\.\d{2})/);
const l={w:who,f:byCode[ap[0]],t:byCode[ap[1]],d,a:d,dt:to24(tm[0][1],tm[0][2],tm[0][3]),at:to24(tm[1][1],tm[1][2],tm[1][3]),al:AL[m[1]]||"",fn:m[1]+m[2],fare:"",px:px?parseFloat(px[1].replace(/,/g,"")):0,bk:"",note:"",u:""};
if(!tim(l.dt)||!tim(l.at))return;/* an impossible time (24:10, 9:75) or date (2027-99-05) skips this flight */
if(l.f&&l.t&&l.f!==l.t){arrDate(l);out.push(l)}});return out}
const enc=()=>btoa(unescape(encodeURIComponent(JSON.stringify(S)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const dec=h=>JSON.parse(decodeURIComponent(escape(atob(h.replace(/-/g,"+").replace(/_/g,"/")))));
