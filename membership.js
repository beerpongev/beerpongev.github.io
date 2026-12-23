import { escapeHTML as e, localDate } from './ui.js';
import {annualFee} from './pricing.js';
import { documentPages,bindDocumentSearch } from './documents.js';
export const membershipRecipient='beerpongacademy@gmail.com';
import {configured, saveMembershipPDF} from './firebase.js';
import {currentDesign} from './themes.js';
import {membershipPrivacySections,createMembershipDeclarations,STORAGE_ACKNOWLEDGEMENT,WHATSAPP_INFORMATION,WHATSAPP_YES,WHATSAPP_NO} from './membership-notices.js';
const privacyInformation=settings=>membershipPrivacySections(settings).map(s=>'<section><h4>'+e(s.title)+'</h4><p>'+e(s.text).replace(/\n/g,'<br>')+'</p></section>').join('');

const field=(label,name,type='text',attrs='required')=>`<label>${label}<input name="${name}" type="${type}" ${attrs} maxlength="${type==='email'?254:120}"></label>`;
// Nur der erfolgreiche Abschluss bleibt für diese Seitensitzung im RAM, keine Antragsdaten.
let submittedInSession=false;
const successPanel=()=>`<section class="panel membership-panel membership-success" tabindex="-1"><p class="eyebrow">ERFOLGREICH ÜBERMITTELT</p><h3>Dein Mitgliedsantrag ist angekommen.</h3><p>Dein unterschriebener Antrag wurde geschützt gespeichert und liegt dem Vorstand zur Prüfung vor.</p><p><strong>Du musst den Antrag nicht erneut ausfüllen oder abschicken.</strong> Über deine Aufnahme entscheidet der Vorstand nach der Prüfung.</p><div class="admin-actions"><button class="button" data-view="home">Zur Startseite</button><button type="button" class="button light" id="membership-another-person">Antrag für eine weitere Person</button></div></section>`;
function showSuccessDialog(){
 const popup=document.createElement('dialog');popup.id='membership-success-dialog';popup.setAttribute('aria-labelledby','membership-success-title');popup.setAttribute('aria-describedby','membership-success-description');
 popup.innerHTML='<div class="dialog-head"><h2 id="membership-success-title">Antrag erfolgreich übermittelt</h2></div><p id="membership-success-description">Dein unterschriebener Mitgliedsantrag wurde geschützt gespeichert und liegt dem Vorstand zur Prüfung vor.</p><p><strong>Bitte nicht erneut ausfüllen oder absenden.</strong> Die Entscheidung über deine Aufnahme folgt nach der Prüfung durch den Vorstand.</p><div class="dialog-actions"><button type="button" class="button red-button" autofocus>Verstanden</button></div>';
 document.body.append(popup);popup.querySelector('button').onclick=()=>popup.close();popup.addEventListener('close',()=>{popup.remove();document.querySelector('.membership-success')?.focus({preventScroll:true});},{once:true});
 if(typeof popup.showModal==='function')popup.showModal();else{popup.remove();window.alert('Dein Mitgliedsantrag wurde erfolgreich übermittelt und liegt dem Vorstand zur Prüfung vor. Bitte nicht erneut ausfüllen oder absenden.');}
}
export function membershipView(settings={}) {
  if(submittedInSession)return '<div id="membership-root">'+successPanel()+'</div>';
  const returned=false; // Kein externer Versanddienst mehr.
  return `<div id="membership-root"><div class="section-head"><div><p class="eyebrow">MEHR ALS EIN TURNIER</p><h2>Mitgliedschaft.</h2><p>Teil der Beerpong Academy e. V. werden.</p></div></div>${returned?'<div class="notice" role="status">Du bist von der Versandseite zurückgekehrt. Maßgeblich ist deren Versandbestätigung. Die Aufnahme wird anschließend vom Vereinsvorstand geprüft.</div>':''}
  <details class="panel"><summary>Satzung vom 29.12.2017 lesen und durchsuchen</summary><label class="document-search-label">Satzung durchsuchen<input id="document-search" type="search" placeholder="Suchbegriff …" maxlength="100"></label><div id="document-pages">${documentPages('statutes')}</div></details>
  <section class="panel membership-panel"><h3>Dein Mitgliedsantrag</h3><p>Der Mitgliedsbeitrag beträgt <b id="membership-fee">${new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(annualFee(localDate().slice(0,4))/100)} pro Jahr</b>.</p>
  <form id="membership-form" class="form-stack" >
  <fieldset><legend>1. Persönliche Daten</legend><div class="form-columns">${field('Vorname','Vorname')}${field('Nachname','Nachname')}${field('Geburtsdatum (mindestens 16 Jahre)','Geburtsdatum','text','required id="membership-birth" placeholder="TT.MM.JJJJ" pattern="[0-9]{2}[.][0-9]{2}[.][0-9]{4}" inputmode="numeric" autocomplete="bday"')}${field('Beruf (optional)','Beruf','text','')}${field('Straße und Hausnummer','Straße und Hausnummer')}${field('Postleitzahl','Postleitzahl','text','required autocomplete="postal-code"')}${field('Wohnort','Wohnort')}${field('E-Mail','email','email','required autocomplete="email"')}${field('Telefon','Telefon','tel','required autocomplete="tel"')}</div></fieldset>
  <fieldset><legend>2. Antrag und Satzungsanerkennung</legend><div class="form-columns">${field('Gewünschtes Eintrittsdatum','Gewünschtes Eintrittsdatum','date',`required value="${localDate()}"`)}</div><p class="legend">Ein früheres Eintrittsdatum ist möglich, zum Beispiel der 31.12. des Vorjahres. Der Vorstand prüft und bestätigt den Eintritt. Für das bestätigte Eintrittsjahr fällt der volle Jahresbeitrag an. Antragsdatum und Unterschriften tragen das tatsächliche Datum.</p><p>Hiermit beantrage ich die Mitgliedschaft im Beerpongverein Beerpong Academy e.V.</p><p>Mit meiner Unterschrift erkenne ich die Satzung des Beerpong Academy e.V. in der aktuell gültigen Fassung an. Die Mitgliedschaft im Verein ist fortlaufend, ein Austritt kann nur zum Ende des Kalenderjahres unter Einhaltung einer Kündigungsfrist von 3 Monaten erfolgen.</p><p>Mit meiner Unterschrift bestätige ich zudem, die Satzung des Beerpong Academy e.V. in ihrer aktuell gültigen Fassung erhalten zu haben.</p><label class="checkbox-label"><input type="checkbox" name="Satzung anerkannt und erhalten" value="Ja" required>Ich habe die bereitgestellte Satzung gelesen und bestätige die vorstehenden Erklärungen.</label><div class="form-columns">${field('Ort','Antragsort')}${field('Datum','Antragsdatum','date',`required value="${localDate()}"`)}</div>${signature('application','Unterschrift zum Mitgliedsantrag')}</fieldset>
  <fieldset><legend>3. Einzugsermächtigung</legend><p>Hiermit ermächtige ich den Beerpong Academy e.V., den zu entrichtenden Mitgliedsbeitrag zu Lasten des unten angeführten Kontos bei Fälligkeit abzubuchen.</p><p>Für jedes Kalenderjahr ab dem bestätigten Eintrittsjahr fällt der volle, oben angegebene Jahresbeitrag an, unabhängig vom Tag des Eintritts. Der erste Beitrag wird zum Anfang des Monats nach Antragsstellung fällig. Danach werden die Beiträge am Anfang jedes Jahres fällig.</p><p>Die Einzugsermächtigung kann jederzeit schriftlich widerrufen werden. Bei fehlender Deckung des Kontos besteht seitens des kontoführenden Kreditinstituts keine Verpflichtung zur Einlösung. Entstehende Gebühren gehen zu meinen Lasten.</p><div class="form-columns">${field('Kontoinhaber (falls abweichend)','Abweichender Kontoinhaber','text','')}${field('Kreditinstitut','Kreditinstitut')}${field('IBAN','IBAN','text','required id="membership-iban" autocomplete="off" spellcheck="false" inputmode="text"')}</div><label class="checkbox-label"><input type="checkbox" name="Einzugsermächtigung bestätigt" value="Ja" required>Ich bestätige die Einzugsermächtigung und unterschreibe als Kontoinhaber.</label><div class="form-columns">${field('Ort','Ort der Einzugsermächtigung')}${field('Datum','Datum der Einzugsermächtigung','date',`required value="${localDate()}"`)}</div>${signature('debit','Unterschrift zur Einzugsermächtigung')}</fieldset>
  <fieldset class="membership-declarations"><legend>4. Datenschutz und Kommunikation</legend><p>Dein unterschriebener Antrag wird online beim Verein gespeichert. Bitte bestätige die Kenntnisnahme der Hinweise und entscheide ausdrücklich, ob du eine WhatsApp-Einladung möchtest.</p><details class="membership-information" id="membership-privacy-details"><summary>Wie werden meine Daten online gespeichert und verwendet?</summary><div id="membership-privacy-information">${privacyInformation(settings)}</div><p><button type="button" class="text-button" data-view="privacy">Allgemeine Datenschutzhinweise der Vereinsseite</button></p></details><label class="checkbox-label membership-ack"><input type="checkbox" name="Online-Speicherung zur Kenntnis genommen" value="Ja" required><span>${e(STORAGE_ACKNOWLEDGEMENT)} <b>(Pflichtfeld)</b></span></label><div class="membership-whatsapp"><h4>Einladung zur WhatsApp-Gruppe</h4><p>Bitte Ja oder Nein auswählen. Die Auswahl ist Pflicht; die Teilnahme an WhatsApp ist freiwillig.</p><details class="membership-information"><summary>Hinweise zu WhatsApp, Freiwilligkeit und Widerruf</summary><p>${e(WHATSAPP_INFORMATION)}</p><p><a href="https://www.whatsapp.com/legal/privacy-policy-eea" target="_blank" rel="noopener noreferrer">Datenschutzhinweise von WhatsApp öffnen ↗</a></p></details><div role="radiogroup" aria-label="WhatsApp-Einladung gewünscht?" aria-required="true"><label class="checkbox-label"><input type="radio" name="WhatsApp-Einladung" value="yes" required><span>${e(WHATSAPP_YES)}</span></label><label class="checkbox-label"><input type="radio" name="WhatsApp-Einladung" value="no" required><span>${e(WHATSAPP_NO)}</span></label></div></div></fieldset><div class="form-error" id="membership-error" role="alert" hidden></div><button class="button red-button" type="submit">Mitgliedsantrag geschützt abgeben</button><p id="membership-status" role="status"></p></form></section></div>`;
}
function signature(id,label) {return `<div class="signature-block"><label for="signature-${id}">${label} – mit Finger oder Maus zeichnen</label><canvas id="signature-${id}" width="700" height="210" aria-label="${label}" tabindex="0"></canvas><button type="button" class="text-button" data-signature-clear="${id}">Unterschrift löschen</button></div>`;}
export function validIBAN(raw) {
  const iban=raw.replace(/\s/g,'').toUpperCase();if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban))return false;
  if(iban.startsWith('DE')&&iban.length!==22)return false;
  const digits=(iban.slice(4)+iban.slice(0,4)).replace(/[A-Z]/g,c=>String(c.charCodeAt(0)-55));
  let remainder=0;for(const digit of digits)remainder=(remainder*10+Number(digit))%97;
  return remainder===1;
}
export function parseBirthDate(value){
  const parts=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());if(!parts)return null;
  const [,day,month,year]=parts,iso=`${year}-${month}-${day}`,date=new Date(iso+'T00:00:00Z');
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso?iso:null;
}
export function bindMembership({demo=false,settings=()=>({})}={}) {
  const another=document.querySelector('#membership-another-person');if(another)another.onclick=()=>{if(!confirm('Einen neuen Mitgliedsantrag für eine weitere Person beginnen? Dein bereits abgegebener Antrag bleibt gespeichert.'))return;submittedInSession=false;document.querySelector('#membership-root').outerHTML=membershipView(settings());bindMembership({demo,settings});bindDocumentSearch();};
  const form=document.querySelector('#membership-form');if(!form)return;
  let submitting=false,shownPrivacySettings=settings();
  const refreshPrivacy=()=>{if(!form.isConnected)return;shownPrivacySettings=settings();form.querySelector('#membership-privacy-information').innerHTML=privacyInformation(shownPrivacySettings);};refreshPrivacy();
  window.addEventListener('club-settings',refreshPrivacy,{once:true});
  const updateFee=()=>{const date=form.elements.namedItem('Gewünschtes Eintrittsdatum').value;const label=document.querySelector('#membership-fee');if(label)label.textContent=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(annualFee(date.slice(0,4)||localDate().slice(0,4))/100)+' pro Jahr';};
  form.elements.namedItem('Gewünschtes Eintrittsdatum').addEventListener('change',updateFee);window.addEventListener('club-settings',()=>{if(form.isConnected)updateFee();},{once:true});updateFee();
  const upper=form.elements.namedItem('Antragsort'),lower=form.elements.namedItem('Ort der Einzugsermächtigung');
  let manual=false;lower.addEventListener('input',()=>manual=!!lower.value&&lower.value!==upper.value);
  upper.addEventListener('input',()=>{if(!manual)lower.value=upper.value;});
  const signed={};
  for(const id of ['application','debit']){
    const canvas=document.querySelector(`#signature-${id}`),ctx=canvas.getContext('2d');let last=null,length=0;
    const clear=()=>{ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);signed[id]=false;length=0;};clear();
    const point=ev=>{const r=canvas.getBoundingClientRect();return{x:(ev.clientX-r.left)*canvas.width/r.width,y:(ev.clientY-r.top)*canvas.height/r.height};};
    canvas.addEventListener('pointerdown',ev=>{ev.preventDefault();canvas.setPointerCapture(ev.pointerId);last=point(ev);});
    canvas.addEventListener('pointermove',ev=>{if(!last)return;const p=point(ev);ctx.strokeStyle=currentDesign().inkHex;ctx.lineWidth=2.5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);ctx.stroke();length+=Math.hypot(p.x-last.x,p.y-last.y);signed[id]=length>25;last=p;});
    for(const event of ['pointerup','pointercancel'])canvas.addEventListener(event,()=>{last=null;});
    document.querySelector(`[data-signature-clear="${id}"]`).addEventListener('click',clear);
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(submitting||submittedInSession)return;const error=form.querySelector('#membership-error');error.hidden=true;
    const fail=message=>{error.textContent=message;error.hidden=false;error.scrollIntoView({block:'center'});};
    if(!navigator.onLine)return fail('Zum Absenden wird eine Internetverbindung benötigt.');
    if(!form.reportValidity())return;
    const birthISO=parseBirthDate(document.querySelector('#membership-birth').value);if(!birthISO)return fail('Bitte ein gültiges Geburtsdatum im Format TT.MM.JJJJ eingeben.');
    const birth=new Date(birthISO+'T00:00:00'),today=new Date();let age=today.getFullYear()-birth.getFullYear();if(today.getMonth()<birth.getMonth()||(today.getMonth()===birth.getMonth()&&today.getDate()<birth.getDate()))age--;
    if(!Number.isFinite(birth.getTime())||age<16||age>120)return fail('Gemäß der bereitgestellten Satzung ist eine Mitgliedschaft ab 16 Jahren vorgesehen. Bitte das Geburtsdatum prüfen.');
    const iban=document.querySelector('#membership-iban');if(!validIBAN(iban.value))return fail('Bitte eine gültige IBAN mit korrekter Prüfziffer eingeben.');iban.value=iban.value.replace(/\s/g,'').toUpperCase();
    if(!signed.application||!signed.debit)return fail('Bitte den Mitgliedsantrag und die Einzugsermächtigung jeweils im vorgesehenen Feld unterschreiben.');
    const button=form.querySelector('button[type=submit]');submitting=true;button.disabled=true;button.textContent='Antrag wird übermittelt …';form.setAttribute('aria-busy','true');
    try{
      if(demo||!configured)throw new Error('In der Demo werden keine Mitgliedsanträge gespeichert.');
      const f=new FormData(form),get=k=>String(f.get(k)??'').trim();
      const data={requestedJoined:get('Gewünschtes Eintrittsdatum'),firstName:get('Vorname'),lastName:get('Nachname'),birthDate:birthISO,occupation:get('Beruf'),street:get('Straße und Hausnummer'),postalCode:get('Postleitzahl'),city:get('Wohnort'),email:get('email'),phone:get('Telefon'),applicationPlace:get('Antragsort'),applicationDate:get('Antragsdatum'),accountHolder:get('Abweichender Kontoinhaber'),bank:get('Kreditinstitut'),iban:get('IBAN'),debitPlace:get('Ort der Einzugsermächtigung'),debitDate:get('Datum der Einzugsermächtigung'),declarations:createMembershipDeclarations({storageAcknowledged:get('Online-Speicherung zur Kenntnis genommen')==='Ja',whatsappChoice:get('WhatsApp-Einladung')},shownPrivacySettings)};
      const signatures=Object.fromEntries(['application','debit'].map(id=>[id,document.querySelector('#signature-'+id).toDataURL('image/png')]));
      const {createMembershipPDF,membershipFilename}=await import('./membership-pdf.js');
      const bytes=await createMembershipPDF(data,signatures);
      await saveMembershipPDF(bytes,membershipFilename(data),data);
      submittedInSession=true;
      if(form.isConnected){const panel=form.closest('.membership-panel');panel.outerHTML=successPanel();bindMembership({demo,settings});document.querySelector('.membership-success')?.scrollIntoView({block:'start',behavior:'instant'});}
      showSuccessDialog();
    }catch(error){fail(error.code==='auth/operation-not-allowed'?'Die anonyme Anmeldung muss in Firebase aktiviert werden. Bitte die Spielleitung informieren.':error.message||'Speichern fehlgeschlagen. Bitte erneut versuchen.');}
    finally{submitting=false;if(!submittedInSession){button.disabled=false;button.textContent='Mitgliedsantrag geschützt abgeben';form.removeAttribute('aria-busy');}}
  });
}
