import * as E from './engine.js';

const seeds=['A1','B2','C1','D2','E1','F2','G1','H2','B1','A2','D1','C2','F1','E2','H1','G2'];
/** Öffentliche Sportdaten; keine Mitglieder-, Konto- oder Zahlungsdaten im Ausdruck. */
export function tournamentPrintModel(state){
 if(!state)return null;
 const names=new Map(state.teams.map(t=>[t.id,t.name])),name=id=>names.get(id)||'Team noch offen';
 let schedule=state,planned=false,planningIssue='';
 if(state.phase==='setup')try{schedule=E.startGroups(state);planned=true;}catch{planningIssue='Paarungen können erst aus einer vollständigen Gruppeneinteilung abgeleitet werden.';}
 const groupMatches=E.phaseMatches(schedule,'group');
 const groups=E.GROUPS.map(group=>{
  const rows=E.standings(schedule,group),games=groupMatches.filter(m=>m.group===group),finished=games.filter(m=>schedule.results[m.id]).length,complete=games.length>0&&finished===games.length;
  return{name:group,finished,total:games.length,complete,tied:complete&&rows.some(r=>r.tied),decision:state.decisions[group]?.reason||'',rows:rows.map((r,i)=>({name:r.name,id:r.id,position:i+1,played:r.played,won:r.won,points:r.points,diff:r.diff,tied:complete&&r.tied}))};
 });
 const groupByName=new Map(groups.map(g=>[g.name,g]));
 const seeded=seed=>{const group=groupByName.get(seed[0]);return group?.complete&&!group.tied?group.rows[Number(seed[1])-1]?.name||`${seed[1]}. Gruppe ${seed[0]}`:`${seed[1]}. Gruppe ${seed[0]}`;};
 const resolve=(node,kind='winner')=>node.match&&node.result?name(kind==='winner'?E.winnerId(node.match,node.result):E.loserId(node.match,node.result)):`${kind==='winner'?'Sieger':'Verlierer'} ${node.short}`;
 function node(id,label,short,a,b){const match=state.matches[id],result=state.results[id];return{id,label,short,match:match?{id:match.id,a:match.a,b:match.b}:null,result:result?{winner:result.winner,cups:E.cupMargin(result),overtime:!!result.overtime}:null,a:match?name(match.a):a,b:match?name(match.b):b};}
 const r16=Array.from({length:8},(_,i)=>node('r16-'+(i+1),'Achtelfinale '+(i+1),'AF '+(i+1),seeded(seeds[i*2]),seeded(seeds[i*2+1])));
 const quarter=Array.from({length:4},(_,i)=>node('quarter-'+(i+1),'Viertelfinale '+(i+1),'VF '+(i+1),resolve(r16[i*2]),resolve(r16[i*2+1])));
 const semi=Array.from({length:2},(_,i)=>node('semi-'+(i+1),'Halbfinale '+(i+1),'HF '+(i+1),resolve(quarter[i*2]),resolve(quarter[i*2+1])));
 const final=node('final-1','Finale','Finale',resolve(semi[0]),resolve(semi[1]));
 const bronze=node('bronze-1','Spiel um Platz 3','Platz 3',resolve(semi[0],'loser'),resolve(semi[1],'loser'));
 const rounds=[{id:'r16',label:'Achtelfinale',games:r16},{id:'quarter',label:'Viertelfinale',games:quarter},{id:'semi',label:'Halbfinale',games:semi},{id:'final',label:'Finale & Platz 3',games:[final,bronze]}];
 const games=['group','r16','quarter','semi','final'].flatMap(phase=>E.phaseMatches(schedule,phase)).map((m,index)=>{const r=schedule.results[m.id];return{id:m.id,number:index+1,phase:m.phase,group:m.group,label:m.label,a:name(m.a),b:name(m.b),table:m.table||0,status:r?'Beendet':planned?'Noch nicht gestartet':m.status==='playing'?'Spiel läuft':m.status==='preparing'?'Im Aufbau':m.status==='open'?'Zum Tisch':m.held?'Zurückgestellt':'Noch offen',winner:r?name(E.winnerId(m,r)):'',cups:r?E.cupMargin(r):null,overtime:!!r?.overtime};});
 return{phase:state.phase,phaseLabel:E.LABELS[state.phase],groups,games,rounds,planned,planningIssue,finished:games.filter(g=>g.winner).length};
}
