/* The quotes pages: drawn by the lane design-quotes. Every name, price and tax share here is invented for the drawing. */
(()=>{
const rs=n=>'₹'+n.toLocaleString('en-IN',{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2});
const paise=n=>Math.round(n*100)/100;
const MAKES='EGTLS',SEES='EGTCLSPA';
const LISTS=['Farmer','Dealer','Commercial'];

/* ---- What is sold: code, name, kind, unit, prices on the three lists, free in Jaipur, where else or when more come ---- */
const ITEMS=[
['SP-SUB-3HP','Submersible pump 3 HP','Pump','piece',[31500,28900,30200],5],
['SP-SUB-5HP','Submersible pump 5 HP','Pump','piece',[42500,38500,40500],8,'3 more in Sikar'],
['SP-SUB-7HP','Submersible pump 7.5 HP','Pump','piece',[54800,49900,52400],2],
['SP-SUB-10HP','Submersible pump 10 HP','Pump','piece',[68500,62000,65500],0,'4 due on 29-12-2026'],
['SP-SUR-3HP','Surface pump 3 HP','Pump','piece',[24500,22000,23400],6],
['PC-3HP','Pump controller 3 HP','Controller','piece',[10400,9300,9900],7],
['PC-5HP','Pump controller 5 HP','Controller','piece',[12800,11200,12100],6],
['PC-10HP','Pump controller 10 HP','Controller','piece',[21500,19200,20400],0,'2 due on 26-12-2026'],
['SM-540','Solar panel 540 W','Solar panel','piece',[14500,13200,13800],164],
['SM-540-DCR','Solar panel 540 W, Indian cells','Solar panel','piece',[17200,15900,16500],72],
['MS-6P','Mounting structure, 6 panels','Structure','set',[16500,14800,15700],3],
['MS-9P','Mounting structure, 9 panels','Structure','set',[24000,21500,22800],5],
['CB-4','Cable 4 sq mm','Cable','metre',[70,62,66],320],
['CB-6','Cable 6 sq mm','Cable','metre',[98,88,93],210],
['HP-63','HDPE pipe 63 mm','Pipe','metre',[165,148,156],540],
['HP-75','HDPE pipe 75 mm','Pipe','metre',[230,206,218],300],
['IN-3KW','Rooftop inverter 3 kW','Inverter','piece',[28500,25800,27200],4],
['IN-8KW','Rooftop inverter 8 kW','Inverter','piece',null,1]
].map(([code,name,kind,unit,price,free,note])=>({code,name,kind,unit,price,free,note}));
const KITS=[
['KIT-3HP','3 HP solar pump set','Pump, controller, 6 panels, structure, earthing',[143000,131000,137500],3],
['KIT-5HP','5 HP solar pump set','Pump, controller, 9 panels, structure, earthing',[205000,188000,197000],5],
['KIT-RT3','3 kW rooftop set','6 panels of Indian cells, inverter, structure, earthing',[146000,134000,140000],3]
].map(([code,name,note,price,free])=>({code,name,note,price,free,unit:'set',kit:1}));
const ALL=[...KITS,...ITEMS],by=c=>ALL.find(x=>x.code===c);
const HSN={Pump:'8413',Controller:'8504','Solar panel':'8541',Structure:'7308',Cable:'8544',Pipe:'3917',Inverter:'8504'};
const units=(n,u)=>u==='metre'?`${n} metre`:u==='set'?`${n} ${n===1?'set':'sets'}`:String(n);
const free=x=>x.kit?`${x.free} sets can be made in Jaipur`:x.free?`${units(x.free,x.unit)} free in Jaipur`:`None free. ${x.note||''}`;

/* ---- Working out a quote. The tax shares are invented, not the product's. ---- */
const work=(lines,list)=>{const L=lines.map(l=>{const x=by(l.code),rate=x.price[list],q=l.q||0,net=rate*q,solar=x.kit||x.kind==='Solar panel',share=l.fit?.089:solar?.05:.18;return{...l,x,rate,net,gst:paise(net*share)}});
 const net=L.reduce((s,l)=>s+l.net,0),gst=paise(L.reduce((s,l)=>s+l.gst,0)),total=Math.round(net+gst);return{L,net,gst,total,round:paise(total-net-gst)}};
const sums=w=>facts([['Before GST',rs(w.net)],['GST',rs(w.gst)],...(w.round?[['Rounding',(w.round<0?'−':'')+rs(Math.abs(w.round))]]:[]),['Total',`<span class="quotes-total">${rs(w.total)}</span>`]]);

/* ---- Small parts the kit does not have: a menu under More, a dialog with boxes in it, a table that can be searched ---- */
const dbtn=(t,name,k='',ic='')=>`<button type="button" class="b ${k}" data-quotes-dlg="${name}">${ic?i(ic,'s'):''}${t}</button>`;
const under=list=>`<div class="quotes-more"><button type="button" class="b more" aria-label="More actions" aria-haspopup="true" aria-expanded="false" data-quotes-more>${i('ellipsis','s')}</button><div class="quotes-menu" hidden>${list.map(([t,name,k])=>`<button type="button" class="${k||''}" data-quotes-dlg="${name}">${t}</button>`).join('')}</div></div>`;
const field=(id,l,v,h='',o={})=>`<div class="f"><label for="${id}">${l}</label><div class="inp">${o.rs?'<span class="muted" aria-hidden="true">₹</span>':''}<input id="${id}" value="${v}" ${o.rs||o.n?'inputmode="decimal"':''} ${h?`aria-describedby="${id}-h"`:''}></div>${h?`<small id="${id}-h">${h}</small>`:''}</div>`;
const pick=(name,l,opts,on=0)=>`<fieldset class="quotes-pick"><legend>${l}</legend>${opts.map(([t,h],n)=>`<label><input type="radio" name="${name}" value="${n}" ${n===on?'checked':''}><span><b>${t}</b>${h?`<span class="muted">${h}</span>`:''}</span></label>`).join('')}</fieldset>`;
const list=(heads,rows,none,k='',foot='')=>`<div class="quotes-list ${k}" data-none="${none}"><table class="cards"><thead><tr>${heads.map(h=>h[0]==='>'?`<th class="right">${h.slice(1)}</th>`:`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table><div class="empty" role="status" hidden></div>${foot?`<div class="quotes-foot"><span class="muted">${foot}</span>${btn('Load more')}</div>`:''}</div>`;
const row=(ph,chips)=>`<div class="quotes-row">${filters(ph,chips)}</div>`;
const DLG={};
let menuFrom=null;
function closeMenu(){document.querySelectorAll('.quotes-menu:not([hidden])').forEach(m=>{m.hidden=true;m.previousElementSibling.setAttribute('aria-expanded','false')})}
function dialog(name,from){const o=DLG[name](),d=document.createElement('div');d.className='dlg';
 d.innerHTML=`<div role="dialog" aria-modal="true" aria-labelledby="quotes-dt" class="quotes-dlg"><h2 id="quotes-dt">${o.t}</h2><p>${o.p}</p>${o.body?`<div class="quotes-body">${o.body}</div>`:''}<div class="acts"><button type="button" class="b" data-no>${o.no||'Cancel'}</button><button type="button" class="b ${o.danger?'d':'p'}" data-yes>${o.yes}</button></div></div>`;
 if(document.querySelector('.stage.phone')){d.classList.add('quotes-in');document.getElementById('app').append(d)}else document.body.append(d);const shut=()=>{d.remove();if(from&&from.isConnected)from.focus()};
 (d.querySelector('input:not([type=radio]),input:checked')||d.querySelector('[data-no]')).focus();
 d.onclick=e=>{if(e.target===d||e.target.closest('[data-no]'))shut();else if(e.target.closest('[data-yes]')){shut();if(o.then)o.then()}};
 d.onkeydown=e=>{if(e.key==='Escape')shut();if(e.key==='Tab'){const f=[...d.querySelectorAll('button,input,select')],a=f[0],z=f.at(-1);if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}}}
const go=id=>()=>{if(location.hash==='#'+id)draw();else location.hash=id};

/* ================= Quotes ================= */
/* who, number, what, made by, caller, state, what it needs, tone, its line, valid until, total, views, page */
const QUOTES=[
['Sohan Lal Meena','QT-2071','3 kW rooftop, Sanganer','Kavita','Pooja','Expired','bad','Quote again at today’s prices','20-12-2026',158994,'fa','quote-expired'],
['Geeta Sharma','QT-2078','3 HP solar pump, Bassi','Kavita','Pooja','Expires tomorrow','warn','Sent on 09-12-2026, no answer yet','24-12-2026',164080,'fwa','quote'],
['Gram Panchayat Renwal','QT-2080','10 HP solar pump','Priya','Rakesh','Expires in 2 days','warn','Sent on 10-12-2026, no answer yet','25-12-2026',412350,'fwa','quote'],
['Mahesh Gurjar','QT-2083','Submersible pump 5 HP','Dinesh','Pooja','Expires in 4 days','warn','Sent on 12-12-2026, no answer yet','27-12-2026',61540,'fwa','quote'],
['Lakshmi Devi','QT-2090','3 HP solar pump, Dudu','Priya','Rakesh','Not sent for 5 days','warn','Send it to the customer','02-01-2027',171250,'fda','quote-draft'],
['Vijay Singh Rathore','QT-2096','5 kW rooftop, Tonk','Dinesh','Rakesh','Not sent yet','','Send it to the customer','06-01-2027',248900,'da','quote-draft'],
['Imran Khan','QT-2098','5 HP solar pump, Chomu','Kavita','Pooja','Not sent yet','','Send it to the customer','07-01-2027',243069,'da','quote-draft'],
['Ramesh Choudhary','QT-2093','3 HP solar pump, Phulera','Kavita','Pooja','Sent','info','Sent on 21-12-2026','05-01-2027',172365,'wa','quote'],
['Bhanwar Singh','QT-2092','5 HP solar pump, Phagi','Priya','Pooja','Sent','info','Sent on 19-12-2026','03-01-2027',239800,'wa','quote'],
['Hotel Amber Palace','QT-2089','20 kW rooftop, Amer','Kavita','Rakesh','Sent','info','Sent on 17-12-2026','01-01-2027',984600,'wa','quote'],
['Nirmala Yadav','QT-2087','3 kW rooftop, Kotputli','Dinesh','Rakesh','Sent','info','Sent on 16-12-2026','31-12-2026',158994,'wa','quote'],
['Shree Traders','QT-2088','Pumps and controllers','Kavita','','Accepted','ok','Order SO-1184','01-01-2027',240000,'oa','order'],
['Kisan Seva Kendra','QT-2069','Pump controllers','Priya','','Accepted','ok','Order SO-1168','19-12-2026',118000,'oa','order']];
const VIEWS=[['Follow up','f','quotes',5],['Not sent','d','quotes-unsent',3],['Waiting for an answer','w','quotes-waiting',14],['Accepted','o','quotes-accepted',41],['All','a','quotes-all',186]];
const mine=r=>r==='L'?q=>q[3]==='Kavita':r==='S'?q=>q[3]==='Dinesh':r==='C'?q=>q[4]==='Pooja':null;
const quoteList=v=>r=>{const own=mine(r),rows=own?QUOTES.filter(own):QUOTES,n=x=>own?rows.filter(q=>q[10].includes(x[1])).length:x[3],V=VIEWS.find(x=>x[1]===v),here=rows.filter(q=>q[10].includes(v)),makes=MAKES.includes(r),who=!'LS'.includes(r);
 const NONE={f:'Nothing to follow up today. A quote comes here 5 days before it runs out.',d:'Every quote is sent.',w:'No quote waits for an answer.',o:'No quote is accepted yet.',a:'No quotes yet.'};
 return head({title:'Quotes',acts:makes?btn('New quote',{k:'p',i:'plus',to:'quote-start'}):''})
 +tabs(VIEWS.map(x=>[x[0],n(x),x[1]==='f'&&n(x)>0,x[2]]),V[0])
 +row('Customer or number',[...(who?[['Any salesperson']]:[]),['Any company'],['Soonest to expire']])
 +(here.length?list(['Customer','What it needs','Valid until',...(who?['Made by']:[]),'>Total'],here.map(q=>`<tr><td><a href="#${q[11]}" class="strong">${q[0]}</a><span class="two num">${q[1]}, ${q[2]}</span></td><td class="wide">${st(q[5],q[6])}<span class="two">${q[7]}${['','info'].includes(q[6])?`<span class="quotes-ph nowrap">, valid until ${q[8]}</span>`:''}</span></td><td class="hidep num nowrap">${q[8]}</td>${who?`<td class="hidep">${q[3]}</td>`:''}<td class="right">${inr(q[9])}</td></tr>`),'No quote matches',v==='a'||v==='w'||v==='o'?'quotes-q':'quotes-q',n(V)>here.length?`${here.length} of ${n(V)} shown`:''):`<div class="empty">${NONE[v]}<br>${makes?btn('New quote',{i:'plus',to:'quote-start'}):v==='f'?btn('See all quotes',{to:'quotes-all'}):''}</div>`)};
VIEWS.forEach(([t,v,id])=>page(id,{title:id==='quotes'?'Quotes':`Quotes: ${t}`,hide:id!=='quotes',of:'quotes',group:'3',nav:'quotes',role:SEES,why:'The list opens on the quotes about to run out, not on the newest one, and finds a quote by the customer’s name. New quote is a new button: today a quote can only be started from a lead.',html:quoteList(v)}));
page('quotes-failed',{title:'Quotes, when they cannot be read',group:'3',nav:'quotes',role:SEES,why:'Today the screen says there are no quotes when it could not read them. Now it says what happened, keeps the page and the search as they were, and offers one button.',html:r=>head({title:'Quotes',acts:MAKES.includes(r)?btn('New quote',{k:'p',i:'plus',to:'quote-start'}):''})+tabs(VIEWS.map(x=>[x[0],null,0,x[2]]),'Follow up')+row('Customer or number',[['Any company'],['Soonest to expire']])+`<div class="quotes-failed" role="alert">${next('We could not show the quotes','They are safe. Check your internet connection, then try again.',btn('Try again',{i:'refresh-cw',to:'quotes'}),'warn')}</div>`});

/* ================= Who a new quote is for ================= */
page('quote-start',{title:'Who a new quote is for',group:'3',nav:'quotes',role:MAKES,why:'New step: the leads that can be quoted now, and for the others the one thing that is missing with the button that adds it. Today a person meets a grey sentence after they have opened the form.',html:r=>head({back:['Quotes','quotes'],title:'Who is the quote for?',sub:'A lead can be quoted once it is sized and has a price list.'})+row('Customer or village',[...(mine(r)?[]:[['Any salesperson']])])
 +block('Ready to quote',todo([['user-round','Imran Khan, Chomu','5 HP solar pump, sized today. Farmer price list.',btn('Make quote',{k:'sm',to:'quote-new',label:'Make quote for Imran Khan'})],['user-round','Kamla Bai, Jobner','3 HP solar pump, sized on 22-12-2026. Farmer price list.',btn('Make quote',{k:'sm',to:'quote-new',label:'Make quote for Kamla Bai'})]]),{note:'2'})
 +block('Something is missing',todo([['circle-alert','Suresh Jat, Dudu','Not sized yet. The pump size comes from the well and the land.',btn('Size it',{k:'sm',to:'leads',label:'Size it, the lead of Suresh Jat'})],['circle-alert','Bhairav Farms, Bagru','No price list is chosen for this customer.',r==='E'?dbtn('Choose list','tier','sm'):'<span class="muted quotes-who">An Executive chooses it</span>']]),{note:'2'})});
DLG.tier=()=>({t:'Price list for Bhairav Farms',p:'Every quote for this customer takes its prices from this list, in all four companies.',body:pick('tier','Price list',LISTS.map(x=>[x])),yes:'Save price list'});

/* ================= The builder, for a quote and for a dealer's order ================= */
const FRESH={quote:()=>[{code:'KIT-5HP',q:1,fit:true},{code:'HP-63',q:70},{code:'CB-4',q:75}],order:()=>[{code:'SP-SUB-3HP',q:2},{code:'PC-3HP',q:2}]};
const B={quote:FRESH.quote(),order:FRESH.order(),scheme:0,sent:false};
const kindOf=()=>cur.id==='order-new'?'order':'quote',listOf=k=>k==='order'?1:0;
const LIMIT=200000,OWES=85000;
const stock=({x,q})=>q>x.free&&x.free?`Only ${x.free} free in Jaipur, ${q-x.free} short`:free(x),have=l=>`<span class="two ${l.q>l.x.free?'down':''}">${stock(l)}</span>`;
const lineRow=(l,n,k)=>{const {x}=l;return `<li data-n="${n}"><div class="quotes-name"><span class="strong">${x.name}</span>${have(l)}<label class="quotes-fit"><input type="checkbox" data-quotes-fit ${l.fit?'checked':''}>With installation</label></div>
 <div class="quotes-qty"><button type="button" data-quotes-step="-1" aria-label="One less, ${x.name}">−</button><input inputmode="numeric" value="${l.q||''}" aria-label="Quantity of ${x.name}, in ${x.unit==='piece'?'pieces':x.unit==='set'?'sets':'metres'}" data-quotes-q><button type="button" data-quotes-step="1" aria-label="One more, ${x.name}">+</button></div>
 <span class="quotes-rate num">${rs(l.rate)}<span class="two">a ${x.unit}</span></span><span class="quotes-amt num strong">${rs(l.net)}</span><button type="button" class="ico quotes-rm" data-quotes-rm aria-label="Remove ${x.name}">${i('x','s')}</button><p class="quotes-err down" hidden>Enter how many.</p></li>`};
const credit=w=>{const after=OWES+w.total,over=after-LIMIT;return over>0?next(`This order goes ${rs(over)} over the limit`,'You can still make it. It is then held until an Executive releases it.','','warn'):''};
const side=(k,w)=>k==='order'?`${sums(w)}<div class="quotes-rule">${facts([['Owes today',rs(OWES)],['With this order',rs(OWES+w.total)],['Limit',rs(LIMIT)],[OWES+w.total>LIMIT?'Over the limit':'Left',`<span class="${OWES+w.total>LIMIT?'down':'up'}">${rs(Math.abs(LIMIT-OWES-w.total))}</span>`]])}</div>`:sums(w);
const builder=k=>()=>{const o=k==='order',w=work(B[k],listOf(k));
 return `<div class="quotes-build">${head({back:o?['Orders','orders']:['Quotes','quotes'],title:o?'New order for Balaji Pumps':'New quote for Imran Khan',sub:o?'Dealer in Dausa. Shakti Motor Pumps, dealer price list.':'5 HP solar pump at Chomu. Agro Solar Hub, farmer price list.',acts:`<p class="quotes-sum"><span>Total with GST</span><b class="num" data-quotes-total>${rs(w.total)}</b></p>${dbtn('Cancel','leave')}<button type="button" class="b p" data-quotes-make>${o?'Make the order':'Make the quote'}</button>`})}
 <div data-quotes-credit>${o?credit(w):''}</div><p class="quotes-sr" role="status" data-quotes-say></p>
 <div class="two-col"><div>${block('Items',`<div class="quotes-heads" aria-hidden="true"><span>Item</span><span>Quantity</span><span class="right">Rate</span><span class="right">Amount</span><span></span></div><ul class="quotes-lines" data-quotes-lines>${w.L.map((l,n)=>lineRow(l,n,k)).join('')}</ul>
 <div class="quotes-find"><label class="inp">${i('search','s')}<input role="combobox" aria-expanded="false" aria-controls="quotes-hits" aria-autocomplete="list" autocomplete="off" placeholder="Add an item or kit by name or code" aria-label="Add an item or kit by name or code" data-quotes-find></label><ul id="quotes-hits" role="listbox" aria-label="Items and kits" hidden></ul></div>`)}
 ${o?'':block('Subsidy scheme',`<div class="filters quotes-scheme" role="group" aria-label="Subsidy scheme">${['No subsidy','PM Surya Ghar','PM-KUSUM'].map((t,n)=>`<button type="button" class="chip ${B.scheme===n?'on':''}" aria-pressed="${B.scheme===n}" data-quotes-scheme="${n}">${t}</button>`).join('')}</div>`,{note:'For the whole quote'})}</div>
 <aside><div class="box quotes-side" data-quotes-side>${side(k,w)}</div>${o?'':block('What was sized',facts([['Pump','5 HP'],['Height to lift','62 metre'],['Panels','9 of 540 W'],['Result','<span class="up">Within limits</span>']]),{to:['Open lead','leads']})}<p class="subtle quotes-note">Prices come from the ${o?'dealer':'farmer'} price list. ${o?'':'The quote stays valid for 15 days, until 07-01-2027.'}</p></aside></div></div>`};
page('quote-new',{title:'New quote',group:'3',nav:'quotes',role:MAKES,why:'Type in “Add an item or kit” to find one, change a quantity, and the total follows at once beside the button that makes the quote. Today every item sits in one long drop-down and the total appears only after a second button.',html:builder('quote')});
page('order-new',{title:'New dealer order',group:'3',nav:'orders',role:MAKES,why:'The same builder as a quote, with the dealer’s credit beside the total. Add one more pump: it says that the order will be held before it is made, not after.',html:builder('order')});
DLG.leave=()=>({t:kindOf()==='order'?'Leave without making the order?':'Leave without making the quote?',p:`${B[kindOf()].length} items are filled in. They are not kept.`,no:'Stay here',yes:'Leave',then:()=>{const k=kindOf();B[k]=FRESH[k]();location.hash=k==='order'?'orders':'quotes'}});
/* Redraws the lines and every figure that follows from them. A quantity being typed keeps its box, so the cursor stays where it is. */
function refresh(focus,typed=-1){const k=kindOf(),w=work(B[k],listOf(k)),$=s=>document.querySelector(`[data-quotes-${s}]`);if(typed>=0){const li=document.querySelector(`[data-n="${typed}"]`);li.querySelector('.two').outerHTML=have(w.L[typed]);li.querySelector('.quotes-amt').textContent=rs(w.L[typed].net);if(w.L[typed].q){li.classList.remove('quotes-bad');li.querySelector('.quotes-err').hidden=true;li.querySelector('[data-quotes-q]').removeAttribute('aria-invalid')}}
 else $('lines').innerHTML=w.L.map((l,n)=>lineRow(l,n,k)).join('')||'<li class="quotes-nolines muted">No items yet. Find the first one below.</li>';$('total').textContent=rs(w.total);$('side').innerHTML=side(k,w);if(k==='order')$('credit').innerHTML=credit(w);if(typed<0)say(w);if(focus){const e=document.querySelector(focus);if(e){e.focus();if(e.select)e.select()}}}
const say=w=>{document.querySelector('[data-quotes-say]').textContent=`Total with GST ${rs(w.total)}`};
let hit=0;
const hits=q=>{const t=q.trim().toLowerCase();return ALL.filter(x=>x.price&&(x.name+' '+x.code).toLowerCase().includes(t)).slice(0,6)};
function showHits(inp){const box=document.getElementById('quotes-hits'),h=hits(inp.value),p=listOf(kindOf());hit=Math.min(hit,Math.max(0,h.length-1));box.hidden=false;inp.setAttribute('aria-expanded','true');h.length?inp.setAttribute('aria-activedescendant','quotes-h'+hit):inp.removeAttribute('aria-activedescendant');
 box.innerHTML=h.length?h.map((x,n)=>`<li role="option" id="quotes-h${n}" aria-selected="${n===hit}" data-quotes-add="${x.code}"><span><b>${x.name}</b><span class="two">${x.code}. ${free(x)}</span></span><span class="num nowrap">${rs(x.price[p])}<span class="two">a ${x.unit}</span></span></li>`).join(''):`<li role="option" aria-selected="false" aria-disabled="true" class="muted">Nothing on this price list matches. Check the spelling.</li>`}
function hideHits(){const b=document.getElementById('quotes-hits');if(b&&!b.hidden){b.hidden=true;document.querySelector('[data-quotes-find]').setAttribute('aria-expanded','false')}}
function add(code){const L=B[kindOf()];let n=L.findIndex(l=>l.code===code);if(n<0){L.push({code,q:1});n=L.length-1}const f=document.querySelector('[data-quotes-find]');f.value='';hit=0;hideHits();refresh(`[data-n="${n}"] [data-quotes-q]`)}

/* ================= One quote ================= */
const REC={
 imran:{who:'Imran Khan',no:'QT-2098',day:'23-12-2026',till:'07-01-2027',left:'in 15 days',firm:'Agro Solar Hub',place:'Chomu, Jaipur',lines:()=>B.quote,log:[['23-12-2026 11:24','Made by Kavita from the lead, 5 HP solar pump']]},
 ramesh:{who:'Ramesh Choudhary',no:'QT-2093',day:'21-12-2026',till:'05-01-2027',left:'in 13 days',firm:'Agro Solar Hub',place:'Phulera, Jaipur',lines:()=>[{code:'KIT-3HP',q:1,fit:true},{code:'HP-63',q:60},{code:'CB-4',q:60}],log:[['21-12-2026 16:40','Sent on WhatsApp by Kavita'],['21-12-2026 16:32','Made by Kavita from the lead, 3 HP solar pump']]},
 sohan:{who:'Sohan Lal Meena',no:'QT-2071',day:'05-12-2026',till:'20-12-2026',left:'3 days ago',firm:'Shakti Supreme',place:'Sanganer, Jaipur',scheme:'PM Surya Ghar',lines:()=>[{code:'KIT-RT3',q:1,fit:true}],log:[['20-12-2026 23:59','Ran out with no answer'],['05-12-2026 12:18','Sent on WhatsApp by Kavita'],['05-12-2026 12:05','Made by Kavita from the lead, 3 kW rooftop']]}};
const STATE={draft:['Not sent yet',''],sent:['Sent','info'],accepted:['Accepted','ok'],expired:['Expired','bad'],withdrawn:['Withdrawn','']};
const S={imran:'draft',ramesh:'sent',sohan:'expired'};
const recOf=()=>({'quote-draft':'imran',quote:'ramesh','quote-expired':'sohan'})[cur.id];
const record=k=>r=>{const q=REC[k],s=S[k],w=work(q.lines(),0),can=MAKES.includes(r),pdf=btn('Open document',{i:'file-text'}),scheme=q.scheme||(k==='imran'?['None','PM Surya Ghar','PM-KUSUM'][B.scheme]:'None');
 const main=!can?'':s==='draft'?dbtn('Send the quote','send','p','send'):s==='sent'?dbtn('Record acceptance','accept','p','signature'):s==='expired'?dbtn('Quote again','again','p','refresh-cw'):s==='accepted'?btn('Open the order',{k:'p',to:'orders'}):'';
 const rest=can&&(s==='draft'||s==='sent')?under([...(s==='sent'?[['Send it again','send']]:[]),['Quote again at today’s prices','again'],['Withdraw the quote','withdraw','down']]):'';
 const wait=s==='draft'?next('The customer does not have this quote yet',can?'Its document is ready. Read it once, then send it.':'Kavita sends it.'):s==='sent'?next(`This quote waits for ${q.who.split(' ')[0]} ji’s answer`,`${k==='ramesh'?'Pooja calls today at 12:30. ':''}It runs out ${q.left}, on ${q.till}.`):s==='expired'?next('This quote ran out before the customer answered',can?'Quote again to give today’s prices. This one is kept as replaced.':'Kavita can quote again at today’s prices.','','warn'):'';
 return `<div class="quotes-top">${head({back:['Quotes','quotes'],title:q.who,badge:st(...STATE[s]),sub:`Quote ${q.no} of ${q.day}, ${q.firm}, by Kavita`,acts:pdf+main+rest})}</div>`+wait
 +`<div class="two-col quotes-rec"><div>${block('Items',`<table class="cards quotes-items"><thead><tr><th>Item</th><th class="right">Quantity</th><th class="right">Rate</th><th class="right">Amount</th></tr></thead><tbody>${w.L.map(l=>`<tr><td><span class="strong">${l.x.name}</span><span class="two"><span class="quotes-ph">${units(l.q,l.x.unit)} at ${rs(l.rate)}. </span>${l.fit?'With installation. ':''}${stock(l)}</span></td><td class="right hidep">${units(l.q,l.x.unit)}</td><td class="right hidep">${rs(l.rate)}</td><td class="right">${rs(l.net)}</td></tr>`).join('')}</tbody></table>
 <div class="quotes-sums">${sums(w)}</div>
 <details class="quotes-tax"><summary>${i('chevron-right','s')}HSN and GST of each item</summary><div class="scroll" tabindex="0" role="group" aria-label="HSN and GST of each item"><table><thead><tr><th>Item</th><th>HSN</th><th class="right">CGST</th><th class="right">SGST</th></tr></thead><tbody>${w.L.map(l=>`<tr><td>${l.x.name}</td><td class="num">${l.x.kit?'8413':HSN[l.x.kind]}</td><td class="right">${rs(l.gst/2)}</td><td class="right">${rs(l.gst/2)}</td></tr>`).join('')}</tbody></table></div></details>`)}
 ${block('What happened',`<ul class="quotes-log">${[...(k==='imran'&&s==='sent'?[['23-12-2026 11:31','Sent by Kavita']]:[]),...(s==='accepted'?[['23-12-2026 11:40','Signed copy recorded by Kavita. Order SO-1190 made']]:[]),...(s==='withdrawn'?[['23-12-2026 11:40','Withdrawn by Kavita']]:[]),...q.log].map(([a,b])=>`<li><span class="num muted">${a}</span><span>${b}</span></li>`).join('')}</ul>`)}</div>
 <aside class="quotes-key"><div class="box"><span class="muted">Total with GST</span><p class="quotes-big num">${rs(w.total)}</p><div class="quotes-rule">${facts([[s==='expired'?'Ran out':'Valid until',q.till],['Price list','Farmer'],['Subsidy scheme',scheme],['Delivered to',q.place]])}</div></div>${block('Customer',`<p class="strong">${q.who}</p><p class="muted">${q.place}</p><p class="quotes-pair">${btn('Call',{k:'sm',i:'phone'})}${btn('Message',{k:'sm',i:'message-square-text',to:'messages'})}</p>`)}</aside></div>`};
page('quote-draft',{title:'A quote not sent yet',group:'3',nav:'quotes',role:SEES,why:'What New quote opens once it is made. One main button, Send the quote; quoting again and withdrawing are under More, and each asks before it acts.',html:record('imran')});
page('quote',{title:'A quote sent',group:'3',nav:'quotes',role:SEES,why:'The page says what the quote waits for, who moves it on and when it runs out, and shows the total first. Today four buttons look alike and the total is the last thing on the page.',html:record('ramesh')});
page('quote-expired',{title:'A quote that ran out',group:'3',nav:'quotes',role:SEES,why:'The one useful step is the main button. It asks first, because it replaces this quote.',html:record('sohan')});
DLG.send=()=>{const q=REC[recOf()];return{t:`Send ${q.no} to ${q.who}`,p:`Quote for ${rs(work(q.lines(),0).total)}, valid until ${q.till}.`,body:pick('send','How it goes',[['On WhatsApp, from the company’s number','The customer gets the document with an Accept button.'],['I gave the customer the document','By hand or by email.']]),yes:'Send the quote',then:()=>{S[recOf()]='sent';draw()}}};
DLG.accept=()=>{const q=REC[recOf()];return{t:'Record acceptance',p:`This accepts ${q.no} for ${rs(work(q.lines(),0).total)} and makes the order.`,body:`<div class="quotes-file"><span class="quotes-page" aria-hidden="true">${i('signature')}</span><div><b>signed-quote-${q.who.split(' ')[0].toLowerCase()}.jpg</b><span class="muted">Photo of 1 page, checked and ready</span></div><button type="button" class="b sm">Change</button></div><p class="subtle quotes-hint">Look at the picture: the quote number and the signature must be easy to read.</p>`,yes:'Record acceptance',then:()=>{S[recOf()]='accepted';draw()}}};
DLG.again=()=>{const q=REC[recOf()];return{t:'Quote again at today’s prices?',p:`A new quote is made with the same items at today’s prices, valid for 15 days. ${q.no} is kept as replaced and can no longer be accepted.`,no:'Keep this quote',yes:'Quote again',then:()=>{B.quote=q.lines().map(l=>({...l}));location.hash='quotes-unsent'}}};
DLG.withdraw=()=>{const q=REC[recOf()];return{t:`Withdraw ${q.no}?`,p:'The customer can no longer accept it.',body:field('quotes-wr','Why it is withdrawn',''),no:'Keep the quote',yes:'Withdraw the quote',danger:1,then:()=>{S[recOf()]='withdrawn';draw()}}};

/* ================= Prices and items ================= */
const PSEES='EGTCLSIPA',KEEPS='EGI';
const ptabs=(on,r)=>tabs([['Items',45,0,'prices'],['Kits',3,0,'prices-kits'],['Price lists',r==='E'?4:3,0,'prices-lists']],on);
const phead=(r,kit)=>head({title:'Prices and items',acts:KEEPS.includes(r)?btn(kit?'Add kit':'Add item',{k:r==='E'?'':'p',i:'plus'})+(kit?'':under([['Bring in items from a file','import'],...(r==='E'?[['Start a new price list','newlist']]:[])])):''})+(r==='E'?next('The farmer price list from 01-01-2027 waits for your approval','3 of its 45 items have no price yet.',btn('Review the list',{k:'p',to:'price-list'})):'');
const cell=(x,n)=>x.price?rs(x.price[n]):'<span class="down">Not priced</span>';
const prow=x=>`<tr><td><a href="#price-item" class="strong">${x.name}</a><span class="two">${x.kit?x.note:`${x.code}, by the ${x.unit}`}</span></td><td class="wide quotes-free">${x.kit?`${x.free} can be made in Jaipur`:x.free?`${units(x.free,x.unit)} in Jaipur`:'<span class="down">None free</span>'}${x.note&&!x.kit?`<span class="two"><span class="quotes-ph">, </span>${x.note}</span>`:''}</td><td class="right quotes-first">${cell(x,0)}</td><td class="right quotes-other"><span class="quotes-ph">Dealer </span>${cell(x,1)}</td><td class="right quotes-other"><span class="quotes-ph">Commercial </span>${cell(x,2)}</td></tr>`;
const PH=['Item','In stock','>Farmer','>Dealer','>Commercial'];
const PWHY='Price lists and the catalogue were two screens; now one search answers “what does it cost and do we have it?” while the customer is on the phone. All three prices and the stock stand beside the item.';
page('prices',{title:'Prices and items',group:'3',role:PSEES,why:PWHY,html:r=>phead(r)+ptabs('Items',r)+row('Item name or code',[['Any kind'],['In stock']])+list(PH,ITEMS.map(prow),'No item matches','quotes-prices','18 of 45 shown')});
page('prices-kits',{title:'Prices and items: Kits',hide:1,of:'prices',group:'3',nav:'prices',role:PSEES,why:PWHY,html:r=>phead(r,1)+ptabs('Kits',r)+row('Kit name or code',[['In stock']])+list(PH,KITS.map(prow),'No kit matches','quotes-prices')});
page('prices-lists',{title:'Prices and items: Price lists',hide:1,of:'prices',group:'3',nav:'prices',role:PSEES,why:PWHY,html:r=>phead(r)+ptabs('Price lists',r)+`<div class="quotes-list"><table class="cards"><thead><tr><th>Price list</th><th>State</th><th class="right">Items priced</th></tr></thead><tbody>${[...(r==='E'?[['Farmer, from 01-01-2027','Not approved yet','warn','42 of 45','price-list','Starts on 01-01-2027']]:[]),['Farmer','In use','ok','42 of 45','prices','Since 01-04-2026'],['Dealer','In use','ok','42 of 45','prices','Since 01-04-2026'],['Commercial','In use','ok','42 of 45','prices','Since 01-07-2026']].map(x=>`<tr><td><a href="#${x[4]}" class="strong">${x[0]}</a><span class="two">${x[5]}, all four companies</span></td><td class="wide">${st(x[1],x[2])}</td><td class="right">${x[3]}<span class="quotes-ph"> priced</span></td></tr>`).join('')}</tbody></table></div>`});
DLG.import=()=>({t:'Bring in items from a file',p:'Use the item file with one row for each item. You see every row before anything is added.',yes:'Choose the file'});
DLG.newlist=()=>({t:'Start a new price list',p:'It starts as a copy of today’s prices. Nothing uses it until you approve it.',body:pick('nl','Prices for',LISTS.map(x=>[x]))+field('quotes-nd','Starts on','01-04-2027','Today or later, as DD-MM-YYYY.'),yes:'Start the list'});
page('price-item',{title:'One item and its prices',group:'3',nav:'prices',role:PSEES,why:'An item is a page with its price on every list, what is free to sell and every price change. Setting a price names the list it goes on, and Stop selling moves from a red button to More.',html:r=>head({back:['Prices and items','prices'],title:'Submersible pump 5 HP',sub:'SP-SUB-5HP, sold by the piece',acts:(KEEPS.includes(r)?btn('Edit details',{i:'pencil',k:r==='E'?'':'p'}):'')+(r==='E'?dbtn('Set a price','setprice','p'):'')+(KEEPS.includes(r)?under([['Stop selling this item','stopselling','down']]):'')})
 +`<div class="two-col"><div>${block('Price',`<table class="cards quotes-items"><thead><tr><th>Price list</th><th class="right">Today</th>${r==='E'?'<th class="right">From 01-01-2027</th>':''}</tr></thead><tbody>${[['Farmer',42500,'₹43,900'],['Dealer',38500,'No change planned'],['Commercial',40500,'No change planned']].map((x,n)=>`<tr><td><span class="strong">${x[0]}</span>${r==='E'?`<span class="two quotes-ph">${n?x[2]:x[2]+' from 01-01-2027'}</span>`:''}</td><td class="right">${rs(x[1])}</td>${r==='E'?`<td class="right hidep ${n?'muted':''}">${x[2]}</td>`:''}</tr>`).join('')}</tbody></table>`)}
 ${block('Price changes',`<ul class="quotes-log">${[['01-04-2026','Farmer from ₹40,800 to ₹42,500'],['01-04-2026','Dealer from ₹37,200 to ₹38,500'],['01-07-2026','Commercial from ₹39,600 to ₹40,500']].reverse().map(([a,b])=>`<li><span class="num muted">${a}</span><span>${b}</span></li>`).join('')}</ul>`,{note:'By an Executive'})}</div>
 <aside><div class="box"><span class="muted">Free to sell</span><p class="quotes-big num">11</p><div class="quotes-rule">${facts([['Jaipur','8'],['Sikar','3']])}</div></div>${block('Details',facts([['Kind','Submersible pump'],['Power','5 HP, 3.7 kW'],['Phase','Three phase'],['Highest head','90 metre'],['Outlet','65 mm'],['Warranty','24 months'],['Serial number','On each piece'],['HSN','8413'],['Pump curve','9 points']]))}</aside></div>`});
DLG.setprice=()=>({t:'Set the price of Submersible pump 5 HP',p:'New quotes use it at once. Quotes already made keep their price.',body:pick('sp','On which price list?',[['Farmer, in use','Now ₹42,500'],['Farmer, from 01-01-2027','Now ₹43,900, not approved yet'],['Dealer, in use','Now ₹38,500'],['Commercial, in use','Now ₹40,500']])+field('quotes-sp','New price for one piece','','',{rs:1})+field('quotes-sr','Reason','','Optional. Kept with the price changes.'),yes:'Save price'});
DLG.stopselling=()=>({t:'Stop selling Submersible pump 5 HP?',p:'It leaves the search of new quotes and orders. Quotes already made keep it, and you can sell it again later.',no:'Keep selling it',yes:'Stop selling',danger:1});

/* ---- One price list before approval ---- */
const NEW=[['Rooftop inverter 8 kW','IN-8KW','piece',null,''],['Submersible pump 15 HP','SP-SUB-15HP','piece',null,''],['Lightning arrester','LA-1','piece',null,''],
['Submersible pump 3 HP','SP-SUB-3HP','piece',31500,32600],['Submersible pump 5 HP','SP-SUB-5HP','piece',42500,43900],['Submersible pump 7.5 HP','SP-SUB-7HP','piece',54800,56500],['Solar panel 540 W','SM-540','piece',14500,13900],['Cable 4 sq mm','CB-4','metre',70,74],['Cable 6 sq mm','CB-6','metre',98,103],
['HDPE pipe 63 mm','HP-63','metre',165,165],['Pump controller 5 HP','PC-5HP','piece',12800,12800],['Mounting structure, 9 panels','MS-9P','set',24000,24000]];
const PV=[['Not priced',3,'price-list',x=>x[3]===null],['Changed',6,'price-list-changed',x=>x[3]&&x[3]!==x[4]],['All',45,'price-list-all',()=>true]];
const change=x=>{if(x[3]===null)return x[4]?'New price':'<span class="down">No price yet</span>';const d=x[4]-x[3];return d?`${rs(Math.abs(d))} ${d>0?'more':'less'}`:'<span class="muted">Same</span>'};
const listPage=v=>()=>{const V=PV[v],left=NEW.filter(x=>x[3]===null&&!x[4]).length,rows=NEW.filter(V[3]),n=left===1?'1 item has':`${left} items have`;
 return head({back:['Price lists','prices-lists'],title:'Farmer price list',badge:st('Not approved yet','warn'),sub:'From 01-01-2027, in all four companies. It takes the place of the list of 01-04-2026.',acts:dbtn('Approve the list','approve','p','check')+under([['Withdraw this list','dropl','down']])})
 +(left?next(`${n} no price yet`,'An item with no price cannot be quoted to a farmer from 01-01-2027.','','warn'):'')
 +tabs(PV.map(x=>[x[0],x===PV[0]?left:x[1],x===PV[0]&&left,x[2]]),V[0])+row('Item name or code',[['Any kind']])
 +list(['Item','>Price today','New price','>Change'],rows.map(x=>`<tr><td><span class="strong">${x[0]}</span><span class="two">${x[1]}, by the ${x[2]}</span></td><td class="right hidep">${x[3]?rs(x[3]):'<span class="muted">None</span>'}</td><td class="quotes-cell"><span class="inp"><span class="muted" aria-hidden="true">₹</span><input inputmode="decimal" value="${x[4]?x[4].toLocaleString('en-IN'):''}" aria-label="New price of ${x[0]}, a ${x[2]}" data-quotes-price="${x[1]}"></span></td><td class="right wide quotes-chg">${x[3]?`<span class="quotes-ph">${rs(x[3])} today. </span>`:''}<span data-quotes-chg>${change(x)}</span></td></tr>`),'No item matches','quotes-plist',v===2?`${rows.length} of 45 shown`:'')
 +`<p class="subtle quotes-note">Each price is saved as you leave its box.</p>`};
PV.forEach((x,n)=>page(x[2],{title:n?`A new price list: ${x[0]}`:'A new price list before approval',hide:!!n,of:'price-list',group:'3',nav:'prices',role:'E',why:'New: prices are typed straight down the list, not one window for each item, and it opens on the items with no price. Approve names how many are missing, on the button itself.',html:listPage(n)}));
DLG.approve=()=>{const left=NEW.filter(x=>x[3]===null&&!x[4]).length;return{t:'Approve the farmer price list?',p:left?`${left===1?'1 item has':left+' items have'} no price and cannot be quoted to a farmer until you set one. Every other new quote uses this list from 01-01-2027.`:'Every item has a price. New quotes use this list from 01-01-2027.',no:'Not yet',yes:left?`Approve with ${left} not priced`:'Approve the list',then:go('prices')}};
DLG.dropl=()=>({t:'Withdraw this price list?',p:'It is set aside and never used. The list of 01-04-2026 stays in use.',no:'Keep the list',yes:'Withdraw the list',danger:1,then:go('prices-lists')});

/* ================= Dealer credit ================= */
/* dealer, town, company, owes, orders confirmed since, limit, by hand?, as of, mark, tone, its line, needs attention */
const DEALERS=[
['Shree Traders','Dausa','Shakti Motor Pumps',120000,0,300000,0,'23-12-2026','Invoice 23 days late','bad','Order SO-1184 is held',1],
['Maa Karni Agro','Phagi','Agro Solar Hub',125000,0,100000,1,'19-12-2026','Over the limit','bad','A new order is held',1],
['New Rajdhani Motors','Kotputli','Shakti Motor Pumps',0,0,null,1,'21-12-2026','No limit yet','warn','Every order is held',1],
['Jai Ambe Electricals','Chaksu','Shakti Supreme',141000,0,150000,0,'23-12-2026','Within the limit','','',0],
['Kisan Seva Kendra','Bassi','Shakti Motor Pumps',62000,118000,250000,0,'23-12-2026','Within the limit','','',0],
['Agarwal Agencies','Tonk','Agro Solar Hub',0,0,100000,1,'20-12-2026','Within the limit','','',0],
['Balaji Pumps','Dausa','Shakti Motor Pumps',85000,0,200000,1,'22-12-2026','Within the limit','','',0],
['Vardhman Trading','Sikar','Shakti Supreme',210000,0,500000,0,'23-12-2026','Within the limit','','',0]];
const CV=[['Needs attention',3,'credit',d=>d[11]],['Entered by hand',4,'credit-hand',d=>d[6]],['All dealers',15,'credit-all',()=>true]];
const left=d=>d[5]===null?'<span class="muted">No limit</span>':(x=>x<0?`<span class="down">${rs(-x)} over</span>`:rs(x))(d[5]-d[3]-d[4]);
const creditList=v=>()=>{const V=CV[v],rows=DEALERS.filter(V[3]);return head({title:'Dealer credit',sub:'What each dealer owes against their limit. An order that goes over it, or an invoice that is late, holds the order.'})+tabs(CV.map((x,n)=>[x[0],x[1],!n,x[2]]),V[0])+row('Dealer or town',[['Any company'],['Most urgent first']])
 +list(['Dealer','How it stands','>Owes','>Limit','>Left',''],rows.map(d=>`<tr><td><a href="#credit-dealer" class="strong">${d[0]}</a><span class="two">${d[1]}, ${d[2]}</span></td><td class="wide">${d[9]?st(d[8],d[9]):`<span class="muted">${d[8]}</span>`}${d[10]?`<span class="two">${d[10]}</span>`:''}</td><td class="right hidep">${rs(d[3]+d[4])}<span class="two">${d[4]?`${rs(d[4])} in orders`:`${d[6]?'Entered':'Tally'}, ${d[7].slice(0,5)}`}</span></td><td class="right hidep">${d[5]?rs(d[5]):'<span class="muted">None</span>'}</td><td class="right strong quotes-left">${left(d)}${d[5]&&d[5]>=d[3]+d[4]?'<span class="quotes-ph"> left</span>':''}<span class="two quotes-ph">${d[5]?'of '+rs(d[5]):''}</span></td><td class="wide quotes-act">${d[6]?`<button type="button" class="b sm" data-quotes-dlg="owes" data-who="${d[0]}" aria-label="Enter dues of ${d[0]}">Enter dues</button>`:''}</td></tr>`),'No dealer matches','quotes-credit',v===2?'8 of 15 shown':'')};
CV.forEach((x,n)=>page(x[2],{title:n?`Dealer credit: ${x[0]}`:'Dealer credit',hide:!!n,of:'credit',group:'3',nav:'credit',role:'EA',why:'The list opens on the dealers who are over their limit or late, says how much each has left, and can be searched. The work of Accounts, entering what a dealer owes, is a named button and no longer behind three dots.',html:creditList(n)}));
let who='Maa Karni Agro';
DLG.owes=()=>{const d=DEALERS.find(x=>x[0]===who);return{t:`What does ${who} owe?`,p:`In ${d[2]}, as Tally shows it. The last figure was ${rs(d[3])} on ${d[7]}.`,body:field('quotes-ow','Amount they owe','','',{rs:1})+field('quotes-od','On which date','23-12-2026')+field('quotes-oi','Oldest unpaid invoice','','Its number. Leave it empty if every invoice is paid.')+field('quotes-oa','Date of that invoice',''),yes:'Save'}};
DLG.terms=()=>({t:'Limit and days of Shree Traders',p:'For Shakti Motor Pumps. The earlier figures are kept.',body:field('quotes-tl','Credit limit','3,00,000','Leave it empty if none is agreed. Every order is then held.',{rs:1})+field('quotes-td','Days to pay an invoice','30','',{n:1}),yes:'Save limit and days'});
page('credit-dealer',{title:'One dealer’s credit',group:'3',nav:'credit',role:'EA',why:'What was in three windows behind the row’s dots is one page: why the order is held, how the limit is used, and every earlier figure.',html:r=>head({back:['Dealer credit','credit'],title:'Shree Traders',badge:st('Invoice 23 days late','bad'),sub:'Dealer in Dausa, Shakti Motor Pumps',acts:dbtn('Change limit and days','terms','','pencil')})
 +next('Order SO-1184 for ₹2,40,000 is held','Invoice INV-0912 is 23 days late, and the order goes ₹60,000 over the limit.'+(r==='E'?'':' An Executive decides.'),btn('Open the order',{k:'p',to:'order'}),'warn')
 +`<div class="two-col quotes-rec"><div>${block('How the limit is used',`<div class="quotes-use" role="img" aria-label="Of the limit of ₹3,00,000, ₹1,20,000 is owed today. The held order of ₹2,40,000 would take it to ₹3,60,000, ₹60,000 over."><div class="quotes-bar"><i style="width:33.33%"></i><i class="held" style="width:66.67%"></i><b style="left:83.33%"></b></div></div><ul class="quotes-key3"><li><i></i>Owes today<span class="num">₹1,20,000</span></li><li><i class="held"></i>Held order<span class="num">₹2,40,000</span></li><li><i class="cap"></i>Limit<span class="num">₹3,00,000</span></li></ul>`)}
 ${block('Earlier figures',`<ul class="quotes-log">${[['23-12-2026','Owes ₹1,20,000, from Tally'],['30-11-2026','Owes ₹1,20,000, from Tally'],['01-11-2026','Owes ₹1,95,000, from Tally'],['12-06-2026','Limit raised from ₹2,00,000 to ₹3,00,000, 30 days, by Accounts']].map(([a,b])=>`<li><span class="num muted">${a}</span><span>${b}</span></li>`).join('')}</ul>`)}</div>
 <aside class="quotes-key"><div class="box"><span class="muted">Left before the held order</span><p class="quotes-big num">₹1,80,000</p><div class="quotes-rule">${facts([['Limit','₹3,00,000'],['Owes today','₹1,20,000'],['Confirmed orders','₹0'],['Days to pay','30'],['Figure from','Tally, 23-12-2026']])}</div></div>${block('Oldest unpaid invoice',facts([['Invoice','INV-0912'],['Date','31-10-2026'],['Age','53 days'],['Late by','<span class="down">23 days</span>']]))}</aside></div>`});

/* ================= What the pages do ================= */
document.addEventListener('click',e=>{const t=e.target.closest.bind(e.target),m=t('[data-quotes-more]');
 if(m){const box=m.nextElementSibling,open=box.hidden;closeMenu();if(open){box.hidden=false;m.setAttribute('aria-expanded','true');box.querySelector('button').focus()}return}
 const g=t('[data-quotes-dlg]');if(g){if(g.dataset.who)who=g.dataset.who;const from=g.closest('.quotes-menu')?g.closest('.quotes-more').querySelector('button'):g;closeMenu();dialog(g.dataset.quotesDlg,from);return}
 if(!t('.quotes-menu'))closeMenu();
 const a=t('[data-quotes-add]');if(a){add(a.dataset.quotesAdd);return}if(!t('.quotes-find'))hideHits();
 const clear=t('[data-quotes-clear]');if(clear){const inp=document.querySelector('.panel-main .filters input');inp.value='';search(inp);inp.focus();return}
 if(!document.querySelector('.quotes-build'))return;
 const crumb=t('.quotes-build .crumb');if(crumb){e.preventDefault();dialog('leave',crumb);return}
 const L=B[kindOf()],li=t('[data-n]'),n=li?+li.dataset.n:-1,step=t('[data-quotes-step]');
 if(step){L[n].q=Math.max(1,(L[n].q||0)+ +step.dataset.quotesStep);refresh(`[data-n="${n}"] [data-quotes-step="${step.dataset.quotesStep}"]`)}
 else if(t('[data-quotes-rm]')){L.splice(n,1);refresh(L.length?`[data-n="${Math.min(n,L.length-1)}"] [data-quotes-q]`:'[data-quotes-find]')}
 else if(t('[data-quotes-scheme]')){B.scheme=+t('[data-quotes-scheme]').dataset.quotesScheme;document.querySelectorAll('[data-quotes-scheme]').forEach((b,x)=>{b.classList.toggle('on',x===B.scheme);b.setAttribute('aria-pressed',x===B.scheme)})}
 else if(t('[data-quotes-make]')){const bad=L.findIndex(l=>!l.q);if(bad>=0){const row=document.querySelector(`[data-n="${bad}"]`),inp=row.querySelector('[data-quotes-q]');row.classList.add('quotes-bad');row.querySelector('.quotes-err').hidden=false;inp.setAttribute('aria-invalid','true');inp.focus()}else if(!L.length)document.querySelector('[data-quotes-find]').focus();else{if(kindOf()==='quote')S.imran='draft';location.hash=kindOf()==='order'?'orders':'quote-draft'}}},true);
document.addEventListener('change',e=>{const L=B[kindOf()],li=e.target.closest('[data-n]');
 if(e.target.matches('[data-quotes-q]'))say(work(L,listOf(kindOf())));
 if(e.target.matches('[data-quotes-fit]')){L[+li.dataset.n].fit=e.target.checked;refresh(`[data-n="${li.dataset.n}"] [data-quotes-fit]`)}
 if(e.target.matches('[data-quotes-price]')){const x=NEW.find(y=>y[1]===e.target.dataset.quotesPrice),v=+e.target.value.replace(/[^\d.]/g,'');x[4]=v||(x[3]===null?'':x[3]);e.target.value=x[4]?x[4].toLocaleString('en-IN'):'';e.target.closest('tr').querySelector('[data-quotes-chg]').innerHTML=change(x)}});
document.addEventListener('focusin',e=>{if(e.target.matches('[data-quotes-find]')){hit=0;showHits(e.target)}});
document.addEventListener('input',e=>{if(e.target.matches('[data-quotes-q]')){const n=+e.target.closest('[data-n]').dataset.n,v=e.target.value.replace(/\D/g,'').slice(0,4);if(v!==e.target.value)e.target.value=v;B[kindOf()][n].q=+v;refresh('',n)}
 if(e.target.matches('[data-quotes-find]')){hit=0;showHits(e.target)}if(e.target.matches('.panel-main .filters input'))search(e.target)});
document.addEventListener('keydown',e=>{const m=document.querySelector('.quotes-menu:not([hidden])');if(m){const f=[...m.children],n=f.indexOf(document.activeElement);if(e.key==='Escape'){closeMenu();m.previousElementSibling.focus()}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();f[(n+(e.key==='ArrowDown'?1:-1)+f.length)%f.length].focus()}if(e.key==='Tab')closeMenu();return}
 if(!e.target.matches||!e.target.matches('[data-quotes-find]'))return;const h=hits(e.target.value);
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();hit=(hit+(e.key==='ArrowDown'?1:-1)+h.length)%(h.length||1);showHits(e.target)}if(e.key==='Enter'&&h[hit]){e.preventDefault();add(h[hit].code)}if(e.key==='Escape'||e.key==='Tab')hideHits()});
/* A view of a list has no entry of its own in the proposal's bar: it keeps its list's. */
for(const on of ['hashchange','load'])addEventListener(on,()=>setTimeout(()=>{const p=PAGES[cur.id];if(p&&p.of&&p.hide)document.getElementById('pg').value=p.of}));
/* A list's search applies as one types, over every word of a row, and says when nothing matches. */
function search(inp){const box=document.querySelector('.panel-main .quotes-list');if(!box)return;const q=inp.value.trim().toLowerCase();let n=0;box.querySelectorAll('tbody tr').forEach(r=>{const ok=r.textContent.toLowerCase().includes(q);r.hidden=!ok;n+=ok});const none=box.querySelector('.empty');if(!none)return;none.hidden=n>0;box.querySelector('table').hidden=!n;if(!n){none.textContent=`${box.dataset.none} “${inp.value.trim()}”. Check the spelling, or `;none.insertAdjacentHTML('beforeend','<button type="button" class="quotes-link" data-quotes-clear>clear the search</button>.')}}
})();
