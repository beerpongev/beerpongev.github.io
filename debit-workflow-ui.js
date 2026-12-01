import {escapeHTML as e} from './ui.js';
import {euro} from './registration.js';
import {readScheduledDebitPDF} from './scheduled-pdf.js';
import {scheduledDebitCandidates,debitSettlementSuggestions,debitSettlementItems,debitSettlementSelection,planDebitPaymentBatch,validateDebitAnnuals} from './debit-workflow.js';
/** Nur in der geöffneten Vorstandsverwaltung. Originaldateien bleiben im Browser. */
export function createDebitWorkflowUI(ctx){
 let root=null,bankTarget=null,generation=0,report=null,bankRows=[],runs=[],items=[],settlements=[],members=[],bankRevision=0,saving=false,loadSequence=0;
 const drafts=new Map();
 const alive=g=>g===generation&&root?.isConnected&&ctx.active(),api=()=>ctx.api();
 function clear(){generation++;bankRevision++;loadSequence++;saving=false;drafts.clear();root=null;bankTarget=null;report=null;bankRows=[];runs=[];items=[];settlements=[];members=[];}
 async function load(){const g=generation,seq=++loadSequence,values=await Promise.all([api().listDebitExports(),api().listDebitRunItems(),api().listDebitSettlements(),api().listMembers()]),merged=await debitSettlementItems(values[0],values[1],values[3]);if(!alive(g)||seq!==loadSequence)return false;[runs,,settlements,members]=values;items=merged;return true;}
 function mount(target,bankPreview){clear();root=target;bankTarget=bankPreview;
  target.insertAdjacentHTML('beforeend','<section class="bank-workflow-step"><h3>2. Terminierte Bankaufträge bestätigen</h3><p>Die Druckansicht der Sparkasse einlesen. Name, Betrag und Termin werden mit den gespeicherten CSV-Exporten abgeglichen. Das bestätigt noch keine Zahlung.</p><label>„Druckansicht terminierte Aufträge“ als PDF<input id="scheduled-pdf-file" type="file" accept=".pdf,application/pdf"></label><p id="scheduled-pdf-status" role="status"></p><div id="scheduled-pdf-preview"></div></section>');
  root.querySelector('#scheduled-pdf-file').onchange=event=>void ctx.work(async()=>{const g=generation,file=event.target.files[0];report=null;root.querySelector('#scheduled-pdf-preview').replaceChildren();if(!file)return;root.querySelector('#scheduled-pdf-status').textContent='PDF wird ausschließlich im Browser ausgelesen …';try{const result=await readScheduledDebitPDF(file);if(!alive(g))return;if(!await load())return;report=result;paintPDF();}catch(error){if(alive(g))root.querySelector('#scheduled-pdf-status').textContent='Nicht übernommen: '+error.message;throw error;}});
  target.insertAdjacentHTML('beforeend','<div id="unfinished-debit-settlements"></div>');
  void load().then(ok=>{if(ok)paintUnfinished();}).catch(error=>{if(root&&ctx.active())ctx.toast('Abgleichnachweise konnten nicht geladen werden: '+error.message);});
 }
 function paintPDF(){
  const target=root.querySelector('#scheduled-pdf-preview');root.querySelector('#scheduled-pdf-status').textContent=report.orders.length+' Bankaufträge · '+euro(report.totalCents)+' · '+report.pageCount+' Seiten. Bitte Zuordnungen prüfen.';
  target.innerHTML=report.orders.map((order,index)=>{const candidates=scheduledDebitCandidates(order,runs,members,items),exact=candidates.filter(c=>c.exact),selected=exact.length===1?candidates.indexOf(exact[0]):-1;return '<article class="bank-transaction" data-scheduled-order="'+index+'"><p><strong>'+e(order.name)+' · '+euro(order.amountCents)+'</strong><br>Termin: '+e(order.date)+'</p><label>Gespeicherter Exportauftrag<select data-scheduled-match="'+index+'"><option value="">Bitte zuordnen</option>'+candidates.map((c,i)=>'<option value="'+i+'" '+(i===selected?'selected':'')+'>'+e(c.name)+' · '+c.allocations.map(a=>e(a.year)).join('/')+' · '+euro(c.amountCents)+(c.existing?' · bereits bestätigt':c.exact?' · Namensvorschlag':' · abweichender Name')+'</option>').join('')+'</select></label><label class="checkbox-label"><input type="checkbox" data-scheduled-check="'+index+'">Name, Betrag, Termin und Beitragsjahre geprüft</label>'+(candidates.length?'':'<p class="notice">Kein passender Exportbetrag gefunden. Ohne Exportnachweis lassen sich die Beitragsjahre aus dieser PDF nicht sicher ermitteln. Bitte Mitglied und Exportnachweise prüfen.</p>')+'</article>';}).join('')+'<button type="button" class="button" id="scheduled-confirm">Geprüfte Bankaufträge übernehmen</button><p id="scheduled-confirm-status" role="status"></p>';
  target.querySelector('#scheduled-confirm').onclick=()=>void ctx.work(async()=>{
   const checked=[...target.querySelectorAll('[data-scheduled-check]:checked')].map(box=>{const index=+box.dataset.scheduledCheck,order=report.orders[index],candidates=scheduledDebitCandidates(order,runs,members,items),value=target.querySelector('[data-scheduled-match="'+index+'"]').value;return{index,order,candidate:value===''?null:candidates[+value]};});
   if(!checked.length||checked.some(r=>!r.candidate))throw Error('Bitte für jeden angehakten Auftrag einen Export auswählen.');
   const ids=checked.map(r=>r.candidate.runId+'|'+r.candidate.memberId);if(new Set(ids).size!==ids.length)throw Error('Ein Exportauftrag wurde mehrfach ausgewählt. Bitte mögliche doppelte Bankaufträge prüfen.');
   if(!confirm(checked.length+' terminierte Aufträge über '+euro(checked.reduce((n,r)=>n+r.order.amountCents,0))+' als „Auf Lastschrift wartend“ übernehmen? Noch kein Beitrag wird bezahlt gesetzt.'))return;
   const g=generation;let done=0,duplicates=0;
   for(const r of checked){if(!alive(g))return;const result=await api().confirmScheduledDebit({runId:r.candidate.runId,memberId:r.candidate.memberId,order:r.order,fileHash:report.fileHash,manual:!r.candidate.exact});result.already?duplicates++:done++;target.querySelector('[data-scheduled-check="'+r.index+'"]').checked=false;target.querySelector('#scheduled-confirm-status').textContent=done+' bestätigt · '+duplicates+' bereits vorhanden. Noch angehakte Aufträge sind noch nicht verarbeitet.';}
   await ctx.refresh();if(alive(g)){await load();ctx.toast(done+' Bankaufträge bestätigt · '+duplicates+' bereits vorhanden.');}
  });
 }
 async function setBankRows(rows){
  bankRevision++;saving=false;drafts.clear();bankRows=[...new Map(rows.filter(r=>!r.error&&r.amountCents).map(r=>[r.id,r])).values()];const g=generation,revision=bankRevision;
  if(!bankTarget||!alive(g))return;bankTarget.textContent=bankRows.length?'Lastschriftaufträge werden abgeglichen …':'';
  try{if(await load()&&revision===bankRevision){paintUnfinished();if(bankRows.length)paintBank();}}catch(error){if(alive(g)&&revision===bankRevision)bankTarget.textContent='Abgleich nicht geladen: '+error.message;}
 }
 function paintUnfinished(){
  const target=root?.querySelector('#unfinished-debit-settlements');if(!target)return;
  const rows=settlements.filter(s=>s.status==='processing');target.innerHTML=rows.length?'<h4>Unterbrochene Bankabgleiche</h4>'+rows.map(s=>'<article class="bank-transaction"><p>'+e(s.bank.date)+' · '+euro(s.totalCents)+' · '+s.completedItemIds.length+' von '+s.itemIds.length+' Aufträgen verarbeitet</p><button class="button light" type="button" data-resume-saved="'+e(s.id)+'">Abgleich fortsetzen</button></article>').join(''):'';
  target.onclick=event=>{const button=event.target.closest('[data-resume-saved]');if(button&&!saving)void ctx.work(()=>resume(button.dataset.resumeSaved));};
 }
 function draft(row){if(!drafts.has(row.id))drafts.set(row.id,{ids:debitSettlementSuggestions(row,items).selected.slice(),principalCents:row.originalCents||Math.abs(row.amountCents),chosen:false});return drafts.get(row.id);}
 function actionFor(row){const d=draft(row);return debitSettlementSelection(row,d.ids,items,d.principalCents);}
 function status(text){const box=bankTarget?.querySelector('#workflow-bank-status');if(box)box.textContent=text;}
 function lock(value){saving=value;bankTarget?.querySelectorAll('button,input').forEach(el=>el.disabled=value);root?.querySelectorAll('[data-resume-saved]').forEach(el=>el.disabled=value);}
 function paintSelection(){
  if(!bankTarget)return;const chosen=bankRows.filter(r=>drafts.get(r.id)?.chosen&&!settlements.some(s=>s.id===r.id));
  const summary=bankTarget.querySelector('[data-batch-summary]');if(summary)summary.textContent=chosen.length+(chosen.length===1?' Zahlung ausgewählt · ':' Zahlungen ausgewählt · ')+euro(chosen.reduce((n,r)=>n+r.amountCents,0));
  bankTarget.querySelectorAll('[data-assign-batch]').forEach(b=>b.disabled=saving||!chosen.length);
 }
 function paintBank(){
  if(!bankTarget||!ctx.active())return;
  bankTarget.innerHTML='<h4>Einzel- und Sammellastschriften abgleichen</h4><p>Zuordnen bestätigt deine Prüfung. Betrag und Beitragsjahre werden vor dem Speichern kontrolliert. Gebuchte Einzelzahlungen lassen sich auch mit einem gespeicherten CSV-Export abgleichen, wenn die PDF-Bestätigung fehlt.</p><div class="bank-batch-toolbar"><div class="admin-actions"><button type="button" class="button light" data-select-matching>Alle zuordenbaren Zahlungen auswählen</button><button type="button" class="text-button" data-clear-payments>Auswahl aufheben</button><button type="button" class="button" data-assign-batch>Ausgewählte Zahlungen zuordnen</button></div><p data-batch-summary aria-live="polite"></p><p id="workflow-bank-status" role="status" tabindex="-1"></p></div>'+bankRows.map((row,index)=>{
   const known=settlements.find(s=>s.id===row.id),proposal=debitSettlementSuggestions(row,items);
   if(known){if(drafts.has(row.id))drafts.get(row.id).chosen=false;return '<article class="bank-transaction"><strong>'+e(row.date)+' · '+euro(row.amountCents)+'</strong><p>'+e(row.name)+'</p>'+(known.status==='complete'?'<p class="contribution-tag contribution-paid">Bereits abgeglichen · keine erneute Buchung</p>':'<p class="notice">Dieser Abgleich ist noch nicht vollständig.</p><button type="button" class="button light" data-resume-settlement="'+e(known.id)+'">Abgleich fortsetzen</button>')+'</article>';}
   const d=draft(row),kind=proposal.kind,total=items.filter(i=>d.ids.includes(i.id)).reduce((n,i)=>n+i.amountCents,0),eligible=proposal.eligible.slice().sort((a,b)=>Number(d.ids.includes(b.id))-Number(d.ids.includes(a.id))||a.name.localeCompare(b.name,'de'));
   let issue='';try{actionFor(row);}catch(error){issue=error.message;}
   return '<article class="bank-transaction" data-workflow-bank="'+index+'">'+(kind==='payment'?'<label class="checkbox-label bank-payment-choice"><input type="checkbox" data-select-payment '+(d.chosen?'checked':'')+'>Für Sammelzuordnung auswählen</label>':'')+'<strong>'+e(row.date)+' · '+euro(row.amountCents)+'</strong><p>'+e(row.name)+'<br>'+e(row.purpose||row.bookingText)+'</p><p>'+e(proposal.reason)+'</p><details '+(!d.ids.length?'open':'')+'><summary>Aufträge auswählen / prüfen</summary>'+eligible.map(item=>'<label class="checkbox-label"><input type="checkbox" data-settlement-item="'+e(item.id)+'" '+(d.ids.includes(item.id)?'checked':'')+'><span>'+e(item.name)+' · '+euro(item.amountCents)+' · '+item.allocations.map(a=>e(a.year)).join('/')+' · '+(item.bankOrder?'Banktermin '+e(item.bankOrder.date):'CSV-Export · PDF-Bestätigung fehlt')+'</span></label>').join('')+(eligible.length?'':'<p>Keine passenden '+(kind==='return'?'bezahlten':'offenen gespeicherten')+' Aufträge. Andere Umsätze können unten manuell zugeordnet werden.</p>')+'</details><p data-selected-total>Ausgewählt: '+euro(total)+'</p>'+(kind==='return'?'<label>Ursprünglicher Einzug ohne Rücklastschriftgebühren (€)<input type="number" min="0.01" step="0.01" data-return-principal value="'+(d.principalCents/100)+'"></label><p class="legend">Gebühren bleiben getrennt vom Mitgliedsbeitrag. Rücklastschriften bitte einzeln zuordnen.</p>':'')+'<p class="legend" data-selection-issue>'+e(issue)+'</p><button type="button" class="button light" data-start-settlement="'+index+'">'+(kind==='return'?'Rücklastschrift zuordnen':'Zahlung zuordnen')+'</button></article>';
  }).join('');
  bankTarget.onchange=event=>{
   const card=event.target.closest('[data-workflow-bank]');if(!card||saving)return;const row=bankRows[+card.dataset.workflowBank],d=draft(row);
   d.ids=[...card.querySelectorAll('[data-settlement-item]:checked')].map(c=>c.dataset.settlementItem);d.chosen=!!card.querySelector('[data-select-payment]:checked');
   const principal=card.querySelector('[data-return-principal]');if(principal)d.principalCents=Math.round(Number(principal.value)*100);
   card.querySelector('[data-selected-total]').textContent='Ausgewählt: '+euro(items.filter(i=>d.ids.includes(i.id)).reduce((n,i)=>n+i.amountCents,0));
   let issue='';try{actionFor(row);}catch(error){issue=error.message;}card.querySelector('[data-selection-issue]').textContent=issue;paintSelection();
  };
  bankTarget.onclick=event=>{
   if(saving)return;
   if(event.target.closest('[data-select-matching]')){void ctx.work(selectMatching);return;}
   if(event.target.closest('[data-clear-payments]')){for(const d of drafts.values())d.chosen=false;paintBank();return;}
   const start=event.target.closest('[data-start-settlement]'),resumeButton=event.target.closest('[data-resume-settlement]'),batch=event.target.closest('[data-assign-batch]');
   if(resumeButton)void ctx.work(()=>resume(resumeButton.dataset.resumeSettlement));
   else if(start||batch)void ctx.work(()=>assign(start?bankRows[+start.dataset.startSettlement]:null));
  };paintSelection();if(saving)lock(true);
 }
 async function selectMatching(){
  const g=generation,revision=bankRevision,current=()=>alive(g)&&revision===bankRevision;lock(true);
  try{
   if(!await load()||!current())return;const candidates=[],uses=new Map();let skipped=0;
   for(const row of bankRows){if(row.amountCents<=0||settlements.some(s=>s.id===row.id))continue;try{candidates.push(actionFor(row));}catch{skipped++;}}
   const byYear=await freshAnnuals(candidates);if(!current())return;
   const valid=candidates.filter(a=>{try{validateDebitAnnuals([a],items,members,byYear);return true;}catch{skipped++;return false;}});
   for(const a of valid)for(const id of a.ids){const i=items.find(i=>i.id===id);for(const part of i.allocations){const key=i.memberId+'|'+part.year;uses.set(key,(uses.get(key)??0)+1);}}
   for(const d of drafts.values())d.chosen=false;
   for(const a of valid){const duplicate=a.ids.some(id=>{const i=items.find(i=>i.id===id);return i.allocations.some(p=>uses.get(i.memberId+'|'+p.year)>1);});if(duplicate)skipped++;else draft(a.row).chosen=true;}
   paintBank();status(skipped?(skipped===1?'1 Umsatz benötigt eine manuelle Prüfung und wurde nicht ausgewählt.':skipped+' Umsätze benötigen eine manuelle Prüfung und wurden nicht ausgewählt.'):'Alle zuordenbaren Zahlungen sind ausgewählt.');
  }catch(error){if(current()){status('Auswahl nicht aktualisiert: '+error.message);ctx.toast(error.message);}}
  finally{if(current()){lock(false);paintSelection();}}
 }
 async function freshAnnuals(plan){
  const years=[...new Set(plan.flatMap(a=>a.ids.flatMap(id=>items.find(i=>i.id===id).allocations.map(p=>p.year))))];
  return Object.fromEntries(await Promise.all(years.map(async y=>[y,await api().listContributions(y)])));
 }
 async function refreshAfter(g,revision,message){
  try{await ctx.refresh();if(alive(g)&&revision===bankRevision&&await load()){paintUnfinished();paintBank();status(message);}}
  catch(error){if(alive(g)&&revision===bankRevision)status(message+' Aktualisierung fehlgeschlagen: '+error.message+'. Bitte die Nachweise erneut laden.');}
 }
 async function assign(single){
  const g=generation,revision=bankRevision,current=()=>alive(g)&&revision===bankRevision;
  // Auswahl bleibt auch nach Teilfehlern erhalten. Vor dem ersten Schreibzugriff frisch prüfen.
  const selections=single?[{row:single,ids:draft(single).ids.slice()}]:bankRows.filter(r=>drafts.get(r.id)?.chosen).map(row=>({row,ids:draft(row).ids.slice()}));
  lock(true);let done=0,duplicates=0,message='',started=false,inFlight=null;
  try{
   if(!await load()||!current())return;
   const plan=single?[actionFor(single)]:planDebitPaymentBatch(selections,items,settlements);
   if(single&&settlements.some(s=>s.id===single.id))throw Error('Dieser Umsatz wurde inzwischen abgeglichen. Bitte den gespeicherten Nachweis prüfen.');
   const byYear=await freshAnnuals(plan);if(!current())return;validateDebitAnnuals(plan,items,members,byYear);
   const total=plan.reduce((n,a)=>n+a.totalCents,0);
   if(!confirm((single?(plan[0].kind==='return'?'Rücklastschrift':'Zahlung'):plan.length+' ausgewählte Zahlungen')+' über '+euro(total)+' zuordnen? Damit bestätigst du die Prüfung von Buchungen, Mitgliedern und Beitragsjahren.'))return;
   started=true;
   for(const action of plan){if(!current())break;inFlight=action.row;const result=await api().startDebitSettlement(action.row,action.ids,action.kind,action.refs);if(!current())return;result.already?duplicates++:done++;draft(action.row).chosen=false;message=done+' zugeordnet · '+duplicates+' bereits vorhanden.';status(message);inFlight=null;}
   if(current()){message=done+' zugeordnet · '+duplicates+' bereits vorhanden. Wiederholte Importe buchen nichts doppelt.';ctx.toast(message);}
  }catch(error){message=(started?done+' zugeordnet · '+duplicates+' bereits vorhanden. Weitere Zuordnungen wurden gestoppt. ':'Nichts zugeordnet. ')+(inFlight?'Buchung '+inFlight.date+' · '+inFlight.name+': ':'')+error.message;if(current()){status(message);ctx.toast(message);}}
  finally{if(current()){lock(false);await refreshAfter(g,revision,message);if(message)bankTarget?.querySelector('#workflow-bank-status')?.focus({preventScroll:true});}}
 }
 async function resume(id){
  if(!confirm('Den gespeicherten Bankabgleich fortsetzen? Bereits verarbeitete Jahresbeträge werden übersprungen.'))return;
  const g=generation,revision=bankRevision;lock(true);let message='';
  try{await api().resumeDebitSettlement(id);message='Bankabgleich vollständig.';if(alive(g))ctx.toast(message);}
  catch(error){message='Abgleich bleibt gespeichert und kann fortgesetzt werden. '+error.message;if(alive(g))ctx.toast(message);}
  finally{if(alive(g)&&revision===bankRevision){lock(false);await refreshAfter(g,revision,message);}}
 }
 return{mount,setBankRows,clear};
}
