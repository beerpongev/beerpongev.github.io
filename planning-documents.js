/** Aushänge verwenden ausschließlich die freigegebenen Verkaufsfelder; niemals Einkaufs-/Inventardaten. */
let assets;
async function load(){if(!assets)assets=(async()=>{const[lib,fontkit,...bytes]=await Promise.all([import('./vendor/pdf-lib.esm.min.js'),import('./vendor/fontkit.es.min.js'),...['vendor/fonts/NotoSans-Regular.ttf','vendor/fonts/NotoSans-Bold.ttf','brand/legacy/logo.png','brand/legacy/website-qr.png'].map(async url=>{const r=await fetch(url);if(!r.ok)throw Error('PDF-Dateien sind noch nicht vollständig geladen. Bitte online erneut versuchen.');return new Uint8Array(await r.arrayBuffer());})]);return{lib,fontkit:fontkit.default||fontkit,bytes};})().catch(e=>{assets=null;throw e;});return assets;}
export async function createPlanningPoster(kind,plan){
 if(!['qr','drinks'].includes(kind))throw Error('Unbekannter Aushang.');if(kind==='drinks'&&!plan?.sales?.length)throw Error('Bitte zuerst die Verkaufspreise für den Aushang ergänzen.');
 const {lib,fontkit,bytes}=await load(),doc=await lib.PDFDocument.create();doc.registerFontkit(fontkit);const normal=await doc.embedFont(bytes[0],{subset:true}),bold=await doc.embedFont(bytes[1],{subset:true}),logo=await doc.embedPng(bytes[2]);
 const W=595.28,H=841.89,M=52,right=W-M,black=lib.rgb(0,0,0),gray=lib.rgb(.34,.34,.34),red=lib.rgb(176/255,24/255,24/255),line=lib.rgb(.84,.84,.84);let page,y,group;
 function center(text,baseline,size,font=normal,color=black){page.drawText(text,{x:(W-font.widthOfTextAtSize(text,size))/2,y:baseline,size,font,color});}
 function rule(baseline){page.drawLine({start:{x:M,y:baseline},end:{x:right,y:baseline},thickness:.6,color:line});}
 function fresh(){
  page=doc.addPage([W,H]);page.drawRectangle({x:44,y:H-31,width:W-88,height:4,color:red});page.drawRectangle({x:44,y:27,width:W-88,height:4,color:red});
  const width=kind==='drinks'?240:360,height=width*logo.height/logo.width,referenceHeight=360*logo.height/logo.width;
  page.drawImage(logo,{x:(W-width)/2,y:H-50-(referenceHeight+height)/2,width,height});
  center(kind==='drinks'?'GETRÄNKE':'DEIN TURNIER. DEIN ÜBERBLICK.',607,kind==='drinks'?30:22,bold);
  if(kind==='drinks')center('beerpongev.github.io',57,11,bold,gray);
  y=560;group=null;
 }
 function wrap(value,size,width,font=normal){let lines=[],text='';for(const char of String(value)){if(char==='\n'){lines.push(text);text='';continue;}if(font.widthOfTextAtSize(text+char,size)>width&&text){const space=text.lastIndexOf(' ');if(space>text.length/2){lines.push(text.slice(0,space));text=text.slice(space+1)+char;}else{lines.push(text);text=char;}}else text+=char;}if(text)lines.push(text);return lines;}
 function section(value){
  if(group!==null)y-=5;
  const lines=wrap(value.toLocaleUpperCase('de-DE'),11,285,bold),baseline=y;
  lines.forEach((text,i)=>page.drawText(text,{x:M,y:baseline-i*16,size:11,font:bold,color:red}));
  page.drawText('MENGE',{x:385,y:baseline,size:8,font:bold,color:gray});page.drawText('PREIS',{x:right-bold.widthOfTextAtSize('PREIS',8),y:baseline,size:8,font:bold,color:gray});
  rule(baseline-(lines.length-1)*16-10);y=baseline-(lines.length-1)*16-46;group=value;
 }
 fresh();
 if(kind==='qr'){
  const qr=await doc.embedPng(bytes[3]);center('Spielplan · Live-Ergebnisse · Regeln · Vereinsseite',577,11.5,normal,gray);page.drawImage(qr,{x:(W-400)/2,y:150,width:400,height:400});center('JETZT SCANNEN',119,15,bold,red);center('beerpongev.github.io',84,21,bold);center('Mit der Handykamera öffnen – keine zusätzliche App nötig.',52,10,normal,gray);
 }else for(const item of plan.sales){
  const sectionName=String(item.group||'Getränke'),names=wrap(item.name,20,300,bold),notes=wrap(item.note||'',11,475),amount=wrap(item.amount||'',12,80),rowHeight=Math.max(names.length*24+notes.length*17,amount.length*15)+22,headingHeight=group===sectionName?0:46+(group===null?0:5)+(wrap(sectionName.toLocaleUpperCase('de-DE'),11,285,bold).length-1)*16;
  if(y-headingHeight-rowHeight<65&&group!==null)fresh();
  if(group!==sectionName)section(sectionName);
  const baseline=y,price=(item.price/100).toLocaleString('de-DE',{minimumFractionDigits:item.price%100?2:0})+' €';
  page.drawText(price,{x:right-bold.widthOfTextAtSize(price,23),y:baseline-2,size:23,font:bold,color:red});
  amount.forEach((text,i)=>page.drawText(text,{x:404-normal.widthOfTextAtSize(text,12)/2,y:baseline+3-i*15,size:12,font:normal,color:gray}));
  for(const text of names){page.drawText(text,{x:M,y,size:20,font:bold,color:black});y-=24;}
  for(const text of notes){page.drawText(text,{x:M,y,size:11,font:normal,color:gray});y-=17;}
  y=Math.min(y,baseline-amount.length*15);rule(y-2);y-=22;
 }
 doc.setTitle(kind==='qr'?'Beerpong Academy – Vereinsseite':'Beerpong Academy – Getränkepreise');doc.setAuthor('Beerpong Academy e. V.');doc.setLanguage('de-DE');doc.setCreator('Beerpong Academy Vereinsanwendung');return doc.save();
}
