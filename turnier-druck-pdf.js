import {PDFDocument,rgb} from './vendor/pdf-lib.esm.min.js';
import fontkit from './vendor/fontkit.es.min.js';

const W=841.89,H=595.276,M=34,U=W-2*M,TOP=H-104,BOTTOM=34;
const red=rgb(.69,.094,.094),ink=rgb(.06,.06,.06),gray=rgb(.4,.4,.4),line=rgb(.78,.78,.78),soft=rgb(.96,.96,.96);
/** Alle Abschnitte stammen aus demselben, vor Beginn des Downloads erfassten Sportstand. */
export async function createTournamentPrintPDF(view,{title='Beerpong-Turnier',subtitle='',logo='brand/legacy/logo.png',sections=['groups','games','bracket'],demo=false,warning=''}={}){
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);pdf.setTitle(title+' · Turnierstand');pdf.setAuthor('Beerpong Academy e.V.');pdf.setLanguage('de-DE');
 const read=async path=>{const response=await fetch(path);if(!response.ok)throw Error('Die Druckvorlage konnte nicht vollständig geladen werden. Bitte Verbindung prüfen.');return response.arrayBuffer();};
 const [regularBytes,boldBytes,logoBytes]=await Promise.all([read('./vendor/fonts/NotoSans-Regular.ttf'),read('./vendor/fonts/NotoSans-Bold.ttf'),read(logo)]);
 const normal=await pdf.embedFont(regularBytes,{subset:true}),bold=await pdf.embedFont(boldBytes,{subset:true}),image=await pdf.embedPng(logoBytes);
 const width=(s,size,font=normal)=>font.widthOfTextAtSize(String(s),size);
 const wrap=(value,size,max,font=normal)=>{const rows=[];for(const paragraph of String(value).split('\n')){let row='';const tokens=[];for(const word of paragraph.split(/\s+/).filter(Boolean)){if(width(word,size,font)<=max)tokens.push(word);else{let part='';for(const char of word){if(part&&width(part+char,size,font)>max){tokens.push(part);part=char;}else part+=char;}if(part)tokens.push(part);}}for(const word of tokens){const candidate=row?row+' '+word:word;if(width(candidate,size,font)>max&&row){rows.push(row);row=word;}else row=candidate;}rows.push(row);}return rows;};
 const draw=(p,s,x,y,size=9,font=normal,color=ink)=>p.drawText(String(s),{x,y,size,font,color});
 const rule=(p,x,y,w)=>p.drawLine({start:{x,y},end:{x:x+w,y},thickness:.5,color:line});
 function page(label){
  const p=pdf.addPage([W,H]);p.drawRectangle({x:0,y:0,width:W,height:H,color:rgb(1,1,1)});for(const y of [H-21,20])p.drawRectangle({x:M,y,width:U,height:3,color:red});
  const lw=image.width/image.height>1.5?92:46,lh=lw*image.height/image.width;p.drawImage(image,{x:M,y:H-37-lh,width:lw,height:lh});
  const heading=title+' · '+label;let size=17;while(width(heading,size,bold)>U-110&&size>9)size-=.25;
  draw(p,heading,M+110,H-48,size,bold);const meta=(demo?'DEMO · ':'')+subtitle;wrap(meta,8,U-110).slice(0,2).forEach((s,i)=>draw(p,s,M+110,H-65-i*11,8,normal,gray));
  if(warning)draw(p,warning,M,H-93,8,bold,red);
  draw(p,'Seite '+pdf.getPageCount(),W-M-34,25,7,normal,gray);return p;
 }
 if(sections.includes('groups')){
  const p=page('Gruppenstände'),gap=12,cw=(U-gap)/2,ch=(TOP-BOTTOM-3*gap)/4;
  for(const [index,g]of view.groups.entries()){
   const x=M+(index%2)*(cw+gap),top=TOP-Math.floor(index/2)*(ch+gap),bottom=top-ch;
   p.drawRectangle({x,y:bottom,width:cw,height:ch,borderColor:line,borderWidth:.6});
   draw(p,'Gruppe '+g.name+' · '+g.finished+'/'+g.total+' Spiele',x+8,top-15,11,bold);
   const teamWidth=cw-132;let size=10.3,rows;
   while(size>=8){rows=g.rows.map(r=>({...r,lines:wrap(r.name,size,teamWidth)}));const required=rows.reduce((n,r)=>n+Math.max(14,r.lines.length*size*1.1+2),0);if(required<=ch-42)break;size-=.2;}
   for(const [label,offset]of [['Pl.',8],['Team',32],['Sp.',cw-92],['Pkt.',cw-62],['Diff.',cw-32]])draw(p,label,x+offset,top-29,8,bold,gray);
   rule(p,x+7,top-33,cw-14);let y=top-46;
   for(const r of rows){const rowHeight=Math.max(14,r.lines.length*size*1.1+2);draw(p,r.position+(r.tied?'*':''),x+8,y,9);r.lines.forEach((s,i)=>draw(p,s,x+32,y-i*size*1.1,size));draw(p,r.played,x+cw-87,y,9);draw(p,r.points,x+cw-57,y,9,bold);draw(p,(r.diff>0?'+':'')+r.diff,x+cw-30,y,9);y-=rowHeight;}
   if(g.tied)draw(p,'* Entscheidung der Spielleitung noch offen.',x+8,bottom+5,7.2,bold,red);else if(g.decision)draw(p,'Gruppenentscheidung berücksichtigt.',x+8,bottom+5,7.2,normal,gray);
   if(!g.rows.length)draw(p,'Noch keine Teams zugeordnet.',x+8,top-48,9,normal,gray);
  }
 }
 if(sections.includes('games')){
  let p,y;const columns=[.04,.13,.34,.23,.09,.17].map(n=>n*U),xs=[M];for(const w of columns.slice(0,-1))xs.push(xs.at(-1)+w);
  const tableHead=()=>{p.drawRectangle({x:M,y:y-18,width:U,height:19,color:soft});['Nr.','Gruppe / Runde','Team A – Team B','Sieger','Restbecher','Status / Tisch'].forEach((s,i)=>draw(p,s,xs[i]+4,y-11,7.5,bold));y-=24;};
  const newPage=()=>{p=page('Spielplan & Ergebnisse');y=TOP;draw(p,view.finished+' von '+view.games.length+' Spielen beendet. Freie Ergebnisfelder können auf Papier ergänzt werden.',M,y,8,normal,gray);y-=17;if(view.planned){draw(p,'Gruppenphase noch nicht gestartet: Paarungen aus der aktuellen Gruppeneinteilung abgeleitet.',M,y,8,normal,gray);y-=15;}tableHead();};
  newPage();let phase='';
  for(const g of view.games){
   const values=[g.number,g.group?'Gruppe '+g.group:g.label,g.a+' – '+g.b,g.winner||'________________',g.cups===null?'______':g.cups+(g.overtime?' (V)':''),g.status+(g.table?'\nTisch '+g.table:'')];
   const rows=values.map((v,i)=>wrap(v,8.5,columns[i]-8)),rowHeight=Math.max(...rows.map(r=>r.length))*10.2+8,phaseHeight=g.phase!==phase?21:0;
   if(y-rowHeight-phaseHeight<BOTTOM+17)newPage();
   if(g.phase!==phase){phase=g.phase;draw(p,({group:'Gruppenphase',r16:'Achtelfinale',quarter:'Viertelfinale',semi:'Halbfinale',final:'Finalspiele'})[phase],M+4,y-11,10,bold,red);y-=21;}
   rows.forEach((column,i)=>column.forEach((s,n)=>draw(p,s,xs[i]+4,y-10-n*10.2,8.5)));y-=rowHeight;rule(p,M,y+2,U);
  }
  if(!view.games.length)draw(p,view.planningIssue||'Noch keine Paarungen vorhanden.',M,y-14,10);
  draw(p,'Restbecher = übrige Becher des Verlierers; nach Verlängerung immer 1. V = Verlängerung.',M,31,7.5,normal,gray);
 }
 if(sections.includes('bracket')){
  const p=page('Turnierbaum'),gap=17,cw=(U-3*gap)/4,top=TOP-21,bottom=BOTTOM+2,available=top-bottom;
  draw(p,'> = Sieger. Freie Teilnehmerplätze ergeben sich aus dem angegebenen Gruppenplatz bzw. der vorherigen Runde.',M,TOP+1,8,normal,gray);
  const centers=[];centers[0]=Array.from({length:8},(_,i)=>top-(i+.5)*(available/8));centers[1]=Array.from({length:4},(_,i)=>(centers[0][i*2]+centers[0][i*2+1])/2);centers[2]=Array.from({length:2},(_,i)=>(centers[1][i*2]+centers[1][i*2+1])/2);centers[3]=[(centers[2][0]+centers[2][1])/2,bottom+45];
  for(let col=0;col<3;col++)for(let pair=0;pair<centers[col].length/2;pair++){
   const x=M+col*(cw+gap)+cw,mid=x+gap/2,a=centers[col][pair*2],b=centers[col][pair*2+1],to=centers[col+1][pair];
   for(const y of [a,b])p.drawLine({start:{x,y},end:{x:mid,y},thickness:.6,color:line});p.drawLine({start:{x:mid,y:a},end:{x:mid,y:b},thickness:.6,color:line});p.drawLine({start:{x:mid,y:to},end:{x:x+gap,y:to},thickness:.6,color:line});
  }
  for(const [col,round]of view.rounds.entries()){
   const x=M+col*(cw+gap);draw(p,round.label,x,TOP-13,10,bold,red);
   for(const [index,g]of round.games.entries()){
    const height=col===0?available/8-5:65,center=centers[col][index],y=center+height/2;
    p.drawRectangle({x,y:y-height,width:cw,height,borderColor:gray,borderWidth:.6,color:rgb(1,1,1)});
    let size=9.4,a,b;while(size>=7){a=wrap((g.result?.winner==='a'?'> ':'')+g.a,size,cw-12);b=wrap((g.result?.winner==='b'?'> ':'')+g.b,size,cw-12);if((a.length+b.length)*size*1.1+20<=height)break;size-=.2;}
    draw(p,g.short,x+6,y-10,7,normal,gray);let ty=y-21;
    for(const text of [...a,...b]){draw(p,text,x+6,ty,size);ty-=size*1.1;}
    draw(p,g.result?g.result.cups+' Restbecher'+(g.result.overtime?' · Verl.':''):'Sieger: __________________',x+6,y-height+5,7,normal,gray);
   }
  }
 }
 if(!pdf.getPageCount())throw Error('Bitte mindestens einen Abschnitt auswählen.');
 return pdf.save();
}
