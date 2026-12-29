export const CASH_OPERATION_KINDS=Object.freeze(['cashCount','cashCountClassify','cashCountVoid']);
export const CASH_UNITS=Object.freeze([
 {cents:1,label:'1 Cent',group:'Münzen'},{cents:2,label:'2 Cent',group:'Münzen'},
 {cents:5,label:'5 Cent',group:'Münzen'},{cents:10,label:'10 Cent',group:'Münzen'},
 {cents:20,label:'20 Cent',group:'Münzen'},{cents:50,label:'50 Cent',group:'Münzen'},
 {cents:100,label:'1 €',group:'Münzen'},{cents:200,label:'2 €',group:'Münzen'},
 {cents:500,label:'5 €',group:'Scheine'},{cents:1000,label:'10 €',group:'Scheine'},
 {cents:2000,label:'20 €',group:'Scheine'},{cents:5000,label:'50 €',group:'Scheine'},
 {cents:10000,label:'100 €',group:'Scheine'}
]);
export function cleanCashCounts(counts){
 if(!counts||typeof counts!=='object'||Array.isArray(counts)||Object.keys(counts).length!==CASH_UNITS.length||Object.keys(counts).some(k=>!CASH_UNITS.some(u=>String(u.cents)===k)))throw Error('Bitte die Stückzahlen aller 13 Geldeinheiten angeben.');
 const next={};for(const unit of CASH_UNITS){const n=counts[unit.cents];if(!Number.isSafeInteger(n)||n<0||n>100000)throw Error('Stückzahlen müssen ganze Zahlen von 0 bis 100.000 sein.');next[unit.cents]=n;}return next;
}
export function cashCountTotal(counts){const cleaned=cleanCashCounts(counts);return CASH_UNITS.reduce((sum,u)=>sum+u.cents*cleaned[u.cents],0);}
export function cashCountEffect(t){const e={bank:0,cash:t.cashDelta,income:0,expense:0};if(t.cashRecognition)e[t.cashRecognition.kind]=Math.abs(t.cashDelta);return e;}
export function applyCashOperation(s,op,h){
 const {date,text,ident,exact,cents,balances,CATEGORIES}=h,p=op.payload;s.cashCounts??=[];
 const latest=()=>s.cashCounts.filter(c=>!c.voided&&c.mode!=='protocol').sort((a,b)=>a.seq-b.seq).at(-1);
 const record=id=>{ident(id);const c=s.cashCounts.find(c=>c.id===id&&!c.voided);if(!c)throw Error('Zählprotokoll fehlt oder wurde zurückgenommen.');return c;};
 if(op.kind==='cashCount'){
  exact(p,['date','counts','mode','title','note','expectedCash']);
  const d=date(p.date),counts=cleanCashCounts(p.counts),total=cashCountTotal(counts),title=text(p.title,120),note=text(p.note||'',500,true),previousCash=balances(s,d).cash;
  if(d<s.settings.openingDate)throw Error('Die Zählung liegt vor dem Eröffnungsstichtag.');
  if(!['adopt','income','protocol'].includes(p.mode))throw Error('Art der Übernahme prüfen.');
  cents(p.expectedCash,{zero:true,negative:true});if(p.expectedCash!==previousCash)throw Error('Der rechnerische Kassenstand hat sich geändert. Bitte die Zählung erneut prüfen.');
  if(p.mode!=='protocol'&&latest()&&d<latest().date)throw Error('Eine ältere Zählung zunächst nur als Protokoll speichern oder die neueren Kassenabschlüsse zuerst zurücknehmen.');
  const delta=cents(total-previousCash,{zero:true,negative:true});if(p.mode==='income'&&delta<=0)throw Error('Als Turniereinnahme kann nur ein positiver Mehrbestand übernommen werden.');
  const count={id:op.id,seq:op.seq,date:d,title,note,counts,total,previousCash,delta,mode:p.mode,entryId:null,actor:op.actor,createdAt:op.createdAt??null};
  if(p.mode!=='protocol'){
   const id=s.nextId++,recognition=p.mode==='income'?{kind:'income',category:'Turnier'}:null;
   s.transactions.push({id,date:d,paymentDate:d,kind:'cashCount',flow:'direct',account:'cash',cashCountId:op.id,cashDelta:delta,cashRecognition:recognition,amount:Math.abs(delta),category:recognition?.category||'Kassenabgleich',text:title,receipt:'K-'+String(id).padStart(5,'0'),files:[]});count.entryId=id;
  }
  s.cashCounts.push(count);
 }
 else if(op.kind==='cashCountClassify'){
  exact(p,['countId','kind','category','note']);const c=record(p.countId),note=text(p.note,500),t=s.transactions.find(t=>t.id===c.entryId&&!t.voided);
  if(!t||!c.delta)throw Error('Nur eine übernommene, von null abweichende Kassendifferenz kann eingeordnet werden.');
  if(!['none','income','expense'].includes(p.kind)||p.kind==='income'&&c.delta<0||p.kind==='expense'&&c.delta>0)throw Error('Einnahme oder Ausgabe muss zum Vorzeichen der Kassendifferenz passen.');
  const explained=p.kind==='none'&&p.category==='Erklärte Bestandskorrektur';
  const recognition=p.kind==='none'?null:{kind:p.kind,category:text(p.category,80)};
  if(recognition&&!CATEGORIES[recognition.kind].includes(recognition.category))throw Error('Kategorie prüfen.');
  if(!recognition&&!explained&&p.category!=='')throw Error('Ohne Einordnung bitte keine Kategorie angeben.');
  const clarification=explained?{note,actor:op.actor,seq:op.seq}:null;
  c.classificationHistory??=[];c.classificationHistory.push({from:t.cashRecognition,to:recognition,fromClarification:t.cashClarification??null,toClarification:clarification,note,seq:op.seq,actor:op.actor});
  t.cashRecognition=recognition;t.cashClarification=clarification;t.category=recognition?.category||(explained?'Bestandskorrektur':'Kassenabgleich');
 }
 else if(op.kind==='cashCountVoid'){
  exact(p,['countId','reason']);const c=record(p.countId),reason=text(p.reason,500);
  if(c.mode!=='protocol'&&latest()?.id!==c.id)throw Error('Bitte zuerst die neueste übernommene Kassenzählung zurücknehmen.');
  c.voided=true;c.voidReason=reason;c.voidedBy=op.actor;
  if(c.entryId){const t=s.transactions.find(t=>t.id===c.entryId);t.voided=true;}
 }
 else throw Error('Unbekannter Kassenabgleich.');
}
export function validateCashCounts(previous,s,op,h){
 const {entryEffect,effectiveDate,addCents}=h,counts=(s.cashCounts||[]).filter(c=>!c.voided&&c.mode!=='protocol');
 const latest=counts.sort((a,b)=>a.seq-b.seq).at(-1);
 if(latest&&!CASH_OPERATION_KINDS.includes(op.kind)){
  if(previous.settings?.cash!==s.settings?.cash)throw Error('Vor einer Änderung des Kassen-Anfangsbestands zuerst die übernommenen Kassenzählungen zurücknehmen.');
  const before=new Map(previous.transactions.map(t=>[t.id,t]));
  for(const t of s.transactions){const old=before.get(t.id),a=old?entryEffect(old).cash:0,b=entryEffect(t).cash;
   if((a!==b||a!==0&&effectiveDate(old)!==effectiveDate(t))&&((a!==0&&effectiveDate(old)<=latest.date)||(b!==0&&effectiveDate(t)<=latest.date)))throw Error('Für diesen Tag besteht bereits ein Kassenabschluss. Bitte zuerst die betroffenen Kassenzählungen mit Begründung zurücknehmen, die Barbuchung nacherfassen und die Stückelung erneut übernehmen.');
  }
 }
 for(const c of counts){let actual=s.settings.cash;for(const t of s.transactions){const d=effectiveDate(t);if(d<c.date||d===c.date&&t.id<=c.entryId)actual=addCents(actual,entryEffect(t).cash);}if(actual!==c.total)throw Error('Der bestätigte Kassenabschluss würde rückwirkend verändert. Bitte zuerst die betroffene Kassenzählung zurücknehmen.');}
}
