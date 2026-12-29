import {readBankCSV,suggestBankColumns,bankRows,bankDate} from './contributions.js';

export const BANK_OPERATION_KINDS=Object.freeze(['bankImport','bankClassify','bankExisting','bankPending','bankSettle','bankTransfer','bankUnassign','bankDiscard']);
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
const accountKey=value=>String(value??'').replace(/\s/g,'').toUpperCase();
const number=v=>Number.isSafeInteger(v)&&v!==0;
export function bankMovement(t){
 if(t.voided||t.flow==='pending')return 0;
 if(t.kind==='reversal')return t.effect.bank;
 if(t.kind==='transfer')return(t.target==='bank'?t.amount:0)-(t.source==='bank'?t.amount:0);
 if(t.kind==='settlement')return t.account==='bank'?-t.net:0;
 return t.flow==='direct'&&t.account==='bank'?(t.kind==='income'?1:-1)*t.amount*(t.bookSign??1):0;
}
export function unmatchedBankEntries(state){return state.transactions.filter(t=>!t.voided&&!t.bankRowId&&bankMovement(t)!==0);}
export function bankCandidates(state,row){
 return unmatchedBankEntries(state).filter(t=>Math.sign(bankMovement(t))===Math.sign(row.amountCents)).map(t=>({entry:t,exact:bankMovement(t)===row.amountCents,sameDate:(t.paymentDate||t.date)===row.date})).sort((a,b)=>Number(b.exact)-Number(a.exact)||Number(b.sameDate)-Number(a.sameDate)||b.entry.id-a.entry.id);
}
export function bankCategorySuggestion(row){
 const words=(row.bookingText+' '+row.purpose).toLocaleLowerCase('de-DE');
 if(row.amountCents<0&&/rueck|rück|return/i.test(row.bookingText))return null;
 if(row.amountCents<0&&/entgelt|gebühr|gebuehr/.test(words))return{kind:'expense',category:'Gebühren',text:row.bookingText||'Bankgebühren'};
 if(row.amountCents>0&&/mitglieds?beitra|mitglieds?beiträ|mitgliedschafts?beitra|mitgliedschafts?beiträ/.test(words))return{kind:'income',category:'Mitgliedsbeiträge',text:row.name?'Mitgliedsbeitrag · '+row.name:'Mitgliedsbeiträge'};
 return null;
}
/** Exact review of a simple suggestion. A newly matching manual entry must be reconciled first. */
export function bankSuggestionSnapshot(state,payload){
 if(!payload||Object.keys(payload).some(k=>!['rowId','parts'].includes(k))||!Array.isArray(payload.parts)||payload.parts.length!==1)return null;
 const row=state.bankRows?.find(r=>r.id===payload.rowId&&!r.voided&&!r.allocation);if(!row)return null;
 const suggestion=bankCategorySuggestion(row);if(!suggestion||bankCandidates(state,row).some(c=>c.exact))return null;
 const part=payload.parts[0];if(!part||Object.keys(part).some(k=>!['type','amount','category','text','files'].includes(k))||part.files&&(!Array.isArray(part.files)||part.files.length))return null;
 const expected={type:suggestion.kind,amount:Math.abs(row.amountCents),category:suggestion.category,text:suggestion.text.slice(0,120)};
 if(Object.keys(expected).some(k=>part[k]!==expected[k]))return null;
 return JSON.stringify({row:serialBankRow(row),part:expected});
}
export function bankDefaultParts(row){
 if(row.amountCents<0&&/rueck|rück|return/i.test(row.bookingText)&&row.originalCents>0&&row.originalCents<=Math.abs(row.amountCents))return[
  {type:'incomeRefund',category:'Mitgliedsbeiträge',amount:row.originalCents,text:'Rücklastschrift · '+row.name},
  ...(row.originalCents<Math.abs(row.amountCents)?[{type:'expense',category:'Gebühren',amount:Math.abs(row.amountCents)-row.originalCents,text:'Rücklastschriftgebühr · '+row.name}]:[])
 ];
 const suggestion=bankCategorySuggestion(row);
 return[{type:row.amountCents>0?'income':'expense',amount:Math.abs(row.amountCents),category:suggestion?.category||(row.amountCents>0?'Sonstige Einnahmen':'Sonstige Ausgaben'),text:(suggestion?.text||row.name||row.bookingText||'Bankumsatz').slice(0,120)}];
}
export async function parseBookkeepingBank(bytes,sourceName='Kontoauszug.csv'){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>10*1024*1024)throw Error('Bitte eine CSV-Datei mit höchstens 10 MiB auswählen.');
 let source;try{source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{source=new TextDecoder('windows-1252').decode(bytes);}
 const csv=readBankCSV(source),headers=csv.rows[csv.header],mapping=suggestBankColumns(headers);
 const ownIndex=headers.findIndex(x=>/^auftragskonto$|^auftraggeber.?iban$|^account.?iban$/i.test(x.trim())),valueIndex=headers.findIndex(x=>/^valutadatum$|^wertstellung$|^value.?date$/i.test(x.trim()));
 if(ownIndex<0)throw Error('Die CSV benötigt die Spalte Auftragskonto. Bitte den Sparkassen-Umsatzexport CSV-CAMT verwenden.');
 const parsed=await bankRows(csv.rows,csv.header,mapping),errors=parsed.filter(r=>r.error),valid=parsed.filter(r=>!r.error),counts=new Map(),occurrences=new Map();
 for(const r of valid)counts.set(r.id,(counts.get(r.id)||0)+1);
 const accounts=new Set(valid.map(r=>accountKey(csv.rows[r.line-1]?.[ownIndex])));
 if(accounts.size!==1||!accounts.values().next().value)throw Error('Bitte genau ein Auftragskonto pro Import verwenden.');
 if(valid.length>20000)throw Error('Bitte den Auszug auf höchstens 20.000 Umsätze begrenzen.');
 const rows=valid.map(r=>{const occurrence=(occurrences.get(r.id)||0)+1;occurrences.set(r.id,occurrence);return{id:'bank-'+r.id+'-'+occurrence,sourceId:r.id,occurrence,date:r.date,valueDate:valueIndex<0?r.date:bankDate(csv.rows[r.line-1]?.[valueIndex])||r.date,amountCents:r.amountCents,name:r.name,iban:r.iban,purpose:r.purpose,reference:r.reference,bookingText:r.bookingText,mandate:r.mandate,originalCents:r.originalCents,duplicateCount:counts.get(r.id),line:r.line};});
 const dates=rows.map(r=>r.date).sort();
 return{sourceName:String(sourceName).slice(0,240),fileHash:await digest(bytes),ownAccount:accounts.values().next().value,from:dates[0]||'',to:dates.at(-1)||'',rows,errors};
}
export const serialBankRow=r=>Object.fromEntries(['id','sourceId','occurrence','date','valueDate','amountCents','name','iban','purpose','reference','bookingText','mandate','originalCents'].map(k=>[k,r[k]]));

export function applyBankOperation(s,op,h){
 const {date,ident,text,exact,cents,numberId,cleanEntry,openPersonal,personalSums,addCents,balances}=h,p=op.payload;
 s.bankRows??=[];s.bankImports??=[];s.bankMode??=false;
 const rowFor=id=>{ident(id);const r=s.bankRows.find(x=>x.id===id&&!x.voided);if(!r)throw Error('Bankumsatz fehlt oder wurde als Fehlimport zurückgenommen.');return r;};
 const unassigned=id=>{const r=rowFor(id);if(r.allocation)throw Error('Der Bankumsatz wurde bereits zugeordnet.');return r;};
 const signed=part=>['income','expenseRefund'].includes(part.type)?part.amount:-part.amount;
 const fresh=(r,kind,category,description,amount,files=[])=>cleanEntry({id:s.nextId,date:r.date,paymentDate:r.date,kind,amount,flow:'direct',account:'bank',category,text:description,receipt:'B-'+String(s.nextId).padStart(5,'0'),files},s);
 const assign=(r,mode,entries)=>{r.allocation={mode,entryIds:entries.map(t=>t.id),operationId:op.id};for(const t of entries)t.bankRowId=r.id;};
 if(op.kind==='bankImport'){
  exact(p,['sourceName','fileHash','ownAccount','from','to','rows','statementBalance']);
  const ownAccount=text(p.ownAccount,80),sourceName=text(p.sourceName,240),from=date(p.from),to=date(p.to);
  if(ownAccount!==accountKey(ownAccount)||s.bankMode&&s.bankAccount!==ownAccount)throw Error('Das Auftragskonto passt nicht zur bisherigen Bankbuchhaltung.');
  if(!/^[a-f0-9]{64}$/.test(p.fileHash)||from>to||!Array.isArray(p.rows)||!p.rows.length||p.rows.length>100)throw Error('Importangaben prüfen: maximal 100 Umsätze je Speicherschritt.');
  if(new Set(p.rows.map(r=>r.id)).size!==p.rows.length)throw Error('Doppelte Umsatzkennung im Import.');
  const imported=[];
  for(const raw of p.rows){
   exact(raw,['id','sourceId','occurrence','date','valueDate','amountCents','name','iban','purpose','reference','bookingText','mandate','originalCents']);
   const r={id:ident(raw.id),sourceId:text(raw.sourceId,64),occurrence:numberId(raw.occurrence),date:date(raw.date),valueDate:date(raw.valueDate),amountCents:cents(raw.amountCents,{negative:true}),name:text(raw.name,200,true),iban:text(raw.iban,80,true),purpose:text(raw.purpose,1000,true),reference:text(raw.reference,200,true),bookingText:text(raw.bookingText,200,true),mandate:text(raw.mandate,80,true),originalCents:cents(raw.originalCents,{zero:true})};
   if(!/^[a-f0-9]{64}$/.test(r.sourceId)||r.id!=='bank-'+r.sourceId+'-'+r.occurrence||r.date<s.settings.openingDate||r.date<from||r.date>to)throw Error('Umsatzkennung, Importzeitraum oder Eröffnungsstichtag prüfen.');
   const old=s.bankRows.find(x=>x.id===r.id);
   if(old){if(JSON.stringify(serialBankRow(old))!==JSON.stringify(serialBankRow(r)))throw Error('Ein bereits importierter Umsatz hat abweichende Daten.');if(!old.voided)continue;Object.assign(old,r,{voided:false,importId:op.id});delete old.discardReason;}
   else s.bankRows.push({...r,importId:op.id});
   imported.push(r.id);
  }
  if(!imported.length)throw Error('Alle ausgewählten Umsätze sind bereits importiert.');
  if(s.bankRows.length>20000)throw Error('Die Bankbuchhaltung benötigt eine Archivierung.');
  s.bankMode=true;s.bankAccount=ownAccount;
  if(p.statementBalance!=null&&cents(p.statementBalance,{zero:true,negative:true})!==balances(s).bank)throw Error('Der angegebene Kontostand stimmt nicht mit Anfangsbestand und importierten Umsätzen überein.');
  s.bankImports.push({id:op.id,sourceName,fileHash:p.fileHash,ownAccount,from,to,rowIds:imported,statementBalance:p.statementBalance??null});
 }
 else if(op.kind==='bankClassify'){
  exact(p,['rowId','parts']);const r=unassigned(p.rowId);
  if(!Array.isArray(p.parts)||!p.parts.length||p.parts.length>20)throw Error('Eine bis zwanzig Aufteilungen angeben.');
  let total=0;const created=[];
  for(const part of p.parts){exact(part,['type','amount','category','text','files']);if(!['income','expense','incomeRefund','expenseRefund'].includes(part.type))throw Error('Buchungsart prüfen.');cents(part.amount);total=addCents(total,signed(part));const t=fresh(r,['income','incomeRefund'].includes(part.type)?'income':'expense',part.category,part.text,part.amount,part.files||[]);if(t.files.some(f=>s.transactions.some(x=>!x.voided&&!x.reversedBy&&(x.files||[]).some(a=>a.id===f.id))))throw Error('Ein Beleg ist bereits einem anderen Vorgang zugeordnet.');if(part.type.endsWith('Refund'))t.bookSign=-1;t.bankGenerated=true;t.bankPartType=part.type;s.transactions.push(t);s.nextId++;created.push(t);}
  if(total!==r.amountCents)throw Error('Die Aufteilung muss centgenau dem Bankbetrag entsprechen.');assign(r,'classify',created);
 }
 else if(op.kind==='bankExisting'){
  exact(p,['rowId','entryIds']);const r=unassigned(p.rowId);
  if(!Array.isArray(p.entryIds)||!p.entryIds.length||p.entryIds.length>200||new Set(p.entryIds).size!==p.entryIds.length)throw Error('Vorhandene Bankvorgänge auswählen.');
  const entries=p.entryIds.map(id=>s.transactions.find(t=>t.id===numberId(id)&&!t.voided&&!t.bankRowId));
  if(entries.some(t=>!t||!number(bankMovement(t))))throw Error('Ein Vorgang ist nicht mehr frei oder gehört nicht zum Bankkonto.');
  if(entries.reduce((sum,t)=>addCents(sum,bankMovement(t)),0)!==r.amountCents)throw Error('Die ausgewählten Vorgänge entsprechen nicht dem Bankbetrag.');assign(r,'existing',entries);
 }
 else if(op.kind==='bankPending'){
  exact(p,['rowId','entryId','allocationNote']);const r=unassigned(p.rowId),index=s.transactions.findIndex(t=>t.id===numberId(p.entryId)&&!t.voided&&t.flow==='pending');
  if(index<0)throw Error('Die Vormerkung ist nicht mehr offen.');const old=s.transactions[index],amount=(old.kind==='income'?1:-1)*old.amount;
  if(amount!==r.amountCents)throw Error('Die Vormerkung entspricht nicht dem Bankbetrag.');
  const{textHistory,...stored}=old;const t=cleanEntry({...stored,flow:'direct',account:'bank',personId:undefined,intendedPersonId:undefined,paymentDate:r.date,allocationNote:text(p.allocationNote||old.allocationNote||'',500,true)},s);if(textHistory)t.textHistory=structuredClone(textHistory);s.transactions[index]=t;assign(r,'pending',[t]);r.allocation.previousEntry=old;
 }
 else if(op.kind==='bankSettle'){
  exact(p,['rowId','personId','entryIds']);const r=unassigned(p.rowId),personId=ident(p.personId);
  if(!s.persons.some(x=>x.id===personId&&x.active!==false)||!Array.isArray(p.entryIds)||!p.entryIds.length||p.entryIds.length>200||new Set(p.entryIds).size!==p.entryIds.length)throw Error('Abrechnungsauswahl prüfen.');
  const entries=p.entryIds.map(id=>openPersonal(s,personId).find(t=>t.id===numberId(id)));
  if(entries.some(t=>!t))throw Error('Ein persönlicher Vorgang wurde bereits abgerechnet.');
  const sums=personalSums(entries);if(-sums.net!==r.amountCents)throw Error('Der Nettoausgleich muss centgenau der Banküberweisung entsprechen.');
  if(entries.some(t=>(t.paymentDate||t.date)>r.date))throw Error('Eine Auslage liegt nach der Überweisung. Bitte Auswahl und Daten prüfen.');
  const id=s.nextId++,t={id,date:r.date,paymentDate:r.date,kind:'settlement',flow:'settlement',personId,net:sums.net,amount:Math.abs(sums.net),account:'bank',entryIds:[...p.entryIds],category:'Persönlicher Ausgleich',text:'Ausgleich mit '+s.persons.find(x=>x.id===personId).name,receipt:'A-'+String(id).padStart(5,'0'),files:[],bankGenerated:true};
  for(const entry of entries)entry.settlementId=id;s.transactions.push(t);assign(r,'settle',[t]);
 }
 else if(op.kind==='bankTransfer'){
  exact(p,['rowId','text']);const r=unassigned(p.rowId),source=r.amountCents<0?'bank':'cash',target=source==='bank'?'cash':'bank';
  const t=cleanEntry({id:s.nextId,date:r.date,kind:'transfer',amount:Math.abs(r.amountCents),text:text(p.text,120),flow:'transfer',source,target,receipt:'B-'+String(s.nextId).padStart(5,'0'),files:[]},s);t.bankGenerated=true;s.transactions.push(t);s.nextId++;assign(r,'transfer',[t]);
 }
 else if(op.kind==='bankUnassign'){
  exact(p,['rowId','reason']);const r=rowFor(p.rowId),reason=text(p.reason,500),allocation=r.allocation;
  if(!allocation)throw Error('Der Umsatz hat keine Zuordnung.');
  const entries=allocation.entryIds.map(id=>s.transactions.find(t=>t.id===id));
  if(entries.some(t=>!t||t.reversedBy||t.settlementId))throw Error('Zuerst nachfolgende Abrechnungen oder Korrekturen prüfen.');
  if(allocation.mode==='pending'){const index=s.transactions.findIndex(t=>t.id===entries[0].id);s.transactions[index]={...allocation.previousEntry,...(entries[0].textHistory?{text:entries[0].text,textHistory:structuredClone(entries[0].textHistory)}:{})};}
  else for(const t of entries){delete t.bankRowId;if(t.bankGenerated){t.voided=true;if(t.kind==='settlement')for(const entry of s.transactions)if(entry.settlementId===t.id)delete entry.settlementId;}}
  r.previousAllocations??=[];r.previousAllocations.push({mode:allocation.mode,entryIds:allocation.entryIds,reason,operationId:op.id});delete r.allocation;
 }
 else if(op.kind==='bankDiscard'){
  exact(p,['importId','reason']);ident(p.importId);const reason=text(p.reason,500),batch=s.bankImports.find(x=>x.id===p.importId);
  if(!batch||batch.discarded)throw Error('Import ist nicht mehr aktiv.');const rows=s.bankRows.filter(r=>r.importId===p.importId&&!r.voided);
  if(!rows.length||rows.some(r=>r.allocation))throw Error('Bitte zuerst die Zuordnungen dieses Imports zurücknehmen.');
  for(const r of rows){r.voided=true;r.discardReason=reason;}batch.discarded=true;batch.discardReason=reason;s.bankMode=s.bankRows.some(r=>!r.voided);
 }
 else throw Error('Unbekannter Bankvorgang.');
}
