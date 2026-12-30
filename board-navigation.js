import {currentDesign} from './themes.js';

// Die bestehende Berechtigungsprüfung bleibt in jeder Seite. Dieses Modul ordnet nur die Oberfläche.
export const BOARD_SECTIONS=Object.freeze([
 {key:'board',label:'Übersicht',group:'Verein',view:'board',href:'index.html?bereich=vorstand'},
 {key:'members',label:'Mitglieder',group:'Verein',view:'members',href:'index.html?bereich=mitglieder-verwalten'},
 {key:'applications',label:'Anträge & Änderungen',group:'Verein',view:'applications',href:'index.html?bereich=antraege'},
 {key:'accounts',label:'Benutzerkonten',group:'Verein',view:'accounts',href:'index.html?bereich=benutzerkonten'},
 {key:'planning',label:'Turnierplanung',group:'Veranstaltung',href:'vorstandsplanung.html'},
 {key:'registrations',label:'Turnieranmeldungen',group:'Veranstaltung',view:'registrations',href:'index.html?bereich=anmeldungen-verwalten'},
 {key:'admin',label:'Spielleitung',group:'Veranstaltung',view:'admin',href:'index.html?bereich=spielleitung'},
 {key:'jhv',label:'JHV-Anwesenheit',group:'Veranstaltung',view:'jhv',href:'index.html?bereich=jhv'},
 {key:'bar',label:'Tresen & Ausgabe',group:'Veranstaltung',view:'bar',href:'index.html?bereich=tresen'},
 {key:'bookkeeping',label:'Buchhaltung',group:'Finanzen & Material',href:'buchhaltung.html'},
 {key:'inventory',label:'Inventar',group:'Finanzen & Material',href:'vorstandsplanung.html?ansicht=inventar'}
]);
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function boardSectionURL(section,tournamentId=''){
 const href=section.href;
 return section.view&&tournamentId?href+'&turnier='+encodeURIComponent(tournamentId):href;
}
export function boardNavigation(active,tournamentId=''){
 return '<nav class="board-navigation" aria-label="Vorstandsbereiche">'+[...new Set(BOARD_SECTIONS.map(s=>s.group))].map((group,index)=>'<div class="board-nav-group" role="group" aria-labelledby="board-group-'+index+'"><h2 id="board-group-'+index+'">'+escape(group)+'</h2>'+BOARD_SECTIONS.filter(s=>s.group===group).map(s=>'<a data-board-section="'+s.key+'" '+(s.view?'data-board-view="'+s.view+'" ':'')+'href="'+escape(boardSectionURL(s,tournamentId))+'"'+(active===s.key?' aria-current="page"':'')+'>'+escape(s.label)+'</a>').join('')+'</div>').join('')+'</nav>';
}

const mounted=new WeakMap();
const menuIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
/** Mount once; realtime data updates must not reset focus or close an open menu. */
export function setBoardWorkspace(root,active,{enabled=true,onNavigate,tournamentId='',controls=[]}={}){
 if(!root)return;
 let state=mounted.get(root);
 if(!enabled){
  if(state){state.close(false);state.abort.abort();state.media.removeEventListener('change',state.resize);window.removeEventListener('beerpong-design-change',state.logo);for(const {node,marker}of state.moved){if(marker.parentNode)marker.replaceWith(node);}root.replaceChildren();mounted.delete(root);}
  root.hidden=true;document.body.classList.remove('board-area','board-menu-open');return;
 }
 if(!state){
  root.innerHTML='<a class="board-skip" href="#'+(document.querySelector('#finance-main')?'finance-content':document.querySelector('#planning-main')?'planning-title':'main')+'">Zum Inhalt</a><header class="board-header"><a class="board-brand" href="index.html" data-board-view="home" data-board-background aria-label="Zur Vereinsseite"><img data-board-logo alt="Beerpong Academy e.V."></a><span class="board-header-name">Vorstand</span><button type="button" class="board-menu-toggle" aria-controls="board-drawer" aria-expanded="false">'+menuIcon+'<span data-board-current>Übersicht</span><span class="board-menu-word">Menü</span></button><div class="board-header-actions" data-board-background><a class="board-site-link" href="index.html" data-board-view="home">Vereinsseite ↗</a><div data-board-controls></div></div></header><button type="button" class="board-backdrop" aria-label="Bereichsmenü schließen" hidden></button><aside id="board-drawer" class="board-drawer" aria-label="Vorstandsmenü"><div class="board-drawer-heading"><strong>Vorstand</strong><button type="button" class="board-menu-close" aria-label="Bereichsmenü schließen">×</button></div>'+boardNavigation(active,tournamentId)+'<a class="board-return" href="index.html" data-board-view="home">← Zur Vereinsseite</a></aside>';
  const abort=new AbortController(),signal=abort.signal,media=matchMedia('(max-width: 900px)');
  const drawer=root.querySelector('.board-drawer'),toggle=root.querySelector('.board-menu-toggle'),overlay=root.querySelector('.board-backdrop');
  state={abort,media,moved:[],active:null,open:false,inert:[],onNavigate};mounted.set(root,state);
  const restore=()=>{for(const [node,wasInert]of state.inert)node.inert=wasInert;state.inert=[];};
  const close=(returnFocus=true)=>{if(!state.open)return;state.open=false;restore();document.body.classList.remove('board-menu-open');toggle.setAttribute('aria-expanded','false');overlay.hidden=true;drawer.inert=media.matches;if(returnFocus&&toggle.isConnected)toggle.focus({preventScroll:true});};
  state.close=close;
  const open=()=>{
   if(!media.matches||state.open)return;
   // Everything outside the menu/header is unavailable to keyboard and assistive technology while open.
   const others=[];let branch=root;
   while(branch.parentElement&&branch!==document.body){for(const node of branch.parentElement.children)if(node!==branch)others.push(node);branch=branch.parentElement;}
   others.push(...root.querySelectorAll('[data-board-background]'));
   state.inert=others.map(node=>[node,node.inert]);for(const [node]of state.inert)node.inert=true;
   state.open=true;drawer.inert=false;overlay.hidden=false;toggle.setAttribute('aria-expanded','true');document.body.classList.add('board-menu-open');drawer.querySelector('.board-menu-close').focus({preventScroll:true});
  };
  state.resize=()=>{close(false);drawer.inert=media.matches;};media.addEventListener('change',state.resize);state.resize();
  state.logo=()=>{const design=currentDesign(),img=root.querySelector('[data-board-logo]');img.src=design.logo;img.dataset.design=design.id;};state.logo();window.addEventListener('beerpong-design-change',state.logo);
  root.addEventListener('click',event=>{
   if(event.target.closest('.board-menu-toggle')){state.open?close():open();return;}
   if(event.target.closest('.board-menu-close,.board-backdrop')){close();return;}
   const link=event.target.closest('a');if(!link||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   close(false);
   if(link.dataset.boardView&&state.onNavigate){event.preventDefault();state.onNavigate(link.dataset.boardView);requestAnimationFrame(()=>document.querySelector('#main')?.focus({preventScroll:true}));}
  },{signal});
  document.addEventListener('keydown',event=>{
   if(!state.open)return;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
   if(event.key==='Tab'){
    const items=[...drawer.querySelectorAll('a,button')].filter(n=>!n.hidden&&n.getClientRects().length),first=items[0],last=items.at(-1);
    if(event.shiftKey&&(!drawer.contains(document.activeElement)||document.activeElement===first)){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&(!drawer.contains(document.activeElement)||document.activeElement===last)){event.preventDefault();first.focus();}
   }
  },{signal,capture:true});
 }
 state.onNavigate=onNavigate;
 if(state.active!==active){state.close(false);state.active=active;root.querySelector('[data-board-current]').textContent=BOARD_SECTIONS.find(s=>s.key===active)?.label??'Übersicht';}
 for(const section of BOARD_SECTIONS){const link=root.querySelector('[data-board-section="'+section.key+'"]');link.href=boardSectionURL(section,tournamentId);if(section.key===active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');}
 // Move existing account/notification controls, retaining handlers and IDs; restore them on exit/sign-out.
 for(const selector of controls){const node=document.querySelector(selector);if(!node||root.contains(node))continue;const marker=document.createComment('board-control-home');node.before(marker);state.moved.push({node,marker});root.querySelector('[data-board-controls]').append(node);}
 root.hidden=false;document.body.classList.add('board-area');
}
