// Ausschließlich erfundene Beispieldaten im Arbeitsspeicher, keine echte Ablage.
import {reverseBankPayment} from './bank-corrections.js';
import {defaultRegistrationSettings,normalizeMember,normalizeRegistration,reconcileSettings,validatePrivateImport,applicationMember,memberProfile,normalizeContact,normalizeProfileChange,profileValues} from './registration.js';
import {contributionReviewSnapshot,contributionFor,normalizeContribution,legacyContribution,applyBankPayment} from './contributions.js';
import {mandateYear,mandateSequence,nextMandate} from './debit-export.js';
import {cancelRegistrationTeam} from './team-transfer.js';
import {memberInvitationPlan} from './registration.js';
import {boardInvitationIssues,cancellationPaymentReview} from './board-alerts.js';
import {createMemoryDebitWorkflow} from './debit-workflow-store.js';
import {bankProfileChanged,profileTime} from './profile-review.js';
export function createDemoRegistry({getTournamentState=()=>null,saveTournamentState=()=>{}}={}){
 const invitationAccounts=new Map(),invitationLogs=new Map();
 const contributions=new Map(),transactions=new Map(),listeners=new Set(),persons=new Map(),publicPlayers=new Map(),participations=new Map(),corrections=new Map(),debitExports=new Map();let clubSettings={};let sportArchives=[];
 const profileChanges=new Map(),profileHistory=new Map();let deletedSequence=119;
 const events=new Map(),entries=new Map(),members=new Map(),applications=[{id:'demo-application',filename:'Demo-Antrag.pdf',data:{firstName:'Mika',lastName:'Beispiel',birthDate:'2000-01-02',email:'mika@example.test',phone:'0123456789',street:'Beispielweg 1',postalCode:'21423',city:'Musterstadt',occupation:'',bank:'Beispielbank',iban:'DE89370400440532013000',accountHolder:'',applicationPlace:'Musterstadt',applicationDate:'2026-11-17',debitPlace:'Musterstadt',debitDate:'2026-11-17'}}];
 const getEvent=id=>{if(!events.has(id)){events.set(id,{...defaultRegistrationSettings(),open:true});entries.set(id,[]);}return events.get(id);};
 members.set('example-1',{id:'example-1',...normalizeMember({number:'D01',firstName:'Alex',lastName:'Beispiel',email:'alex@example.test',active:true})});
 members.set('example-2',{id:'example-2',...normalizeMember({number:'D02',firstName:'Kim',lastName:'Muster',email:'kim@example.test',active:false})});
 const copy=x=>structuredClone(x);
 const api={
  ...createMemoryDebitWorkflow({members,contributions,exports:debitExports,transactions,changed:()=>listeners.forEach(fn=>fn())}),
  reconcileExistingTeamPeople:async id=>{let count=0;for(const row of await api.listRegistrations(id))if(row.teamId&&row.status==='confirmed'){for(const [i,p]of row.players.entries()){const personId=p.personId||'demo-'+row.id+'-'+i;persons.set(personId,{id:personId,firstName:p.firstName,lastName:p.lastName,email:p.email,memberId:p.memberId??'',accountUid:'',aliases:[]});participations.set(id+'__'+row.teamId+'__'+(i+1),{personId,firstName:p.firstName,lastName:p.lastName,tournamentId:id,teamId:row.teamId,teamName:row.teamName,year:'2027',date:'2027-01-02',slot:i+1,edition:15,source:'registration',accountUid:''});}count++;}return{teams:count,linked:0,unmatched:count*2};},
  rebuildRegistrationClaims:async id=>({emails:new Set((await api.listRegistrations(id)).filter(r=>r.status!=='cancelled').flatMap(r=>r.players.map(p=>p.email)).filter(Boolean)).size,duplicates:0}),
  listSportArchives:async()=>copy(sportArchives),
  listPublicPlayers:async()=>copy([...publicPlayers.values()]),
  savePublicPlayer:async(id,{published,displayName,aliases=[]})=>{if(!published){publicPlayers.delete(id);return;}publicPlayers.set(id,{id,displayName,aliases,appearances:[...participations.values()].filter(p=>p.personId===id).map(p=>({tournamentId:p.tournamentId,teamName:p.teamName,year:p.year}))});},
  listPersons:async()=>copy([...persons.values()]),
  listParticipations:async()=>copy([...participations.values()]),
  listOwnParticipations:async()=>copy([...participations.values()].filter(p=>p.accountUid==='demo-member')),
  loadHistoryStates:async()=>[],
  linkMemberPerson:async(memberId,personId)=>{const m=members.get(memberId),p=persons.get(personId);if(!m||!p)throw Error('Mitglied oder Person fehlt.');m.personId=personId;p.memberId=memberId;},
  listContributions:async year=>copy([...contributions.values()].filter(c=>c.year===String(year))),
  listMemberContributions:async memberId=>copy([...contributions.values()].filter(c=>c.memberId===memberId)),
  saveMemberContributions:async(memberId,updates)=>{if(!Array.isArray(updates)||!updates.length||updates.length>100||new Set(updates.map(r=>String(r.year))).size!==updates.length)throw Error('Bitte eindeutige Beitragsjahre auswählen.');const member=members.get(memberId);if(!member)throw Error('Mitglied nicht mehr vorhanden.');const pending=[];for(const row of updates){const current=contributions.get(row.year+'/'+memberId)??legacyContribution(member,row.year);if(contributionReviewSnapshot(member,current)!==row.snapshot)throw Error('Beitrag oder Mitglied wurde inzwischen geändert. Nichts gespeichert.');pending.push({memberId,year:row.year,...normalizeContribution(row.data),revision:(current.revision??-1)+1});}for(const row of pending)contributions.set(row.year+'/'+memberId,row);listeners.forEach(fn=>fn());return pending.length;},
  getClubSettings:()=>copy(clubSettings),
  saveReviewedContribution:async(memberId,year,input,snapshot)=>{const member=members.get(memberId);if(!member)throw Error('Mitglied nicht mehr vorhanden.');const current=contributionFor(member,String(year),await api.listContributions(year)),desired=normalizeContribution(input);if(JSON.stringify(normalizeContribution(current))===JSON.stringify(desired))return{already:true};if(contributionReviewSnapshot(member,current)!==snapshot)throw Error('Beitrag oder Mitglied wurde inzwischen geändert. Bitte neu prüfen.');await api.saveContribution(memberId,year,desired,current.revision);return{already:false};},
  savePerson:async(id,p)=>persons.set(id,copy({...p,id})),
  saveClubSettings:async(value,{expectedRevision}={})=>{const revision=clubSettings.revision??-1;if(expectedRevision!==undefined&&expectedRevision!==revision)throw Error('Vereinsangaben wurden geändert.');clubSettings=copy({...value,revision:revision+1});return copy(clubSettings);},
  listDebitExports:async()=>copy([...debitExports.values()]),
  recordDebitExport:async report=>{const id=crypto.randomUUID();debitExports.set(id,{id,year:report.year,purpose:report.purpose,totalCents:report.totalCents,items:report.rows.map(r=>({memberId:r.memberId,name:r.memberName,amountCents:r.amountCents,mandate:r.mandate,...(r.allocations?{years:r.years,allocations:r.allocations,purpose:r.purpose}:{})})),status:'prepared',revision:0,createdAt:Date.now()});return id;},
  setDebitExportStatus:async(id,status,revision)=>{const row=debitExports.get(id);if(!row||row.revision!==revision||row.status!=='prepared')throw Error('Export wurde geändert.');Object.assign(row,{status,revision:revision+1});},
  migrateMembershipPDFs:async()=>0,
  importHistoricalLineups:async items=>{for(const p of items){const id=p.personId||crypto.randomUUID();if(!persons.has(id))persons.set(id,{id,firstName:p.firstName,lastName:p.lastName,email:'',aliases:[],memberId:'',accountUid:''});participations.set(p.assignmentId+'__'+p.slot,{...p,personId:id,accountUid:''});}return items.length;},
  correctContributionPayment:async(id,{reason,targetMemberId='',targetYear=''}={})=>{const r=transactions.get(id);if(!r||corrections.has(id)||!reason?.trim())throw Error('Buchung oder Begründung prüfen.');const key=r.year+'/'+r.memberId,current=contributions.get(key),reversed=reverseBankPayment(current,r);let next;if(targetMemberId){const before=contributions.get(targetYear+'/'+targetMemberId)??legacyContribution(members.get(targetMemberId),targetYear);next=applyBankPayment(before,{...r,date:before.date>r.date?before.date:r.date},r.kind);transactions.set(id+'-reassigned',{...r,id:id+'-reassigned',memberId:targetMemberId,year:targetYear,paidDelta:next.paidCents-before.paidCents});}contributions.set(key,{...reversed,memberId:r.memberId,year:r.year,revision:current.revision+1});if(next)contributions.set(targetYear+'/'+targetMemberId,{...next,memberId:targetMemberId,year:targetYear,revision:(contributions.get(targetYear+'/'+targetMemberId)?.revision??-1)+1});corrections.set(id,{reason,replacementId:next?id+'-reassigned':''});listeners.forEach(fn=>fn());},
  getSettings:id=>copy(getEvent(id)),
  initializeRegistration:async id=>{getEvent(id);},
  configureRegistration:async(id,patch)=>{const s=getEvent(id);if(patch.capacity<s.confirmedCount||patch.capacity<1||patch.capacity>32)throw Error('Ungültige Kapazität.');Object.assign(s,patch,{revision:s.revision+1});},
  submitRegistration:async(id,input)=>{const s=getEvent(id);if(!s.open)throw Error('Die Anmeldung ist geschlossen.');return api.saveRegistration(id,normalizeRegistration(input),{status:s.confirmedCount<s.capacity&&!s.waitlistCount?'confirmed':'waitlist',source:'online'});},
  listRegistrations:async id=>{getEvent(id);return copy(entries.get(id));},
  deleteRegistration:async(id,entryId)=>{const settings=getEvent(id),rows=entries.get(id),index=rows.findIndex(r=>r.id===entryId);if(index<0)return;const next=reconcileSettings(settings,rows[index],null);rows.splice(index,1);events.set(id,next);},
  saveRegistration:async(id,input,{entryId,status='confirmed',source='board',sourceDate='',contactEmailUpdates=[]}={})=>{
   const s=getEvent(id),rows=entries.get(id),old=rows.find(r=>r.id===entryId),key=entryId??crypto.randomUUID();
   for(const update of contactEmailUpdates){const member=members.get(update.memberId),person=input.players.find(p=>p.memberId===update.memberId&&p.verified&&p.member);if(!member||!person||member.email!==update.expectedEmail)throw Error('Kontaktadresse wurde geändert. Bitte neu prüfen.');}
   const row={...normalizeRegistration({...input,prices:input.prices??s.prices},{board:true,allowMissingEmail:true}),id:key,status,sequence:old?.sequence??s.nextSequence+1,source:old?.source??source,sourceDate:old?.sourceDate??sourceDate,createdAt:old?.createdAt??Date.now(),updatedAt:Date.now()};
   if(status==='cancelled'&&old?.status==='cancelled'&&old.paymentReview?.paidCents===row.paidCents)row.paymentReview=old.paymentReview;
   let cancelled=status==='cancelled'&&old?.teamId?cancelRegistrationTeam(getTournamentState(id),old.teamId):null;
   if(cancelled?.teamRemoval==='removed'&&rows.some(r=>r.id!==key&&r.teamId===old.teamId&&r.status!=='cancelled'))cancelled={state:cancelled.state,teamRemoval:'shared'};
   if(status==='cancelled')row.teamId=old?.teamId??'';
   if(cancelled)row.teamId=cancelled.teamRemoval==='retained'?old.teamId:'';
   const settings=reconcileSettings(s,old,row);
   if(cancelled?.teamRemoval==='removed')saveTournamentState(id,{...cancelled.state,revision:cancelled.state.revision+1,updatedBy:'demo',updatedAt:Date.now()});
   for(const update of contactEmailUpdates)members.get(update.memberId).email=input.players.find(p=>p.memberId===update.memberId).email;
   events.set(id,settings);if(old)Object.assign(old,row);else rows.push(row);return copy({...row,...(cancelled?{teamRemoval:cancelled.teamRemoval}:{})});
  },
  listMembers:async()=>copy([...members.values()]),
  previewInvitationRetry:async issue=>{
   const target=issue.kind==='member'?members.get(issue.memberId):(entries.get(issue.tournamentId)??[]).find(r=>r.id===issue.entryId),p=issue.kind==='member'?target:target?.players?.[issue.slot-1];
   if(!p||issue.kind==='member'&&!target.active||issue.kind==='player'&&target.status!=='confirmed')throw Error('Demo: Person bitte prüfen.');
   const account=[...invitationAccounts.values()].find(a=>a.uid===p.accountUid||a.email===p.email),uid=p.accountUid||account?.uid||'',snapshot=JSON.stringify([issue.kind,p.email,uid]);
   return{name:p.firstName+' '+p.lastName,email:account?.email||p.email,uid,action:uid?'link':'invite',snapshot};
  },
  retryInvitation:async(issue,{expectedSnapshot}={})=>{
   const plan=await api.previewInvitationRetry(issue);if(plan.snapshot!==expectedSnapshot)throw Error('Demo: Vorschau geändert.');
   const uid=plan.uid||'demo-retry-'+crypto.randomUUID();invitationAccounts.set(uid,{uid,email:plan.email,name:plan.name,role:issue.kind==='member'?'guest':'player'});
   if(issue.kind==='member'){members.get(issue.memberId).accountUid=uid;invitationLogs.set(issue.memberId,{id:issue.memberId,status:'sent',uid,email:plan.email});}
   return{uid,sent:!plan.uid,notice:plan.uid?'DEMO · Vorhandenes Konto ohne Mail verknüpft.':'DEMO · Einladung simuliert. Keine echte E-Mail verschickt.'};
  },
  listBoardInvitationIssues:async(ids=['main'])=>boardInvitationIssues({members:[...members.values()],accounts:[...invitationAccounts.values()],memberInvitations:[...invitationLogs.values()],groups:ids.map(id=>({id,rows:entries.get(id)??[],invitations:[]}))}),
  reviewCancellationPayment:async(id,entryId,{paidCents,note})=>{const row=(entries.get(id)??[]).find(r=>r.id===entryId);row.paymentReview={...cancellationPaymentReview(row,paidCents,note),reviewedBy:'demo',reviewedAt:Date.now()};row.updatedAt=Date.now();},
  previewMemberInvitations:async()=>{
   const users=[...invitationAccounts.values()];for(const m of members.values())if(m.accountUid&&!users.some(u=>u.uid===m.accountUid))users.push({uid:m.accountUid,email:m.email,name:m.firstName+' '+m.lastName,role:'guest'});
   return copy(memberInvitationPlan([...members.values()],users,[...invitationLogs.values()],{profiles:[...members.values()].filter(m=>m.accountUid).map(m=>({id:m.accountUid,memberId:m.id})),persons:[...persons.values()]}));
  },
  sendMemberInvitations:async(ids,{expectedSnapshots=null,canContinue=()=>true,onProgress=()=>{}}={})=>{
   if(!Array.isArray(ids)||ids.length>20)throw Error('Höchstens 20 pro Durchlauf.');const results=[];
   for(const id of [...new Set(ids)]){if(!canContinue())break;const item=(await api.previewMemberInvitations()).find(p=>p.memberId===id);let result;
    if(expectedSnapshots&&expectedSnapshots[id]!==item?.snapshot)result={id,status:'changed',message:'Vorschau wurde geändert. Bitte neu prüfen.'};
    else if(!item?.eligible)result={id,status:'skipped'};
    else{const m=members.get(id),uid=item.uid||'demo-invitation-'+id;m.accountUid=uid;if(item.kind==='invite'){invitationAccounts.set(uid,{uid,name:item.name,email:item.email,role:'guest'});invitationLogs.set(id,{id,status:'sent',email:item.email,uid});}result={id,status:item.kind==='link'?'linked':'sent',uid};}
    results.push(result);onProgress(result);if(result.status==='changed'||result.status==='review')break;
   }return results;
  },
  watchContributions:async(year,callback)=>{const fn=()=>callback(copy([...contributions.values()].filter(r=>r.year===String(year))));listeners.add(fn);fn();return()=>listeners.delete(fn);},
  saveContribution:async(memberId,year,input,revision)=>{const key=year+'/'+memberId,old=contributions.get(key);if((old?.revision??-1)!==revision)throw Error('Der Beitrag wurde inzwischen geändert.');contributions.set(key,{...normalizeContribution(input),memberId,year:String(year),revision:revision+1});listeners.forEach(fn=>fn());},
  recordContributionPayment:async(memberId,year,row,kind)=>{if(transactions.has(row.id)||(await api.listDebitSettlements()).some(s=>s.id===row.id))return{duplicate:true};const key=year+'/'+memberId,current=contributions.get(key)??legacyContribution(members.get(memberId),year),next=applyBankPayment(current,row,kind);contributions.set(key,{...next,memberId,year:String(year),revision:current.revision+1});transactions.set(row.id,{...copy(row),memberId,year:String(year),kind,paidDelta:next.paidCents-current.paidCents,createdAt:Date.now()});if(kind==='return'){Object.assign(members.get(memberId),{bankStatus:'unclear',bankNote:'Rücklastschrift vom '+row.date+' · Bankverbindung prüfen.'});}listeners.forEach(fn=>fn());return{duplicate:false};},
  listBankReturnRisks:async()=>copy([...transactions.values()].filter(r=>r.kind==='return'&&!corrections.has(r.id)).map(r=>({memberId:r.memberId,date:r.date,createdAt:r.createdAt}))),
  listContributionTransactions:async memberId=>copy([...transactions.entries()].filter(([,r])=>r.memberId===memberId).map(([id,r])=>({...r,id,correction:corrections.get(id)??null}))),
  listMemberships:async()=>copy(applications),
  deleteMembership:async id=>{const i=applications.findIndex(a=>a.id===id);if(i>=0)applications.splice(i,1);},
  acceptMembership:async(id,options)=>{const a=applications.find(a=>a.id===id);if(!a||a.review)throw Error('Antrag fehlt oder wurde bereits bearbeitet.');const key=options.memberId||'application-'+id,m=applicationMember(options.data??a.data,{id:key,existing:members.get(key),number:options.number,joined:options.joined,applicationId:id});if(!members.has(key)){const n=nextMandate(mandateYear(m.joined),Math.max(deletedSequence,mandateSequence([...members.values()])));m.number=String(n.number);m.mandate=n.reference;}if(options.accountUid!==undefined){if(m.accountUid&&m.accountUid!==options.accountUid)throw Error('Bisheriges Konto beibehalten.');if(options.accountUid&&[...members.values()].some(v=>v.id!==key&&v.accountUid===options.accountUid))throw Error('Konto bereits verknüpft.');m.accountUid=options.accountUid;}members.set(key,m);a.review={status:'accepted',memberId:key};return key;},
  rejectMembership:async(id,note)=>{const a=applications.find(a=>a.id===id);if(!a||a.review)throw Error('Antrag fehlt oder wurde bereits bearbeitet.');a.review={status:'rejected',memberId:'',note};},
  linkMemberAccount:async(id,uid)=>{if([...members.values()].some(m=>m.id!==id&&m.accountUid===uid&&uid))throw Error('Konto bereits verknüpft.');members.get(id).accountUid=uid;},
  watchMyProfile:callback=>{const m=[...members.values()].find(m=>m.accountUid==='demo-member');callback(m?{...memberProfile(m,m.profileRevision??0),changeRequest:copy(profileChanges.get('demo-member')??null)}:null);return()=>{};},
  deleteMember:async id=>{const member=members.get(id);if(!member)return{already:true,registrations:0};deletedSequence=Math.max(deletedSequence,mandateSequence([...members.values()]));let registrations=0;for(const rows of entries.values())for(const row of rows)if(row.players.some(p=>p.memberId===id)){row.players=row.players.map(p=>p.memberId===id?{...p,memberId:'',verified:false,membershipFingerprint:''}:p);registrations++;}for(const person of persons.values())if(person.memberId===id)person.memberId='';for(const [uid,r]of profileChanges)if(r.memberId===id)profileChanges.delete(uid);for(const [key,r]of profileHistory)if(r.memberId===id)profileHistory.delete(key);members.delete(id);return{already:false,registrations};},
  saveMyProfile:async(input,revision)=>{const m=[...members.values()].find(m=>m.accountUid==='demo-member');if(!m)throw Error('Kein verknüpftes Mitglied.');if((m.profileRevision??0)!==revision)throw Error('Profil inzwischen geändert.');if(profileChanges.get('demo-member')?.status==='pending')throw Error('Die letzte Änderung wird noch geprüft.');const changes=normalizeProfileChange(input),before=profileValues(m);if(JSON.stringify(changes)===JSON.stringify(before))throw Error('Keine Änderung.');profileChanges.set('demo-member',{id:'demo-member',memberId:m.id,before,changes,baseRevision:revision,status:'pending',submittedAt:Date.now()});},
  listProfileChanges:async()=>copy([...profileChanges.values()]),
  listMemberChangeHistory:async id=>copy([...profileHistory.values()].filter(r=>r.memberId===id).sort((a,b)=>b.reviewedAt-a.reviewedAt)),
  reviewProfileChange:async(uid,{status,note='',bankReviewConfirmed=false,expectedUpdatedAt})=>{const r=profileChanges.get(uid),m=r&&members.get(r.memberId);if(!r||r.status!=='pending')throw Error('Bereits geprüft.');if(bankReviewConfirmed&&(status!=='accepted'||expectedUpdatedAt===undefined))throw Error('Bitte die Bankverbindung ausdrücklich prüfen.');const now=Date.now(),bankNoteBefore=m?.bankNote??'';if(status==='accepted'){if(!m||m.accountUid!==uid||(m.profileRevision??0)!==r.baseRevision||JSON.stringify(profileValues(m))!==JSON.stringify(profileValues(r.before)))throw Error('Profil inzwischen geändert.');if(bankReviewConfirmed&&(!bankProfileChanged(r.before,r.changes)||!r.changes.iban))throw Error('Geänderte Bankverbindung mit IBAN erforderlich.');if(bankReviewConfirmed&&(profileTime(m.updatedAt)||null)!==expectedUpdatedAt)throw Error('Bankhinweis inzwischen geändert. Bitte neu laden.');Object.assign(m,r.changes,{profileRevision:(m.profileRevision??0)+1,updatedAt:now},bankReviewConfirmed?{bankStatus:'ok',bankNote:'',bankReviewedAt:now}:{});const id=crypto.randomUUID();profileHistory.set(id,{id,memberId:r.memberId,requestUid:uid,baseRevision:r.baseRevision,before:copy(r.before),changes:copy(r.changes),bankReleased:!!bankReviewConfirmed,...(bankReviewConfirmed?{bankNoteBefore}:{}),reviewedBy:'demo-board',reviewedAt:now});}else if(status!=='rejected'||!note.trim())throw Error('Begründung fehlt.');Object.assign(r,{status,note,reviewedAt:now});},
  saveMember:async(id,input)=>{const key=id??crypto.randomUUID(),m=normalizeMember(input);if(input.bankReviewConfirmed&&m.bankStatus==='ok')m.bankReviewedAt=Date.now();if(!id){const n=nextMandate(mandateYear(m.joined),Math.max(deletedSequence,mandateSequence([...members.values()])));m.number=String(n.number);m.mandate=n.reference;}members.set(key,{id:key,...m});return key;},
  importPrivateRecords:async(input,onProgress=()=>{})=>{const data=validatePrivateImport(input);if(data.archiveSnapshots.length)sportArchives=copy(data.archiveSnapshots);if(data.archiveLineups.length)await api.importHistoricalLineups(data.archiveLineups);let addedMembers=0,addedEntries=0;for(const m of data.members){if(!members.has(m.id)){await api.saveMember(m.id,m);addedMembers++;onProgress(addedMembers,addedEntries);}}for(const r of data.registrations){if((await api.listRegistrations(data.tournamentId)).some(x=>x.id===r.id))continue;const s=getEvent(data.tournamentId);await api.saveRegistration(data.tournamentId,r,{entryId:r.id,status:s.confirmedCount<s.capacity&&!s.waitlistCount?'confirmed':'waitlist',source:'import',sourceDate:r.sourceDate});addedEntries++;onProgress(addedMembers,addedEntries);}return{addedMembers,addedEntries,...(data.archiveLineups.length?{addedArchiveSlots:data.archiveLineups.length}:{})};}
 };
 getEvent('main');api.saveRegistration('main',{teamName:'Demo-Duo',email:'alex@example.test',players:[{firstName:'Alex',lastName:'Beispiel',email:'alex@example.test',member:true,claimedMember:true,verified:false},{firstName:'Sam',lastName:'Test',email:'sam@example.test',member:false}],draftBeer:true},{entryId:'demo-entry'});
 return api;
}
