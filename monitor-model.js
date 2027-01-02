import * as E from './engine.js';

export const MONITOR_STATUS=Object.freeze({free:'Frei',open:'Bitte zum Tisch',preparing:'In Vorbereitung',playing:'Spiel läuft',draining:'Läuft aus',disabled:'Nicht bespielbar'});
/** Die Anzeige übernimmt ausschließlich öffentliche Felder und die gemeinsame Turnierwertung. */
export function monitorSnapshot(state){
 if(!state)return null;
 const teams=new Map(state.teams.map(t=>[t.id,t.name])),games=E.phaseMatches(state);
 const game=m=>({id:m.id,number:E.groupGameNumber(m),label:E.gameLabel(m),a:teams.get(m.a)??'Team offen',b:teams.get(m.b)??'Team offen',table:m.table||0,status:m.status});
 const count=Math.min(32,Math.max(state.tableCount,...games.filter(m=>!state.results[m.id]&&m.status==='playing').map(m=>m.table)));
 const tables=Array.from({length:count},(_,i)=>{const number=i+1,current=E.activeAtTable(state,number);return{number,status:E.tableStatus(state,number),current:current?game(current):null,upcoming:E.tableQueue(state,number).filter(m=>m.status==='queued').map(game)};});
 const groupMatches=E.phaseMatches(state,'group');
 const groups=E.GROUPS.map(name=>{
  const rows=E.standings(state,name),matches=groupMatches.filter(m=>m.group===name),finished=matches.filter(m=>state.results[m.id]).length,complete=matches.length>0&&finished===matches.length,tied=rows.some(r=>r.tied);
  return{name,finished,total:matches.length,complete,tied,rows:rows.map((r,i)=>({id:r.id,name:r.name,position:i+1,played:r.played,points:r.points,diff:r.diff,tied:r.tied,qualified:complete&&!tied&&i<2}))};
 }).filter(g=>g.rows.length);
 const assigned=tables.flatMap(t=>[...(['open','preparing'].includes(t.current?.status)?[{...t.current,position:0}]:[]),...t.upcoming.map((g,i)=>({...g,position:i+1}))]).sort((a,b)=>a.position-b.position||a.table-b.table);
 return{phase:state.phase,phaseLabel:E.LABELS[state.phase]??'Turnier',title:state.title,tables,groups,assigned,unassigned:games.filter(m=>!state.results[m.id]&&!m.table&&!m.held).map(game),held:games.filter(m=>!state.results[m.id]&&m.held).length,finished:games.filter(m=>state.results[m.id]).length,total:games.length};
}
/** Standard: eine Zeile. Optionales 720×576-Profil: bis zu drei Tische in zwei Reihen. */
export function monitorLayout(tableCount,width,height,profile='standard'){
 const compact=profile==='720x576',columns=Math.min(Math.max(1,tableCount),compact?3:8,Math.max(1,Math.floor((width-32)/190))),rows=compact&&tableCount>columns&&height>=200?2:1,capacity=columns*rows;
 return{columns,rows,capacity,pages:Math.max(1,Math.ceil(tableCount/capacity))};
}
/** Zugeordnete Spiele bleiben vorrangig sichtbar; freie Plätze zeigen weitere unzugeordnete Paarungen. */
export function monitorGamesPage(view,page,capacity){
 const assignedPages=Math.max(1,Math.ceil(view.assigned.length/capacity)),assigned=view.assigned.slice(page%assignedPages*capacity,(page%assignedPages+1)*capacity),free=capacity-assigned.length;
 const unassignedPages=free?Math.max(1,Math.ceil(view.unassigned.length/free)):1,offset=free?(Math.floor(page/assignedPages)%unassignedPages)*free:0;
 return{games:[...assigned,...view.unassigned.slice(offset,offset+free)],pages:assignedPages*unassignedPages};
}
