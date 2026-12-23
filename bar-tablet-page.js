import {firebaseConfig,useEmulators,appCheckSiteKey} from './config.js';
import {consumeBarHandover,openBarTablet} from './bar-tablet.js';
import {createEventOperationsUI} from './event-operations-ui.js';
import {createDemoEventOperations} from './event-operations-demo.js';
import {bindDesignSwitch} from './themes.js';
import {escapeHTML as e} from './ui.js';
bindDesignSwitch();
const $=s=>document.querySelector(s),localDemo=firebaseConfig.apiKey==='HIER_EINTRAGEN'||firebaseConfig.projectId==='DEIN-PROJEKT',handover=consumeBarHandover(sessionStorage);
let control=null,operations=null,active=false,toastTimer;
function toast(text){clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,6000);}
function lock(message){try{sessionStorage.setItem('beerpong-tablet-force-logout','1');}catch{}active=false;operations?.clear();$('#tablet-content').replaceChildren();$('#tablet-guest').removeAttribute('src');$('#tablet-guest').hidden=true;$('#tablet-controls').hidden=true;$('#tablet-status').textContent='Nicht angemeldet';$('#tablet-gate').hidden=false;$('#tablet-gate').innerHTML=`<h2>Tresenmodus beendet.</h2><p>${e(message)}</p><a class="button" href="./">Zur Vereinsseite · Leitung anmelden</a>`;}
async function exit(){if(!active)return;const end=control?.close('Tresenmodus beendet. Zum erneuten Start muss sich ein Leitungskonto anmelden.');await Promise.race([end,new Promise(r=>setTimeout(r,3000))]);location.replace('./');}
async function boot(){
 try{
  if(localDemo){if(!handover?.demo)throw Error('Bitte die lokale Demo öffnen und unter Vorstand oder Spielleitung „Tresen-Tablet starten“ wählen.');control={session:{tournamentId:handover.tournamentId,expiresAt:Date.now()+12*3600000},backend:createDemoEventOperations({isBoard:()=>false}),close:async message=>lock(message)};}
  else{const version='12.6.0',[apps,authApi,api]=await Promise.all([import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`),import(`https://www.gstatic.com/firebasejs/${version}/firebase-auth.js`),import(`https://www.gstatic.com/firebasejs/${version}/firebase-firestore.js`)]);control=await openBarTablet({sdk:{apps,authApi,api},config:firebaseConfig,appCheckSiteKey,handover:handover?.demo?null:handover,useEmulators,onEnded:lock,clearPrimaryLogin:async()=>{const app=apps.getApps().find(a=>a.name==='[DEFAULT]')??apps.initializeApp(firebaseConfig);await authApi.signOut(authApi.getAuth(app));}});}
  active=true;$('#tablet-gate').hidden=true;$('#tablet-controls').hidden=false;$('#tablet-status').textContent=(localDemo?'Lokale Demo · ':'')+'Tresen-Benutzer · bis '+new Date(control.session.expiresAt).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
  operations=createEventOperationsUI({backend:()=>control.backend,demo:()=>localDemo,board:()=>false,tournamentId:()=>control.session.tournamentId,tournamentTitle:()=>handover?.title??'Vereinsturnier',toast});
  $('#tablet-content').innerHTML='<div id="tablet-operation-root"></div>';await operations.mountBar($('#tablet-operation-root'));
 }catch(error){if(control)void control.close(error.message);lock(error.message??'Tresenfreigabe konnte nicht bestätigt werden.');}
}
$('#tablet-exit').addEventListener('click',()=>void exit());
$('#tablet-output').addEventListener('click',()=>{if(!active)return;$('#tablet-content').hidden=false;$('#tablet-guest').hidden=true;});
$('#tablet-public').addEventListener('click',()=>{if(!active)return;$('#tablet-content').hidden=true;$('#tablet-guest').hidden=false;if(!$('#tablet-guest').getAttribute('src')){const url=new URL('./',location.href);url.searchParams.set('gastansicht','1');url.searchParams.set('bereich','startseite');url.searchParams.set('turnier',control.session.tournamentId);$('#tablet-guest').src=url.href;}});
window.addEventListener('pagehide',()=>{if(active)void control?.close('Tresenmodus wurde verlassen. Bitte erneut durch die Leitung starten.');});
window.addEventListener('pageshow',ev=>{if(ev.persisted)location.reload();});
void boot();