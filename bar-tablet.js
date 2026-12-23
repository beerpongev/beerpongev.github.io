import {createEventOperationsStore} from './event-operations-store.js';
export const BAR_HANDOVER_KEY='beerpong-bar-tablet-handover-v1';
export const BAR_SESSION_APP='bar-tablet';
export const BAR_SESSION_MS=12*60*60*1000-60000;
/** Einmalige Uebergabe enthaelt nur Metadaten, niemals Passwoerter oder Tokens. */
export function consumeBarHandover(storage,now=Date.now()){
 let raw;try{raw=storage.getItem(BAR_HANDOVER_KEY);storage.removeItem(BAR_HANDOVER_KEY);const d=JSON.parse(raw);return d&&typeof d.uid==='string'&&d.uid.length<=128&&typeof d.tournamentId==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(d.tournamentId)&&Number.isSafeInteger(d.issuedAt)&&now>=d.issuedAt-10000&&now-d.issuedAt<=60000?d:null;}catch{return null;}
}
async function installAppCheck(app,key,emulators){if(key&&!emulators){const check=await import('https://www.gstatic.com/firebasejs/12.6.0/firebase-app-check.js');check.initializeAppCheck(app,{provider:new check.ReCaptchaV3Provider(key),isTokenAutoRefreshEnabled:true});}}
function secondaryAuth(sdk,config){const {apps,authApi}=sdk,existing=apps.getApps?.().find(a=>a.name===BAR_SESSION_APP),app=existing??apps.initializeApp(config,BAR_SESSION_APP),auth=existing?authApi.getAuth(app):authApi.initializeAuth(app,{persistence:authApi.browserSessionPersistence});return{app,auth};}
/** Anonymer Benutzer wird NUR durch ein angemeldetes Leitungskonto freigegeben. */
export async function prepareBarTablet({api,apps,authApi,db,auth,config,appCheckSiteKey='',useEmulators=false,tournamentId,storage=sessionStorage,now=Date.now}){
 if(!auth?.currentUser||auth.currentUser.isAnonymous)throw Error('Bitte zuerst als Vorstand oder Spielleitung anmelden.');
 if(!/^[a-zA-Z0-9_-]{1,80}$/.test(tournamentId))throw Error('Ungültiges Turnier.');
 await authApi.setPersistence(auth,authApi.inMemoryPersistence);
 const actor=auth.currentUser.uid,role=await api.getDoc(api.doc(db,'roles',actor));if(!['board','admin'].includes(role.data()?.role)||role.data()?.disabled)throw Error('Nur Vorstand oder Spielleitung dürfen den Tablet-Modus starten.');
 const event=await api.getDoc(api.doc(db,'barEvents',tournamentId));if(!event.data()?.enabled)throw Error('Bitte zuerst als Vorstand unter Tresen die Ausgabe für dieses Turnier freischalten und abgleichen.');
 let kiosk,uid,ref,handedOff=false;
 try{
  kiosk=secondaryAuth({apps,authApi},config);await installAppCheck(kiosk.app,appCheckSiteKey,useEmulators);if(useEmulators)authApi.connectAuthEmulator(kiosk.auth,'http://127.0.0.1:9099',{disableWarnings:true});
  await authApi.setPersistence(kiosk.auth,authApi.browserSessionPersistence);await authApi.signOut(kiosk.auth);
  const login=await authApi.signInAnonymously(kiosk.auth);uid=login.user.uid;ref=api.doc(db,'barSessions',uid);
  await api.setDoc(ref,{name:'Tresen',tournamentId,startedBy:actor,createdAt:api.serverTimestamp(),expiresAt:now()+BAR_SESSION_MS,closed:false,closedAt:null});
  // Erst Leitungskonto abmelden und den privaten Firestore-Speicher beenden.
  await authApi.signOut(auth);storage.setItem('beerpong-tablet-return-logout','1');await api.terminate(db);
  const handover={uid,tournamentId,title:event.data().title,issuedAt:now()};storage.setItem(BAR_HANDOVER_KEY,JSON.stringify(handover));handedOff=true;return handover;
 }catch(error){
  storage.removeItem(BAR_HANDOVER_KEY);
  if(ref){try{const kioskDb=api.getFirestore(kiosk.app);if(useEmulators)api.connectFirestoreEmulator(kioskDb,'127.0.0.1',8080);await api.updateDoc(api.doc(kioskDb,'barSessions',uid),{closed:true,closedAt:api.serverTimestamp()});}catch{}}
  if(error.code==='auth/operation-not-allowed')throw Error('Bitte in Firebase Authentication die Anmeldemethode „Anonym“ aktivieren. Danach den Tablet-Modus erneut starten.');throw error;
 }finally{if(kiosk&&!handedOff){try{if(kiosk.auth.currentUser?.isAnonymous)await authApi.deleteUser(kiosk.auth.currentUser);}catch{}try{await authApi.signOut(kiosk.auth);await apps.deleteApp(kiosk.app);}catch{}}}
}
/** Die einmalige Session-Persistenz wird sofort in reinen Arbeitsspeicher ueberfuehrt. */
export async function openBarTablet({sdk,config,handover,appCheckSiteKey='',useEmulators=false,onEnded=()=>{},clearPrimaryLogin=async()=>{},now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
 const {api,apps,authApi}=sdk,kiosk=secondaryAuth(sdk,config);
 let db=null,stop=()=>{},timer=null,ended=false,closing=null;
 async function close(reason='Tresenmodus beendet.'){
  if(closing)return closing;ended=true;stop();if(timer!==null)clearTimer(timer);onEnded(reason);
  let primaryLogout;try{primaryLogout=Promise.resolve(clearPrimaryLogin()).catch(()=>{});}catch{primaryLogout=Promise.resolve();}
  closing=(async()=>{if(db&&kiosk.auth.currentUser){try{await api.updateDoc(api.doc(db,'barSessions',kiosk.auth.currentUser.uid),{closed:true,closedAt:api.serverTimestamp()});}catch{}}
   try{if(kiosk.auth.currentUser?.isAnonymous)await authApi.deleteUser(kiosk.auth.currentUser);}catch{}finally{try{await authApi.signOut(kiosk.auth);}catch{}await primaryLogout;try{await apps.deleteApp(kiosk.app);}catch{}}
  })();return closing;
 }
 try{
  await installAppCheck(kiosk.app,appCheckSiteKey,useEmulators);if(useEmulators)authApi.connectAuthEmulator(kiosk.auth,'http://127.0.0.1:9099',{disableWarnings:true});
  await kiosk.auth.authStateReady();
  db=api.getFirestore(kiosk.app);if(useEmulators)api.connectFirestoreEmulator(db,'127.0.0.1',8080);
  if(!handover||kiosk.auth.currentUser?.uid!==handover.uid||!kiosk.auth.currentUser.isAnonymous)throw Error('Zum Start bitte erneut als Vorstand oder Spielleitung anmelden.');
  await authApi.setPersistence(kiosk.auth,authApi.inMemoryPersistence);
  const ref=api.doc(db,'barSessions',handover.uid),snapshot=await api.getDoc(ref),session=snapshot.data();
  const valid=d=>!!d&&!d.closed&&d.tournamentId===handover.tournamentId&&Number.isSafeInteger(d.expiresAt)&&d.expiresAt>now();
  if(!valid(session))throw Error('Die Tresenfreigabe ist abgelaufen oder wurde beendet.');
  timer=setTimer(()=>void close('Die Tresenfreigabe ist abgelaufen. Bitte durch ein Leitungskonto neu starten.'),Math.max(1,session.expiresAt-now()));
  stop=api.onSnapshot(ref,s=>{if(!valid(s.data()))void close('Die Tresenfreigabe wurde beendet.');},()=>void close('Tresenzugriff konnte nicht mehr bestätigt werden.'));
  if(ended){stop();throw Error('Die Tresenfreigabe wurde beendet.');}
  const backend=createEventOperationsStore(()=>{if(ended)throw Error('Tresenmodus ist beendet.');return{api,db,auth:kiosk.auth,allowAnonymous:true,liveOnly:()=>{},requireBoardAccount:async()=>{throw Error('Im Tresenmodus sind keine Vorstandsaktionen möglich.');}};});
  return{session:{...session,uid:handover.uid},backend,close};
 }catch(error){await close(error.message);throw error;}
}