import {bankSuggestionSnapshot} from './bookkeeping-bank.js';
import {emptyBookkeeping,applyOperation,replayOperations,cleanJSON,CHUNK_SIZE,MAX_FILE_SIZE,MAX_RECEIPT_STORAGE} from './bookkeeping-model.js';
const MAX_OPS=5000;
const canonical=value=>JSON.stringify((function sort(v){return Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;})(value));
export const receiptHash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
export function receiptType(bytes){if(bytes.length>=5&&new TextDecoder().decode(bytes.slice(0,5))==='%PDF-')return{ext:'pdf',mime:'application/pdf'};if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return{ext:'jpg',mime:'image/jpeg'};if([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return{ext:'png',mime:'image/png'};if(bytes.length>=12&&new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP')return{ext:'webp',mime:'image/webp'};throw Error('Bitte echte PDF-, JPG-, PNG- oder WebP-Dateien wählen.');}
export function createBookkeepingStore(environment){
 let current=emptyBookkeeping(),epoch=0;
 const env=async()=>{const e=environment();await e.requireBoardAccount();if(!e.auth?.currentUser||e.auth.currentUser.isAnonymous)throw Error('Vorstand-Anmeldung erforderlich.');return{...e,uid:e.auth.currentUser.uid,epoch};};
 const active=e=>{if(e.epoch!==epoch||e.auth.currentUser?.uid!==e.uid)throw Error('Die Anmeldung hat sich geändert. Bitte erneut öffnen.');};
 const read=async(e,ref)=>(e.api.getDocFromServer??e.api.getDoc)(ref);
 const opQuery=e=>e.api.query(e.api.collection(e.db,'bookkeepingOperations'),e.api.orderBy('seq'),e.api.limit(MAX_OPS+1));
 const project=snap=>{if(snap.docs.length>MAX_OPS)throw Error('Das Buchungsjournal benötigt eine Archivierung.');return replayOperations(snap.docs.map(d=>({...d.data(),id:d.id,createdAt:d.data().createdAt?.toMillis?.()??null})));};
 // Server reads can finish before older queued realtime snapshots. Keep the confirmed journal monotonic.
 const acceptProjection=snap=>{const next=project(snap);if(next.revision<current.revision)return false;current=next;return true;};
 async function load(){const e=await env(),snap=await(e.api.getDocsFromServer??e.api.getDocs)(opQuery(e));active(e);acceptProjection(snap);return structuredClone(current);}
 async function watch(onState,onFiles,onError){const e=await env();let stopped=false;const guard=fn=>value=>{try{active(e);if(!stopped)fn(value);}catch(error){if(!stopped)onError(error);}};
  const stopOps=e.api.onSnapshot(opQuery(e),{includeMetadataChanges:true},guard(snap=>{if(snap.metadata?.hasPendingWrites||snap.metadata?.fromCache)return;if(acceptProjection(snap))onState(structuredClone(current));}),onError);
  const stopFiles=e.api.onSnapshot(e.api.collection(e.db,'bookkeepingFiles'),{includeMetadataChanges:true},guard(snap=>{if(snap.metadata?.hasPendingWrites||snap.metadata?.fromCache)return;onFiles(snap.docs.filter(d=>d.data().status==='ready').map(d=>({id:d.id,...d.data(),createdAt:d.data().createdAt?.toMillis?.()??null})));}),onError);
  return()=>{stopped=true;stopOps();stopFiles();};
 }
 const conflict=message=>Object.assign(new Error(message),{code:'bookkeeping/revision-conflict'});
 const operationFromSnapshot=snap=>{const data=snap.data();return{id:snap.id,...data,createdAt:data.createdAt?.toMillis?.()??null};};
 async function acknowledge(e,operation){
  active(e);
  // Publish only after the transaction (or an existing server document) confirms this operation.
  if(current.revision===operation.seq-1)current=applyOperation(current,operation);
  if(!current.operations.some(o=>o.id===operation.id))await load();
  active(e);
  if(!current.operations.some(o=>o.id===operation.id))throw Error('Die Speicherung ist bestätigt, der vollständige Journalstand konnte aber noch nicht geladen werden. Bitte aktualisieren und keinen zweiten Vorgang anlegen.');
  return structuredClone(current);
 }
 async function commit(kind,payload,{expectedRevision=current.revision,operationId=crypto.randomUUID(),bankSuggestionSnapshot:reviewed=null}={}){
  const e=await env(),{api,db}=e,clean=cleanJSON(payload),opRef=api.doc(db,'bookkeepingOperations',operationId),metaRef=api.doc(db,'bookkeepingMeta','main');
  if(reviewed!==null&&(kind!=='bankClassify'||typeof reviewed!=='string'||reviewed.length>8000))throw Error('Die geprüfte Sammelzuordnung ist ungültig.');
  const checkReview=()=>{if(reviewed!==null&&bankSuggestionSnapshot(current,clean)!==reviewed)throw Error('Der ausgewählte Umsatz oder sein Zuordnungsvorschlag wurde geändert. Bitte die Zuordnung erneut prüfen.');};
  for(let attempt=0;attempt<3;attempt++){
   active(e);
   const existing=await read(e,opRef);active(e);
   if(existing.exists()){
    const data=existing.data();if(data.actor!==e.uid||data.kind!==kind||canonical(data.payload)!==canonical(clean))throw Error('Vorgangskennung bereits vergeben.');
    return acknowledge(e,operationFromSnapshot(existing));
   }
   if(current.revision!==expectedRevision){
    if(reviewed===null)throw conflict('Die Buchhaltung wurde inzwischen geändert. Bitte erneut prüfen.');
    await load();active(e);checkReview();expectedRevision=current.revision;
   }
   checkReview();
   if(current.revision>=MAX_OPS)throw Error('Das Buchungsjournal benötigt eine Archivierung.');
   const proposed={id:operationId,seq:expectedRevision+1,kind,payload:clean,actor:e.uid,createdAt:null};applyOperation(current,proposed);
   let confirmed;
   try{
    confirmed=await api.runTransaction(db,async tx=>{
     active(e);const[meta,old]=await Promise.all([tx.get(metaRef),tx.get(opRef)]);
     if(old.exists()){
      const data=old.data();if(data.actor!==e.uid||data.kind!==kind||canonical(data.payload)!==canonical(clean))throw Error('Vorgangskennung ist bereits vergeben.');
      return operationFromSnapshot(old);
     }
     if((meta.data()?.revision??0)!==expectedRevision)throw conflict('Ein anderes Vorstandsmitglied hat inzwischen gespeichert. Bitte die aktualisierte Buchhaltung prüfen.');
     if(kind==='save'||kind==='draftBatch'||kind==='bankClassify')for(const file of [...new Map((kind==='save'?[clean.entry]:kind==='bankClassify'?clean.parts:clean.entries).flatMap(entry=>entry.files??[]).map(file=>[file.id,file])).values()]){
      const snap=await tx.get(api.doc(db,'bookkeepingFiles',file.id));if(!snap.exists()||snap.data().status!=='ready'||snap.data().hash!==file.hash||snap.data().size!==file.size||snap.data().mime!==file.mime)throw Error('Ein Beleg ist noch nicht vollständig gespeichert. Bitte erneut versuchen.');
     }
     active(e);tx.set(opRef,{seq:proposed.seq,kind,payload:clean,actor:e.uid,createdAt:api.serverTimestamp()});tx.set(metaRef,{revision:proposed.seq,lastOperation:operationId,updatedBy:e.uid,updatedAt:api.serverTimestamp()});
     return proposed;
    });
   }catch(error){
    if(reviewed!==null&&error.code==='bookkeeping/revision-conflict'&&attempt<2){await load();active(e);checkReview();expectedRevision=current.revision;continue;}
    throw error;
   }
   return acknowledge(e,confirmed);
  }
 }

 async function putFile(file){const e=await env(),{api,db}=e;if(!file||file.size<1||file.size>MAX_FILE_SIZE)throw Error('Belege dürfen höchstens 10 MB groß sein.');const bytes=new Uint8Array(await file.arrayBuffer()),type=receiptType(bytes),hash=await receiptHash(bytes),count=Math.ceil(bytes.length/CHUNK_SIZE),ref=api.doc(db,'bookkeepingFiles',hash),usageRef=api.doc(db,'bookkeepingFileUsage','main');active(e);
  let ready=false;await api.runTransaction(db,async tx=>{const[old,usage]=await Promise.all([tx.get(ref),tx.get(usageRef)]);active(e);if(old.exists()){if(old.data().size!==bytes.length||old.data().mime!==type.mime)throw Error('Gespeicherte Belegkennung stimmt nicht überein.');ready=old.data().status==='ready';return;}const total=(usage.data()?.bytes??0)+bytes.length;if(total>MAX_RECEIPT_STORAGE)throw Error('Die geschützte Belegablage hat ihre Grenze von 250 MB erreicht. Bitte zuerst eine Archivierung abstimmen.');tx.set(ref,{hash,originalName:String(file.name).slice(0,240),size:bytes.length,...type,count,status:'uploading',uploadedBy:e.uid,createdAt:api.serverTimestamp()});tx.set(usageRef,{bytes:total,lastFile:hash,updatedBy:e.uid,updatedAt:api.serverTimestamp()});});
  if(!ready){for(let start=0;start<count;start+=8){active(e);const batch=api.writeBatch(db);for(let n=start;n<Math.min(start+8,count);n++){const data=bytes.slice(n*CHUNK_SIZE,Math.min((n+1)*CHUNK_SIZE,bytes.length));batch.set(api.doc(db,'bookkeepingFiles',hash,'bookkeepingChunks',String(n)),{index:n,data:api.Bytes.fromUint8Array(data)});}await batch.commit();}active(e);await api.runTransaction(db,async tx=>{const old=await tx.get(ref);active(e);if(!old.exists())throw Error('Belegablage fehlt.');if(old.data().status!=='ready')tx.update(ref,{status:'ready',readyAt:api.serverTimestamp()});});}
  const saved=await read(e,ref);active(e);return{id:hash,...saved.data(),bytes,...type};
 }
 async function getFile(id){const e=await env();if(!/^[a-f0-9]{64}$/.test(id))throw Error('Belegkennung prüfen.');const snap=await read(e,e.api.doc(e.db,'bookkeepingFiles',id));active(e);if(!snap.exists()||snap.data().status!=='ready')throw Error('Beleg ist nicht vollständig verfügbar.');const meta=snap.data();if(meta.size>MAX_FILE_SIZE||meta.count!==Math.ceil(meta.size/CHUNK_SIZE))throw Error('Belegmetadaten sind ungültig.');const bytes=new Uint8Array(meta.size);for(let start=0;start<meta.count;start+=8){const chunks=await Promise.all(Array.from({length:Math.min(8,meta.count-start)},(_,i)=>read(e,e.api.doc(e.db,'bookkeepingFiles',id,'bookkeepingChunks',String(start+i)))));active(e);for(let i=0;i<chunks.length;i++){const n=start+i,d=chunks[i].data(),part=d?.data?.toUint8Array?.();if(!chunks[i].exists()||d.index!==n||!part||part.length!==Math.min(CHUNK_SIZE,meta.size-n*CHUNK_SIZE))throw Error('Ein Belegteil fehlt oder ist beschädigt.');bytes.set(part,n*CHUNK_SIZE);}}if(await receiptHash(bytes)!==id)throw Error('Die Beleg-Prüfsumme stimmt nicht. Bitte nicht weiterverwenden.');active(e);receiptType(bytes);return{id,...meta,bytes};}
 function clear(){epoch++;current=emptyBookkeeping();}
 return{loadBookkeeping:load,watchBookkeeping:watch,commitBookkeeping:commit,putBookkeepingFile:putFile,getBookkeepingFile:getFile,clearBookkeeping:clear};
}
export function createMemoryBookkeeping(){let state=emptyBookkeeping(),files=new Map(),listener=null;return{async loadBookkeeping(){return structuredClone(state);},async watchBookkeeping(next,onFiles){listener=next;next(structuredClone(state));onFiles([...files.values()].map(({bytes,...f})=>f));return()=>{listener=null;};},async commitBookkeeping(kind,payload,{expectedRevision=state.revision,operationId=crypto.randomUUID()}={}){if(expectedRevision!==state.revision)throw Error('Stand wurde geändert.');state=applyOperation(state,{id:operationId,seq:state.revision+1,kind,payload:cleanJSON(payload),actor:'demo-board',createdAt:Date.now()});listener?.(structuredClone(state));return structuredClone(state);},async putBookkeepingFile(file){const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length>MAX_FILE_SIZE)throw Error('Maximal 10 MB.');const hash=await receiptHash(bytes),type=receiptType(bytes),meta={id:hash,hash,originalName:file.name,size:bytes.length,...type,status:'ready',bytes};files.set(hash,meta);return meta;},async getBookkeepingFile(id){if(!files.has(id))throw Error('Beleg fehlt.');return files.get(id);},clearBookkeeping(){listener=null;}};}
