import {emptyPlanning,normalizePlanning,MAX_PLANNING_BYTES} from './board-planning-model.js';
export function createBoardPlanningStore(environment){let epoch=0;
 async function env(){const e=environment();await e.requireBoardAccount();if(!e.auth?.currentUser?.uid||e.auth.currentUser.isAnonymous)throw Error('Vorstand-Anmeldung erforderlich.');return{...e,uid:e.auth.currentUser.uid,epoch};}
 function active(e){if(epoch!==e.epoch||e.auth.currentUser?.uid!==e.uid)throw Error('Die Anmeldung hat sich geändert.');}
 function project(data){return data?{revision:data.revision,state:normalizePlanning(JSON.parse(data.payload)),updatedBy:data.updatedBy}: {revision:0,state:emptyPlanning(),updatedBy:''};}
 async function watch(next,error){const e=await env();let stopped=false,last=-1;const stop=e.api.onSnapshot(e.api.doc(e.db,'boardPlanning','main'),{includeMetadataChanges:true},snap=>{try{active(e);if(stopped||snap.metadata?.fromCache||snap.metadata?.hasPendingWrites)return;const value=project(snap.exists()?snap.data():null);if(value.revision<last)return;last=value.revision;next(value);}catch(x){error(x);}},error);return()=>{stopped=true;stop();};}
 async function save(raw,revision,requestId){const state=normalizePlanning(raw),payload=JSON.stringify(state);if(payload.length>MAX_PLANNING_BYTES)throw Error('Die Planung ist zu groß.');const e=await env(),ref=e.api.doc(e.db,'boardPlanning','main');
  return e.api.runTransaction(e.db,async tx=>{active(e);const snap=await tx.get(ref),old=snap.exists()?snap.data():null;active(e);
   if(old?.requestId===requestId){if(old.updatedBy!==e.uid||old.payload!==payload)throw Error('Speicherkennung bereits vergeben.');return project(old);}
   if((old?.revision??0)!==revision)throw Error('Die Planung wurde inzwischen geändert. Bitte den aktuellen Stand prüfen; deine Formulareingaben bleiben erhalten.');
   const next={version:1,revision:revision+1,payload,requestId,updatedBy:e.uid,updatedAt:e.api.serverTimestamp()};tx.set(ref,next);return{revision:revision+1,state,updatedBy:e.uid};});
 }
 return{watchBoardPlanning:watch,saveBoardPlanning:save,clearBoardPlanning(){epoch++;}};
}
export function createMemoryBoardPlanning(initial=emptyPlanning()){let current={revision:0,state:normalizePlanning(initial),updatedBy:'demo-board'},listener=null;return{async watchBoardPlanning(next){listener=next;next(structuredClone(current));return()=>listener=null;},async saveBoardPlanning(raw,revision){if(current.revision!==revision)throw Error('Die Planung wurde inzwischen geändert.');current={revision:revision+1,state:normalizePlanning(raw),updatedBy:'demo-board'};listener?.(structuredClone(current));return structuredClone(current);},clearBoardPlanning(){listener=null;}};}
