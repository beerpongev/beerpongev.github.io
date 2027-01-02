import * as cloud from './firebase.js';
import * as E from './engine.js';
import {monitorSnapshot,monitorLayout,monitorGamesPage,MONITOR_STATUS} from './monitor-model.js';
import {validateBackup} from './data.js';
import {escapeHTML as e} from './ui.js';
import {currentDesign} from './themes.js';
import {installUpdates} from './updates.js';

const $=id=>document.getElementById(id),params=new URL(location.href).searchParams,id=params.get('turnier')||'main';
const demo=!cloud.configured||params.get('demo')==='1',onlineDemo=params.get('basis')==='online';
const base=onlineDemo?'beerpong-board-demo-'+cloud.liveCacheKey:'beerpong-demo-v2',demoKey=id==='main'?base:base+'-'+id;
let state=null,meta=null,connected=false,failed=false,hasSnapshot=false,receivedAt=0,page=0,gamesPage=0,groupsPage=0,detailMode='games',paused=false,layout=null,view=null,lastTableSignature='',lastDetailSignature='',lastRotation=Date.now(),idleTimer,wakeLock=null,closed=false;
// Nur eine lokale Anzeigepräferenz, unabhängig von Vereins- und Turnierdaten.
const displayKey='beerpong-monitor-layout-v1',insetKey='beerpong-monitor-inset-v1',validDisplay=value=>value==='720x576'?'720x576':'standard';
const validInset=value=>value!==null&&String(value).trim()!==''&&Number.isInteger(Number(value))&&Number(value)>=0&&Number(value)<=10?Number(value):5;
let displayMode='standard',displayInset=5;
try{displayMode=validDisplay(params.has('layout')?params.get('layout'):localStorage.getItem(displayKey));displayInset=validInset(params.has('rand')?params.get('rand'):localStorage.getItem(insetKey));}catch{displayMode=validDisplay(params.get('layout'));displayInset=validInset(params.get('rand'));}
function displayPreferences(persist=false){
 const html=document.documentElement,compact=displayMode==='720x576';html.dataset.monitorLayout=displayMode;html.style.setProperty('--monitor-inset-x',compact?displayInset+'vw':'0px');html.style.setProperty('--monitor-inset-y',compact?displayInset+'dvh':'0px');
 $('monitor-layout').value=displayMode;$('monitor-inset').value=String(displayInset);$('monitor-inset-value').value=displayInset+' %';$('monitor-edge-control').hidden=!compact;
 if(!persist)return;
 try{localStorage.setItem(displayKey,displayMode);localStorage.setItem(insetKey,String(displayInset));}catch{/* Die Auswahl bleibt für diesen Tab verfügbar. */}
 try{const url=new URL(location.href);if(compact){url.searchParams.set('layout',displayMode);url.searchParams.set('rand',String(displayInset));}else{url.searchParams.delete('layout');url.searchParams.delete('rand');}history.replaceState(null,'',url);}catch{/* Darstellung funktioniert auch ohne URL-Anpassung. */}
}
displayPreferences();
function closeOptions(returnFocus=false){const tools=$('monitor-menu').parentElement;tools.classList.remove('is-open');$('monitor-menu').setAttribute('aria-expanded','false');if(returnFocus&&getComputedStyle($('monitor-menu')).display!=='none')$('monitor-menu').focus();}
$('monitor-menu').onclick=()=>{const tools=$('monitor-menu').parentElement,open=tools.classList.toggle('is-open');$('monitor-menu').setAttribute('aria-expanded',String(open));if(open)$('monitor-layout').focus();};
$('monitor-layout').onchange=event=>{
 displayMode=validDisplay(event.target.value);displayPreferences(true);
 page=gamesPage=groupsPage=0;lastTableSignature='';lastDetailSignature='';lastRotation=Date.now();closeOptions(true);render();showControls();
};
$('monitor-inset').oninput=event=>{displayInset=validInset(event.target.value);displayPreferences(true);page=0;lastTableSignature='';lastDetailSignature='';lastRotation=Date.now();render();showControls();};
document.addEventListener('pointerdown',event=>{if(!$('monitor-menu').parentElement.contains(event.target))closeOptions();});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('monitor-menu').getAttribute('aria-expanded')==='true'){event.preventDefault();closeOptions(true);}});
const clock=new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit',second:'2-digit'});
function logo(){$('monitor-logo').src=currentDesign().logo;}
logo();window.addEventListener('beerpong-design-change',logo);
function accept(next){
 try{state=next?validateBackup({format:'beerpong-v2',state:next}):null;hasSnapshot=true;failed=false;if(connected||demo)receivedAt=Date.now();lastTableSignature='';lastDetailSignature='';render();}
 catch{failed=true;connected=false;render();}
}
function connection(){
 const live=!demo&&connected&&navigator.onLine&&!failed,ready=!!state;
 $('monitor-connection').textContent=demo?'DEMO · Beispieldaten':live?'Live verbunden':ready?'Verbindung unterbrochen':'Verbindung wird hergestellt';
 $('monitor-connection').dataset.status=live?'live':demo?'demo':'offline';
 const stale=!demo&&(!navigator.onLine||!connected||failed),warning=$('monitor-warning');
 let text='';
 if(stale&&ready)text='Verbindung unterbrochen · '+(receivedAt?'Letzter bestätigter Live-Empfang: '+clock.format(receivedAt)+'.':'Der angezeigte Stand ist derzeit nicht bestätigt.')+' Die angezeigten Spiele können sich inzwischen geändert haben.';
 else if(failed)text='Der Spielplan kann derzeit nicht geladen werden. Bitte Verbindung prüfen und den Monitor neu öffnen.';
 else if(state?.phase==='setup')text='Das Turnier wird vorbereitet. Die Spiele erscheinen nach dem Start der Gruppenphase.';
 else if(state?.phase==='complete')text='Das Turnier ist beendet. Vielen Dank fürs Mitspielen!';
 warning.hidden=!text;warning.textContent=text;warning.dataset.kind=stale||failed?'warning':'info';
}
function matchNames(game,kind='current'){
 return kind==='current'?'<div class="monitor-team">'+e(game.a)+'</div><span class="monitor-vs">gegen</span><div class="monitor-team">'+e(game.b)+'</div><small>'+e(game.label)+'</small>':e(game.a)+' <span class="monitor-vs">–</span> '+e(game.b);
}
function tableCard(table){
 const next=table.upcoming[0],number=table.current?.number;
 const body=table.current?'<div class="monitor-match">'+matchNames(table.current)+'</div>':'<div class="monitor-free">'+(table.status==='disabled'?'Für neue Spiele geschlossen':state.phase==='setup'?'Warten auf den Turnierstart':state.phase==='complete'?'Turnier beendet':'Bereit für das nächste Spiel')+'</div>';
 const preview=next?'<section class="monitor-table-next" data-next-game="'+e(next.id)+'" title="'+e(next.label+' · '+next.a+' gegen '+next.b)+'"><b>'+(table.current?'Danach':'Vorgemerkt')+(next.number?' · #'+String(next.number).padStart(2,'0'):'')+(table.upcoming.length>1?' · +'+(table.upcoming.length-1):'')+'</b><span class="monitor-next-pair">'+e(next.a)+' <span aria-label="gegen">–</span> '+e(next.b)+'</span></section>':'';
 return '<article class="monitor-card status-'+table.status+(next?' has-next':'')+'" data-table="'+table.number+'"><header><h2>Tisch '+table.number+(number?'<span class="monitor-game-number" aria-label="Spiel '+number+'" title="'+e(table.current.label)+'">#'+String(number).padStart(2,'0')+'</span>':'')+'</h2><span class="monitor-state">'+e(MONITOR_STATUS[table.status])+'</span></header>'+body+preview+'</article>';
}

function upcomingCard(game){
 const status=game.table?(game.status==='queued'?'Vorgemerkt':MONITOR_STATUS[game.status]??'Zugeordnet'):'Zuordnung folgt';
 return '<article class="monitor-upcoming '+(game.table?'assigned':'unassigned')+'" data-game="'+e(game.id)+'"><header><b>'+(game.table?'Tisch '+game.table:'Tisch noch offen')+' · '+e(status)+'</b><small>'+e(game.label)+'</small></header><strong>'+e(game.a)+'</strong><span class="monitor-vs">gegen</span><strong>'+e(game.b)+'</strong></article>';
}
function groupCard(group){
 return '<section class="monitor-group" data-group="'+group.name+'"><header><h2>Gruppe '+group.name+'</h2><span>'+group.finished+' / '+group.total+' Spiele'+(group.complete?group.tied?' · Entscheidung offen':' · Endstand':'')+'</span></header><table aria-label="Platzierungen Gruppe '+group.name+'"><colgroup><col class="place"><col><col class="stat"><col class="stat"><col class="stat"></colgroup><thead><tr><th>Pl.</th><th>Team</th><th title="Spiele">Sp.</th><th title="Punkte">Pkt.</th><th title="Becherdifferenz">Diff.</th></tr></thead><tbody>'+group.rows.map(row=>'<tr'+(row.qualified?' class="qualified"':'')+'><td>'+row.position+(row.tied?'*':'')+'</td><td title="'+e(row.name)+'"><span class="group-team">'+e(row.name)+'</span></td><td>'+row.played+'</td><td class="group-points">'+row.points+'</td><td>'+(row.diff>0?'+':'')+row.diff+'</td></tr>').join('')+'</tbody></table><p class="monitor-group-note">'+(group.tied?'* Gleichstand'+(group.complete?' · Spielleitung entscheidet':' · Zwischenstand'):group.complete?'Grün markiert: für das Achtelfinale qualifiziert':'Vorläufige Platzierungen')+'</p></section>';
}
function render(){
 if(closed)return;connection();view=monitorSnapshot(state);document.documentElement.dataset.ready='true';
 if(!view){$('monitor-tables').innerHTML='<div class="monitor-empty">'+(failed?'Spielplan derzeit nicht erreichbar.':hasSnapshot?'Für dieses Turnier ist noch kein Spielplan verfügbar.':'Der Spielplan wird geladen …')+'</div>';$('monitor-details').hidden=true;$('monitor-summary').textContent='';$('monitor-pages').textContent='';$('monitor-progress').textContent='';$('monitor-phase').textContent=hasSnapshot?'Noch kein Spielplan':'Verbindung wird hergestellt';$('monitor-pause').hidden=true;$('monitor-next').hidden=true;return;}
 $('monitor-details').hidden=false;
 const usableWidth=innerWidth*(displayMode==='720x576'?1-displayInset/50:1);layout=monitorLayout(view.tables.length,usableWidth,displayMode==='720x576'?$('monitor-tables').clientHeight:innerHeight-$('monitor-warning').offsetHeight,displayMode);page%=layout.pages;
 const hasGames=view.assigned.length+view.unassigned.length>0,hasGroups=view.groups.length>0;
 if(detailMode==='games'&&!hasGames&&hasGroups)detailMode='groups';else if(detailMode==='groups'&&!hasGroups)detailMode='games';
 $('monitor-show-games').setAttribute('aria-pressed',String(detailMode==='games'));$('monitor-show-groups').setAttribute('aria-pressed',String(detailMode==='groups'));$('monitor-show-groups').disabled=!hasGroups;
 const body=$('monitor-detail-content'),space=body.clientHeight;
 document.body.classList.toggle('detail-tight',space<240);document.body.classList.toggle('detail-short',space<142);document.body.classList.toggle('table-tight',displayMode==='720x576'&&$('monitor-tables').clientHeight/layout.rows<124);
 const compact=displayMode==='720x576',gameColumns=Math.max(1,Math.min(compact?2:4,Math.floor((usableWidth-44)/(compact?300:340)))),gameRows=compact?1:Math.max(1,Math.min(3,Math.floor(space/105))),gamePage=monitorGamesPage(view,gamesPage,gameColumns*gameRows);
 const groupColumns=compact?Math.max(1,Math.min(2,Math.floor((usableWidth-44)/280))):Math.max(1,Math.min(4,Math.floor((usableWidth-44)/360))),groupPages=Math.max(1,Math.ceil(view.groups.length/groupColumns)),groupFirst=groupsPage%groupPages*groupColumns,groups=view.groups.slice(groupFirst,groupFirst+groupColumns);
 const rotating=layout.pages>1||hasGames&&hasGroups||detailMode==='games'&&gamePage.pages>1||detailMode==='groups'&&groupPages>1;
 $('monitor-pause').hidden=!rotating;$('monitor-next').hidden=!rotating;$('monitor-pause').textContent=paused?'Anzeige fortsetzen':'Anzeige pausieren';$('monitor-pause').setAttribute('aria-pressed',String(paused));
 $('monitor-title').textContent=meta?.title||view.title||'Beerpong-Turnier';$('monitor-phase').textContent=view.phaseLabel;$('monitor-progress').textContent=view.total?view.finished+' / '+view.total+' Spiele beendet':'';
 const first=page*layout.capacity,tables=view.tables.slice(first,first+layout.capacity),tableSignature=JSON.stringify([tables,layout.columns,layout.rows]);
 if(tableSignature!==lastTableSignature){lastTableSignature=tableSignature;$('monitor-tables').style.setProperty('--columns',layout.columns);$('monitor-tables').style.setProperty('--rows',layout.rows);$('monitor-tables').innerHTML=tables.map(tableCard).join('');}
 const detailSignature=JSON.stringify([detailMode,detailMode==='groups'?groups:gamePage.games,detailMode==='groups'?groupColumns:gameColumns,gameRows]);
 if(detailSignature!==lastDetailSignature){lastDetailSignature=detailSignature;body.dataset.mode=detailMode;body.style.setProperty('--detail-columns',detailMode==='groups'?Math.max(1,Math.min(groupColumns,groups.length)):gameColumns);body.style.setProperty('--detail-rows',detailMode==='groups'?1:gameRows);body.innerHTML=detailMode==='groups'?groups.map(groupCard).join(''):gamePage.games.map(upcomingCard).join('')||'<div class="monitor-empty">'+(state.phase==='complete'?'Keine weiteren Spiele · Turnier beendet':state.phase==='setup'?'Paarungen entstehen beim Turnierstart':'Derzeit keine weiteren Spiele vorgemerkt')+'</div>';}
 const seconds=Math.max(1,12-Math.floor((Date.now()-lastRotation)/1000)),detailPage=detailMode==='groups'?'Gruppen '+groups.map(g=>g.name).join(' · ')+' · '+(groupsPage%groupPages+1)+' / '+groupPages:view.assigned.length+' zugeordnet · '+view.unassigned.length+' noch ohne Tisch';
 $('monitor-detail-caption').textContent=detailPage+(rotating?' · '+(paused?'Anzeige pausiert':'Wechsel in '+seconds+' s'):'');
 $('monitor-summary').textContent=view.tables.filter(t=>t.status==='playing'||t.status==='draining').length+' Spiele laufen · '+view.tables.filter(t=>['open','preparing'].includes(t.status)).length+' Tische erwarten die Teams'+(view.held?' · '+view.held+' Spiele zurückgestellt':'');
 $('monitor-pages').textContent=layout.pages>1?'Tische '+(first+1)+'–'+(first+tables.length)+' von '+view.tables.length+' · '+(page+1)+' / '+layout.pages:'Alle '+view.tables.length+' Tische';
}
function rotate(){
 page++;
 if(detailMode==='games'){gamesPage++;if(view?.groups.length)detailMode='groups';}
 else{groupsPage++;if(view?.assigned.length||view?.unassigned.length)detailMode='games';}
 lastRotation=Date.now();render();
}

function showControls(){clearTimeout(idleTimer);document.body.classList.remove('controls-idle');if(document.fullscreenElement)idleTimer=setTimeout(()=>{if(!document.querySelector('.monitor-controls').contains(document.activeElement)){closeOptions();document.body.classList.add('controls-idle');}},6000);}
async function keepAwake(){if(!document.fullscreenElement||document.visibilityState!=='visible'||!navigator.wakeLock)return;try{wakeLock=await navigator.wakeLock.request('screen');}catch{/* Bildschirmruhe hängt von Browser und Geräteeinstellung ab. */}}
$('monitor-fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else{$('monitor-fullscreen').textContent='Browser-Vollbild verwenden';}}catch{$('monitor-fullscreen').textContent='Vollbild erneut versuchen';}};
for(const mode of ['games','groups'])$('monitor-show-'+mode).onclick=()=>{detailMode=mode;lastRotation=Date.now();render();};
$('monitor-pause').onclick=()=>{paused=!paused;lastRotation=Date.now();render();};$('monitor-next').onclick=rotate;
document.addEventListener('fullscreenchange',()=>{$('monitor-fullscreen').textContent=document.fullscreenElement?'Vollbild beenden':'Vollbild';showControls();if(document.fullscreenElement)void keepAwake();else{void wakeLock?.release();wakeLock=null;}render();});
document.addEventListener('pointermove',showControls);document.addEventListener('keydown',showControls);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){lastRotation=Date.now();void keepAwake();render();}});
window.addEventListener('resize',()=>{lastTableSignature='';lastDetailSignature='';render();});window.addEventListener('offline',()=>{connected=false;render();});window.addEventListener('online',()=>render());
function loadDemo(){try{const saved=localStorage.getItem(demoKey);accept(saved?JSON.parse(saved):id==='main'?E.demoTournament():{...E.emptyTournament(),title:'Turnierdemo'});}catch{failed=true;render();}}
window.addEventListener('storage',event=>{if(demo&&(event.key===demoKey||event.key===null))loadDemo();});
const timer=setInterval(()=>{if(closed)return;$('monitor-clock').textContent=clock.format(Date.now());if(document.visibilityState==='visible'&&!paused&&Date.now()-lastRotation>=12000)rotate();else render();},1000);
window.addEventListener('pagehide',()=>{closed=true;clearInterval(timer);clearTimeout(idleTimer);void wakeLock?.release();if(!demo)try{cloud.selectTournament(null);}catch{/* Verbindung war noch nicht eingerichtet. */}});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
$('monitor-clock').textContent=clock.format(Date.now());
if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)){failed=true;render();}
else if(demo)loadDemo();
else void cloud.connect({publicOnly:true,initialTournamentId:id,onState:next=>accept(next),onConnection:value=>{connected=value;render();},onCatalog:rows=>{meta=rows.find(t=>t.id===id)??null;render();},onUser:()=>{},onRole:()=>{},onUsers:()=>{},onError:()=>{failed=true;connected=false;render();}}).catch(()=>{failed=true;connected=false;render();});
void installUpdates();
