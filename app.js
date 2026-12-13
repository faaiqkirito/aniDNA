const API='https://graphql.anilist.co',$=s=>document.querySelector(s);
const M='id title{romaji english} coverImage{extraLarge large} genres tags{ name rank } episodes duration seasonYear averageScore studios(isMain:true){nodes{name}}';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rg=(h,a)=>{const n=parseInt(h.slice(1),16);return `rgba(${n>>16},${n>>8&255},${n&255},${a})`};
let S=null,picks=[],R={},slideVer=0,lastImgs=null,drawSeq=0;
const SLIDE_BLOBS=new Map(),SLIDE_JOBS=new Map(),SLIDE_CACHE_MAX=4;
const slideCachePut=(k,b)=>{SLIDE_BLOBS.delete(k);SLIDE_BLOBS.set(k,b);if(SLIDE_BLOBS.size>SLIDE_CACHE_MAX)SLIDE_BLOBS.delete(SLIDE_BLOBS.keys().next().value)};
const LAST=5;

async function gql(query,variables){
 const body=JSON.stringify({query,variables});
 const once=async()=>{
  const ac=new AbortController(),to=setTimeout(()=>ac.abort(),10000);
  try{
   let r;
   try{r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body,signal:ac.signal})}
   catch(e){const x=new Error(ac.signal.aborted?'timeout':'net');x.net=true;throw x}
   let j=null;try{j=await r.json()}catch(e){}
   if(!r.ok||(j&&j.errors)){const x=new Error((j&&j.errors&&j.errors[0].message)||'HTTP '+r.status);x.status=r.status;throw x}
   return j.data;
  }finally{clearTimeout(to)}
 };
 try{return await once()}
 catch(e){
  /* One retry for transient network/5xx errors; validation errors return immediately. */
  if(e.net||e.status>=500){await new Promise(r=>setTimeout(r,450));return once()}
  throw e;
 }
}
const norm=(m,score=0,repeat=0,status='')=>{const c=m.coverImage||{};return{id:m.id,title:m.title&&(m.title.english||m.title.romaji)||'Unknown title',cover:c.extraLarge||c.large||null,thumb:c.large||c.extraLarge||null,alt:c.large||'',genres:m.genres||[],tags:(m.tags||[]).filter(t=>t&&t.name&&(t.rank||0)>=60).map(t=>t.name),eps:m.episodes||0,dur:m.duration||24,year:m.seasonYear||0,avg:m.averageScore||0,studios:(m.studios&&m.studios.nodes||[]).map(n=>n.name),score,repeat,status}};

/* covers: small `large` image in DOM thumbs, extraLarge only for canvas/video */
const hue=i=>(i*47)%360;
const fbDiv=(id,t,c)=>`<div class="${c} fb" style="background:linear-gradient(135deg,hsl(${hue(id)} 70% 38%),hsl(${(hue(id)+60)%360} 70% 16%))"><span>${esc(String(t).slice(0,2))}</span></div>`;
const cov=(p,c='w-full h-full object-cover',hi=false)=>p.cover?`<img src="${esc(p.thumb||p.cover)}" alt="${esc(p.title)}" class="${c}" crossorigin="anonymous" loading="${hi?'eager':'lazy'}" decoding="async"${hi?' fetchpriority="high"':''} data-i="${p.id}" data-t="${esc(p.title)}" data-f="${esc(p.alt)}" onerror="fb(this)">`:fbDiv(p.id,p.title,c);
window.fb=el=>{if(el.dataset.f){const f=el.dataset.f;el.dataset.f='';el.src=f;return}el.outerHTML=fbDiv(+el.dataset.i,el.dataset.t,el.className)};

/* ---------- taste archetypes (Slide 5) — rating style lives separately in RATERS ---------- */
/* [name, emoji, description, aura, genre weights, tag weights, motion family, particle motif]
   Taste = genre share above a typical-fan baseline + AniList tag share (rank ≥ 60). Tags carry the sub-genre
   identity (e.g. Isekai, Shounen) that genres alone can't separate, and no combo pair can dominate. */
const AR=[
['Isekai Strategist','🗡️','You chart new worlds and conquer them with a plan.',['#34d399','#22d3ee'],{Fantasy:1,Adventure:.6},{Isekai:3},'orbit','portal'],
['Mastermind Tactician','🧠','Three moves ahead, always. Plot twists are your comfort food.',['#a855f7','#ec4899'],{Psychological:1.5,Thriller:1.2,Mystery:.8},{Espionage:2,Crime:1},'pulse','network'],
['Soulful Wanderer','🌸','You watch with your whole heart and stay for the quiet moments.',['#fb923c','#f472b6'],{Drama:1,'Slice of Life':1.2},{'Coming of Age':1.5},'rise','petal'],
['Cyberpunk Visionary','🤖','Neon skylines, big ideas, and a soft spot for the future.',['#22d3ee','#d946ef'],{'Sci-Fi':1.2,Mecha:1.4},{Cyberpunk:2},'glitch','glitch'],
['Shonen Vanguard','🔥','Friendship, fire, and a power-up always on the horizon.',['#fb923c','#ef4444'],{Action:1.2,Adventure:.6,Comedy:.4},{Shounen:2,'Super Power':1},'streak','speed'],
['Hopeless Romantic','💘','Every glance is a plot point, and you are here for all of it.',['#ff4d8d','#ffb3c7'],{Romance:1.5,'Slice of Life':.6},{'Love Triangle':2,'Romantic Subtext':1},'rise','heart'],
['Midnight Theorist','🌙','You read the clues, trust the dread, and stay up for the reveal.',['#6366f1','#0ea5e9'],{Horror:1.5,Mystery:1.3},{Detective:1.5,Gore:.5},'drift','fog'],
['Underdog Grinder','🏆','You believe in sweat, rivalry, and the comeback arc.',['#facc15','#f97316'],{Sports:1.6,Drama:.5},{Athletics:2,Competition:1},'rise','ember'],
['Cozy Chaos','☕','Maximum comfort, maximum nonsense, zero regrets.',['#fde047','#4ade80'],{Comedy:1.2,'Slice of Life':1.2},{Parody:1.5},'pop','bubble'],
['Melodic Soul','🎹','You feel every note, and every ending hits twice.',['#38bdf8','#a78bfa'],{Music:1.8,Drama:.6},{Band:1.5,Idols:1},'waves','bar'],
['Cursed Vanguard','⛓️','You live for dark powers, sharp fights, and heavy prices.',['#ef4444','#7c3aed'],{Supernatural:1.2,Action:.6},{Demons:1.5,Gore:1,Revenge:.8},'orbit','chain'],
['Nostalgic Veteran','📼','You were here for the classics, and you still know every opening.',['#f59e0b','#94a3b8'],{},{},'glitch','vhs'],
['Mahou Mystic','✨','Sparkle, symbolism, and a little cosmic magic.',['#f0abfc','#67e8f9'],{'Mahou Shoujo':2,Fantasy:.5,Supernatural:.5},{Magic:1},'orbit','sparkle'],
['Starbound Explorer','🚀','You chase horizons, ruins, and the next big discovery.',['#3b82f6','#22d3ee'],{'Sci-Fi':1.2,Adventure:.8},{Space:2,'Post-Apocalyptic':.8},'streak','star'],
['Dark Fantasy Drifter','🐺','Grim worlds, sharp blades, and beauty in the ruins.',['#be123c','#0f766e'],{Fantasy:.8,Horror:.8,Psychological:.4},{Tragedy:1.2,'Anti-Hero':1},'drift','darkfog'],
['Genre Chameleon','🦎','Your taste has no borders, and you refuse to pick a lane.',['#22d3ee','#a78bfa'],{},{},'orbit','chameleon']
];
/* Share of a typical anime fan's list; a genre above this baseline is a real signal. */
const GPRIOR={Action:.35,Fantasy:.25,Comedy:.25,Drama:.25,Adventure:.25};
/* Rating style is deliberately separate from taste: Slide 4 answers HOW you rate. */
const RATERS={
 hype:{n:'Hype Optimist',e:'🔥',d:'You hit play ready to love it. High scores come easy when a show swings big.',aura:['#f59e0b','#ef4444'],fx:'streak',motif:'ember'},
 chill:{n:'Chill Watcher',e:'😌',d:'Steady scores, no drama. You rate what you finish and move on to the next one.',aura:['#22d3ee','#4ade80'],fx:'drift',motif:'bubble'},
 picky:{n:'Picky Critic',e:'🎯',d:'You make shows earn it. A high score really means something in your list.',aura:['#a78bfa','#f472b6'],fx:'pulse',motif:'target'},
 vibes:{n:'Vibes Only',e:'✨',d:'You mostly watch without scoring. Your taste is read from what you keep, not what you rate.',aura:['#94a3b8','#22d3ee'],fx:'pop',motif:'sparkle'}
};
const GW={Action:1,Drama:1,Comedy:1,Adventure:1,Fantasy:1};
function score(a,sh={},c={}){
 sh=sh||{};c=c||{};
 const[nm,,,,w,tg]=a;let s=0;
 for(const g in w||{})s+=w[g]*Math.max(0,(sh[g]||0)-(GPRIOR[g]??.1));
 for(const t in tg||{})s+=tg[t]*((c.tags||{})[t]||0);
 /* Specialists return the same 0..1 range as normalised taste scores. */
 if(nm==='Nostalgic Veteran')return clamp(((c.pre2010||0)-.3)/.5);
 if(nm==='Genre Chameleon')return c.cham||0;
 return s;
}
const mk=a=>({name:a[0],e:a[1],d:a[2],aura:a[3],fx:a[6]||'pop',motif:a[7]||'sparkle'});
const mkRater=(r,d)=>({n:r.n,e:r.e,d,aura:r.aura,fx:r.fx,motif:r.motif});
function pickRater(ctx){
 const{rated,mean,manual,ratedCount,imp,hiShare=0,loShare=0,pct10=0}=ctx;
 if(!rated){
  const d=imp&&ratedCount?`Only ${ratedCount.toLocaleString('en-US')} rated ${ratedCount===1?'show':'shows'} so far — you’re still going on vibes.`:'Not enough ratings yet — your taste is still forming.';
  return mkRater(RATERS.vibes,d);
 }
 const key=manual?(mean>=82?'hype':mean>=72?'chill':'picky'):((mean>=82||(mean>=74&&hiShare>=.35))?'hype':(mean<68||(mean<=72&&loShare>=.28))?'picky':'chill');
 const r=RATERS[key];
 let d;
 if(manual){
  d=`You picked the ${key==='hype'?'generous':key==='chill'?'chill':'picky'} rating style — ${key==='hype'?'high scores come easily':key==='chill'?'steady and easygoing':'you make shows earn it'}.`;
 }else{
  const base=`${ratedCount.toLocaleString('en-US')} rated · avg ${mean}/100`;
  d=key==='picky'?`${base} · only ${pct10}% got a 10.`:key==='hype'?`${base} · ${Math.round(hiShare*100)}% land 9+.`:`${base} · ${Math.round(loShare*100)}% land 6 or below.`;
 }
 return mkRater(r,d);
}
function era(p){const d={},y={};p.forEach(([a,c])=>{if(!a)return;d[a-a%10]=(d[a-a%10]||0)+c;y[a]=(y[a]||0)+c});const mx=o=>Object.entries(o).sort((a,b)=>b[1]-a[1])[0];const D=mx(d),Y=D&&mx(Object.fromEntries(Object.entries(y).filter(([k])=>k-k%10==D[0])));return D?{dec:D[0]+'s',year:Y[0]}:null}
const shw=n=>n+(n===1?' show':' shows'),hrs=m=>Math.round(m/60).toLocaleString('en-US'),days=m=>(m/1440).toFixed(1);
const personalize=(P,top,er)=>{
 const g=top&&top.g, era=er&&er.dec;
 let tail='';
 if(P.name==='Genre Chameleon')tail=g?` ${g} still edges ahead.`:'';
 else if(P.name==='Nostalgic Veteran')tail=era?` The ${era} are still home turf.`:'';
 else tail=g?` ${g} is your loudest signal${era?`, with the ${era} close behind`:''}.`:'';
 return {...P,d:P.d+tail,base:P.d};
};
const franchiseKey=t=>String(t||'').toLowerCase().replace(/[:\-–—].*$/,'').replace(/\b(season|part|cour|arc|movie|the movie|final season|final|2nd|3rd|4th|5th|ii|iii|iv|v)\b.*$/,'').replace(/\s+/g,' ').trim();
const dedupe=(arr,n=9)=>{
 const out=[],seen=new Set();
 for(const x of arr){const k=franchiseKey(x.title);if(seen.has(k))continue;seen.add(k);out.push(x);if(out.length>=n)break}
 if(out.length<n)for(const x of arr){if(!out.includes(x)){out.push(x);if(out.length>=n)break}}
 return out;
};
function analyze(all,imp,opt,ratedCount=0){
 let cnt={},n,gn,est=false,mins,eps,mean,studio,sN,ry;
  if(imp){const st=imp.st||{};n=gn=st.count||0;(st.genres||[]).forEach(x=>cnt[x.genre]=x.count);
  mins=st.minutesWatched||0;eps=st.episodesWatched||0;mean=Math.round(st.meanScore||0);
  const s0=(st.studios||[])[0];studio=s0&&s0.studio&&s0.studio.name;sN=s0?s0.count:0;ry=(st.releaseYears||[]).map(r=>[r.releaseYear,r.count]);
 }else{n=gn=all.length;all.forEach(a=>(a.genres||[]).forEach(k=>cnt[k]=(cnt[k]||0)+1));
  mins=all.reduce((s,a)=>s+(a.eps||0)*(a.dur||24),0);eps=all.reduce((s,a)=>s+(a.eps||0),0);mean=n?Math.round(all.reduce((s,a)=>s+(a.avg||0),0)/n):0;
  const sc={};all.forEach(a=>(a.studios||[]).slice(0,1).forEach(k=>sc[k]=(sc[k]||0)+1));
  const t=Object.entries(sc).sort((a,b)=>b[1]-a[1])[0];studio=t&&t[0];sN=t?t[1]:0;ry=all.map(a=>[a.year,1]);
  if(opt){if(opt.N){const N=Math.max(n,opt.N),ae=n?all.reduce((s,a)=>s+Math.min(a.eps||12,100),0)/n:12,ad=n?all.reduce((s,a)=>s+(a.dur||24),0)/n:24;eps=Math.max(eps,Math.round(N*ae));mins=Math.max(mins,Math.round(eps*ad));n=N;est=true}mean=opt.rate}
 }
 const denom=gn||1;
 const top=Object.entries(cnt).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([g,c])=>({g,pct:Math.min(100,Math.round(c/denom*100)),share:c/denom,count:c}));
 const sh={};for(const k in cnt)sh[k]=Math.min(1,cnt[k]/denom);
 const tagCounts={};all.forEach(a=>new Set(a.tags||[]).forEach(t=>tagCounts[t]=(tagCounts[t]||0)+1));
 const tags={};for(const t in tagCounts)tags[t]=Math.min(1,tagCounts[t]/Math.max(1,all.length));
 const total=Object.values(cnt).reduce((a,b)=>a+b,0)||1;
 const ps=Object.values(cnt).map(c=>c/total).filter(p=>p>0);
 const ent=-ps.reduce((s,p)=>s+p*Math.log(p),0);
 const eff=Math.exp(ent);
 /* Chameleon needs both range and *no dominant genre* — a 54% top genre is not a chameleon. */
 const topShare=(top[0]?top[0].pct:0)/100;
 const cham=clamp((.42-topShare)/.22)*clamp((eff-6)/3.5);
 const pre2010=ry.reduce((s,[y,c])=>s+(y&&y<2010?c:0),0)/Math.max(1,ry.reduce((s,[y,c])=>s+c,0));
 const er=era(ry),rc=ratedCount||all.filter(x=>x.score>0).length;
 const ratedAll=all.filter(x=>x.score>0);
 const tens=ratedAll.filter(x=>x.score===10).length;
 const hi=ratedAll.filter(x=>x.score>=9).length;
 const lo=ratedAll.filter(x=>x.score<=6).length;
 const pct10=rc?Math.round(tens/rc*100):0,hiShare=rc?hi/rc:0,loShare=rc?lo/rc:0;
 const rewatches=all.reduce((s,x)=>s+(x.repeat||0),0),dropped=(imp&&imp.dropped)||0;
 const rated=imp?(mean>0&&rc>=10):!!opt;
 const ratedMean=imp?Math.round(ratedAll.reduce((sum,x)=>sum+x.score*10,0)/Math.max(1,ratedAll.length)):mean;
 const ctx={er,mean,rated,ratedCount:rc,pre2010,cham,tags,hiShare,loShare,pct10,rewatches,imp:!!imp};
 const raw=AR.map(a=>[a,score(a,sh,ctx)]);
 const mx=Math.max(1e-9,...raw.map(x=>x[1]));
 const hasSignal=raw.some(([,v])=>Number.isFinite(v)&&v>0);
 const rk=raw.map(([a,v])=>{
  const special=a[0]==='Nostalgic Veteran'||a[0]==='Genre Chameleon';
  return [a,!hasSignal?(a[0]==='Genre Chameleon'?1:0):special?(v>0?Math.min(1,v+1e-4):0):v/mx*.999];
 }).sort((x,y)=>y[1]-x[1]);
 const histogram=Array(10).fill(0);ratedAll.forEach(x=>{if(x.score>0)histogram[Math.max(0,Math.min(9,Math.round(x.score)-1))]++});
 const peakScore=histogram.reduce((m,n,i)=>n>histogram[m]?i:m,0)+1;
 const histInsight=rc?`Most common score: ${peakScore}/10 (${histogram[peakScore-1]} ${histogram[peakScore-1]===1?'show':'shows'}).`:'No scored entries yet — the score histogram is still empty.';
 const rater=pickRater({...ctx,mean:ratedMean,manual:!!opt});
 let persona=mk(rk[0][0]),sub=mk(rk[1][0]);
 persona=personalize(persona,top[0],er);
 const ratingNote=opt?`your rating style: ${mean}/100`:rated?`avg ${ratedMean}/100 · ${pct10}% got a 10${rewatches?` · ${rewatches.toLocaleString('en-US')} rewatched`:''}`:imp?`not enough ratings yet${rc?` · ${rc.toLocaleString('en-US')} rated`:''}`:`picks’ avg ${mean}/100 · demo profile`;
  const picks=(imp||!opt)?dedupe(all,9):all.slice(0,9);
 if(!picks.length)picks.push({id:0,title:'Your anime picks',cover:null,thumb:null,alt:'',genres:[],tags:[],eps:0,dur:24,year:0,avg:0,studios:[],score:0,repeat:0});
 const studioShows=studio?dedupe(all.filter(a=>(a.studios||[]).includes(studio)),3):[];
 const eraShows=er?dedupe(all.filter(a=>a.year&&a.year-a.year%10+'s'===er.dec),3):[];
 S={all,picks,top,persona,sub,shows:n,eps,mins,mean,ratedMean,studio:studio||'—',sN,era:er,rater,rated,ratedCount:rc,ratingNote,histogram,histInsight,rewatches,dropped,stats:{pct10,hiShare,loShare,tens,hi,lo},imp,opt:!!opt,est,th:{s:studioShows,e:eraShows}};
 S.receipts=makeReceipts(S);
 renderResult();
 if(innerWidth<1024)$('#result').scrollIntoView({behavior:'smooth'});
}

const score10=p=>p.score?p.score:(p.avg/10).toFixed(1);
/* ---------- data-driven receipts (small contextual one-liners) ---------- */
const GENRE_QUIP={Action:'Peace was never an option.',Adventure:'Plot armour: equipped.',Comedy:'Coping mechanism: activated.',Drama:'Emotionally compromised.',Fantasy:'Reality is a suggestion.',Horror:'Sleep is optional.',Mystery:'Trust issues: acquired.','Slice of Life':'Comfort watch supremacy.',Romance:'The heart wants what it wants.','Sci-Fi':'The future called.',Sports:'The training arc never ends.',Supernatural:'Normal is overrated.','Mahou Shoujo':'Sparkle responsibly.',Music:'Main-character soundtrack.',Mecha:'Big robot hours.',Psychological:'Everything is a clue.'};
function makeReceipts(s){
 const top=s.top[0]||{g:'Anime',pct:0},n=s.shows,h=Math.round(s.mins/60);
 const seed=Math.abs((n*37+s.eps*11+h*7+s.mean*13+top.pct*17+(s.era?parseInt(s.era.dec,10):0))|0);
 const pick=(a,k=0)=>a[(seed+k*7)%a.length];
 const showTxt=n===1?'1 show':n.toLocaleString('en-US')+' shows';
 const showQuip=n>=200?pick(['Certified completionist.','The couch knows you.']):n>=50?pick(['The watchlist is a lifestyle.','A very serious hobby.']):pick(['Quality over quantity.','Curated taste.','Small but mighty.']);
 const genreQuip=GENRE_QUIP[top.g]||pick(['Taste: confirmed.','A very specific lane.','Respect.']);
 /* Era copy must never call the current decade "classic". */
 const dec=s.era?parseInt(s.era.dec,10):0;
 const eraQuip=dec?(dec<2000?pick(['Pre-2000s and proud.','You were here before streaming.','Raised on the originals.']):dec<2010?pick(['The 2000s built you.','DVD-era reflexes, streaming backlog.','A 2000s original.']):dec<2020?pick(['A 2010s kid, and it shows.','Peak 2010s taste.','Raised by simulcasts.']):pick(['You watch what just aired.','Current-season reflexes.','New episodes, opening night.'])):'';
 const core=`${top.g}${s.top[1]?' + '+s.top[1].g:''}`;
 const studio=s.studio&&s.studio!=='—'?s.studio:'';
 const studioLine=studio&&s.era&&studio.length<=18?`${studio} + ${s.era.dec}. ${eraQuip}`:s.era?`${s.era.dec} kid. ${eraQuip}`:`${studio||'Your picks'} built this taste.`;
 const rc=s.ratedCount||0;
 const rateLine=s.opt?`${s.rater.n}. You set the tone at ${s.mean}/100.`:s.rated?`${s.rater.n}. ${s.stats.pct10}% of ${rc.toLocaleString('en-US')} scores are 10s.`:`${s.rater.n}. No scores — all instinct.`;
  return {0:{n:1,text:`${showTxt}. ${showQuip}`},1:{n:2,text:`${top.g} ${top.pct}%. ${genreQuip}`},2:{n:3,text:studioLine},3:{n:4,text:rateLine},4:{n:5,text:`${core} core · ${s.rater.n}.`}};
}

/* ---------- Card (HTML) ---------- */
const tile=(l,v)=>`<div class="rounded-xl bg-white/5 p-3"><p class="text-[10px] uppercase tracking-widest text-white/40">${l}</p><p class="mt-0.5 font-display text-sm font-bold">${esc(v)}</p></div>`;
function renderEmpty(){
 $('#meta').textContent='Your DNA card will appear here';
 const al=$('#archline');if(al){al.classList.add('hidden');al.textContent=''}
 $('#stats').innerHTML=['Anime Watched','Time Watched','Rater Personality','#1 Studio','Peak Era','Avg Score'].map(l=>tile(l,'—')).join('');
 $('#slot').innerHTML=`<div style="width:100%;height:100%;border-radius:6cqw;border:1.5px dashed rgba(255,255,255,.18);background:linear-gradient(160deg,rgba(34,211,238,.08),rgba(167,139,250,.1));padding:6cqw;display:flex;flex-direction:column;align-items:center;text-align:center">
  <div class="font-display grad" style="font-size:3.8cqw;letter-spacing:.35em;font-weight:700">ANIDNA</div>
  <div style="font-size:14cqw;margin-top:8cqw;line-height:1">🧬</div>
  <div class="font-display" style="font-size:6.5cqw;font-weight:700;margin-top:3cqw">Your Anime DNA</div>
  <div style="font-size:3.4cqw;color:#a1a1b5;margin-top:2cqw;line-height:1.45">Import your AniList, pick 5+ favorites, or try the sample.</div>
  <div style="margin-top:auto;width:100%;display:grid;grid-template-columns:repeat(3,1fr);gap:2cqw">${Array.from({length:9},(_,i)=>`<div style="aspect-ratio:1/1.1;border-radius:1.5cqw;background:rgba(255,255,255,.06);animation:pulse2 2.4s ${i*.15}s infinite"></div>`).join('')}</div></div>`;
}
function renderResult(){
 const s=S;
  const scoreVal=s.imp&&!s.rated?'—':(s.imp?s.ratedMean:s.mean)+'/100';
 $('#stats').innerHTML=[['Anime Watched',(s.est?'~':'')+s.shows.toLocaleString('en-US')],[s.imp?'Time Watched':'Est. Time',`${hrs(s.mins)}h · ${days(s.mins)}d`],['Rater Personality',s.rater.n],['#1 Studio',s.studio],['Peak Era',s.era?s.era.dec:'—'],[s.imp?'Mean Score':s.opt?'Your Rating':'Picks’ Community Avg',scoreVal]].map(([l,v])=>tile(l,v)).join('');
 const al=$('#archline');if(al){al.innerHTML=`${s.persona.e} <b>${esc(s.persona.name)}</b> <span class="text-white/45">· runner-up ${s.sub.e} ${esc(s.sub.name)}</span>`;al.classList.remove('hidden')}
 S._im=null;S._retried=false;lastImgs=null;sel=5;slideVer++;SLIDE_BLOBS.clear();SLIDE_JOBS.clear();$('#slot').innerHTML='<canvas id="pv" width="540" height="960" style="width:100%;height:100%;border-radius:6cqw"></canvas>';showSel();
 $('#meta').textContent=s.imp?`@${s.imp.u.name} · full AniList history, top 9 by your score`:'Built from your picks';
 document.querySelectorAll('#result button').forEach(b=>b.disabled=false);
}

/* ---------- Importer ---------- */
const showErr=m=>{const e=$('#err');e.textContent=m||'';e.classList.toggle('hidden',!m)};
async function doImport(){
 const u=$('#user').value.trim().replace(/^@/,'');showErr('');
 if(!u)return showErr('Enter an AniList username first.');
 const b=$('#imp');b.disabled=true;b.textContent='Importing…';
 try{
  const d=await gql(`query($u:String){User(name:$u){name avatar{large} statistics{anime{count episodesWatched minutesWatched meanScore genres(limit:12,sort:COUNT_DESC){genre count meanScore minutesWatched} studios(limit:5,sort:COUNT_DESC){studio{name} count minutesWatched} releaseYears(sort:COUNT_DESC){releaseYear count}}}} MediaListCollection(userName:$u,type:ANIME,status_in:[COMPLETED,CURRENT,REPEATING,DROPPED],sort:SCORE_DESC){lists{entries{score(format:POINT_10) repeat status media{${M}}}}}}`,{u});
   if(!d||!d.User)return showErr(`No AniList user named “${u}” was found. Check the spelling.`);
   const st=d.User.statistics&&d.User.statistics.anime;
   if(!st)return showErr(`Couldn’t read ${u}’s anime statistics. Check that the profile is public.`);
  if(!st.count)return showErr(`${u}’s list has no watched anime yet.`);
  const seen=new Map();let dropped=0;
   ((d.MediaListCollection||{}).lists||[]).forEach(l=>(l.entries||[]).forEach(e=>{
    if(e.status==='DROPPED'||/drop/i.test(l.name||'')){dropped++;return}
    if(e.media)seen.set(e.media.id,norm(e.media,e.score,e.repeat,e.status));
  }));
  const all=[...seen.values()].sort((a,b)=>b.score-a.score||b.avg-a.avg);
  const ratedCount=[...seen.values()].filter(x=>x.score>0).length;
  analyze(all,{u:d.User,st,dropped},null,ratedCount);
 }catch(e){
  showErr(e.net?'Couldn’t reach AniList. Check your connection and try again.'
   :(e.status===404||/not found/i.test(e.message))?`No AniList user named “${u}” was found. Check the spelling.`
   :(e.status===403||/private/i.test(e.message))?`“${u}” has a private profile. Make your list public in AniList settings, or use search instead.`
   :'AniList had a problem handling that request. Please try again shortly.');
 }finally{b.disabled=false;b.textContent='Import'}
}

/* ---------- Search & pick (5+) ---------- */
let qt;
$('#q').addEventListener('input',e=>{clearTimeout(qt);qt=setTimeout(()=>search(e.target.value.trim()),350)});
async function search(q){
 const msg=$('#qmsg'),res=$('#res');res.innerHTML='';
 if(!q){msg.classList.add('hidden');return}
 msg.textContent='Searching…';msg.classList.remove('hidden');
 try{
  const d=await gql(`query($q:String){Page(perPage:8){media(search:$q,type:ANIME,sort:POPULARITY_DESC,isAdult:false){${M}}}}`,{q});
  const list=d.Page.media.map(m=>norm(m));list.forEach(p=>R[p.id]=p);
  if(!list.length){msg.textContent='No results. Try another title.';return}
  msg.classList.add('hidden');
  res.innerHTML=list.map((p,i)=>`<button class="group rounded-xl bg-white/[.04] p-2 text-left ring-1 ring-white/10 transition hover:ring-cyan-400" data-add="${p.id}" title="Add ${esc(p.title)}"><div class="aspect-[5/8] overflow-hidden rounded-lg">${cov(p,'w-full h-full object-cover',i===0)}</div><p class="mt-2 min-h-[2.2rem] px-0.5 text-xs leading-snug text-white/75 line-clamp-2">${esc(p.title)}</p></button>`).join('');
 }catch(e){msg.textContent=e.net?'Couldn’t reach AniList. Check your connection (some sandboxed previews block outside requests).':'Search failed. Please try again.'}
}
$('#res').addEventListener('click',e=>{
 const b=e.target.closest('[data-add]');if(!b)return;const p=R[b.dataset.add];
 if(picks.some(x=>x.id===p.id))return toast('Already in your picks');
 picks.push(p);renderPicks();
});
function renderPicks(){
 $('#cnt').textContent=picks.length+' picked';$('#gen').disabled=picks.length<5;
 $('#gen').textContent=picks.length<5?`Pick ${5-picks.length} more to generate`:'Generate my DNA';
 $('#picks').innerHTML=picks.map((p,i)=>`<li class="glass !rounded-xl flex items-center gap-3 p-2.5">${i?`<span class="w-5 text-center text-xs text-white/40">${i+1}</span>`:'<span class="gold w-5 rounded-full py-0.5 text-center text-[10px] font-bold">#1</span>'}<div class="h-14 w-10 shrink-0 overflow-hidden rounded-md">${cov(p,'w-full h-full object-cover',i===0)}</div><span class="flex-1 text-sm font-medium leading-tight">${esc(p.title)}</span>
 <span class="flex shrink-0 items-center gap-1"><button class="ib" data-mv="${i},-1" ${i?'':'disabled'} aria-label="Move up">↑</button><button class="ib" data-mv="${i},1" ${i<picks.length-1?'':'disabled'} aria-label="Move down">↓</button><button class="ib !text-rose-400" data-rm="${i}" aria-label="Remove">✕</button></span></li>`).join('')||'<li class="text-sm text-white/40">Nothing picked yet.</li>';
 renderChips();
}
$('#picks').addEventListener('click',e=>{
 const m=e.target.closest('[data-mv]'),r=e.target.closest('[data-rm]');
 if(m){const[i,d]=m.dataset.mv.split(',').map(Number);[picks[i],picks[i+d]]=[picks[i+d],picks[i]]}
 else if(r)picks.splice(+r.dataset.rm,1);else return;
 renderPicks();
});
$('#gen').onclick=()=>analyze(picks.slice(),null,{N:MW===null?0:[12,40,105,200][MW],rate:MR});

/* ---------- Sample ---------- */
const SAMPLE=[
 [16498,'Attack on Titan',['Action','Drama','Fantasy','Mystery'],25,24,2013,85,'Wit Studio'],
 [1535,'Death Note',['Mystery','Psychological','Supernatural','Thriller'],37,23,2006,84,'Madhouse'],
 [101348,'Vinland Saga',['Action','Adventure','Drama'],24,24,2019,87,'Wit Studio'],
 [113415,'Jujutsu Kaisen',['Action','Drama','Fantasy','Supernatural'],24,24,2020,85,'MAPPA'],
 [11757,'Sword Art Online',['Action','Adventure','Fantasy','Romance','Sci-Fi'],25,24,2012,71,'A-1 Pictures'],
 [5114,'Fullmetal Alchemist: Brotherhood',['Action','Adventure','Drama','Fantasy'],64,24,2009,90,'Bones'],
 [9253,'Steins;Gate',['Drama','Sci-Fi','Thriller'],24,24,2011,88,'White Fox'],
 [101922,'Demon Slayer',['Action','Fantasy','Supernatural'],26,23,2019,83,'ufotable'],
 [1,'Cowboy Bebop',['Action','Adventure','Drama','Sci-Fi'],26,24,1998,86,'Sunrise']
].map(([id,title,genres,eps,dur,year,avg,st])=>({id,title,genres,eps,dur,year,avg,studios:[st],cover:null,alt:'',score:0}));
$('#sample').onclick=async()=>{
 const b=$('#sample'),data=SAMPLE.map(p=>({...p}));b.disabled=true;
 analyze(data,null);$('#meta').textContent='Sample profile · loading cover art…';
 try{
  const d=await gql(`query($ids:[Int]){Page(perPage:9){media(id_in:$ids,type:ANIME){${M}}}}`,{ids:data.map(p=>p.id)});
  d.Page.media.forEach(m=>{const p=data.find(x=>x.id===m.id);if(p){const n=norm(m);p.cover=n.cover;p.thumb=n.thumb;p.alt=n.alt}});
  const ims=await Promise.all(data.map(p=>loadImg([p.cover,p.alt])));
  data.forEach((p,i)=>{if(ims[i])p.cover=ims[i].orig});
  if(S&&S.all===data)renderResult();
 }catch(e){}
 if(S&&S.all===data)$('#meta').textContent='Sample profile';
 b.disabled=false;
};
$('#imp').onclick=doImport;$('#user').addEventListener('keydown',e=>e.key==='Enter'&&doImport());

/* ---------- Story reel (6 slides) ---------- */
const DUR=5000;let si=0,el=0,paused=false,tm=null,fitT=0;
const L=(i,c,h)=>`<div class="st ${c}" style="--d:${(i*.14).toFixed(2)}s">${h}</div>`;
const cn=n=>`<span data-n="${n}">0</span>`;
/* Live entrances share the canvas motion families 1:1. */
const MOTION_CLASS={rise:'riseIn',drift:'driftIn',pulse:'pulseIn',orbit:'orbitIn',streak:'streakIn',glitch:'glitchIn',waves:'wavesIn',pop:'popIn'};
const thumbs=a=>a.length?`<div class="mt-3 flex justify-center gap-2">${a.map(x=>`<div class="h-16 w-11 overflow-hidden rounded-md ring-1 ring-white/20">${cov(x)}</div>`).join('')}</div>`:'';
function slideHTML(i){
  const s=S,o=s.picks[0],r=s.rater,a=s.imp&&s.imp.u,[c1,c2]=s.persona.aura,[r1,r2]=r.aura;
 const au=(sz,top,cols1=c1,cols2=c2)=>`<div class="aura" style="--s:${sz};${top?'top:'+top+';':''}background:conic-gradient(${cols1},${cols2},${cols1})"></div>`;
  return [
   `<div class="sl">${L(0,'lab','YOUR ANIME DNA'+(a?' · @'+esc(a.name):''))}${a&&a.avatar&&a.avatar.large?L(1,'mt-4',`<img src="${esc(a.avatar.large)}" alt="" class="h-14 w-14 rounded-full object-cover ring-2 ring-cyan-400" crossorigin="anonymous" onerror="this.remove()">`):''}${L(2,'big grad mt-4',cn(s.shows))}${L(3,'mt-1 text-2xl font-display font-semibold','shows watched')}${L(4,'mt-7 grid w-full grid-cols-2 gap-4',`<div><p class="font-display text-4xl font-bold">${cn(s.eps)}</p><p class="mt-1 text-sm font-semibold tracking-widest text-white/65">EPISODES</p></div><div><p class="font-display text-4xl font-bold">${cn(Math.round(s.mins/60))}</p><p class="mt-1 text-sm font-semibold tracking-widest text-white/65">HOURS</p></div>`)}${L(5,'chip mt-6',`<span data-days="${s.mins/1440}">0.0</span> days of your life`)}${s.imp?'':L(6,'mt-3 text-sm text-white/60','estimated from your picks')}</div>`,
   `<div class="sl">${L(0,'lab','TOP GENRES')}<div class="mt-8 w-full space-y-6 text-left">${s.top.map((t,k)=>L(k+1,'',`<div class="flex items-baseline justify-between font-display text-2xl font-bold"><span>${esc(t.g)}</span><span class="text-accent">${t.pct}%</span></div><div class="mt-2 h-4 rounded-full bg-white/10"><div class="bar" style="width:${(t.share*100).toFixed(4)}%"></div></div><p class="mt-1 text-right text-xs text-white/50">${t.count?t.count.toLocaleString('en-US')+' shows':''}</p>`)).join('')}</div></div>`,
  `<div class="sl">${L(0,'lab','STUDIO &amp; ERA')}<div class="mt-8 w-full space-y-4">${L(1,'glass p-5',`<p class="text-sm font-semibold tracking-widest text-white/65">#1 STUDIO</p><p class="mt-1 font-display grad text-4xl font-bold leading-tight">${esc(s.studio)}</p><p class="mt-1 text-base text-white/70">${s.sN?shw(s.sN):'&nbsp;'}</p>${thumbs(s.th.s)}`)}${L(2,'glass p-5',`<p class="text-sm font-semibold tracking-widest text-white/65">PEAK ERA</p><p class="mt-1 font-display grad text-5xl font-bold">${s.era?s.era.dec:'—'}</p><p class="mt-1 text-base text-white/70">${s.era?'most-watched year: '+s.era.year:'&nbsp;'}</p>${thumbs(s.th.e)}`)}</div></div>`,
   `<div class="sl">${au('100%','18%',r1,r2)}${L(0,'lab','RATING PERSONALITY')}<div class="st mt-3 text-5xl" style="--d:.1s;animation-name:${MOTION_CLASS[r.fx]||'popIn'}">${r.e}</div>${L(2,'mt-1 font-display grad text-4xl font-bold',r.n)}${L(3,'mt-1 max-w-[19rem] text-balance text-base text-white/80 leading-snug',r.d)}${L(5,'lab mt-5','#1 OBSESSION')}${L(6,'mt-3',`<div class="relative">${au('230%',null,r1,r2)}<div class="shine relative w-28 aspect-[2/3] rounded-xl ring-2 ring-white/30">${cov(o)}</div></div>`)}${L(7,'mt-3 font-display text-xl font-bold leading-tight',esc(o.title))}${L(8,'mt-1 text-base font-bold text-accent',`★ ${score10(o)} / 10`)}</div>`,
    `<div class="sl">${au('90%','40%')}${L(0,'lab','YOUR ARCHETYPE')}<div class="st mt-6 text-8xl" style="--d:.2s;animation-name:${MOTION_CLASS[s.persona.fx]||'popIn'}">${s.persona.e}</div>${L(3,'mt-4 font-display text-5xl font-bold leading-tight',`<span style="background:linear-gradient(90deg,${c1},${c2});-webkit-background-clip:text;background-clip:text;color:transparent">${s.persona.name}</span>`)}${L(4,'mt-4 max-w-[19rem] text-lg text-white/85',s.persona.d)}${L(5,'chip mt-5',`${s.top[0]?s.top[0].g:'Anime'}${s.top[1]?' + '+s.top[1].g:''} core · ${r.n}`)}${L(6,'chip mt-3 text-sm',`Secondary: ${s.sub.e} ${s.sub.name}`)}</div>`,
  `<div class="sl sl-final"><div style="width:100%"><canvas id="c5" width="540" height="960" style="width:100%;border-radius:14px"></canvas></div></div>`
  ][i].replace('<div class="sl"',`<div class="sl" style="--accent:${c1};--accent2:${c2}" data-slide="${i+1}/6"`);
}
function paint(){
 const bars=$('#bars');if(!bars)return;
 if(bars.children.length!==6)bars.innerHTML='<div class="h-1 flex-1 rounded bg-white/25 overflow-hidden"><div class="h-full bg-white" style="width:0%"></div></div>'.repeat(6);
 const pct=Math.min(100,el/DUR*100);
 for(let i=0;i<6;i++){const w=bars.children[i]&&bars.children[i].firstElementChild;if(w)w.style.width=(i<si?100:i===si?pct:0)+'%'}
}
function countUp(){document.querySelectorAll('#sl [data-n]').forEach(e=>{const n=+e.dataset.n,t0=performance.now();(function f(t){const k=Math.min(1,(t-t0)/1300);e.textContent=Math.round(n*(1-(1-k)**3)).toLocaleString('en-US');if(k<1)requestAnimationFrame(f)})(t0)});document.querySelectorAll('#sl [data-days]').forEach(e=>{const n=+e.dataset.days,t0=performance.now();(function f(t){const k=Math.min(1,(t-t0)/1300);e.textContent=(n*(1-(1-k)**3)).toFixed(1);if(k<1)requestAnimationFrame(f)})(t0)})}
function storyReceipt(n){
 const rc=$('#rcpt');if(!rc)return;
 const r=S&&S.receipts&&S.receipts[n];
 if(!r){rc.classList.add('hidden');rc.innerHTML='';return}
 rc.style.color=S.persona.aura[0];
 rc.innerHTML=`<div class="rcl">RECEIPT 0${r.n}</div><p>${esc(r.text)}</p>`;
 rc.style.bottom=($('#sbar').offsetHeight+14)+'px';
 rc.classList.remove('hidden');
}
function go(n){
 if(n<0)n=0;if(n>LAST)return;si=n;el=n===LAST?DUR:0;
 cancelC5();
 $('#sl').innerHTML=slideHTML(si);paint();countUp();
 storyReceipt(si);fitSlide();
 clearTimeout(fitT);fitT=setTimeout(()=>{if(si===n&&!$('#story').classList.contains('hidden'))fitSlide()},120);
 if(si<LAST)startFx();else{stopFx();startC5()}
}
function play(){
 si=0;paused=false;$('#pz').textContent='❚❚';
 if(FX_REDUCED&&!play._rm){play._rm=1;toast('Animations reduced by your device’s Reduce Motion setting')}
 $('#story').classList.replace('hidden','flex');go(0);clearInterval(tm);
 tm=setInterval(()=>{if(paused||si===LAST)return;el+=50;paint();if(el>=DUR)go(si+1)},50)}
function closeStory(){clearInterval(tm);stopFx();cancelC5();$('#story').classList.replace('flex','hidden')}
let fxRAF=0,fxT0=0,fxLast=0,c5RAF=0;
function stopFx(){
 if(fxRAF)cancelAnimationFrame(fxRAF);fxRAF=0;
 const cv=$('#fx');if(cv){const c=cv.getContext('2d');c.clearRect(0,0,cv.width,cv.height)}
}
function cancelC5(){if(c5RAF)cancelAnimationFrame(c5RAF);c5RAF=0}
/* Final slide is a 9:16 canvas, so animate its own entrance instead of the (hidden) FX layer. */
function startC5(){
 const cv=$('#c5');if(!cv)return;
 const ctx=cv.getContext('2d');
 cancelC5();
 getImgs().then(im=>{
  if(!cv.isConnected||si!==LAST)return;
   const t0=performance.now(),dur=1200;let last=0;
  const loop=t=>{
   if(!cv.isConnected||si!==LAST){c5RAF=0;return}
   if(t-last<33){c5RAF=requestAnimationFrame(loop);return}
   last=t;
    const elapsed=t-t0,p=Math.min(1,elapsed/dur);
     drawSlide(ctx,540,960,5,p,im,(elapsed/7000)%1,true);
    c5RAF=requestAnimationFrame(loop);
  };
   drawSlide(ctx,540,960,5,0,im,0,true);
  c5RAF=requestAnimationFrame(loop);
 }).catch(()=>{});
}
const FX_LOW=!!((navigator.deviceMemory&&navigator.deviceMemory<=4)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4));
function startFx(){
 stopFx();
 if(FX_REDUCED||!S)return;
 const cv=$('#fx');if(!cv)return;
 const r=cv.getBoundingClientRect(),dpr=Math.min(FX_LOW?1.25:2,window.devicePixelRatio||1);
 cv.width=Math.max(1,Math.round(r.width*dpr));cv.height=Math.max(1,Math.round(r.height*dpr));
 const ctx=cv.getContext('2d');
 fxT0=fxLast=performance.now();
 const loop=t=>{
  fxRAF=requestAnimationFrame(loop);
  if(t-fxLast<33)return;          /* cap decorative FX at ~30fps */
  fxLast=t;
  const p=((t-fxT0)%7000)/7000;
  ctx.clearRect(0,0,cv.width,cv.height);
  const theme=si===3?S.rater:S.persona;
  const mode=si===4?'bold':si===3?'rating':si===2?'studio':si===1?'genres':'bg';
  fxLayer(ctx,cv.width,cv.height,p,theme,mode);
 };
 fxRAF=requestAnimationFrame(loop);
}

/* ---------- Unified slide renderer (PNG, preview & video) ---------- */
if(!CanvasRenderingContext2D.prototype.roundRect)CanvasRenderingContext2D.prototype.roundRect=function(x,y,w,h,r){r=Math.min(r,w/2,h/2);this.moveTo(x+r,y);this.arcTo(x+w,y,x+w,y+h,r);this.arcTo(x+w,y+h,x,y+h,r);this.arcTo(x,y+h,x,y,r);this.arcTo(x,y,x+w,y,r);this.closePath()};
const ua=navigator.userAgent,inApp=/Instagram|FBAN|FBAV|Line|Snapchat/i.test(ua),mobile=/Android|iPhone|iPad|iPod/i.test(ua)||(navigator.maxTouchPoints>1&&/Mac/.test(navigator.platform));
let sel=5,VC=null;
/* Canvas/video image loader: one direct AniList CDN request with a short timeout.
   AniList sends CORS + Vary: origin, so the browser cache is reused. No dead proxy hops. */
const IMG_CACHE=new Map(),IMG_INFLIGHT=new Map(),IMG_CACHE_MAX=72;
const imgCachePut=(k,v)=>{if(!k)return;IMG_CACHE.delete(k);IMG_CACHE.set(k,v);if(IMG_CACHE.size>IMG_CACHE_MAX)IMG_CACHE.delete(IMG_CACHE.keys().next().value)};
const imgTry=(src,ms)=>new Promise(res=>{
 let done=false,t=null,i=null;
 const finish=v=>{if(done)return;done=true;if(t)clearTimeout(t);if(i){i.onload=i.onerror=null;if(!v){try{i.removeAttribute('src')}catch(e){}}}res(v)};
 i=new Image();i.crossOrigin='anonymous';i.decoding='async';
 t=setTimeout(()=>finish(null),ms);
 i.onload=()=>finish(i);i.onerror=()=>finish(null);
 try{i.src=src}catch(e){finish(null)}
});
const imgLoad=(u,ms=1600)=>{
 if(!u)return Promise.resolve(null);
 if(IMG_CACHE.has(u))return Promise.resolve(IMG_CACHE.get(u));
 if(IMG_INFLIGHT.has(u))return IMG_INFLIGHT.get(u);
 const p=imgTry(u,ms).then(im=>{if(im){im.orig=u;imgCachePut(u,im)}return im}).catch(()=>null).then(im=>{IMG_INFLIGHT.delete(u);return im});
 IMG_INFLIGHT.set(u,p);return p;
};
const loadImg=async urls=>{
 const list=[].concat(urls).filter(Boolean);
 for(let i=0;i<list.length;i++){const im=await imgLoad(list[i],i?1200:1600);if(im)return im}
 return null;
};
/* Never let one broken cover block the rest of the card. */
const loadAll=arr=>Promise.allSettled(arr.map(x=>loadImg([x.cover,x.alt]))).then(r=>r.map(x=>x.status==='fulfilled'?x.value:null));
const getImgs=()=>{
 if(S._im)return S._im;
 const p=(async()=>{
  const av=S.imp&&S.imp.u&&S.imp.u.avatar&&S.imp.u.avatar.large;
  const [p,s,e,a]=await Promise.all([loadAll(S.picks),loadAll(S.th.s),loadAll(S.th.e),av?loadImg([av]):Promise.resolve(null)]);
  p.s=s;p.e=e;p.a=a;return p;
 })().catch(()=>null);
 S._im=p;
 p.then(im=>{
  if(!S._retried&&im&&im.some(x=>!x)){
   S._retried=true;
   setTimeout(()=>{
    if(S._im===p&&S&&$('#story').classList.contains('hidden')&&$('#pv')){S._im=null;showSel()}
   },2200);
  }
 }).catch(()=>{});
 return p;
};
function wrap(c,t,w){const out=[];let l='';t.split(' ').forEach(x=>{const n=l?l+' '+x:x;if(c.measureText(n).width>w&&l){out.push(l);l=x}else l=n});out.push(l);return out}
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),seg=(p,a,b)=>1-(1-clamp((p-a)/(b-a)))**3,bo=x=>{x=clamp(x);return 1+2.70158*(x-1)**3+1.70158*(x-1)**2};

/* ---------- shared motion families (8) — CSS and canvas use the same names ---------- */
const RMQ=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
let FX_REDUCED=!!(RMQ&&RMQ.matches);
if(RMQ&&RMQ.addEventListener)RMQ.addEventListener('change',e=>{
 FX_REDUCED=e.matches;
 if(FX_REDUCED)stopFx();
 else if(S&&!$('#story').classList.contains('hidden')&&si<LAST)startFx();
});
const fxRnd=(i,s=1)=>{const x=Math.sin(i*127.1+s*311.7)*43758.5453;return x-Math.floor(x)};
function fxEntrance(fam,p){
 const e=seg(p,.03,.32),b=Math.max(.001,bo((p-.03)/.3));
 switch(fam){
  case 'rise':return{dx:0,dy:18*(1-e),rot:-.12*(1-e),sc:.55+.45*e,sy:1};
  case 'drift':return{dx:0,dy:8*(1-e),rot:.04*(1-e),sc:.82+.18*e,sy:1};
  case 'pulse':return{dx:0,dy:0,rot:1.6*(1-e),sc:1.75-.75*e,sy:1};
  case 'orbit':return{dx:0,dy:8*(1-e),rot:-.55*(1-e),sc:.35+.65*e,sy:1};
  case 'streak':return{dx:-26*(1-e),dy:0,rot:-.22*(1-e),sc:.65+.35*e,sy:1};
  case 'glitch':return{dx:(1-e)*Math.sin(p*46)*4,dy:0,rot:0,sc:.7+.3*e,sy:1};
  case 'waves':return{dx:0,dy:6*(1-e),rot:0,sc:.85+.15*e,sy:.45+.55*e};
  default:return{dx:0,dy:4*(1-e),rot:-.12*(1-e),sc:b,sy:1};
 }
}
/* One backdrop per family; motif changes the particle shape, not the motion language.
   mode adds slide-specific accents (genres / studio / rating / archetype / grid). */
function fxLayer(c,w,h,p,theme,mode){
 if(FX_REDUCED)return;
 const u=w/100,[a,b]=theme.aura,fam=theme.fx||'pop',motif=theme.motif||'sparkle',bold=mode==='bold',e=bold?seg(p,.02,.55):1;
 const FA=mode==='grid'?.55:bold?1.22:.82,FW=1.15;
 const al=v=>(bold?v*e:v)*FA;
 const dot=(x,y,r,col,alpha)=>{c.beginPath();c.arc(x*u,y*u,Math.max(.1,r*1.12)*u,0,7);c.fillStyle=rg(col,alpha);c.fill()};
 const ring=(x,y,r,col,alpha,lw=.42,dash,off=0)=>{c.beginPath();if(dash){c.setLineDash(dash.map(v=>v*u));c.lineDashOffset=off*u}c.arc(x*u,y*u,Math.max(.1,r)*u,0,7);c.strokeStyle=rg(col,alpha);c.lineWidth=lw*FW*u;c.stroke();c.setLineDash([]);c.lineDashOffset=0};
 const line=(x1,y1,x2,y2,col,alpha,lw=.34)=>{c.beginPath();c.moveTo(x1*u,y1*u);c.lineTo(x2*u,y2*u);c.strokeStyle=rg(col,alpha);c.lineWidth=lw*FW*u;c.stroke()};
 const heart=(x,y,s,col,alpha,rot=0)=>{c.save();c.translate(x*u,y*u);c.rotate(rot);c.scale(s*u,s*u);c.beginPath();c.moveTo(0,.35);c.bezierCurveTo(-.62,-.12,-.62,-.78,-.12,-.62);c.bezierCurveTo(-.04,-.59,0,-.5,0,-.5);c.bezierCurveTo(0,-.5,.04,-.59,.12,-.62);c.bezierCurveTo(.62,-.78,.62,-.12,0,.35);c.fillStyle=rg(col,alpha);c.fill();c.restore()};
 const star=(x,y,s,col,alpha,rot=0)=>{c.save();c.translate(x*u,y*u);c.rotate(rot);c.beginPath();for(let i=0;i<8;i++){const r=i%2?s*.34:s,ang=i*Math.PI/4;c.lineTo(Math.cos(ang)*r*u,Math.sin(ang)*r*u)}c.closePath();c.fillStyle=rg(col,alpha);c.fill();c.restore()};
 const petal=(x,y,s,col,alpha,rot=0)=>{c.save();c.translate(x*u,y*u);c.rotate(rot);c.beginPath();c.ellipse(0,0,s*u,s*.42*u,0,0,7);c.fillStyle=rg(col,alpha);c.fill();c.restore()};
 const bubble=(x,y,r,col,alpha)=>{ring(x,y,r,col,alpha,.32);dot(x-r*.3,y-r*.3,Math.max(.25,r*.22),col,alpha*.8)};
 const embers=(n=20)=>{for(let i=0;i<n;i++){const y=108-((fxRnd(i,5)+p*.6)%1)*104,x=8+fxRnd(i,6)*84+Math.sin(p*3+i)*2,sz=.35+fxRnd(i,7)*.9;dot(x,y,sz,i%3?a:b,al(.11+.2*(1-fxRnd(i,8))))}};
 const confetti=(n=22,up=true)=>{for(let i=0;i<n;i++){const q=(fxRnd(i,24)+p*.6)%1,y=up?110-q*116:q*116-5,x=6+fxRnd(i,25)*88+Math.sin(p*4+i)*3;c.save();c.translate(x*u,y*u);c.rotate(p*4+i);c.fillStyle=rg(i%3?a:i%3===1?b:'#ffffff',al(.27));c.fillRect(-.8*u,-.4*u,1.6*u,.8*u);c.restore()}};
 c.save();
 if(fam==='rise'){
  const n=motif==='heart'?12:motif==='ember'?20:motif==='confetti'?22:16;
  for(let i=0;i<n;i++){
   const q=(fxRnd(i,3)+p*.55)%1,y=108-q*116,x=8+fxRnd(i,4)*84+Math.sin(p*5+i*1.7)*5;
   if(motif==='heart')heart(x,y,1.1+fxRnd(i,15)*1.1,i%2?a:b,al(.24),Math.sin(p*3+i)*.25);
   else if(motif==='ember')dot(x,y,.35+fxRnd(i,7)*.9,i%3?a:b,al(.12+.22*(1-q)));
   else if(motif==='confetti'){c.save();c.translate(x*u,y*u);c.rotate(p*4+i);c.fillStyle=rg(i%3?a:i%3===1?b:'#fff',al(.28));c.fillRect(-.8*u,-.4*u,1.6*u,.8*u);c.restore()}
   else petal(x,y,1.2+fxRnd(i,5)*1.6,i%2?a:b,al(.27),p*2+i);
  }
 }
 else if(fam==='drift'){
  for(let i=0;i<3;i++){const x=20+i*30+Math.sin(p*2+i)*10,y=30+i*22+Math.cos(p*1.7+i)*8,r=42,g=c.createRadialGradient(x*u,y*u,0,x*u,y*u,r*u);g.addColorStop(0,rg(i%2?a:b,al(.12)));g.addColorStop(1,rg(i%2?a:b,0));c.fillStyle=g;c.fillRect(0,0,w,h)}
  if(motif==='bubble')for(let i=0;i<12;i++){const y=105-((fxRnd(i,16)+p*.5)%1)*100,x=8+fxRnd(i,17)*84+Math.sin(p*3+i)*3;bubble(x,y,.8+fxRnd(i,18)*2,i%2?a:b,al(.18))}
  if(motif==='darkfog')embers(12);
 }
 else if(fam==='pulse'){
  if(motif==='network'){
   const ns=Array.from({length:10},(_,i)=>({x:10+fxRnd(i,1)*80,y:16+fxRnd(i,2)*64}));
   for(let i=0;i<ns.length;i++)for(let j=i+1;j<ns.length;j++){const dx=ns[i].x-ns[j].x,dy=ns[i].y-ns[j].y;if(dx*dx+dy*dy<900)line(ns[i].x,ns[i].y,ns[j].x,ns[j].y,i%2?a:b,al(.045))}
   ns.forEach((n,i)=>{dot(n.x,n.y,1.1,i%2?a:b,al(.22));if(i%3===0)ring(n.x,n.y,3+Math.sin(p*4+i),a,al(.1),.25)});
  }else{
   const cy=bold?65:58,spin=p*Math.PI*2;
   for(let i=0;i<3;i++){const pulse=Math.sin(spin+i*1.7);ring(50,cy,18+i*12+pulse*1.5,a,al(.16+.062*Math.sin(spin+i)),.45,[2,3],-p*(i===2?26:10))}
   line(50,cy,50+Math.cos(spin)*40,cy+Math.sin(spin)*40,a,al(.22),.4);
   line(50,cy,50+Math.cos(spin+Math.PI)*40,cy+Math.sin(spin+Math.PI)*40,a,al(.08),.3);
   const gap=12+Math.sin(p*Math.PI*4)*1.8,far=30+Math.sin(p*Math.PI*4)*1.8;
   line(20,cy,38,cy,a,al(.28));line(62,cy,80,cy,a,al(.28));
   line(50,cy-far,50,cy-gap,a,al(.28));line(50,cy+gap,50,cy+far,a,al(.28));
   dot(50,cy,1.1+.45*Math.abs(Math.sin(p*Math.PI*6)),b,al(.4));
  }
 }
 else if(fam==='orbit'){
  if(motif==='chain'){
   for(let i=0;i<7;i++){const x=10+i*12,y=30+Math.sin(i*1.4+p*3)*6;c.save();c.translate(x*u,y*u);c.rotate((i%2?.6:-.6)+p*.2);c.beginPath();c.ellipse(0,0,3.6*u,1.9*u,0,0,7);c.strokeStyle=rg(i%2?a:b,al(.17));c.lineWidth=.6*u;c.stroke();c.restore()}
  }else if(motif==='sparkle'){
   ring(50,bold?88:58,bold?18:27,a,al(.14),.38,[2,3]);
   for(let i=0;i<18;i++)star(fxRnd(i,26)*100,8+fxRnd(i,27)*138,.8+fxRnd(i,28)*1.8,i%2?a:b,al(.15+.17*Math.abs(Math.sin(p*8+i))),p*2+i);
  }else if(motif==='chameleon'){
   for(let i=0;i<3;i++){const x=32+Math.sin(p*2+i*2.1)*20,y=42+i*30+Math.cos(p*1.5+i)*14,r=34,g=c.createRadialGradient(x*u,y*u,0,x*u,y*u,r*u);g.addColorStop(0,rg(i%2?a:b,al(.14)));g.addColorStop(1,rg(i%2?a:b,0));c.fillStyle=g;c.fillRect(0,0,w,h)}
  }
  const cy=bold?88:58;
  for(let i=0;i<3;i++)ring(50,cy,16+i*15+(bold?e*8:0)+Math.sin(p*6+i)*1.5,a,al(bold?.22-i*.04:.08),.44,[2.2,2.6]);
  for(let i=0;i<12;i++){const ang=i/12*Math.PI*2+p*.5,r=34+Math.sin(p*4+i)*3;dot(50+Math.cos(ang)*r,cy+Math.sin(ang)*r,.7,i%2?a:b,al(bold?.28:.12))}
 }
 else if(fam==='streak'){
  if(motif==='star'){
   for(let i=0;i<42;i++)dot(fxRnd(i,29)*100,8+fxRnd(i,30)*140,.3+fxRnd(i,31)*.6,'#fff',al(.12+.3*fxRnd(i,32)));
   for(let i=0;i<2;i++){const x=-10+((p*130+i*60)%130),y=20+i*34;line(x,y,x+8,y-3,i%2?a:b,al(.3),.38)}
   if(bold)star(50,88,5.5+Math.sin(p*8)*.5,a,al(.4),p);
  }else{
   const cy=bold?72:62,t=p*3;
   for(let i=0;i<24;i++){const seed=fxRnd(i,12),ang=i/24*Math.PI*2+seed*.08+p*.14,q=(t+seed)%1;const r0=(bold?12:24)+q*(bold?32:20),len=(bold?24:16)*(.55+.45*fxRnd(i,11))*(1-q*.45);line(50+Math.cos(ang)*r0,cy+Math.sin(ang)*r0,50+Math.cos(ang)*(r0+len),cy+Math.sin(ang)*(r0+len),i%2?a:b,al((bold?.28:.11)*(.35+.65*(1-q))),.32)}
  }
 }
 else if(fam==='glitch'){
  if(motif==='vhs'){
   const f=Math.floor(p*12),band=((p*150+8)%150);
   for(let i=0;i<4;i++){const y=10+fxRnd(i+f*5,20)*132;c.fillStyle=`rgba(255,255,255,${al(.035)})`;c.fillRect(0,y*u,w,(1+fxRnd(i+f,21)*2)*u)}
   c.fillStyle=`rgba(255,255,255,${al(.05)})`;c.fillRect(0,band*u,w,2.2*u);
   c.fillStyle=`rgba(0,0,0,${al(.14)})`;c.fillRect(0,(band+2.2)%150*u,w,1.2*u);
   for(let i=0;i<70;i++)dot(fxRnd(i+f*7,22)*100,fxRnd(i+f*3,23)*146,.25,'#fff',al(.05));
   for(let y=((p*40)%2.5);y<150;y+=2.5){c.fillStyle='rgba(0,0,0,.065)';c.fillRect(0,y*u,w,.6*u)}
  }else{
   for(let i=0;i<5;i++){const y=8+fxRnd(i,9)*134,hgt=.4+fxRnd(i,10)*.9;const off=Math.sin(p*70+i*4.3)*2.2+(i===2?Math.sin(p*13)*5:0)+(bold?(1-e)*Math.sin(p*30+i)*3:0);const flick=.55+.45*Math.abs(Math.sin(p*30+i*2.1));c.fillStyle=rg(i%2?a:b,al((bold?.045:.03)*flick));c.fillRect(off*u,y*u,w,hgt*u)}
   const sy=(p*160)%150;c.fillStyle=rg(a,al(.042));c.fillRect(0,sy*u,w,2.5*u);
   for(let y=((p*40)%5);y<150;y+=5){c.fillStyle=`rgba(255,255,255,${al(bold?.026:.01)})`;c.fillRect(0,y*u,w,.18*u)}
  }
 }
 else if(fam==='waves'){
  for(let i=0;i<18;i++){const x=6+i*5,h=(6+fxRnd(i,19)*26)*(.35+.65*Math.abs(Math.sin(p*Math.PI*2+i*.35)));c.fillStyle=rg(i%2?a:b,al(.1));c.fillRect(x*u,(150-h)*u,2.8*u,h*u)}
  c.beginPath();for(let x=6;x<=94;x+=2){const y=135+Math.sin((x*.16)+p*Math.PI*2)*2.2;c.lineTo(x*u,y*u)}c.strokeStyle=rg(a,al(.16));c.lineWidth=.35*u;c.stroke();
 }
 else{
  if(motif==='bubble')for(let i=0;i<14;i++){const y=105-((fxRnd(i,16)+p*.5)%1)*100,x=8+fxRnd(i,17)*84+Math.sin(p*3+i)*3;bubble(x,y,.8+fxRnd(i,18)*2,i%2?a:b,al(.18))}
  else if(motif==='confetti')confetti(24,true);
  else{
   ring(50,bold?88:58,bold?18:27,a,al(.14),.38,[2,3]);
   for(let i=0;i<16;i++)star(fxRnd(i,26)*100,8+fxRnd(i,27)*138,.8+fxRnd(i,28)*1.8,i%2?a:b,al(.14+.16*Math.abs(Math.sin(p*8+i))),p*2+i);
  }
 }
 /* Slide-specific accents keep the six frames from feeling like one looping wallpaper. */
 if(mode==='genres'){
  for(let i=0;i<3;i++){const y=60+i*28;line(8,y+9,92,y+9,i%2?a:b,al(.05),.25)}
 }
 if(mode==='studio'){
  for(let i=0;i<8;i++){c.fillStyle=`rgba(255,255,255,${al(.028)})`;c.fillRect(0,(8+i*19)*u,w,1.1*u)}
  const g=c.createRadialGradient(50*u,90*u,0,50*u,90*u,55*u);g.addColorStop(0,rg(a,al(.1)));g.addColorStop(1,rg(a,0));c.fillStyle=g;c.fillRect(0,0,w,h);
 }
 c.restore();
}

/* drawSlide(ctx,w,h,slideIdx,progress 0→1,loadedImages) — all sizes are in % of width */
function drawSlide(c,w,h,idx,p,im,motion=p,hideBrand=false,exportMode=false){
 const s=S,P=s.persona,r=s.rater,u=w/100,theme=idx===3?r:P,[a,b]=theme.aura;
 c.save();c.clearRect(0,0,w,h);c.fillStyle='#09090f';c.fillRect(0,0,w,h);
 const glow=(x,y,rad,col,al)=>{const g=c.createRadialGradient(x*u,y*u,0,x*u,y*u,rad*u);g.addColorStop(0,rg(col,al));g.addColorStop(1,rg(col,0));c.fillStyle=g;c.fillRect(0,0,w,h)};
  glow(100+Math.sin(motion*Math.PI*2)*2,0,95,a,.2);glow(0,178+Math.cos(motion*Math.PI*2)*2,100,b,.22);
 const F=(wt,sz,f='Space Grotesk')=>c.font=`${wt} ${sz*u}px "${f}", Inter, sans-serif`;
 const LS=v=>{if('letterSpacing' in c)c.letterSpacing=v*u+'px'};
 const gr=c.createLinearGradient(6*u,0,94*u,0);gr.addColorStop(0,a);gr.addColorStop(1,b);
 c.textBaseline='alphabetic';
 const T=(t,x,y,sz,fill,wt=400,al='left',f)=>{F(wt,sz,f);c.fillStyle=fill;c.textAlign=al;c.fillText(t,x*u,y*u)};
 const fit=(t,x,y,sz,mw,fill,al,wt=700,ref=t)=>{F(wt,sz);while(c.measureText(ref).width>mw*u&&sz>3){sz-=.5;F(wt,sz)}c.fillStyle=fill;c.textAlign=al;c.fillText(t,x*u,y*u)};
 const A=(k,fn)=>{c.save();c.globalAlpha*=k;c.translate(0,(1-k)*3*u);fn();c.restore()};
 const rr=(x,y,ww,hh,q)=>{c.beginPath();c.roundRect(x*u,y*u,ww*u,hh*u,q*u)};
 const lab=(t,y)=>{LS(1.2);let z=5;F(700,z,'Inter');while(c.measureText(t).width>88*u&&z>3.5){z-=.2;F(700,z,'Inter')}c.fillStyle=a;c.textAlign='center';c.fillText(t,50*u,y*u);LS(0)};
 const glass=(x,y,ww,hh)=>{rr(x,y,ww,hh,4);const gg=c.createLinearGradient(0,y*u,0,(y+hh)*u);gg.addColorStop(0,'rgba(255,255,255,.105)');gg.addColorStop(1,'rgba(255,255,255,.035)');c.fillStyle=gg;c.fill();c.strokeStyle='rgba(255,255,255,.24)';c.lineWidth=u*.32;c.stroke();rr(x+.65,y+.65,ww-1.3,hh-1.3,3.4);c.strokeStyle='rgba(255,255,255,.075)';c.lineWidth=u*.2;c.stroke()};
 const pill=(t,x,y,sz=2.8,pad=2.2)=>{F(500,sz,'Inter');const ww=c.measureText(t).width/u+pad*2,hh=sz*1.85;rr(x,y,ww,hh,hh/2);const gg=c.createLinearGradient(0,y*u,0,(y+hh)*u);gg.addColorStop(0,'rgba(255,255,255,.145)');gg.addColorStop(1,'rgba(255,255,255,.055)');c.fillStyle=gg;c.fill();c.strokeStyle='rgba(255,255,255,.28)';c.lineWidth=u*.3;c.stroke();rr(x+.5,y+.5,ww-1,hh-1,(hh-1)/2);c.strokeStyle='rgba(255,255,255,.08)';c.lineWidth=u*.18;c.stroke();c.fillStyle='#f5f5fa';c.textAlign='left';c.fillText(t,(x+pad)*u,(y+hh*.68)*u)};
 const pillC=(t,y,z=4)=>{F(500,z,'Inter');pill(t,50-(c.measureText(t).width/u+2*z)/2,y,z,z)};
 /* Crisp canvas icons instead of system emoji inside pills. */
 const pillW=(t,sz=3.9,pad=1.7)=>{F(500,sz,'Inter');return c.measureText(t).width/u+sz*1.15+sz*.5+pad*2};
 const pillI=(kind,t,x,y,sz=3.9,pad=1.7)=>{F(500,sz,'Inter');const iw=sz*1.15,gap=sz*.5,tw=c.measureText(t).width/u,ww=tw+iw+gap+pad*2,hh=sz*1.85;
  rr(x,y,ww,hh,hh/2);const gg=c.createLinearGradient(0,y*u,0,(y+hh)*u);gg.addColorStop(0,'rgba(255,255,255,.145)');gg.addColorStop(1,'rgba(255,255,255,.055)');c.fillStyle=gg;c.fill();c.strokeStyle='rgba(255,255,255,.28)';c.lineWidth=u*.3;c.stroke();
  const ix=x+pad,cy=y+hh/2;c.save();c.strokeStyle=a;c.fillStyle=a;c.lineWidth=u*.26;
  if(kind==='clock'){c.beginPath();c.arc((ix+sz*.5)*u,cy*u,sz*.5*u,0,7);c.stroke();c.beginPath();c.moveTo((ix+sz*.5)*u,cy*u);c.lineTo((ix+sz*.5)*u,(cy-sz*.28)*u);c.moveTo((ix+sz*.5)*u,cy*u);c.lineTo((ix+sz*.63)*u,(cy+sz*.14)*u);c.stroke()}
  else if(kind==='film'){c.strokeRect(ix*u,(cy-sz*.42)*u,sz*1.08*u,sz*.84*u);for(let i=0;i<3;i++){c.fillRect((ix+sz*.14)*u,(cy-sz*.28+i*sz*.26)*u,sz*.1*u,sz*.1*u);c.fillRect((ix+sz*.84)*u,(cy-sz*.28+i*sz*.26)*u,sz*.1*u,sz*.1*u)}}
  else{c.strokeRect(ix*u,(cy-sz*.42)*u,sz*1.08*u,sz*.84*u);c.beginPath();c.moveTo(ix*u,(cy-sz*.14)*u);c.lineTo((ix+sz*1.08)*u,(cy-sz*.14)*u);c.stroke();for(let i=0;i<2;i++)c.fillRect((ix+sz*.18+i*sz*.52)*u,(cy+sz*.04)*u,sz*.18*u,sz*.18*u)}
  c.restore();c.fillStyle='#f5f5fa';c.textAlign='left';c.fillText(t,(x+pad+iw+gap)*u,(y+hh*.68)*u);return ww};
 /* Compact contextual receipt: accent label above, quip below (shrunk to fit). */
 const receipt=y=>{const rc=s.receipts&&s.receipts[idx];if(!rc)return;
  c.strokeStyle=a;c.lineWidth=u*.45;c.beginPath();c.moveTo(8*u,(y-6)*u);c.lineTo(14*u,(y-6)*u);c.stroke();
  LS(1.1);F(700,3.5,'Inter');c.fillStyle=a;c.textAlign='left';c.fillText('RECEIPT 0'+rc.n,16*u,(y-6)*u);LS(0);
  let z=4.6;F(400,z,'Inter');while(z>3.6&&c.measureText(rc.text).width>84*u){z-=.15;F(400,z,'Inter')}
  c.fillStyle='rgba(241,241,247,.78)';c.textAlign='left';c.fillText(rc.text,8*u,y*u)};
 const cover=(o,m,x,y,cw,ch,al=1)=>{const X=x*u,Y=y*u,W=cw*u,H=ch*u;c.save();c.globalAlpha*=al;c.beginPath();c.roundRect(X,Y,W,H,1.5*u);c.clip();
  if(m){const k=Math.max(W/m.width,H/m.height);c.drawImage(m,X+(W-m.width*k)/2,Y+(H-m.height*k)/2,m.width*k,m.height*k)}
  else{const hh=hue(o.id),f=c.createLinearGradient(X,Y,X+W,Y+H);f.addColorStop(0,`hsl(${hh} 70% 38%)`);f.addColorStop(1,`hsl(${(hh+60)%360} 70% 16%)`);c.fillStyle=f;c.fillRect(X,Y,W,H);T(o.title.slice(0,2),x+cw/2,y+ch/2+2,Math.min(cw*.28,8),'rgba(255,255,255,.75)',700,'center')}
  c.restore()};
   if(!exportMode)fxLayer(c,w,h,motion,theme,['bg','genres','studio','rating','bold','grid'][idx]||'bg');
  if(!hideBrand){LS(1.3);T('ANIDNA',6,25.4,3.8,gr,700);LS(0)}
 T(`${idx+1}/6`,94,25.4,4,'#8c8ca0',500,'right','Inter');

 if(idx===0){
   const av=s.imp&&s.imp.u&&s.imp.u.avatar&&s.imp.u.avatar.large;
     A(seg(p,0,.12),()=>{lab('YOUR ANIME DNA',34);if(s.imp)fit('@'+s.imp.u.name,50,42,4.8,84,'#f1f1f7','center',600);else T('estimated from your picks',50,42,4.2,'#6f6f85',400,'center','Inter');if(s.imp&&s.imp.u&&s.imp.u.name&&s.imp.u.name.length>28)T('AniList account',50,47,3.4,'#8c8ca0',400,'center','Inter')});
   if(av)A(seg(p,.02,.15),()=>{
      const cx=50*u,cy=56*u,R=8*u,m=im&&im.a;glow(50,56,24,a,.55);
   c.save();c.beginPath();c.arc(cx,cy,R,0,7);c.clip();
   if(m){const k=Math.max(2*R/m.width,2*R/m.height);c.drawImage(m,cx-m.width*k/2,cy-m.height*k/2,m.width*k,m.height*k)}
      else{const f=c.createLinearGradient(cx-R,cy-R,cx+R,cy+R);f.addColorStop(0,a);f.addColorStop(1,b);c.fillStyle=f;c.fillRect(cx-R,cy-R,2*R,2*R);T((s.imp.u.name||'?').slice(0,1).toUpperCase(),50,59.2,9,'#09090f',700,'center')}
    c.restore();const rg2=c.createLinearGradient(cx-R,cy-R,cx+R,cy+R);rg2.addColorStop(0,a);rg2.addColorStop(1,b);
   c.beginPath();c.arc(cx,cy,R,0,7);c.strokeStyle=rg2;c.lineWidth=u*.7;c.stroke()});
     A(seg(p,.04,.22),()=>{const count=Math.round(s.shows*seg(p,.04,.3)).toLocaleString('en-US'),ref=s.shows.toLocaleString('en-US');let z=22;F(700,z);while(c.measureText(ref).width>84*u&&z>3){z-=.5;F(700,z)}const cm=c.measureText(ref),countY=Math.max(86,69+(cm.actualBoundingBoxAscent||cm.fontBoundingBoxAscent||0)/u);T(count,50,countY,z,gr,700,'center');F(500,6.2);const sm=c.measureText('shows watched'),showY=Math.max(95,countY+(cm.actualBoundingBoxDescent||cm.fontBoundingBoxDescent||0)/u+1+(sm.actualBoundingBoxAscent||sm.fontBoundingBoxAscent||0)/u);T('shows watched',50,showY,6.2,'#f1f1f7',500,'center')});
     A(seg(p,.1,.26),()=>{const e=seg(p,.1,.32);[[27,s.eps,'EPISODES'],[73,Math.round(s.mins/60),'HOURS']].forEach(([x,v,l])=>{fit(Math.round(v*e).toLocaleString('en-US'),x,110,12,40,'#fff','center',700,v.toLocaleString('en-US'));T(l,x,117,4.8,'#8c8ca0',500,'center','Inter')})});
     A(seg(p,.18,.3),()=>{pillC(`${days(s.mins*seg(p,.1,.32))} days of your life`,128.5,4.2)});
      A(seg(p,.26,.35),()=>receipt(148));
 }
 if(idx===1){
  A(seg(p,0,.12),()=>lab('TOP GENRES',38));
  s.top.forEach((t,i)=>{const y=60+i*28,st=.04+i*.04,gk=seg(p,st+.02,.34);
   A(seg(p,st,st+.1),()=>{T(t.g,8,y,8.2,'#f1f1f7',700);T(t.pct+'%',92,y,8.2,a,700,'right');
      rr(8,y+5.5,84,4.6,2.3);c.fillStyle='rgba(255,255,255,.1)';c.fill();const bw=84*(t.share||0)*gk;if(bw>0){rr(8,y+5.5,bw,4.6,2.3);c.fillStyle=gr;c.fill()}
    T((t.count||0).toLocaleString('en-US')+' shows',92,y+13.4,3.1,'#8c8ca0',500,'right','Inter')})});
  A(seg(p,.26,.35),()=>receipt(150));
 }
 if(idx===2){
  A(seg(p,0,.12),()=>lab('STUDIO & ERA',38));
  [['#1 STUDIO',s.studio,s.sN?shw(s.sN):'',43,10,s.th.s,im&&im.s],['PEAK ERA',s.era?s.era.dec:'—',s.era?'most-watched year: '+s.era.year:'',91,15,s.th.e,im&&im.e]].forEach(([l,v,sub,y,sz,th,ti],i)=>A(seg(p,.05+i*.08,.2+i*.08),()=>{glass(8,y,84,44);LS(.8);T(l,14,y+8.5,4.4,'#a8a8bc',700,'left','Inter');LS(0);fit(v,14,y+22.5,sz,72,gr,'left');T(sub,14,y+30,4.8,'#b8b8cc',500,'left','Inter');th.forEach((o,k)=>cover(o,ti&&ti[k],14+k*8.9,y+31.5,7.2,10.4))}));
  A(seg(p,.26,.35),()=>receipt(150));
 }
  if(idx===3){
       const o=s.picks[0],x=37,y=86,pw=26,ph=28;
     A(seg(p,0,.1),()=>lab('RATING PERSONALITY',33));
  A(seg(p,.03,.18),()=>{
   const ent=fxEntrance(r.fx,p);
    c.save();c.translate((50+ent.dx)*u,(44+ent.dy)*u);c.rotate(ent.rot);const sc=Math.max(.001,Math.min(1.3,ent.sc));c.scale(sc,sc);F(400,10,'Inter');c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff';c.fillText(r.e,0,0);c.restore();
      if(r.motif==='target'){const k=seg(p,.08,.4),rad=(13+Math.sin(p*Math.PI*6)*1.2)*k;c.save();c.globalAlpha=k;c.strokeStyle=rg(a,.55);c.lineWidth=u*.38;c.setLineDash([2.2*u,2.8*u]);c.beginPath();c.arc(50*u,44*u,rad*u,0,7);c.stroke();c.setLineDash([]);c.restore()}
           fit(r.n,50,58,9.2,84,gr,'center');const insight=r.d.replace('/100','').replace(' land ',' are ').replace(/\.$/,'');fit(insight,50,67,4.5,92,'#c0c0d2','center',400)});
       A(seg(p,.12,.2),()=>lab('#1 OBSESSION',81));
    A(seg(p,.2,.32),()=>{glow(50,y+ph/2,40,a,.55);cover(o,im&&im[0],x,y,pw,ph);
   c.save();rr(x,y,pw,ph,1.5);c.clip();const sx=(x-20+(pw+40)*seg(p,.24,.35))*u,g=c.createLinearGradient(sx,0,sx+16*u,0);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.5,'rgba(255,255,255,.4)');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(0,0,w,h);c.restore();
   rr(x,y,pw,ph,1.5);c.strokeStyle='rgba(255,255,255,.35)';c.lineWidth=u*.5;c.stroke();
      F(700,6.2);const nl=wrap(c,o.title,80*u);if(nl.length>2){nl.length=2;nl[1]=nl[1].replace(/\s+\S*$/,'')+'…'}nl.forEach((l,i)=>T(l,50,121+i*5.5,6.2,'#fff',700,'center'));const starY=Math.max(134,121+(nl.length-1)*5.5+8.5);T(`★ ${score10(o)} / 10`,50,starY,5.8,a,700,'center','Inter')});
      A(seg(p,.26,.35),()=>receipt(148));
 }
  if(idx===4){
  c.save();c.globalAlpha=seg(p,0,.2);const g=c.createRadialGradient(50*u,80*u,0,50*u,80*u,(48+3*Math.sin(Math.min(p,.35)*9))*u);g.addColorStop(0,rg(a,.55));g.addColorStop(.6,rg(b,.22));g.addColorStop(1,rg(b,0));c.fillStyle=g;c.fillRect(0,0,w,h);c.restore();
     A(seg(p,0,.1),()=>lab('YOUR ARCHETYPE',34));
    if(!exportMode)fxLayer(c,w,h,motion,P,'bold');
   const ent=fxEntrance(P.fx,p);
    c.save();c.translate((50+ent.dx)*u,(54+ent.dy)*u);c.rotate(ent.rot);const sc=Math.max(.001,Math.min(1.25,ent.sc));c.scale(sc,sc);F(400,26,'Inter');c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff';c.fillText(P.e,0,0);c.restore();
    A(seg(p,.18,.32),()=>{F(700,11);const nl=wrap(c,P.name,84*u),titleY=75,titleLine=12;nl.forEach((l,i)=>T(l,50,titleY+i*titleLine,11,gr,700,'center'));
     const tm=c.measureText(nl[nl.length-1]||' '),titleBottom=titleY+(nl.length-1)*titleLine+(tm.actualBoundingBoxDescent||tm.fontBoundingBoxDescent||0)/u;F(400,5.4,'Inter');let dl=wrap(c,P.base||P.d,88*u);
    if(dl.length>3){dl=dl.slice(0,3);dl[2]=dl[2].replace(/\s+\S*$/,'')+'…'}
     const dm=c.measureText(dl[0]||' '),descAscent=(dm.actualBoundingBoxAscent||dm.fontBoundingBoxAscent||0)/u,descDescent=(dm.actualBoundingBoxDescent||dm.fontBoundingBoxDescent||0)/u,descLine=Math.max(5.7,descAscent+descDescent+.5),descY=titleBottom+2+descAscent,descRows=dl.length;dl.forEach((l,i)=>T(l,50,descY+i*descLine,5.4,'#c4c4d4',400,'center','Inter'));
     const lastDesc=c.measureText(dl[dl.length-1]||' '),descBottom=descY+(dl.length-1)*descLine+(lastDesc.actualBoundingBoxDescent||lastDesc.fontBoundingBoxDescent||0)/u,pillY=Math.max(120,descBottom+3);
     pillC(`Secondary: ${s.sub.e} ${s.sub.name}`,Math.max(pillY,112+descRows*2.2),4.3)});
    A(seg(p,.26,.35),()=>receipt(146));
 }
 if(idx===5){
  let pb=0;
  A(seg(p,0,.15),()=>{
   if(s.imp&&s.imp.u){
      const cx=7.4,cy=32,R=2.8,nm='@'+s.imp.u.name;
    c.save();c.beginPath();c.arc(cx*u,cy*u,R*u,0,7);c.clip();
    if(im&&im.a){const k=Math.max(2*R*u/im.a.width,2*R*u/im.a.height);c.drawImage(im.a,cx*u-im.a.width*k/2,cy*u-im.a.height*k/2,im.a.width*k,im.a.height*k)}
    else{const f=c.createLinearGradient((cx-R)*u,(cy-R)*u,(cx+R)*u,(cy+R)*u);f.addColorStop(0,a);f.addColorStop(1,b);c.fillStyle=f;c.fillRect((cx-R)*u,(cy-R)*u,2*R*u,2*R*u);F(700,3,'Inter');c.fillStyle='#09090f';c.textAlign='center';c.textBaseline='middle';c.fillText((s.imp.u.name||'?').slice(0,1).toUpperCase(),cx*u,cy*u+.2*u);c.textBaseline='alphabetic'}
    c.restore();c.beginPath();c.arc(cx*u,cy*u,R*u,0,7);c.strokeStyle=rg(a,.85);c.lineWidth=u*.3;c.stroke();
      T(nm,11.2,33.3,3.5,'#e6e6f0',600);
   }
    T(P.e,94,40.5,8,'#fff',400,'right','Inter');F(700,8);const nl=wrap(c,P.name,88*u);nl.forEach((l,i)=>T(l,6,45+i*9,8,gr,700));
    let y=45+(nl.length-1)*9;
   const tx=(t,sz,col,gap,lh)=>{F(400,sz,'Inter');y+=gap;wrap(c,t,88*u).forEach((l,i)=>{if(i)y+=lh;T(l,6,y,sz,col,400,'left','Inter')})};
    tx('+ '+s.sub.e+' '+s.sub.name,4,b,7,5);
   const core2=s.top.map(t=>t.g).slice(0,2).join(' + ');
     tx(`${core2} core · ${r.n}`,4.1,'#a8a8bc',6.5,5);
    let px=0,py=y+6;
    [['clock',`${hrs(s.mins)}h`],['film',s.studio],['cal',s.era?s.era.dec:'—']].forEach(([kind,t])=>{const ww=pillW(t);if(px+ww>88){px=0;py+=7}pillI(kind,t,6+px,py);px+=ww+1.8});
    pb=py+7});
  const n=s.picks.length,cols=3,rows=Math.ceil(n/cols),top=pb+3,room=142-top,gridW=74,
    ch=Math.min(34,Math.max(6,(room-2*(rows-1))/rows),(gridW-4)*5/12),cw=ch*4/5,gy=top+(room-(rows*ch+2*(rows-1)))/2;
   s.picks.forEach((o,i)=>{const row=Math.floor(i/cols),rc=Math.min(cols,n-row*cols),x=13+(rc===1?(gridW-cw)/2:(i%cols)*(gridW-cw)/(rc-1)),y=gy+row*(ch+2),k=seg(p,.03+i*.015,.15+i*.015);cover(o,im&&im[i],x,y,cw,ch,k);
   if(!i){c.save();c.globalAlpha=k;rr(x,y,cw,ch,1.5);c.strokeStyle='#fbbf24';c.lineWidth=u*.5;c.stroke();const gg=c.createLinearGradient((x+1)*u,0,(x+7.4)*u,0);gg.addColorStop(0,'#fde047');gg.addColorStop(1,'#f59e0b');rr(x+1,y+1,7.2,4.8,2.4);c.fillStyle=gg;c.fill();T('#1',x+4.6,y+4.5,3.2,'#422006',700,'center');c.restore()}});
  A(seg(p,.22,.35),()=>{T(`${s.est?'~':''}${s.shows.toLocaleString('en-US')} shows · ${s.est?'~':''}${s.eps.toLocaleString('en-US')} eps`,6,149,4.2,'#a1a1b5',400,'left','Inter');c.globalAlpha*=.6;T('anidna.pages.dev',94,149,4.2,'#a1a1b5',400,'right','Inter')});
 }
 c.restore();
}
async function slideCanvas(i){
 try{await Promise.all([document.fonts.load('700 40px "Space Grotesk"'),document.fonts.load('500 30px Inter')])}catch(e){}
 const cv=document.createElement('canvas');cv.width=1080;cv.height=1920;drawSlide(cv.getContext('2d'),1080,1920,i,1,await getImgs());return cv;
}
const toBlob=cv=>new Promise(r=>cv.toBlob(r,'image/png'));
async function showSel(){
 document.querySelectorAll('#pills .pl').forEach((b,i)=>b.classList.toggle('on',i===sel));
 const cv=$('#pv');if(!cv)return;
 const ctx=cv.getContext('2d'),my=++drawSeq;
 try{drawSlide(ctx,540,960,sel,1,lastImgs)}catch(e){}
 try{
  const im=await getImgs();
  if(my!==drawSeq||!cv.isConnected)return;
  lastImgs=im;
  drawSlide(ctx,540,960,sel,1,im);
  warmShare(sel);
 }catch(e){if(my===drawSeq)toast('Couldn’t load cover art — showing placeholders')}
}

/* ---------- modal, save & share ---------- */
const modal=h=>{$('#mbody').innerHTML=h;$('#modal').classList.replace('hidden','flex')};
let MODAL_URL=null;
const hideModal=()=>{const vc=VC;VC=null;try{if(vc)vc()}catch(e){}try{if(LV&&LV.url===MODAL_URL)LV.url=null}catch(e){}try{if(MODAL_URL)URL.revokeObjectURL(MODAL_URL)}catch(e){}MODAL_URL=null;try{$('#modal').classList.replace('flex','hidden');$('#mbody').innerHTML=''}catch(e){}};
const showMsg=(t,m)=>modal(`<p class="font-display text-lg font-bold">${t}</p><p class="mt-2 text-sm text-white/70">${m}</p><button class="btn btn-p mt-4" data-act="mclose">OK</button>`);
function showSave(cv,i,note){
 let url;try{url=cv.toDataURL('image/png')}catch(e){return showMsg('Couldn’t prepare the image','Please try again, or open this page in Chrome/Safari.')}
  modal(`<p class="font-display text-lg font-bold">Save Slide ${i+1}</p>${note?`<p class="mt-1 text-xs text-cyan-300">${note}</p>`:''}<img src="${url}" alt="AniDNA slide ${i+1}" class="mx-auto mt-3 max-h-[60vh] rounded-xl"><p class="mt-3 text-sm text-white/75">Long-press (hold) the image → <b>Save to Photos</b></p><a href="${url}" download="anidna-slide-${i+1}.png" data-act="download-feedback" class="btn mt-3 inline-block">Try direct download</a>`);
}
async function saveBlob(blob,name){
  try{if(window.claude&&claude.use){const d=await claude.use('downloads');if(d){await d.save({filename:name,data:blob});toast('Saved to Downloads');return}}}catch(e){}
  let url;
  try{url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);toast('Download started. If it doesn’t appear, try Save again.');}
  catch(e){if(url)URL.revokeObjectURL(url);throw e}
}
async function saveSlide(i){
 toast('Rendering slide…');let cv;
 try{cv=await slideCanvas(i)}catch(e){return showMsg('Couldn’t render the slide','Please try again.')}
 if(inApp||mobile)return showSave(cv,i);
  try{const blob=await toBlob(cv);if(!blob)throw new Error('PNG encoding failed');await saveBlob(blob,`anidna-slide-${i+1}.png`)}catch(e){showSave(cv,i,'Direct download failed — use the image below to save it.')}
}
const shareText=()=>{const rc=S.receipts&&S.receipts[1];return `I’m a ${S.persona.name} ${S.persona.e} (+ ${S.sub.name}) — ${S.rater.n}, top genres: ${S.top.map(t=>t.g).join(', ')}.${rc?`\n\n🧾 ${rc.text}`:''}\n\nFind your Anime DNA with AniDNA!`};
const slideKey=i=>slideVer+':'+i;
function getSlideBlob(i){
 const k=slideKey(i);
 if(SLIDE_BLOBS.has(k))return Promise.resolve(SLIDE_BLOBS.get(k));
 if(SLIDE_JOBS.has(k))return SLIDE_JOBS.get(k);
 const p=slideCanvas(i).then(cv=>toBlob(cv)).then(b=>{if(!b)throw new Error('blob');slideCachePut(k,b);return b}).finally(()=>SLIDE_JOBS.delete(k));
 SLIDE_JOBS.set(k,p);return p;
}
let warmKey='',warmReq=0;
function warmShare(i){
 if(!S)return;
 const k=slideKey(i);if(warmKey===k)return;
 const my=++warmReq;
 /* Only pre-render while the result screen is open and the device is idle. Never compete with the story. */
 const run=()=>{if(my!==warmReq||!S||!$('#story').classList.contains('hidden'))return;warmKey=k;getSlideBlob(i).catch(()=>{})};
 if('requestIdleCallback' in window)requestIdleCallback(run,{timeout:4000});else setTimeout(run,2500);
}
const canShareFiles=f=>{try{return !!(f&&navigator.share&&navigator.canShare&&navigator.canShare({files:[f]}))}catch(e){return false}};
/* Label helper: true when the device can actually hand a file to the share sheet. */
const canShareFile=()=>{
 try{
  const img=new File([new Blob(['x'],{type:'image/png'})],'x.png',{type:'image/png'});
  if(canShareFiles(img))return true;
  const vid=new File([new Blob(['x'],{type:'video/mp4'})],'x.mp4',{type:'video/mp4'});
  return canShareFiles(vid);
 }catch(e){return false}
};
const shareFile=(blob,i)=>{try{return new File([blob],`anidna-slide-${i+1}.png`,{type:'image/png'})}catch(e){return null}};
function sharePreview(blob,i){
 if(MODAL_URL)URL.revokeObjectURL(MODAL_URL);
 MODAL_URL=URL.createObjectURL(blob);
 return `<img src="${MODAL_URL}" alt="AniDNA slide ${i+1}" class="mx-auto mt-3 max-h-[55vh] rounded-xl">`;
}
function showShareFallback(blob,i){
 const img=sharePreview(blob,i);
  modal(`<p class="font-display text-lg font-bold">Share Slide ${i+1}</p>${img}<p class="mt-3 text-sm text-white/70">This browser can’t open the share sheet. Copy the caption, then attach the image in WhatsApp or Instagram.</p><div class="mt-3 grid gap-2"><button class="btn btn-p" data-act="copycap">📋 Copy caption</button><a class="btn inline-block" href="${MODAL_URL}" download="anidna-slide-${i+1}.png" data-act="download-feedback">⬇ Save PNG</a></div>`);
}
function showShareReady(blob,i){
 const img=sharePreview(blob,i);
  modal(`<p class="font-display text-lg font-bold">Slide ${i+1} is ready</p>${img}<div class="mt-3 grid gap-2"><button class="btn btn-p" data-act="doshare" data-i="${i}">↗ Share now</button><button class="btn" data-act="copycap">📋 Copy caption</button><a class="btn inline-block" href="${MODAL_URL}" download="anidna-slide-${i+1}.png" data-act="download-feedback">⬇ Save PNG</a></div><p class="mt-2 text-xs text-white/50">WhatsApp, Instagram and other apps appear in your device’s share sheet.</p>`);
}
/* Called synchronously from the tap so the Web Share sheet opens before the gesture expires. */
function doShare(blob,i){
 const text=shareText(),f=shareFile(blob,i),fail=e=>{if(!e||e.name!=='AbortError')showShareFallback(blob,i)};
 try{
  if(canShareFiles(f)){navigator.share({files:[f],title:'My AniDNA',text}).catch(fail);return}
 }catch(e){}
 showShareFallback(blob,i);
}
function shareMenu(i){
 const low=!!((navigator.deviceMemory&&navigator.deviceMemory<=4)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4));
 const can=canShareFile(),verb=can?'Share':'Save';
 modal(`<p class="font-display text-lg font-bold">Share Slide ${i+1}</p><p class="mt-1 text-sm text-white/65">Pick a single slide or the full 6-slide reel. Videos include the receipt caption.</p><div class="mt-4 grid gap-2"><button class="btn btn-p" data-act="shareimg" data-i="${i}">${can?'↗':'⬇'} ${verb} Slide ${i+1} Image (PNG)</button><button class="btn" data-act="videoslide" data-i="${i}">🎬 ${verb} Slide ${i+1} Video (9s)</button><button class="btn" data-act="videoreel">🎬 ${verb} Full 6-Slide Reel (30s)</button></div><p class="mt-3 text-xs text-white/45">Video exports in 9:16 at ${low?'720×1280':'1080×1920'}.${low?' Low-memory device detected — this keeps recording reliable.':' Full-resolution covers.'}</p>`);
}
/* Reuse an already-rendered video for the same result + mode + slide instead of re-rendering. */
function cachedVideo(mode,idx){const v=LV;return v&&v.ver===slideVer&&v.mode===mode&&(mode==='reel'||v.idx===idx)?v:null}
function openVideo(mode,idx){const v=cachedVideo(mode,idx);if(v){showVideoReady(v);return}exportVideo(mode,idx)}
let shareReq=0;
function shareSlide(i){
 const my=++shareReq,cached=SLIDE_BLOBS.get(slideKey(i));
 if(cached){doShare(cached,i);return}
 modal(`<p class="font-display text-lg font-bold">Preparing slide ${i+1}…</p><div class="mt-3 h-2 overflow-hidden rounded bg-white/10"><div class="h-full rounded bg-gradient-to-r from-cyan-400 to-violet-500" style="width:100%;animation:pulse2 1.2s ease-in-out infinite"></div></div><p class="mt-2 text-xs text-white/40">Rendering the image — then you can share it.</p><button class="btn mt-4" data-act="mclose">Cancel</button>`);
 getSlideBlob(i).then(b=>{
  if(my!==shareReq||$('#modal').classList.contains('hidden'))return;
  showShareReady(b,i);
 }).catch(()=>{if(my===shareReq)showMsg('Couldn’t prepare the slide','Please try again.')});
}

/* ---------- video export (requestAnimationFrame): one slide = 9s, full reel = 30s (5s/slide) ---------- */
const MT=['video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
const small=m=>{if(!m)return null;const k=document.createElement('canvas');k.width=180;k.height=260;const q=k.getContext('2d'),f=Math.max(180/m.width,260/m.height);q.drawImage(m,(180-m.width*f)/2,(260-m.height*f)/2,m.width*f,m.height*f);return k};
const smallImgs=im=>{const r=im.map(small);r.s=(im.s||[]).map(small);r.e=(im.e||[]).map(small);r.a=im.a;return r};
let LV=null,videoReq=0;
const videoFile=v=>{try{return new File([v.blob],v.name,{type:v.type})}catch(e){return null}};
function fixWebmDuration(input,duration){
 const src=new Uint8Array(input),readId=p=>{let n=1;while(n<=4&&!(src[p]&(0x80>>(n-1))))n++;if(n>4)throw Error('EBML id');let v=0;for(let i=0;i<n;i++)v=v*256+src[p+i];return{n,v}},readSize=p=>{let n=1;while(n<=8&&!(src[p]&(0x80>>(n-1))))n++;if(n>8)throw Error('EBML size');let v=src[p]&((1<<(8-n))-1),unknown=(v===(1<<(8-n))-1);for(let i=1;i<n;i++){v=v*256+src[p+i];if(src[p+i]!==255)unknown=false}return{n,v,unknown}},sizeBytes=(v,n)=>{if(!n){n=1;while(v>=2**(7*n)-1)n++}if(n>8)throw Error('EBML size');const a=new Uint8Array(n);let x=v;for(let i=n-1;i>=0;i--){a[i]=x&255;x=Math.floor(x/256)}a[0]|=1<<(8-n);return a},join=parts=>{const out=new Uint8Array(parts.reduce((n,a)=>n+a.length,0));let p=0;for(const a of parts){out.set(a,p);p+=a.length}return out},element=(id,payload)=>join([id,sizeBytes(payload.length),payload]);
 let p=0,seg=null;while(p<src.length){const id=readId(p),s=readSize(p+id.n),start=p+id.n+s.n,end=s.unknown?src.length:start+s.v;if(id.v===0x18538067){seg={p,id,s,start,end};break}if(end<=p||end>src.length)break;p=end}if(!seg)return input;
 let info=null;p=seg.start;while(p<seg.end){const id=readId(p),s=readSize(p+id.n),start=p+id.n+s.n,end=s.unknown?seg.end:start+s.v;if(id.v===0x1549A966){info={p,id,s,start,end};break}if(end<=p||end>seg.end)break;p=end}if(!info)return input;
 const children=[];let found=false;p=info.start;while(p<info.end){const id=readId(p),s=readSize(p+id.n),start=p+id.n+s.n,end=s.unknown?info.end:start+s.v;if(end<=p||end>info.end)throw Error('EBML element');if(id.v===0x4489){const n=s.v===4?4:8,a=new Uint8Array(n),d=new DataView(a.buffer);n===4?d.setFloat32(0,duration):d.setFloat64(0,duration);children.push(element(src.slice(p,p+id.n),a));found=true}else children.push(src.slice(p,end));p=end}
 if(!found){const a=new Uint8Array(8);new DataView(a.buffer).setFloat64(0,duration);children.push(element(new Uint8Array([0x44,0x89]),a))}
 const infoBytes=element(src.slice(info.p,info.p+info.id.n),join(children)),payload=join([src.slice(seg.start,info.p),infoBytes,src.slice(info.end,seg.end)]),segSize=seg.s.unknown?src.slice(seg.p+seg.id.n,seg.start):sizeBytes(payload.length,seg.s.n),updated=join([src.slice(0,seg.p),src.slice(seg.p,seg.p+seg.id.n),segSize,payload,src.slice(seg.end)]);return updated;
}
function showVideoReady(v){
 if(MODAL_URL)URL.revokeObjectURL(MODAL_URL);
  const url=MODAL_URL=URL.createObjectURL(v.blob);v.url=url;LV=v;const f=videoFile(v),can=canShareFiles(f),webm=v.type.toLowerCase().startsWith('video/webm'),mp4=v.type.toLowerCase().startsWith('video/mp4');
   const note=(mp4?'Ready as MP4 — ready for WhatsApp Status & Instagram Stories.':webm?'This browser records WebM. WhatsApp and Instagram may reject WebM — save the file and attach it manually, or share the PNG instead.':can?'The share sheet can attach this video with the receipt caption.':'This browser can’t attach video files to the share sheet. Save the video, then post it manually.')+(mobile?' Long-press the video to save it to your camera roll.':'');
  modal(`<p class="font-display text-lg font-bold">Your video is ready</p><video src="${url}" controls playsinline class="mx-auto mt-3 max-h-[52vh] rounded-xl"></video><div class="mt-3 grid gap-2">${can?`<button class="btn btn-p" data-act="vshare">↗ Share Video</button>`:''}<a href="${url}" download="${v.name}" data-act="download-feedback" class="btn ${can?'':'btn-p'} inline-block">⬇ Save video</a><button class="btn" data-act="copycap">📋 Copy caption</button><button class="btn" data-act="shareimg" data-i="${v.i||0}">🖼 Share image instead</button></div><p class="mt-2 text-xs text-white/50">${note}</p>`);
}
function showVideoBlocked(v){
 if(MODAL_URL)URL.revokeObjectURL(MODAL_URL);
  const url=MODAL_URL=URL.createObjectURL(v.blob);v.url=url;LV=v;const webm=v.type.toLowerCase().startsWith('video/webm');
  modal(`<p class="font-display text-lg font-bold">Can’t share this video</p><p class="mt-1 text-sm text-white/70">${webm?'This browser records WebM, which many apps reject.':'This browser can’t attach video files to the share sheet.'} Save the video and attach it manually, or share the PNG with the caption.</p><video src="${url}" controls playsinline class="mx-auto mt-3 max-h-[45vh] rounded-xl"></video><div class="mt-3 grid gap-2"><a href="${url}" download="${v.name}" data-act="download-feedback" class="btn btn-p inline-block">⬇ Save video</a><button class="btn" data-act="copycap">📋 Copy caption</button><button class="btn" data-act="shareimg" data-i="${v.i||0}">🖼 Share image instead</button></div>${mobile?'<p class="mt-2 text-xs text-white/45">Long-press the video to save it to your camera roll.</p>':''}`);
}
async function shareVideo(){
 const v=LV;if(!v)return;
 const f=videoFile(v);
 if(canShareFiles(f)){
  try{await navigator.share({files:[f],title:'My AniDNA Wrapped',text:shareText()});return}
  catch(e){if(e&&e.name==='AbortError')return}
 }
 showVideoBlocked(v);
}
async function renderMp4(cap,c,im,single,idx,dur,per,cancelled){
 const fps=30,frameDuration=Math.round(1e6/fps),totalFrames=Math.round(dur/1000*fps),configs=[];
 for(const codec of ['avc1.42001F','avc1.4D001F','avc1.42E01E','avc1.640028'])for(const hardwareAcceleration of ['prefer-hardware','no-preference'])configs.push({codec,width:cap.width,height:cap.height,bitrate:2500000,framerate:fps,hardwareAcceleration,avc:{format:'avc'}});
 let config=null;
 for(const candidate of configs){try{const result=await VideoEncoder.isConfigSupported(candidate);if(result.supported){config=result.config||candidate;break}}catch(e){}}
 if(!config)return null;
 let encoder=null,muxer=null,encodingError=null;
 try{
  muxer=new Mp4Muxer.Muxer({target:new Mp4Muxer.ArrayBufferTarget(),video:{codec:'avc',width:cap.width,height:cap.height},fastStart:'in-memory'});
  encoder=new VideoEncoder({output:(chunk,meta)=>muxer.addVideoChunk(chunk,meta),error:e=>{encodingError=e}});
  encoder.configure(config);
  for(let i=0;i<totalFrames;i++){
   if(cancelled())return null;
   const elapsed=i/fps*1000,framesPerSlide=per/1000*fps,sl=single?idx:Math.min(LAST,Math.floor(i/framesPerSlide)),progress=single?i/totalFrames:(i%framesPerSlide)/framesPerSlide;
   drawSlide(c,cap.width,cap.height,sl,progress,im,(elapsed/7000)%1,false,true);
   const frame=new VideoFrame(cap,{timestamp:Math.round(i*(1e6/fps)),duration:frameDuration});
   try{encoder.encode(frame,{keyFrame:i%60===0})}finally{frame.close()}
   if(encodingError)throw encodingError;
   while(encoder.encodeQueueSize>4){if(cancelled())return null;await new Promise(r=>setTimeout(r,0))}
   const pct=Math.round((i+1)/totalFrames*100),vp=$('#vp');if(vp)vp.textContent=`Rendering Video… (${pct}%)`;const vb=$('#vb');if(vb)vb.style.width=pct+'%';
   await new Promise(r=>setTimeout(r,0));
  }
  await encoder.flush();if(encodingError)throw encodingError;encoder.close();encoder=null;muxer.finalize();
  return new Blob([muxer.target.buffer],{type:'video/mp4'});
 }finally{if(encoder)try{encoder.close()}catch(e){}}
}
let wakeLock=null,wakeWanted=false;
async function lockScreen(){
 wakeWanted=true;
 try{if('wakeLock' in navigator&&!wakeLock){const w=await navigator.wakeLock.request('screen');wakeLock=w;w.addEventListener('release',()=>{if(wakeLock===w)wakeLock=null})}}catch(e){}
}
function unlockScreen(){wakeWanted=false;try{if(wakeLock){wakeLock.release();wakeLock=null}}catch(e){}}
addEventListener('visibilitychange',()=>{if(wakeWanted&&document.visibilityState==='visible')lockScreen()});
async function exportVideo(mode,at){
 const my=++videoReq,single=mode==='slide',idx=single?(Number.isInteger(at)?at:cur()):0,dur=single?9000:30000,per=single?9000:5000,ver=slideVer;
 const low=!!((navigator.deviceMemory&&navigator.deviceMemory<=4)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4));
 const W=low?720:1080,H=low?1280:1920,bps=low?2.5e6:3.5e6;
 const cap=document.createElement('canvas');cap.width=W;cap.height=H;
  const canRecord=!!(window.MediaRecorder&&cap.captureStream&&typeof MediaRecorder.isTypeSupported==='function'),hasWebCodecs=typeof VideoEncoder!=='undefined'&&typeof VideoFrame!=='undefined'&&typeof Mp4Muxer!=='undefined';
  const mt=canRecord?MT.find(t=>{try{return MediaRecorder.isTypeSupported(t)}catch(e){return false}}):null;
  const bad=()=>showMsg('Video export isn’t available here',inApp?'This in-app browser can’t record video. Tap ⋯ → Open in Chrome/Safari, then try again. You can still save any slide as a PNG (hold the image → Save to Photos).':'Your browser couldn’t record the video. Try Chrome, Edge or Safari — or save the slides as PNGs.');
  if(!mt&&!hasWebCodecs)return bad();
  let cancelled=false;const ch=[];let rec=null,raf=0,fallback=0,guard=0,myVC=null;
 try{
  try{await Promise.all([document.fonts.load('700 40px "Space Grotesk"'),document.fonts.load('500 30px Inter')])}catch(e){}
    const raw=await getImgs(),im=low?smallImgs(raw):raw,c=cap.getContext('2d');drawSlide(c,W,H,single?idx:0,0,im,0,false,true);
    if(hasWebCodecs){
     modal(`<p id="vp" class="font-semibold">Rendering Video… (0%)</p><div class="mt-3 h-2 overflow-hidden rounded bg-white/10"><div id="vb" class="h-full rounded bg-gradient-to-r from-cyan-400 to-violet-500" style="width:0"></div></div><p class="mt-2 text-xs text-white/40">${W}×${H} · ${single?'9s':'30s'} · keep this tab open while rendering.</p><button class="btn mt-4" data-act="vcancel">Cancel</button>`);
     myVC=()=>{cancelled=true};VC=myVC;await lockScreen();let mp4=null;
     try{mp4=await renderMp4(cap,c,im,single,idx,dur,per,()=>cancelled)}catch(e){mp4=null}
     if(VC===myVC)VC=null;
     if(cancelled)return;
     if(mp4&&mp4.size){hideModal();const name=(single?`anidna-slide-${idx+1}`:'anidna-wrapped')+'.mp4';LV={blob:mp4,type:'video/mp4',name,url:null,ver,mode:single?'slide':'reel',idx:single?idx:0,i:single?idx:0};showVideoReady(LV);return}
     if(!mt)return bad();
     drawSlide(c,W,H,single?idx:0,0,im,0,false,true);
    }
   const stream=cap.captureStream(0),track=stream.getVideoTracks()[0],manual=!!(track&&track.requestFrame);
   if(!manual){stream.getTracks().forEach(t=>t.stop());const auto=cap.captureStream(24);rec=new MediaRecorder(auto,{mimeType:mt,videoBitsPerSecond:bps});}
   else rec=new MediaRecorder(stream,{mimeType:mt,videoBitsPerSecond:bps});
  rec.ondataavailable=e=>{if(e.data&&e.data.size)ch.push(e.data)};
  const stopped=new Promise((res,rej)=>{rec.onstop=res;rec.onerror=()=>rej(new Error('rec'))});
  modal(`<p id="vp" class="font-semibold">${single?`Rendering Slide ${idx+1} Video… (0%)`:'Rendering Full Reel… Slide 1/6 (0%)'}</p><div class="mt-3 h-2 overflow-hidden rounded bg-white/10"><div id="vb" class="h-full rounded bg-gradient-to-r from-cyan-400 to-violet-500" style="width:0"></div></div><p class="mt-2 text-xs text-white/40">${W}×${H} · ${single?'9s':'30s'} · keep this tab open while rendering.</p><button class="btn mt-4" data-act="vcancel">Cancel</button>`);
  myVC=()=>{cancelled=true;if(raf)cancelAnimationFrame(raf);raf=0;if(fallback)clearInterval(fallback);fallback=0;if(guard)clearTimeout(guard);guard=0;try{if(rec&&rec.state!=='inactive')rec.stop()}catch(e){}};
  VC=myVC;
  await lockScreen();
   /* Advance one exact virtual frame per draw; slow devices may take longer, but never jump over entrances. */
   const fps=24,framesPerSlide=per/1000*fps,totalFrames=dur/1000*fps,tail=450;
    const recordingStarted=performance.now();rec.start();
   let lastDraw=0,frame=0,tailAt=0;
   const capture=()=>{if(manual)track.requestFrame()};
   const draw=()=>{
    const now=performance.now();
    if(frame>=totalFrames){
     if(!tailAt){const sl=single?idx:LAST;drawSlide(c,W,H,sl,1,im,((totalFrames/fps)/7)%1,false,true);capture();tailAt=now}
     if(now-tailAt>=tail){try{if(rec.requestData)rec.requestData()}catch(x){}try{if(rec.state!=='inactive')rec.stop()}catch(x){}return false}
     return true;
    }
    const n=frame++,e=n/fps*1000,sl=single?idx:Math.min(LAST,Math.floor(n/framesPerSlide));
    const pp=single?n/totalFrames:(n%framesPerSlide)/framesPerSlide;
    const pct=Math.round(e/dur*100);
    drawSlide(c,W,H,sl,pp,im,(e/7000)%1,false,true);capture();
    const vp=$('#vp');if(vp){vp.textContent=single?`Rendering Slide ${idx+1} Video… (${pct}%)`:`Rendering Full Reel… Slide ${sl+1}/6 (${pct}%)`;const vb=$('#vb');if(vb)vb.style.width=pct+'%'}
    return true;
   };
   const loop=()=>{if(cancelled)return;const now=performance.now();if(now-lastDraw>=1000/fps){lastDraw=now;if(!draw())return}raf=requestAnimationFrame(loop)};
   raf=requestAnimationFrame(loop);
   /* Fallback also advances one frame at a time; it cannot skip animation progress. */
   fallback=setInterval(()=>{if(cancelled)return;const now=performance.now();if(now-lastDraw>=1000/fps){lastDraw=now;if(!draw()){clearInterval(fallback);fallback=0}}},100);
  /* Watchdog: never leave the progress modal stuck forever. */
   guard=setTimeout(()=>{if(!cancelled&&rec&&rec.state!=='inactive'){try{rec.stop()}catch(e){}}},dur*3+tail+10000);
    await Promise.race([stopped,new Promise(r=>setTimeout(r,dur*3+tail+15000))]);
    var recordingDuration=performance.now()-recordingStarted;
  if(VC===myVC)VC=null;
  if(fallback)clearInterval(fallback);fallback=0;
  if(guard)clearTimeout(guard);guard=0;
 }catch(e){if(VC===myVC)VC=null;if(fallback)clearInterval(fallback);if(guard)clearTimeout(guard);if(my!==videoReq)return;hideModal();return bad()}
 finally{unlockScreen()}
 if(my!==videoReq)return;
 hideModal();
 if(cancelled)return toast('Video export cancelled');
  const type=rec.mimeType||mt;let blob=new Blob(ch,{type});if(!blob.size)return bad();
  if(type.toLowerCase().startsWith('video/webm'))try{blob=new Blob([fixWebmDuration(await blob.arrayBuffer(),recordingDuration||dur)],{type})}catch(e){}
  const mime=type.toLowerCase(),ext=mime.includes('mp4')?'mp4':mime.includes('matroska')||mime.includes('mkv')?'mkv':'webm',name=(single?`anidna-slide-${idx+1}`:'anidna-wrapped')+'.'+ext;
 LV={blob,type,name,url:null,ver,mode:single?'slide':'reel',idx:single?idx:0,i:single?idx:0};
 showVideoReady(LV);
}

/* ---------- Story fit ---------- */
function fitSlide(){
 const sl=$('#sl').firstElementChild;if(!sl)return;
 if(sl.classList.contains('sl-final')){sl.style.padding='0';sl.style.justifyContent='center';const w=sl.firstElementChild;w.style.width='100%';w.style.maxHeight='100%';w.style.transform='';return}
 let w=sl.firstElementChild;
 if(!w||!w.classList.contains('sw')){w=document.createElement('div');w.className='sw';while(sl.firstChild)w.appendChild(sl.firstChild);sl.appendChild(w)}
 const rc=$('#rcpt'),hasRc=rc&&!rc.classList.contains('hidden');
 const top=$('#bars').parentElement.offsetHeight+6,bot=$('#sbar').offsetHeight+(hasRc?Math.max(76,rc.offsetHeight+24):10);
 sl.style.padding=`${top}px 20px ${bot}px`;w.style.transform='';
 const k=Math.min(1,($('#stage').clientHeight-top-bot)/w.offsetHeight);
 if(k<1)w.style.transform=`scale(${k.toFixed(3)})`;
}
let fxFitT=0;
function onViewport(){
 if($('#story').classList.contains('hidden'))return;
 storyReceipt(si);fitSlide();clearTimeout(fxFitT);
 fxFitT=setTimeout(()=>{if(!$('#story').classList.contains('hidden')&&si<LAST)startFx()},250);
}
addEventListener('resize',onViewport);addEventListener('orientationchange',onViewport);

/* ---------- Quick-tap popular chips ---------- */
const CH=[
 [20,'Naruto',['Action','Adventure','Comedy','Fantasy'],220,23,2002,79,'Pierrot'],
 [21,'One Piece',['Action','Adventure','Comedy','Fantasy'],1100,24,1999,88,'Toei Animation'],
 [16498,'Attack on Titan',['Action','Drama','Fantasy','Mystery'],25,24,2013,85,'Wit Studio'],
 [113415,'Jujutsu Kaisen',['Action','Drama','Fantasy','Supernatural'],24,24,2020,85,'MAPPA'],
 [101922,'Demon Slayer',['Action','Fantasy','Supernatural'],26,23,2019,83,'ufotable'],
 [813,'Dragon Ball Z',['Action','Adventure','Fantasy','Sci-Fi'],291,24,1989,81,'Toei Animation'],
 [151807,'Solo Leveling',['Action','Adventure','Fantasy'],12,24,2024,82,'A-1 Pictures'],
 [127230,'Chainsaw Man',['Action','Comedy','Fantasy','Horror'],12,24,2022,85,'MAPPA'],
 [269,'Bleach',['Action','Adventure','Supernatural'],366,24,2004,79,'Pierrot'],
 [11061,'Hunter x Hunter',['Action','Adventure','Fantasy'],148,23,2011,89,'Madhouse'],
 [1535,'Death Note',['Mystery','Psychological','Supernatural','Thriller'],37,23,2006,84,'Madhouse'],
 [101348,'Vinland Saga',['Action','Adventure','Drama'],24,24,2019,87,'Wit Studio'],
 [9253,'Steins;Gate',['Drama','Sci-Fi','Thriller'],24,24,2011,88,'White Fox'],
 [1575,'Code Geass',['Action','Drama','Mecha','Sci-Fi'],25,24,2006,87,'Sunrise'],
 [19,'Monster',['Drama','Mystery','Psychological','Thriller'],74,24,2004,88,'Madhouse'],
 [21519,'Your Name',['Drama','Romance','Supernatural'],1,106,2016,86,'CoMix Wave Films'],
 [124080,'Horimiya',['Comedy','Romance','Slice of Life'],13,23,2021,82,'CloverWorks'],
 [140960,'Spy x Family',['Action','Comedy'],12,24,2022,85,'Wit Studio'],
 [20464,'Haikyuu!!',['Comedy','Drama','Sports'],25,24,2014,85,'Production I.G'],
 [101921,'Kaguya-sama',['Comedy','Psychological','Romance','Slice of Life'],12,25,2019,84,'A-1 Pictures']
].map(([id,title,genres,eps,dur,year,avg,st])=>({id,title,genres,eps,dur,year,avg,studios:[st],cover:null,alt:'',score:0}));
function renderChips(){$('#chips').innerHTML=CH.map(p=>{const on=picks.some(x=>x.id===p.id);return `<button class="tp${on?' on':''}" data-chip="${p.id}" aria-pressed="${on}">${on?'✓ ':''}${esc(p.title)}</button>`}).join('')}
let cvBusy=false,cvDone=false;
async function chipCovers(){
 if(cvBusy||cvDone)return;cvBusy=true;
 try{const d=await gql(`query($ids:[Int]){Page(perPage:20){media(id_in:$ids,type:ANIME){id coverImage{large}}}}`,{ids:CH.map(p=>p.id)});
  d.Page.media.forEach(m=>{const p=CH.find(x=>x.id===m.id),c=m.coverImage||{};if(p&&!p.cover){p.cover=c.large||null;p.thumb=c.large||null;p.alt=c.large||''}});
  cvDone=true;renderPicks();if(S&&S.all.some(a=>CH.includes(a))){const k=sel;renderResult();sel=k;showSel()}
 }catch(e){}
 cvBusy=false;
}
/* Keep the 20 quick-tap covers off the critical path: idle or on scroll, never at first paint. */
function deferChips(){
 const kick=()=>{
  chipCovers();
  setTimeout(()=>{if(!cvDone&&!document.hidden)toast('Fetching cover art…',1800)},4200);
 };
 if('requestIdleCallback' in window)requestIdleCallback(kick,{timeout:5000});
 else setTimeout(kick,3000);
}
$('#chips').onclick=e=>{
 const b=e.target.closest('[data-chip]');if(!b)return;const p=CH.find(x=>x.id===+b.dataset.chip),i=picks.indexOf(p);
 if(i>=0)picks.splice(i,1);
 else{if(picks.some(x=>x.id===p.id))return toast('Already in your picks');picks.push(p);if(!p.cover)chipCovers()}
 renderPicks();
};

/* ---------- Manual-mode estimates ---------- */
let MW=null,MR=76;
$('#mp').onclick=e=>{
 const b=e.target.closest('.tp');if(!b)return;
 if(b.dataset.w!==undefined){const k=+b.dataset.w;MW=MW===k?null:k}else MR=+b.dataset.r;
 document.querySelectorAll('#mp [data-w]').forEach(x=>x.classList.toggle('on',MW===+x.dataset.w));
 document.querySelectorAll('#mp [data-r]').forEach(x=>x.classList.toggle('on',MR===+x.dataset.r));
};

/* ---------- wiring ---------- */
let tt;function toast(m,ms=2600){const t=$('#toast');t.textContent=m;t.classList.remove('hidden');clearTimeout(tt);tt=setTimeout(()=>t.classList.add('hidden'),ms)}
const open=()=>!$('#story').classList.contains('hidden'),cur=()=>open()?si:sel,pauseIf=()=>{if(open()){paused=true;$('#pz').textContent='▶'}};
async function copyCaption(){
 try{
  if(navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(shareText());toast('Caption copied');return}
  const t=document.createElement('textarea');t.value=shareText();t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();const ok=document.execCommand('copy');t.remove();
  if(ok)toast('Caption copied');else toast('Couldn’t copy caption. Select and copy it manually.');
 }catch(e){toast('Couldn’t copy caption. Select and copy it manually.')}
}
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-act]');if(!a||a.disabled)return;
 ({play,save:()=>{pauseIf();saveSlide(cur())},share:()=>{pauseIf();shareMenu(cur())},shareimg:el=>{const n=+el.dataset.i,i=Number.isInteger(n)?n:cur();hideModal();shareSlide(i)},vshare:shareVideo,videoslide:el=>{const n=+el.dataset.i;pauseIf();openVideo('slide',Number.isInteger(n)?n:cur())},videoreel:()=>{pauseIf();openVideo('reel')},vslide:()=>{pauseIf();openVideo('slide',cur())},vreel:()=>{pauseIf();openVideo('reel')},mclose:hideModal,vcancel:hideModal,bclose:()=>$('#inapp').classList.add('hidden'),close:closeStory,
  prev:()=>go(si-1),next:()=>si<LAST&&go(si+1),
  doshare:el=>{const i=+el.dataset.i,b=SLIDE_BLOBS.get(slideKey(i));if(b)doShare(b,i);else{hideModal();shareSlide(i)}},
    copycap:copyCaption,'download-feedback':el=>{toast('Download started. If it doesn’t appear, try again.');el.removeAttribute('data-act')},
  pause:()=>{paused=!paused;$('#pz').textContent=paused?'▶':'❚❚'}})[a.dataset.act](a);
});
document.addEventListener('keydown',e=>{if($('#story').classList.contains('hidden'))return;
 if(e.key==='Escape')closeStory();if(e.key==='ArrowRight'&&si<LAST)go(si+1);if(e.key==='ArrowLeft')go(si-1)});
renderPicks();renderEmpty();deferChips();
if(inApp)$('#inapp').classList.replace('hidden','flex');
$('#pills').onclick=e=>{const b=e.target.closest('[data-sel]');if(b&&!b.disabled){sel=+b.dataset.sel;showSel()}};
$('#modal').addEventListener('click',e=>{if(e.target===e.currentTarget)hideModal()});
