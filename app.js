import * as store from './store.js';
import {parseLabel,readLabel} from './label.js';
import {eanOk,norm,findBarcode,startScanner,lookup,picture} from './scan.js';

const $=i=>document.getElementById(i);
const el=(t,p={},...k)=>{const e=document.createElement(t);for(const a in p)a in e&&a!=='style'?e[a]=p[a]:e.setAttribute(a,p[a]);e.append(...k);return e};
const NS='http://www.w3.org/2000/svg';
const svg=(d,box='0 0 24 24')=>{const s=document.createElementNS(NS,'svg');s.setAttribute('viewBox',box);for(const x of[].concat(d)){const p=document.createElementNS(NS,'path');p.setAttribute('d',x);s.append(p)}return s};
const num=x=>{if(x===null||x===undefined||x==='')return null;const n=parseFloat(String(x).replace(/\s/g,'').replace(',','.'));return Number.isFinite(n)&&n>=0?n:null};
const whole=x=>{const s=String(x??'').replace(/\D/g,'');return s?Number(s):null};
const N=x=>Number(x)||0,r1=n=>Math.round((n+Number.EPSILON)*10)/10;
const f1=n=>r1(N(n)).toLocaleString(undefined,{maximumFractionDigits:1}),f0=n=>Math.round(N(n)).toLocaleString();
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const dt=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const shift=(s,n)=>{const d=dt(s);d.setDate(d.getDate()+n);return iso(d)};
const today=()=>iso(new Date()),dfmt=(d,o)=>dt(d).toLocaleDateString('en-GB',o);
const dayText=d=>d===today()?'Today':d===shift(today(),-1)?'Yesterday':dfmt(d,{weekday:'short',day:'numeric',month:'short'});
const SLOTS=['Breakfast','Lunch','Dinner','Snack'];
const slotNow=()=>{const h=new Date().getHours();return h<11?'Breakfast':h<15?'Lunch':h>=18&&h<22?'Dinner':'Snack'};
const MAC=[['carbs','Carbs','--carb'],['protein','Protein','--prot'],['fat','Fat','--fat']];
const V=[['kcal','Energy, kcal'],['fat','Fat, g'],['sat','of which saturated, g'],['carbs','Carbs, g'],['sugar','of which sugars, g'],['fibre','Fibre, g'],['protein','Protein, g'],['salt','Salt, g']];
const TABS=[['all','All foods'],['meals','Meals'],['scan','Scanned'],['mine','Created by me']];
const PLUS='M12 5v14M5 12h14',TICK='M5 12l5 5 9-10';

const S={foods:new Map,log:new Map,meals:new Map,groceries:new Map};
let goals={},goalsKnown=false,lastBackup=0,day=today(),last=day,end=day,view='diary',tab='all',slot=null,draft=null,picked=new Set;
let ctl=null,shotUrl=null,undo=null,toastT,up=null,cam=null,code0='',photo=null;

/* ---------- storage: on this device ---------- */
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const plain=o=>JSON.parse(JSON.stringify(o));
const clean=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==null&&v!==undefined&&v!==''));
let asked=false;
async function put(k,id,v){await up;await store.put(k,id,v);S[k].set(id,v);draw();if(!asked){asked=true;navigator.storage?.persist?.().catch(()=>{})}}
async function drop(k,id){await up;await store.drop(k,id);S[k].delete(id);draw()}
const oops=e=>toast(e?.name==='QuotaExceededError'?'Your phone has no space left for this app.':'Not saved. Close the app, open it again and retry.');
const say=t=>{$('note').hidden=!t;$('note').textContent=t||''};
async function connect(){
  try{const d=await store.loadAll();for(const k of store.KINDS)S[k]=d[k];goals=d.kv.get('goals')||{};lastBackup=N(d.kv.get('lastBackup'))}
  catch{say('This browser does not let the app save anything. Private mode may be on.')}
  goalsKnown=true;fillGoals();draw();
}

/* ---------- diary ---------- */
const of=d=>[...S.log].filter(([,e])=>e.date===d).sort((a,b)=>N(a[1].at)-N(b[1].at));
const tot=(es,k)=>es.reduce((a,[,e])=>a+N(e[k]),0);
const slotOf=e=>SLOTS.includes(e.meal)?e.meal:'Snack';
const amount=e=>e.count?f1(e.count)+' × '+(e.pn||'piece')+' ('+f1(e.pg)+' '+(e.unit||'g')+')':f1(e.grams)+' '+(e.unit||'g');
const okPic=t=>typeof t==='string'&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(t)?t:'';
const face=(t,n)=>{const e=el('span',{className:'th'});if(okPic(t))e.style.backgroundImage='url("'+t+'")';else e.textContent=(String(n||'?').trim()[0]||'?').toUpperCase();return e};
function item(thumb,name,kcal,info,open,side){return el('div',{className:'item'},el('button',{className:'main',type:'button',onclick:open},face(thumb,name),el('span',{},String(name||'Food'),el('small',{},el('b',{},f0(kcal)+' kcal'),'  •  '+info))),...(side?[side]:[]))}
function ring([k,name,c],es){
  const v=tot(es,k),g=N(goals[k]),p=g?v/g:0,s=document.createElementNS(NS,'svg'),C=2*Math.PI*44;s.setAttribute('viewBox','0 0 100 100');s.setAttribute('aria-hidden','true');
  for(const[col,len]of[['#474b47',C],[`var(${c})`,Math.min(1,p)*C]]){if(!len)continue;const o=document.createElementNS(NS,'circle');for(const[a,b]of Object.entries({cx:50,cy:50,r:44,transform:'rotate(-90 50 50)','stroke-dasharray':len+' '+C}))o.setAttribute(a,b);o.style.stroke=col;s.append(o)}
  const t=document.createElementNS(NS,'text');t.setAttribute('x',50);t.setAttribute('y',59);t.style.fill=`var(${c})`;t.textContent=g?Math.round(p*100)+'%':f0(v);s.append(t);
  return el('div',{className:'card ring'},el('h3',{},name),s,el('p',{},el('b',{},f0(v)),g?' / '+f0(g)+' g':' g'));
}
function weekBars(box,to,pick){
  const ds=[...Array(7)].map((_,i)=>shift(to,i-6)),ks=ds.map(d=>tot(of(d),'kcal')),mx=Math.max(N(goals.kcal),...ks,1);
  box.replaceChildren(...ds.map((d,i)=>{const bar=el('i');bar.style.height=ks[i]/mx*100+'%';const b=el('button',{type:'button',onclick:()=>{go(d);show('diary')}},el('span',{className:'col'},bar),el('span',{},dfmt(d,{weekday:'short'})),el('span',{},dfmt(d,{day:'numeric'})));b.setAttribute('aria-pressed',pick&&d===day);b.setAttribute('aria-label',dfmt(d,{weekday:'long',day:'numeric',month:'long'})+', '+f0(ks[i])+' kcal');return b}));
  return ks;
}
function draw(){
  const es=of(day),k=tot(es,'kcal'),g=N(goals.kcal),now=today();
  $('dayname').firstElementChild.textContent=dayText(day);$('now').hidden=day===now;$('wnext').disabled=end>=now;
  $('big').replaceChildren(...(g?k<=g?[el('b',{},f0(g-k)),' kcal left']:[el('b',{},f0(k-g)),' kcal over your goal']:[el('b',{},f0(k)),' kcal']));
  $('fill').style.width=g?Math.min(100,k/g*100)+'%':'0';
  $('eaten').textContent=f0(k)+' kcal eaten';$('goalt').textContent=g?'Goal: '+f0(g):'';$('setgoal').hidden=!!g||!goalsKnown;
  $('rings').replaceChildren(...MAC.map(m=>ring(m,es)));
  const no=es.filter(([,e])=>e.carbs===undefined&&e.protein===undefined&&e.fat===undefined).length;
  $('miss').hidden=!no;$('miss').textContent=no===1?'1 food has no carbs, protein and fat yet, so the rings show too little. Open it in the food list and read its label.':no+' foods have no carbs, protein and fat yet, so the rings show too little. Open them in the food list and read their labels.';
  const prev=of(shift(day,-1));$('copy').hidden=!!es.length||!prev.length;
  $('copyt').textContent='Same food as '+(day===now?'yesterday':'the day before')+'?';$('copyk').textContent=prev.length+(prev.length===1?' food, ':' foods, ')+f0(tot(prev,'kcal'))+' kcal';
  for(const id of picked)if(!S.log.has(id))picked.delete(id);
  $('meals').replaceChildren(...SLOTS.flatMap(m=>{
    const x=es.filter(([,e])=>slotOf(e)===m),mk=tot(x,'kcal');
    const h=el('div',{className:'mh'},el('div',{},el('h2',{},m),el('p',{},x.length?f0(mk)+' kcal'+(g?' ('+Math.round(mk/g*100)+'%)':''):'')),el('button',{className:'icon',type:'button',onclick:()=>openLib(m),ariaLabel:'Add food to '+m},svg(['M12 3a9 9 0 1 0 .01 0',"M12 8v8M8 12h8"])));
    return x.length?[h,el('div',{className:'list'},...x.map(([id,e])=>{const b=el('button',{className:'side',type:'button',ariaLabel:'Choose '+e.name,onclick:()=>{picked.has(id)?picked.delete(id):picked.add(id);draw()}},el('span',{className:'pick'},svg(TICK)));b.setAttribute('aria-pressed',picked.has(id));return item(S.foods.get(e.food)?.thumb,e.name,e.kcal,amount(e),()=>openEntry(id,e),b)}))]:[h];
  }));
  $('sel').hidden=!picked.size||view!=='diary';$('selt').textContent=picked.size+(picked.size===1?' food, ':' foods, ')+f0(tot([...picked].map(i=>[i,S.log.get(i)]),'kcal'))+' kcal';$('scopy').disabled=day===now;
  $('fab').hidden=view!=='diary'||picked.size>0;
  weekBars($('week'),end,true);
  if(end===now){const ks=weekBars($('week2'),now,false).filter(x=>x);$('avg').textContent=ks.length?'Average '+f0(ks.reduce((a,b)=>a+b)/ks.length)+' kcal on '+ks.length+(ks.length===1?' day':' days')+' with food':'No food in the diary yet.'}
  drawFoods();drawGroc();
}
function go(d){if(d>today())d=today();day=d;picked.clear();if(d>end||d<shift(end,-6)){end=d;}draw()}
function show(v){view=v;if(v==='me')backText();if(v==='me'&&end!==today()){end=day=today();}for(const x of['diary','groc','me'])$('v-'+x).hidden=x!==v;document.querySelectorAll('nav button').forEach(b=>b.dataset.v===v?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));draw();scrollTo(0,0)}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.v));
$('dayname').onclick=()=>{const c=$('cal');c.hidden=!c.hidden;$('dayname').setAttribute('aria-expanded',!c.hidden)};
$('now').onclick=()=>go(today());$('wprev').onclick=()=>{end=shift(end,-7);day=end;picked.clear();draw()};$('wnext').onclick=()=>{const n=shift(end,7);end=n>today()?today():n;day=end;picked.clear();draw()};
async function addMany(list,msg){const ids=[];try{await Promise.all(list.map((e,i)=>{const id=newId()+i;ids.push(id);return put('log',id,{...plain(e),at:Date.now()+i})}));toast(msg,()=>Promise.all(ids.map(i=>drop('log',i))))}catch(e){oops(e)}}
$('copyb').onclick=async()=>{$('copyb').disabled=true;await addMany(of(shift(day,-1)).map(([,e])=>({...e,date:day})),'Copied');$('copyb').disabled=false};
const chosen=()=>[...picked].map(i=>S.log.get(i)).filter(Boolean);
$('scopy').onclick=()=>{const c=chosen();picked.clear();addMany(c.map(e=>({...e,date:today()})),'Copied to today');draw()};
$('sdel').onclick=async()=>{const old=[...picked].map(i=>[i,plain(S.log.get(i))]);picked.clear();try{await Promise.all(old.map(([i])=>drop('log',i)));toast('Deleted',()=>Promise.all(old.map(([i,v])=>put('log',i,v))))}catch(e){oops(e)}};
$('smeal').onclick=()=>{const c=chosen();$('mlist').textContent=c.map(e=>e.name).join(', ');$('mname').value=slotOf(c[0]);$('mdlg').showModal();$('mname').select()};
$('mno').onclick=()=>$('mdlg').close();
$('mform').onsubmit=async e=>{e.preventDefault();const n=$('mname').value.trim();if(!n)return toast('Type a name first.');const items=chosen().map(({date,at,meal,...x})=>plain(x));try{await put('meals',newId(),{name:n,items,usedAt:Date.now()});picked.clear();$('mdlg').close();draw();toast('Meal saved')}catch(x){oops(x)}};

/* ---------- log food list ---------- */
function openLib(m){slot=m||null;$('libt').textContent=m?'Add to '+m.toLowerCase():'Log food';drawFoods();$('lib').showModal();$('lib').scrollTop=0}
$('fab').onclick=()=>openLib();$('libx').onclick=()=>$('lib').close();
const lastAmt=f=>{const c=num(f.lastCount);if(c&&num(f.pg))return{count:c,pn:f.pn,pg:num(f.pg),grams:c*num(f.pg)};return{grams:num(f.lastGrams)}};
const entry=(id,f,a,m)=>{const x=k=>num(f[k])===null?null:Math.round(num(f[k])*a.grams)/100;return clean({name:f.name||'Food',food:id,unit:f.unit||'g',grams:a.grams,count:a.count,pn:a.count?a.pn:null,pg:a.count?a.pg:null,kcal:x('kcal')||0,carbs:x('carbs'),protein:x('protein'),fat:x('fat'),meal:m,date:day,at:Date.now(),per:clean({...pick(f),name:null,thumb:null})})};
function drawFoods(){
  $('tabs').replaceChildren(...TABS.map(([k,t])=>{const b=el('button',{type:'button',onclick:()=>{tab=k;drawFoods()}},t);b.setAttribute('aria-pressed',tab===k);return b}));
  const q=$('q').value.trim().toLowerCase(),hit=t=>!q||t.toLowerCase().includes(q),by=(a,b)=>N(b[1].usedAt)-N(a[1].usedAt),out=[];
  const plus=(n,f)=>el('button',{className:'side',type:'button',ariaLabel:'Add '+n+' now',onclick:f},svg(PLUS));
  if(tab==='meals'||tab==='all')for(const[id,m]of[...S.meals].sort(by)){const it=Array.isArray(m.items)?m.items:[];if(!hit(m.name+' '+it.map(i=>i.name).join(' ')))continue;
    const add=()=>{$('lib').close();put('meals',id,{...plain(m),usedAt:Date.now()}).catch(()=>{});addMany(it.map(i=>({...i,meal:slot||slotNow(),date:day})),m.name+' added')};
    const del=el('button',{className:'side bad',type:'button',ariaLabel:'Delete meal '+m.name,onclick:async()=>{const old=plain(m);try{await drop('meals',id);toast('Meal deleted',()=>put('meals',id,old))}catch(e){oops(e)}}},svg('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13'));
    out.push([m,item(S.foods.get(it[0]?.food)?.thumb,m.name,it.reduce((a,i)=>a+N(i.kcal),0),it.length+(it.length===1?' food':' foods'),add,tab==='meals'?del:plus(m.name,add))])}
  if(tab!=='meals')for(const[id,f]of S.foods){if(tab==='scan'&&!['label','estimate','database'].includes(f.source)||tab==='mine'&&f.source!=='typed'||!hit([f.name,f.brand,f.barcode].join(' ')))continue;
    const a=lastAmt(f),g=a.grams||100;
    out.push([f,item(f.thumb,f.name,N(f.kcal)*g/100,amount(a.grams?{...a,unit:f.unit}:{grams:100,unit:f.unit}),()=>openFood(id,f),plus(f.name,async()=>{if(!a.grams)return openFood(id,f);$('lib').close();put('foods',id,{...plain(f),usedAt:Date.now()}).catch(()=>{});addMany([entry(id,f,a,slot||slotNow())],f.name+' added')}))])}
  out.sort((a,b)=>N(b[0].usedAt)-N(a[0].usedAt));
  $('foods').replaceChildren(out.length?el('div',{className:'list',style:'margin:0'},...out.slice(0,80).map(x=>x[1])):el('p',{className:'empty'},q?'Nothing saved matches that. Scan its barcode or type it in.':tab==='meals'?'No meals yet. In the diary, tick the circles next to some foods, then choose Save as meal.':'Nothing here yet. Scan the barcode on a pack to start.'));
}
$('q').oninput=drawFoods;

/* ---------- food sheet ---------- */
$('vals').append(...V.map(([k,t])=>el('label',{className:'field'},t,el('input',{type:'text',inputMode:'decimal',id:'v-'+k,autocomplete:'off'}))),
  el('label',{className:'field'},'One piece is called',el('input',{type:'text',id:'v-pn',autocomplete:'off',placeholder:'egg, cube, cup'})),el('label',{className:'field'},'One piece, g or ml',el('input',{type:'text',inputMode:'decimal',id:'v-pg',autocomplete:'off'})),
  el('label',{className:'field wide'},'Whole pack, g or ml',el('input',{type:'text',inputMode:'decimal',id:'v-pack',autocomplete:'off'})),
  el('label',{className:'btn wide',style:'text-align:center'},'Read the values from a label photo',el('input',{type:'file',accept:'image/*',id:'cam2'})),
  el('label',{className:'field wide'},'Or use the iPhone text scanner: tap in the box, choose Scan Text, and point at the table',el('textarea',{id:'v-text',rows:3,autocomplete:'off',spellcheck:false})));
const pick=f=>({name:String(f.name||''),brand:String(f.brand||''),barcode:String(f.barcode||''),unit:f.unit==='ml'?'ml':'g',source:f.source||'typed',thumb:okPic(f.thumb),pn:String(f.pn||''),pg:num(f.pg),pack:num(f.pack),kj:num(f.kj),...Object.fromEntries(V.map(([k])=>[k,num(f[k])]))});
function sheet(d){
  draft=d;$('busy').hidden=true;$('form').hidden=false;const f=d.f;
  $('v-name').value=f.name;$('v-pn').value=f.pn;for(const k of[...V.map(v=>v[0]),'pg','pack'])$('v-'+k).value=f[k]??'';
  $('amt').value=d.amt??'';$('det').open=!!d.open;$('shot').hidden=!d.photo||!shotUrl;if(d.photo&&shotUrl)$('shot').src=shotUrl;
  $('add').textContent=d.entry?'Save changes':day===today()?'Add to today':'Add to '+dayText(day);
  $('keep').hidden=!!d.entry;$('del').hidden=!(d.entry||d.id&&S.foods.has(d.id));$('nameline').hidden=!(d.open||!f.name);$('v-text').value='';$('dth').style.pointerEvents=d.entry?'none':'';
  calc();if(!$('dlg').open)$('dlg').showModal();$('dlg').scrollTop=0;
}
const openFood=(id,f)=>{const a=lastAmt(f);sheet({id,f:pick(f),mode:a.count?'p':'g',amt:a.count||a.grams||null,meal:slot||slotNow()})};
const openEntry=(id,e)=>sheet({entry:id,at:e.at,id:e.food||null,f:pick({...e.per,name:e.name,unit:e.unit,thumb:S.foods.get(e.food)?.thumb,pn:e.pn||e.per?.pn,pg:e.pg||e.per?.pg}),mode:e.count?'p':'g',amt:e.count||e.grams,meal:slotOf(e)});
const grams=d=>(d.mode==='p'?N(d.f.pg):1)*N(d.amt);
const setAmt=v=>{$('amt').value=v;calc()};
function calc(){
  const d=draft;if(!d)return;const f=d.f;if(d.mode==='p'&&!f.pg)d.mode='g';d.amt=num($('amt').value);
  const g=grams(d),x=k=>N(f[k])*g/100,u=f.unit,pn=f.pn||'piece';
  $('dname').textContent=f.name||'New food';$('unit2').textContent=u;
  $('dth').style.backgroundImage=f.thumb?'url("'+f.thumb+'")':'';$('dlet').textContent=f.thumb?'':(f.name||'+')[0].toUpperCase();
  $('kcal').textContent=f1(x('kcal'));$('sum').textContent=f.kcal===null?'Add the kcal per 100 '+u+' below.':f1(f.kcal)+' kcal per 100 '+u+' × '+f1(g)+' '+u;
  const none=f.carbs===null&&f.protein===null&&f.fat===null;$('macs').textContent=none?'':'Carbs '+f1(x('carbs'))+' g, protein '+f1(x('protein'))+' g, fat '+f1(x('fat'))+' g';
  const chip=(t,on,fn)=>{const b=el('button',{type:'button',onclick:fn},t);b.setAttribute('aria-pressed',on);return b};
  $('units').hidden=!f.pg;$('units').replaceChildren(...(f.pg?[chip(u==='ml'?'Millilitres':'Grams',d.mode==='g',()=>{if(d.mode==='g')return;d.mode='g';setAmt(g?r1(g):'')}),chip(pn+' ('+f1(f.pg)+' '+u+')',d.mode==='p',()=>{if(d.mode==='p')return;d.mode='p';setAmt(g?r1(g/f.pg):1)})]:[]));
  const ps=d.mode==='p'?[1,2,3,4,6].map(n=>[String(n),n]):[...(f.pack?[['Whole pack',f.pack],['Half',f.pack/2],['Quarter',f.pack/4]]:[]),...(f.pack&&f.pack<=100?[10,20]:[25,50,100,200]).map(n=>[n+' '+u,n])];
  $('pre').replaceChildren(...ps.map(([t,n])=>chip(t,d.amt===r1(n),()=>setAmt(r1(n)))));
  $('slots').replaceChildren(...SLOTS.map(m=>chip(m,d.meal===m,()=>{d.meal=m;calc()})));
  const w=doubt(f)||(d.fresh==='label'?misread(f):''),i=w?'':none&&f.kcal!==null?'Only the kcal is known. Read the label below to add carbs, protein and fat.':d.fresh==='label'&&f.kcal!==null?'Read by your phone. Compare the numbers with the pack once.':d.fresh==='database'?'From Open Food Facts, a free database. Compare the numbers with the pack once.':'';
  $('check').hidden=!(w||i);$('check').textContent=w||i;$('check').className=w?'':'info';
  $('add').disabled=f.kcal===null||!g;$('keep').disabled=f.kcal===null||!f.name;$('cart').disabled=!f.name;
}
/* A real label adds up almost exactly, so numbers read by the phone get a stricter check. */
function misread(f){
  if([f.kcal,f.fat,f.carbs,f.protein].includes(null))return f.kcal===null?'':'Some numbers are missing. Look at the pack and fill them in below.';
  const e=f.fat*9+f.carbs*4+f.protein*4+N(f.fibre)*2,low=e-Math.max(0,f.carbs-N(f.sugar))*1.6,tol=Math.max(12,f.kcal*(f.fibre===null?.15:.06));
  return f.kcal>e+tol||f.kcal<low-tol?'One number may be read wrong: together they give about '+f0(e)+' kcal, but the label says '+f0(f.kcal)+'. Compare them with the pack.':'';
}
function doubt(f){
  if(f.source==='estimate')return 'This is an estimate, not a label. For exact kcal, scan the nutrition table.';
  if(f.kcal===null)return '';
  if(f.unit==='g'&&f.kcal>902)return 'More than 900 kcal per 100 g is not possible. Check the kcal value.';
  if(f.kj&&f.kcal>20&&Math.abs(f.kj/4.184-f.kcal)/f.kcal>.06)return 'The kJ and kcal on this label do not match. Check the kcal value.';
  if(f.fat!==null&&f.carbs!==null&&f.protein!==null){const e=f.fat*9+f.carbs*4+f.protein*4+N(f.fibre)*2,tol=Math.max(40,f.kcal*.25),low=f.kj?e-Math.max(0,f.carbs-N(f.sugar))*1.6:e; /* with a matching kJ value, carbs may be sweeteners: about 2.4 kcal per g */
    if(f.kcal>e+tol||f.kcal<low-tol)return 'Carbs, protein and fat add up to about '+f0(e)+' kcal, not '+f0(f.kcal)+'. Check the values.'}
  return '';
}
$('amt').oninput=calc;
const bump=s=>{const d=draft,st=d.mode==='p'?1:N(d.amt)+(s<0?-1:0)>=100?10:5;setAmt(r1(Math.max(0,N(d.amt)+s*st)))};
$('less').onclick=()=>bump(-1);$('more').onclick=()=>bump(1);
let textT;
$('v-text').oninput=e=>{e.stopPropagation();clearTimeout(textT);textT=setTimeout(()=>{const v=parseLabel($('v-text').value);if(!draft||v.count<2)return;fillFrom(draft.f,v);const t=$('v-text').value;sheet({...draft,amt:num($('amt').value),open:true,fresh:'label'});$('v-text').value=t;$('dlg').scrollTop=0},500)};
const fillFrom=(f,v)=>{for(const k of[...V.map(x=>x[0]),'kj'])if(v[k]!=null)f[k]=v[k];if(v.kcal!=null&&v.kj==null)f.kj=null;f.unit=v.unit||f.unit;f.source='label'};
$('det').ontoggle=()=>{if($('det').open)$('nameline').hidden=false};
$('v-name').oninput=e=>{if(draft){draft.f.name=e.target.value.trim();calc()}};
$('vals').oninput=e=>{const k=e.target.id.slice(2);if(!draft||e.target.type==='file')return;if(k==='pn')draft.f[k]=e.target.value.trim();else{draft.f[k]=num(e.target.value);if(k==='kcal')draft.f.kj=null;if(!['pack','pg'].includes(k)&&draft.f.source==='estimate')draft.f.source='typed'}calc()};
/* A label read later also completes diary entries that had only kcal; their kcal stays as it was. */
async function fillOld(id,f){
  if(f.carbs===null||f.protein===null||f.fat===null)return;
  for(const[k,e]of[...S.log])if(e.food===id&&e.carbs===undefined&&e.protein===undefined&&e.fat===undefined){const x=n=>Math.round(f[n]*N(e.grams))/100;await put('log',k,{...plain(e),carbs:x('carbs'),protein:x('protein'),fat:x('fat'),per:clean({...pick(f),name:null,thumb:null})})}
}
async function save(log){
  const d=draft;if(!d||d.saving||d.f.kcal===null)return;d.saving=true;if(!d.f.name)d.f.name='Food';
  try{
    const g=grams(d),a={grams:r1(g*10)/10,...(d.mode==='p'?{count:d.amt,pn:d.f.pn||'piece',pg:d.f.pg}:{})};
    if(!d.entry){d.id=d.id||(d.f.barcode?'ean-'+d.f.barcode:newId());await put('foods',d.id,clean({...S.foods.get(d.id),lastCount:null,...d.f,lastGrams:g||null,...(d.mode==='p'?{lastCount:d.amt}:{}),usedAt:Date.now()}));await fillOld(d.id,d.f)}
    if(log){const old=d.entry?S.log.get(d.entry):null,e=entry(d.id,d.f,a,d.meal);if(old){e.date=old.date;e.at=d.at||e.at}await put('log',d.entry||newId(),e);shut();if($('lib').open)$('lib').close();toast(f1(e.kcal)+' kcal '+(d.entry?'saved':'added'))}else{shut();toast('Food saved')}
  }catch(e){d.saving=false;oops(e)}
}
$('form').onsubmit=e=>{e.preventDefault();if(!$('add').disabled)save(true)};$('keep').onclick=()=>save(false);
$('del').onclick=async()=>{const d=draft,k=d.entry?'log':'foods',id=d.entry||d.id,old=plain(S[k].get(id)||{});try{await drop(k,id);shut();toast('Deleted',()=>put(k,id,old))}catch(e){oops(e)}};
$('cart').onclick=()=>buy(draft.f.name);
function shut(){ctl?.abort();ctl=null;draft=null;if($('dlg').open)$('dlg').close();if(shotUrl){URL.revokeObjectURL(shotUrl);shotUrl=null}}
$('close').onclick=shut;$('dlg').addEventListener('cancel',e=>{e.preventDefault();shut()});
function toast(t,back){clearTimeout(toastT);undo=back||null;const T=$('toast');T.firstElementChild.textContent=t;T.lastElementChild.hidden=!back;if(T.open)T.close();
  /* a non-modal dialog moved into the open modal stays clickable above it */
  const host=[...document.querySelectorAll('dialog[open]')].filter(x=>x!==T).pop()||document.body;host.append(T);const a=document.activeElement;T.show();a?.focus?.({preventScroll:true});toastT=setTimeout(()=>T.close(),back?7000:2600)}
$('toast').lastElementChild.onclick=()=>{$('toast').close();Promise.resolve(undo?.()).catch(()=>toast('Could not bring it back.'))};

/* ---------- barcode ---------- */
const canvas=(im,x,y,w,h,W,H)=>{const c=el('canvas',{width:Math.round(W),height:Math.round(H)});c.getContext('2d').drawImage(im,x,y,w,h,0,0,c.width,c.height);return c};
const tiny=im=>{const w=im.naturalWidth,h=im.naturalHeight,s=Math.min(w,h);return canvas(im,(w-s)/2,(h-s)/2,s,s,120,120).toDataURL('image/jpeg',.75)};
async function load(file){const url=URL.createObjectURL(file),im=new Image;try{im.src=url;await im.decode();return im}finally{setTimeout(()=>URL.revokeObjectURL(url),60000)}}
const byCode=c=>[...S.foods].find(([,f])=>f.barcode&&norm(f.barcode)===c);
function stopCam(){cam?.stop();cam=null;$('torch').hidden=true;$('torch').setAttribute('aria-pressed','false');if($('cdlg').open)$('cdlg').close()}
function openCam(){
  $('ccode').value='';$('cmsg').textContent='Point the camera at the barcode';$('video').hidden=false;$('cdlg').showModal();
  cam=startScanner($('video'),c=>{stopCam();gotCode(c)},e=>{$('video').hidden=true;$('cmsg').textContent=e?.name==='NotAllowedError'?'The camera is not allowed. You can allow it in the iPhone settings for this page, or type the number below.':e?.name==='NotFoundError'?'There is no camera here. Type the number below.':'The scanner did not start. Type the number below, or close and try again.'});
  cam.ready.then(r=>{if(r?.torch)$('torch').hidden=false}).catch(()=>{});
}
$('cx').onclick=stopCam;$('cdlg').addEventListener('cancel',e=>{e.preventDefault();stopCam()});
$('torch').onclick=()=>{const on=$('torch').getAttribute('aria-pressed')!=='true';$('torch').setAttribute('aria-pressed',on);cam?.light(on)};
$('cform').onsubmit=e=>{e.preventDefault();const c=norm($('ccode').value);if(!eanOk(c))return toast('This is not a full barcode number. Check the digits.');stopCam();gotCode(c)};
$('scan1').onclick=()=>{slot=null;openCam()};$('scan2').onclick=openCam;
function wait(text,done){$('dname').textContent='New food';$('dth').style.backgroundImage='';$('dlet').textContent='';$('form').hidden=true;$('busy').hidden=false;$('busytext').textContent=text;$('busyb').hidden=!done;$('stop').textContent=done?'Close':'Stop';if(!$('dlg').open)$('dlg').showModal()}
async function gotCode(c,im){
  const k=byCode(c);if(k)return openFood(...k);
  shut();code0=c;photo=im||null;const a=ctl=new AbortController,t=setTimeout(()=>a.abort('slow'),12000);wait('Looking for '+c+' in Open Food Facts…');
  try{
    if(!navigator.onLine)throw{code:'offline'};
    const f=await lookup(c,a.signal);if(ctl!==a)return;
    if(!f||f.kcal===null)throw{code:'none',f};
    let thumb='';if(f.image)try{thumb=tiny(await load(await picture(f.image,a.signal)))}catch{}
    if(ctl!==a)return;sheet({id:null,f:pick({...f,thumb:thumb||(im?tiny(im):'')}),mode:'g',amt:null,meal:slot||slotNow(),fresh:'database',open:!f.name});
  }catch(e){
    if(ctl!==a)return;if(im&&!(e?.code==='none'&&e.f))return frame(im);
    wait(e?.code==='offline'||!navigator.onLine?'This food is new and you have no internet. Take a photo of the nutrition table, or type it in.':e?.code==='none'?'This barcode is not in the database, or it has no kcal there. Take a photo of the nutrition table, or type it in.':'The database does not answer now. Take a photo of the nutrition table, or type it in.',true);
  }finally{clearTimeout(t)}
}

/* ---------- label photo ---------- */
async function fromPhoto(file,into){
  if(!file)return;const keep=into||null,c=keep?'':code0;shut();code0=c;back=keep;
  let im;wait('Opening the photo…');try{im=await load(file)}catch{return wait('This photo could not be opened. Take a new one.',true)}
  if(!$('dlg').open)return;
  if(!keep&&!code0){const f=await findBarcode(im,im.naturalWidth,im.naturalHeight).catch(()=>null);if(!$('dlg').open)return;if(f)return gotCode(f,im)}
  frame(im);
}
let back=null,box={x:.06,y:.2,w:.88,h:.6};
function frame(im){
  const c=code0,b=back;shut();code0=c;back=b;photo=im;$('lread').disabled=false;$('lread').textContent='Read the numbers';$('lmsg').textContent='Drag the corners until only the nutrition table is inside.';
  const s=Math.min(1,1400/Math.max(im.naturalWidth,im.naturalHeight));$('lpic').replaceChildren(canvas(im,0,0,im.naturalWidth,im.naturalHeight,im.naturalWidth*s,im.naturalHeight*s));
  $('crop').style.aspectRatio=im.naturalWidth+' / '+im.naturalHeight;$('crop').style.width='min(100%, calc(56dvh * '+im.naturalWidth/im.naturalHeight+'))';
  box={x:.06,y:.2,w:.88,h:.6};place();$('ldlg').showModal();
}
const place=()=>Object.assign($('fr').style,{left:box.x*100+'%',top:box.y*100+'%',width:box.w*100+'%',height:box.h*100+'%'});
let drag=null;
$('crop').onpointerdown=e=>{const r=$('crop').getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height,nx=Math.abs(x-box.x)<Math.abs(x-box.x-box.w)?'l':'r',ny=Math.abs(y-box.y)<Math.abs(y-box.y-box.h)?'t':'b';
  const inside=x>box.x+.12*box.w&&x<box.x+.88*box.w&&y>box.y+.12*box.h&&y<box.y+.88*box.h;drag={x,y,m:inside?'move':nx+ny,b:{...box}};$('crop').setPointerCapture(e.pointerId);e.preventDefault()};
$('crop').onpointermove=e=>{if(!drag)return;const r=$('crop').getBoundingClientRect(),dx=(e.clientX-r.left)/r.width-drag.x,dy=(e.clientY-r.top)/r.height-drag.y,b=drag.b,lim=(v,a,z)=>Math.max(a,Math.min(z,v));
  if(drag.m==='move')box={...b,x:lim(b.x+dx,0,1-b.w),y:lim(b.y+dy,0,1-b.h)};
  else{let l=b.x,t=b.y,R=b.x+b.w,B=b.y+b.h;if(drag.m[0]==='l')l=lim(l+dx,0,R-.1);else R=lim(R+dx,l+.1,1);if(drag.m[1]==='t')t=lim(t+dy,0,B-.05);else B=lim(B+dy,t+.05,1);box={x:l,y:t,w:R-l,h:B-t}}place()};
$('crop').onpointerup=$('crop').onpointercancel=()=>drag=null;
const shutLab=()=>{ctl?.abort();ctl=null;if($('ldlg').open)$('ldlg').close()};
$('lx').onclick=shutLab;$('ldlg').addEventListener('cancel',e=>{e.preventDefault();shutLab()});
const fresh=()=>({...pick({}),barcode:code0,thumb:photo?tiny(photo):''});
$('ltype').onclick=()=>{const b=back;shutLab();sheet(b?{...b,open:true}:{id:null,f:fresh(),mode:'g',amt:null,meal:slot||slotNow(),open:true})};
$('lread').onclick=async()=>{
  const im=photo,b=back,a=ctl=new AbortController,W=im.naturalWidth,H=im.naturalHeight,area={x:box.x*W,y:box.y*H,w:box.w*W,h:box.h*H};
  $('lread').disabled=true;$('lread').textContent='Starting the reader…';
  try{
    const{values:v}=await readLabel(im,area,{signal:a.signal,onProgress:p=>{if(ctl===a)$('lread').textContent='Reading… '+Math.round(p*100)+'%'}});if(ctl!==a)return;
    if(v.kcal==null&&v.count<3){$('lmsg').textContent='I could not read this table. Go closer, avoid shine and shadow, and keep the table straight. Or type it in.';return}
    const f=b?{...b.f}:fresh();fillFrom(f,v);if(v.fromKj)toast('The kcal was worked out from the kJ. Check it.');const s=Math.min(1,1100/area.w);
    const pic=canvas(im,area.x,area.y,area.w,area.h,area.w*s,area.h*s);ctl=null;$('ldlg').close();
    pic.toBlob(p=>{shotUrl=p?URL.createObjectURL(p):null;sheet(b?{...b,f,photo:true,open:true,fresh:'label'}:{id:null,f,mode:'g',amt:null,meal:slot||slotNow(),photo:true,open:true,fresh:'label'})},'image/jpeg',.85);
  }catch(e){if(ctl===a&&e?.name!=='AbortError')$('lmsg').textContent=navigator.onLine?'The reader did not start. Try again, or type it in.':'The reader is not saved on this phone yet. Open the app once with internet, or type it in.'}
  finally{if($('ldlg').open){$('lread').disabled=false;$('lread').textContent='Read the numbers'}}
};
for(const i of['pic','cam3','cam4'])$(i).onchange=e=>{const f=e.target.files[0];e.target.value='';if(i==='cam4'){const c=code0;stopCam();code0=c}if(i==='pic')code0='';fromPhoto(f)};
$('cam2').onchange=e=>{const f=e.target.files[0];e.target.value='';fromPhoto(f,draft)};
$('thumb').onchange=async e=>{const f=e.target.files[0],d=draft;e.target.value='';if(!f||!d)return;try{d.f.thumb=tiny(await load(f));if(draft===d)calc()}catch{toast('This picture could not be opened.')}};
$('stop').onclick=shut;
$('manual').onclick=()=>{const f=fresh();ctl=null;sheet({id:null,f,mode:'g',amt:null,meal:slot||slotNow(),open:true});$('v-name').focus()};
$('type').onclick=()=>{shut();code0='';photo=null;sheet({id:null,f:pick({}),mode:'g',amt:null,meal:slot||slotNow(),open:true});$('v-name').focus()};

/* ---------- groceries, goals ---------- */
async function buy(n){n=String(n||'').trim().slice(0,80);if(!n)return;if([...S.groceries.values()].some(g=>!g.done&&g.name.toLowerCase()===n.toLowerCase()))return toast('Already on your list');try{await put('groceries',newId(),{name:n,done:false,at:Date.now()});toast('On your grocery list')}catch(e){oops(e)}}
$('gadd').onsubmit=e=>{e.preventDefault();const n=$('gname').value;$('gname').value='';buy(n)};
function drawGroc(){
  const g=[...S.groceries].sort((a,b)=>!!a[1].done-!!b[1].done||N(a[1].at)-N(b[1].at));
  $('groc').replaceChildren(g.length?el('div',{className:'list'},...g.map(([id,x])=>{const b=el('button',{className:'main',type:'button',onclick:()=>put('groceries',id,{...plain(x),done:!x.done}).catch(oops)},el('span',{className:'pick'},...(x.done?[svg(TICK)]:[])),el('span',{className:x.done?'done':''},String(x.name)));b.setAttribute('aria-pressed',!!x.done);return el('div',{className:'item'},b)})):el('p',{className:'empty'},'Your list is empty. Type something above, or open a food and choose To groceries.'));
  $('gclean').hidden=!g.some(([,x])=>x.done);
}
$('gclean').onclick=async()=>{const old=[...S.groceries].filter(([,x])=>x.done).map(([i,x])=>[i,plain(x)]);try{await Promise.all(old.map(([i])=>drop('groceries',i)));toast('Removed',()=>Promise.all(old.map(([i,v])=>put('groceries',i,v))))}catch(e){oops(e)}};
const GK=['kcal','carbs','protein','fat'];
function fillGoals(){for(const k of GK)if(document.activeElement!==$('goal-'+k))$('goal-'+k).value=goals[k]??'';goalSum()}
function goalSum(){const[k,c,p,f]=GK.map(x=>whole($('goal-'+x).value)),s=N(c)*4+N(p)*4+N(f)*9;$('goalsum').textContent=s?'Carbs, protein and fat add up to '+f0(s)+' kcal'+(k?Math.abs(s-k)<=k*.03?', which fits your kcal goal.':', but your kcal goal is '+f0(k)+'.':'.'):'Leave a field empty if you do not want that goal.'}
$('goals').oninput=goalSum;$('setgoal').onclick=()=>show('me');
$('goals').onsubmit=async e=>{e.preventDefault();if(!goalsKnown)return toast('Still loading…');const v=clean(Object.fromEntries(GK.map(k=>[k,whole($('goal-'+k).value)||null])));try{await store.setKv('goals',v);goals=v;draw();toast('Goals saved')}catch(x){oops(x)}};

/* ---------- backup ---------- */
const backText=()=>{const n=S.foods.size+S.log.size;$('blast').textContent=lastBackup?'Last backup: '+new Date(lastBackup).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})+'.':n?'No backup yet.':'';};
$('bsave').onclick=async()=>{
  const o=k=>Object.fromEntries(S[k]),name='gram-by-gram-'+today()+'.json';
  const file=new File([JSON.stringify({app:'gram-by-gram',version:1,savedAt:Date.now(),goals,foods:o('foods'),log:o('log'),meals:o('meals'),groceries:o('groceries')})],name,{type:'application/json'});
  try{
    if(navigator.canShare?.({files:[file]}))await navigator.share({files:[file]});
    else{const u=URL.createObjectURL(file);el('a',{href:u,download:name}).click();setTimeout(()=>URL.revokeObjectURL(u),60000)}
    lastBackup=Date.now();await store.setKv('lastBackup',lastBackup);backText();
  }catch(e){if(e?.name!=='AbortError')toast('The backup was not saved. Try again.')}
};
const isObj=x=>x&&typeof x==='object'&&!Array.isArray(x);
let incoming=null;
function readBackup(d){
  if(!isObj(d)||d.app!=='gram-by-gram'||d.version!==1)return null;const out={goals:null};
  for(const k of store.KINDS){out[k]={};for(const[id,v]of Object.entries(isObj(d[k])?d[k]:{})){if(!isObj(v)||typeof v.name!=='string'||id.length>200)continue;if(k==='log'&&!/^\d{4}-\d{2}-\d{2}$/.test(v.date))continue;if(k==='meals'&&!Array.isArray(v.items))continue;if(v.thumb&&!okPic(v.thumb))delete v.thumb;out[k][id]=v}}
  if(isObj(d.goals))out.goals=clean(Object.fromEntries(GK.map(k=>[k,whole(d.goals[k])||null])));
  return out;
}
$('bload').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  try{incoming=readBackup(JSON.parse(await f.text()))}catch{incoming=null}
  if(!incoming)return toast('This file is not a backup of this app.');
  const n=k=>Object.keys(incoming[k]).length;$('itext').textContent=n('foods')+' foods, '+n('log')+' diary entries, '+n('meals')+' meals. They are added to what is already here. If an item is in both, the backup wins.';$('idlg').showModal();
};
$('ino').onclick=()=>$('idlg').close();
$('iyes').onclick=async()=>{try{await store.importAll(incoming);$('idlg').close();await connect();show('diary');toast('Backup loaded')}catch(e){oops(e)}};

/* ---------- offline ---------- */
const PACK=['vendor/zxing-reader.js','vendor/zxing_reader.wasm','vendor/tesseract.min.js','vendor/tesseract-worker.min.js','vendor/tesseract-core-simd-lstm.wasm.js','vendor/nld.traineddata.gz','vendor/eng.traineddata.gz'];
async function offline(){
  const t=x=>$('off').textContent=x;
  if(!('serviceWorker'in navigator)||!window.caches)return t('This browser can not keep the app for offline use.');
  try{
    const r=await navigator.serviceWorker.register('sw.js');
    const fresh=w=>w&&w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)newer(w)});
    if(r.waiting&&navigator.serviceWorker.controller)newer(r.waiting);r.addEventListener('updatefound',()=>fresh(r.installing));
    await navigator.serviceWorker.ready;
    const c=await caches.open('gbg-vendor-1');
    for(let i=0;i<PACK.length;i++){if(!await c.match(PACK[i])){t('Saving for offline use: '+i+' of '+PACK.length+' parts…');await c.add(PACK[i])}}
    t('Ready. The app, the barcode scanner and the label reader work without internet.');
  }catch{t(navigator.onLine?'Not saved for offline use yet. It tries again when you open the app.':'You are offline. Some parts may not be saved on this phone yet.')}
}
function newer(w){$('upd').hidden=false;$('updb').onclick=()=>{navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});w.postMessage('go')}}

/* ---------- start ---------- */
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){if($('cdlg').open)stopCam();return}
  const n=today();if(n!==last){const was=day===last;last=n;if(was)end=day=n;draw()}
});
const phone=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
$('inst').hidden=!(phone&&!(navigator.standalone||matchMedia('(display-mode: standalone)').matches));
up=connect();show('diary');offline();
