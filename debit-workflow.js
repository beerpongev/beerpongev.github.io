/** Bankabgleich: Cent-Beträge, explizite Jahresaufteilung und keine Zuordnung anhand der Vereins-IBAN. */
import {amountCents,validDate,validYear,bankKind,contributionFor} from './contributions.js';
import {nameKey,fullName} from './registration.js';
export function debitAllocations(item,year){
 const list=(item.allocations??[{year:String(year),amountCents:item.amountCents}]).map(a=>({year:String(a.year),amountCents:a.amountCents}));
 if(!list.length||list.length>31||new Set(list.map(a=>a.year)).size!==list.length||list.some(a=>!validYear(a.year)||!Number.isInteger(a.amountCents)||a.amountCents<=0||a.amountCents>100000)||list.reduce((n,a)=>n+a.amountCents,0)!==item.amountCents)throw Error('Die Jahresaufteilung des Exports ist ungültig.');return list;
}
/** Geometrische Lesereihenfolge hält auch über Seiten umgebrochene Aufträge zusammen. */
export function parseScheduledDebitPages(pages){
 const orders=[],counts=new Set();let current=null,totalCents=null,summary=false;
 const finish=()=>{if(!current)return;if(!current.name||!validDate(current.date)||!Number.isInteger(current.amountCents)||current.amountCents<=0)throw Error('Auftrag '+(orders.length+1)+' wurde nicht vollständig erkannt (Name, Datum oder Betrag fehlt).');orders.push(current);current=null;};
 for(const page of pages){
  const lines=[];for(const item of [...page.items].filter(i=>i.text?.trim()&&i.y>25).sort((a,b)=>Math.abs(b.y-a.y)>2?b.y-a.y:a.x-b.x)){let line=lines.find(l=>Math.abs(l.y-item.y)<=2);if(!line){line={y:item.y,parts:[]};lines.push(line);}line.parts.push(item);}
  for(const line of lines.sort((a,b)=>b.y-a.y)){
   const text=line.parts.sort((a,b)=>a.x-b.x).map(i=>i.text).join(' ').replace(/\s+/g,' ').trim(),count=text.match(/^(\d+) Termin[- ]Aufträge\b/i);if(count)counts.add(+count[1]);
   if(/^Summe Gutschriften/i.test(text)){finish();summary=true;const m=text.match(/([\d.]+,\d{2})\s*EUR\b/);if(m)totalCents=amountCents(m[1]);continue;}
   if(summary){if(totalCents===null&&/^[\d.]+,\d{2}\s*EUR$/.test(text))totalCents=amountCents(text);continue;}
   const start=text.match(/^Basis[- ]Einzellastschrift\s+(.+)$/i);
   if(start){finish();current={name:start[1].trim(),date:'',amountCents:null,page:page.number};continue;}
   if(!current)continue;
   if(/^\d{2}\.\d{2}\.20\d{2}$/.test(text)){const [d,m,y]=text.split('.');if(current.date)throw Error('Mehrere Termine für denselben Auftrag erkannt.');current.date=`${y}-${m}-${d}`;}
   else if(/([\d.]+,\d{2})\s*EUR$/.test(text)){if(current.amountCents!==null)throw Error('Mehrere Beträge für denselben Auftrag erkannt.');current.amountCents=amountCents(text.match(/([\d.]+,\d{2})\s*EUR$/)[1]);}
  }
 }
 finish();if(!orders.length||counts.size!==1||!counts.has(orders.length))throw Error('Auftragszahl stimmt nicht mit der Druckansicht überein. Bitte eine vollständige Druckansicht mit Basis-Einzellastschriften wählen.');
 const sum=orders.reduce((n,r)=>n+r.amountCents,0);if(totalCents===null||sum!==totalCents)throw Error('Die Auftragssumme stimmt nicht mit „Summe Gutschriften“ überein. Es wurde nichts übernommen.');
 const seen=new Set();for(const order of orders){const key=JSON.stringify([nameKey(order.name),order.date,order.amountCents]);if(seen.has(key))throw Error('Gleicher Name, Termin und Betrag mehrfach in der PDF. Bitte mögliche doppelte Bankaufträge prüfen.');seen.add(key);}
 return{orders,totalCents,pageCount:pages.length};
}
export function scheduledDebitCandidates(order,runs,members,items=[]){
 return runs.filter(r=>!['cancelled','cancelling','preparing'].includes(r.status)).flatMap(run=>run.items.filter(item=>item.amountCents===order.amountCents).map(item=>{
  const member=members.find(m=>m.id===item.memberId),names=[item.bankName,item.name,member?.accountHolder,member&&fullName(member)].filter(Boolean),existing=items.find(i=>i.runId===run.id&&i.memberId===item.memberId);
  return{runId:run.id,memberId:item.memberId,name:item.name,amountCents:item.amountCents,allocations:debitAllocations(item,run.year),exact:names.some(n=>nameKey(n)===nameKey(order.name)),existing:existing?.bankOrder??null};
 })).sort((a,b)=>Number(b.exact)-Number(a.exact)||a.name.localeCompare(b.name,'de'));
}
export function debitSettlementSuggestions(row,items){
 const kind=row.amountCents<0?'return':'payment',principal=kind==='return'?(row.originalCents||Math.abs(row.amountCents)):row.amountCents;
 const iban=v=>String(v??'').replace(/\s/g,'').toUpperCase(),eligible=items.filter(i=>kind==='return'?i.status==='paid':['scheduled','prepared'].includes(i.status));
 const identity=[['Mandatsreferenz',i=>row.mandate&&String(row.mandate).trim()===String(i.mandate??'').trim()],['IBAN',i=>iban(row.iban)&&iban(row.iban)===iban(i.iban)],['Name',i=>row.name&&[i.bankName,i.name].some(n=>nameKey(n)===nameKey(row.name))]];
 // Ein bereits abgeglichener Auftrag darf nicht durch einen schwächeren Treffer (z. B. Familien-IBAN) ersetzt werden.
 let matched=[],matchLabel='';for(const[label,match]of identity){const known=items.filter(match);if(known.length){matched=known.filter(i=>eligible.includes(i));matchLabel=label;break;}}
 let proposals=matched.filter(i=>i.amountCents===principal&&(i.status!=='prepared'||['Mandatsreferenz','IBAN'].includes(matchLabel)&&debitCreatedDate(i)&&debitCreatedDate(i)<=row.date)).map(i=>[i.id]);
 if(proposals.length>1){const confirmed=proposals.filter(([id])=>items.find(i=>i.id===id)?.status==='scheduled');if(confirmed.length===1){const selected=items.find(i=>i.id===confirmed[0][0]);if(proposals.every(([id])=>{const i=items.find(i=>i.id===id);return i.memberId===selected.memberId&&JSON.stringify(i.allocations)===JSON.stringify(selected.allocations);}))proposals=confirmed;}}
 if(!matchLabel&&kind==='payment'&&bankKind(row)==='batch'){
  const near=eligible.filter(i=>{const days=(Date.parse(row.date)-Date.parse(i.bankOrder?.date))/86400000;return i.status==='scheduled'&&days>=0&&days<=7;}),groups=new Map();
  for(const i of near){for(const key of ['all','date:'+i.bankOrder.date,'run:'+i.runId,'run-date:'+i.runId+':'+i.bankOrder.date]){if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);}}
  for(const group of groups.values())if(group.reduce((n,i)=>n+i.amountCents,0)===principal)proposals.push(group.map(i=>i.id));
 }
 const unique=[...new Map(proposals.map(ids=>[ids.slice().sort().join('|'),ids])).values()],reason=unique.length===1?'Vorschlag über '+(matchLabel||'Sammelbetrag und Banktermin'):unique.length>1?'Mehrere passende Aufträge. Bitte die Zuordnung auswählen.':matched.some(i=>i.amountCents===principal&&i.status==='prepared')?'Passender CSV-Export gefunden; Identität oder zeitliche Reihenfolge bitte prüfen.':matched.length?matchLabel+' stimmt überein, der '+(kind==='return'?'Ursprungsbetrag':'Bankbetrag')+' passt aber zu keinem einzelnen Auftrag. Bitte Betrag und Jahresanteile prüfen.':matchLabel?'Zugehörige Aufträge über '+matchLabel+' sind bereits bearbeitet oder nicht für diese Buchungsart verfügbar. Bitte Nachweise prüfen.':!eligible.length?'Keine '+(kind==='return'?'bezahlten':'offenen gespeicherten')+' Aufträge vorhanden.':'Kein passender '+(kind==='return'?'bezahlter':'offener gespeicherter')+' Auftrag für Mandat, IBAN oder Name gefunden.';
 return{kind,eligible,proposals:unique,selected:unique.length===1?unique[0]:[],reason};
}
export function debitCreatedDate(item){const t=item.exportCreatedAt??item.createdAt,n=t?.toMillis?.()??(typeof t==='number'?t:typeof t?.seconds==='number'?t.seconds*1000:0);if(!n)return'';return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(n));}
/** Frühere CSV-Nachweise enthalten bereits die Jahresaufteilung; eine Bank-PDF ist für gebuchte Einzelumsätze nicht zwingend. */
export async function debitSettlementItems(runs,stored,members){
 const result=stored.map(i=>({...i,exportCreatedAt:runs.find(r=>r.id===i.runId)?.createdAt??i.createdAt})),known=new Set(stored.map(i=>i.runId+'|'+i.memberId));
 for(const run of runs.filter(r=>['prepared','partial','submitted'].includes(r.status)))for(const item of run.items){const key=run.id+'|'+item.memberId,m=members.find(m=>m.id===item.memberId);if(known.has(key)||!m)continue;let allocations;try{allocations=debitAllocations(item,run.year);}catch{continue;}const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))),n=>n.toString(16).padStart(2,'0')).join('');result.push({...item,id,runId:run.id,status:'prepared',bankName:item.bankName||item.name,iban:item.iban||String(m.iban??'').replace(/\s/g,'').toUpperCase(),allocations,createdAt:run.createdAt,virtual:true});known.add(key);}
 return result;
}
/** Alle gewählten Zuordnungen vor der ersten Speicherung prüfen. Geldbeträge bleiben Cent-Beträge. */
export function debitSettlementSelection(row,ids,items,principalCents=0){
 if(row.error||!/^[a-f0-9]{64}$/.test(row.id)||!validDate(row.date)||!Number.isInteger(row.amountCents)||!row.amountCents||Math.abs(row.amountCents)>10000000)throw Error('Ungültiger Bankumsatz.');
 if(!ids.length||ids.length>1000||new Set(ids).size!==ids.length||ids.some(id=>!/^[a-f0-9]{64}$/.test(id)))throw Error('Bitte jeden zugehörigen Auftrag genau einmal auswählen (höchstens 1000).');
 const kind=row.amountCents<0?'return':'payment',selected=ids.map(id=>items.find(i=>i.id===id));
 if(selected.some(i=>!i||!(kind==='return'?i.status==='paid':['scheduled','prepared'].includes(i.status))))throw Error('Ein ausgewählter Auftrag fehlt oder wurde inzwischen bearbeitet.');
 const annuals=new Set();for(const i of selected)for(const a of i.allocations){const key=i.memberId+'|'+a.year;if(annuals.has(key))throw Error('Ein Mitgliedsbeitrag wurde über mehrere Exportaufträge ausgewählt.');annuals.add(key);}
 const iban=v=>String(v??'').replace(/\s/g,'').toUpperCase();if(selected.some(i=>i.status==='prepared'&&(!(row.mandate&&String(row.mandate).trim()===String(i.mandate??'').trim()||iban(row.iban)&&iban(row.iban)===iban(i.iban))||!debitCreatedDate(i)||debitCreatedDate(i)>row.date)))throw Error('Ein noch nicht per PDF bestätigter CSV-Auftrag benötigt passende Mandatsreferenz oder IBAN und einen Export vor dem Buchungstag.');
 const total=selected.reduce((sum,i)=>sum+i.amountCents,0),principal=kind==='return'?principalCents:row.amountCents;
 if(!Number.isInteger(principal)||principal<=0||total!==principal||kind==='return'&&Math.abs(row.amountCents)<principal)throw Error('Auftragssumme und Bank- beziehungsweise Ursprungsbetrag stimmen nicht überein.');
 if(selected.some(i=>i.bankOrder?.date&&i.bankOrder.date>row.date))throw Error('Der Bankumsatz liegt vor dem bestätigten Einzugstermin.');
 return{row:{...row,originalCents:kind==='return'?principal:0},ids:ids.slice(),kind,totalCents:total,refs:selected.filter(i=>i.virtual).map(i=>({id:i.id,runId:i.runId,memberId:i.memberId}))};
}
export function validateDebitAnnuals(plan,items,members,byYear){
 for(const action of plan)for(const id of action.ids){const item=items.find(i=>i.id===id),member=members.find(m=>m.id===item.memberId);if(!member)throw Error('Ein ausgewähltes Mitglied fehlt.');for(const a of item.allocations){const c=contributionFor(member,a.year,byYear[a.year]??[]);if(action.kind==='return'?c.paidCents<a.amountCents:!(item.status==='scheduled'?c.status==='scheduled':['open','pending','returned','review'].includes(c.status))||c.dueCents-c.paidCents!==a.amountCents)throw Error('Der Zahlungsstand '+a.year+' von '+item.name+' wurde seit der Bankbestätigung beziehungsweise dem CSV-Export geändert. Bitte prüfen; es wurde nichts zusätzlich gutgeschrieben.');}}
}
export function planDebitPaymentBatch(selections,items,settlements=[]){
 if(!selections.length)throw Error('Bitte mindestens eine Zahlung für die Sammelzuordnung auswählen.');
 const rows=new Set(),orders=new Set(),annuals=new Set(),plan=[];
 for(const selection of selections){const {row,ids}=selection;if(row.amountCents<=0)throw Error('Rücklastschriften bitte einzeln zuordnen.');if(rows.has(row.id))throw Error('Ein Bankumsatz ist mehrfach ausgewählt.');rows.add(row.id);if(settlements.some(s=>s.id===row.id))throw Error('Ein ausgewählter Umsatz wurde bereits ganz oder teilweise abgeglichen. Bitte den gespeicherten Abgleich prüfen.');
  const action=debitSettlementSelection(row,ids,items);for(const id of ids){if(orders.has(id))throw Error('Derselbe Lastschriftauftrag ist mehreren ausgewählten Bankumsätzen zugeordnet. Bitte die Auswahl korrigieren.');orders.add(id);const item=items.find(i=>i.id===id);for(const a of item.allocations){const key=item.memberId+'|'+a.year;if(annuals.has(key))throw Error('Derselbe Mitgliedsbeitrag ist über mehrere Exportaufträge ausgewählt. Bitte mögliche doppelte Einzüge prüfen.');annuals.add(key);}}plan.push(action);
 }return plan.sort((a,b)=>a.row.date.localeCompare(b.row.date)||(a.row.line??0)-(b.row.line??0));
}
