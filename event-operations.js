/** Reine Regeln fuer JHV und Tresen. Keine Personen-/Finanzdaten im Browserspeicher. */
import {fullName,nameKey} from './registration.js';
export const EVENT_BATCH=6;
export const eventId=id=>{if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id))throw Error('Ungültige Kennung.');return id;};
export function normalizeAssembly(input){
 const title=String(input.title??'').trim(),opensAt=Number(input.opensAt),closesAt=Number(input.closesAt);
 if(!title||title.length>100||!Number.isSafeInteger(opensAt)||!Number.isSafeInteger(closesAt)||opensAt<=0||closesAt<=opensAt||closesAt-opensAt>7*86400000)throw Error('Bitte Titel und einen gültigen Zeitraum von höchstens sieben Tagen angeben.');
 return{title,opensAt,closesAt,enabled:input.enabled===true};
}
export const assemblyOpen=(meeting,now=Date.now())=>!!meeting?.enabled&&now>=meeting.opensAt&&now<=meeting.closesAt;
export const attendanceCount=rows=>rows.filter(r=>r.confirmed===true).length;
export function barRoster(members,registrations){
 const byId=new Map(members.map(m=>[m.id,m])),people=new Map(),teams=[];
 for(const row of registrations.filter(r=>r.status==='confirmed')){
  const id=eventId(row.id);if(!Array.isArray(row.players)||row.players.length!==2)continue;
  const reasons=[],personKeys=[];
  const dueCents=Number(row.fees?.totalCents),paidCents=Number(row.paidCents??0);
  if(!Number.isSafeInteger(dueCents)||!Number.isSafeInteger(paidCents)||dueCents<0||paidCents<0)reasons.push('Gebühren prüfen');
  if(paidCents<dueCents)reasons.push('Turnierzahlung offen');
  for(let slot=0;slot<2;slot++){
   const p=row.players[slot],m=p.member&&p.memberId?byId.get(p.memberId):null;
   if(p.member&&(!p.verified||!m?.active))reasons.push('Mitgliedschaft und Gebühren durch Vorstand prüfen');
   const memberId=m?.active?m.id:'',key=memberId?'member-'+eventId(memberId):'entry-'+id+'-'+slot;
   const person={id:key,displayName:fullName(p),memberId,registrationId:id,slot,teamName:row.teamName,bandColor:row.draftBeer?'yellow':'green',cupAllowed:true,blockedReason:''};
   if(people.has(key)){reasons.push('Person ist mehreren Teams zugeordnet');const old=people.get(key);old.blockedReason='Person ist mehreren Teams zugeordnet';const prior=teams.find(t=>t.id===old.registrationId);if(prior)prior.blockedReason=old.blockedReason;}
   else people.set(key,person);
   personKeys.push(key);
  }
  const team={id,teamName:row.teamName,personKeys,playerNames:row.players.map(fullName),draftBeer:!!row.draftBeer,dueCents:Number.isSafeInteger(dueCents)?dueCents:0,paidCents:Number.isSafeInteger(paidCents)?paidCents:0,blockedReason:[...new Set(reasons)].join(' · ')};
  teams.push(team);
  for(const key of personKeys)if(people.get(key)?.registrationId===id)people.get(key).blockedReason=team.blockedReason;
 }
 for(const m of members.filter(m=>m.active)){
  const id='member-'+eventId(m.id);if(!people.has(id))people.set(id,{id,displayName:fullName(m),memberId:m.id,registrationId:'',slot:-1,teamName:'',bandColor:'green',cupAllowed:false,blockedReason:''});
 }
 for(const t of teams)if(t.blockedReason)for(const key of t.personKeys){const p=people.get(key);if(p)p.blockedReason=t.blockedReason;}
 for(const person of people.values())person.sourceFingerprint=JSON.stringify([person.displayName,person.teamName,person.memberId,person.registrationId,person.slot,person.bandColor,person.cupAllowed,person.blockedReason]);
 for(const team of teams)team.sourceFingerprint=JSON.stringify([team.teamName,team.personKeys,team.playerNames,team.draftBeer,team.dueCents,team.paidCents,team.blockedReason]);
 return{people:[...people.values()].sort((a,b)=>a.displayName.localeCompare(b.displayName,'de')),teams:teams.sort((a,b)=>a.teamName.localeCompare(b.teamName,'de'))};
}
export function handoverChanges(people,claims,{bands=true,cups=true,exchange=false}={}){
 const changes=[];
 for(const p of people){
  if(p.blockedReason)throw Error('Ausgabe gesperrt: '+p.blockedReason+'. Bitte den Vorstand ansprechen.');
  const old=claims.get(p.id),band=bands?p.bandColor:old?.band??'',cup=!!old?.cup||!!(cups&&p.cupAllowed);
  if(bands&&old?.band&&old.band!==p.bandColor&&!exchange)throw Error('Bandfarbe hat sich geändert. Das alte Band muss vor dem Tausch zurückgegeben werden.');
  if((old?.band??'')===band&&!!old?.cup===cup)continue;
  changes.push({id:p.id,band,cup,exchangeConfirmed:!!(old?.band&&old.band!==band&&exchange),revision:(old?.revision??-1)+1,sourceFingerprint:p.sourceFingerprint});
 }
 return changes;
}
export function teamDelivery(team,claims,people){
 const persons=team.personKeys.map(key=>people.get(key)).filter(Boolean);
 return{bands:persons.filter(p=>claims.get(p.id)?.band===p.bandColor).length,cups:persons.filter(p=>claims.get(p.id)?.cup).length,total:2,complete:persons.length===2&&persons.every(p=>claims.get(p.id)?.band===p.bandColor&&claims.get(p.id)?.cup)};
}
export const eventSearch=(value,query)=>nameKey(value).includes(nameKey(query));
export const barBandLabel=color=>color==='yellow'?'Gelb · Freigetränke + Fassbier':'Grün · Freigetränke';
export function attendanceCSV(title,members,rows){
 const map=new Map(rows.map(r=>[r.memberId,r])),cell=v=>{let s=String(v??'');if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
 return '\uFEFF'+[['Versammlung','Vorname','Nachname','Anwesenheit'],...members.filter(p=>p.active||map.has(p.id)).map(p=>[title,p.firstName,p.lastName,map.get(p.id)?.confirmed?'Bestätigt':map.get(p.id)?.claimed?'Unbestätigte Meldung':'Nicht bestätigt'])].map(row=>row.map(cell).join(';')).join('\r\n');
}
/** Navigation folgt Live-Konfiguration und Uhrzeit, auch ohne weitere Datenbankaenderung. */
export function watchAssemblyWindow(subscribe,onChange,{now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,onError=()=>{}}={}){
 let rows=[],timer=null,stopped=false,previous=null;
 function refresh(){if(stopped)return;if(timer!==null)clearTimer(timer);timer=null;const time=now(),open=rows.some(m=>assemblyOpen(m,time));
  if(open!==previous){previous=open;onChange(open);}
  const boundaries=rows.filter(m=>m.enabled).flatMap(m=>[m.opensAt,m.closesAt+1]).filter(t=>Number.isSafeInteger(t)&&t>time);
  if(boundaries.length)timer=setTimer(refresh,Math.min(2147483647,Math.max(1,Math.min(...boundaries)-time)));
 }
 const stop=subscribe(list=>{if(stopped)return;rows=list;refresh();},error=>{if(stopped)return;rows=[];refresh();onError(error);});
 return{refresh,stop(){stopped=true;if(timer!==null)clearTimer(timer);stop();}};
}
