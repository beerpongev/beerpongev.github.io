/** Aushänge verwenden ausschließlich die freigegebenen Verkaufsfelder; niemals Einkaufs-/Inventardaten. */
let assets;
async function load(){if(!assets)assets=(async()=>{const[lib,fontkit,...bytes]=await Promise.all([import('./vendor/pdf-lib.esm.min.js'),import('./vendor/fontkit.es.min.js'),...['vendor/fonts/NotoSans-Regular.ttf','vendor/fonts/NotoSans-Bold.ttf','brand/legacy/logo.png','brand/legacy/website-qr.png'].map(async url=>{const r=await fetch(url);if(!r.ok)throw Error('PDF-Dateien sind noch nicht vollständig geladen. Bitte online erneut versuchen.');return new Uint8Array(await r.arrayBuffer());})]);return{lib,fontkit:fontkit.default||fontkit,bytes};})().catch(e=>{assets=null;throw e;});return assets;}
export async function createPlanningPoster(kind,plan){
 if(!['qr','drinks'].includes(kind))throw Error('Unbekannter Aushang.');if(kind==='drinks'&&!plan?.sales?.length)throw Error('Bitte zuerst die Verkaufspreise für den Aushang ergänzen.');
 const {lib,fontkit,bytes}=await load(),doc=await lib.PDFDocument.create();doc.registerFontkit(fontkit);const normal=await doc.embedFont(bytes[0],{subset:true}),bold=await doc.embedFont(bytes[1],{subset:true}),logo=await doc.embedPng(bytes[2]);
 const black=lib.rgb(.06,.06,.06),gray=lib.rgb(.35,.35,.35),red=lib.rgb(.69,.09,.09);let page,y;
 function fresh(title){page=doc.addPage([595.28,841.89]);page.drawRectangle({x:36,y:798,width:523,height:4,color:red});page.drawImage(logo,{x:392,y:716,width:160,height:64});page.drawText('BEERPONG ACADEMY e.V.',{x:42,y:757,size:11,font:bold,color:gray});page.drawText(title,{x:42,y:688,size:30,font:bold,color:black});page.drawText('beerpongev.github.io',{x:42,y:30,size:10,font:normal,color:gray});y=648;}
 function wrap(value,size,width,font=normal){let lines=[],line='';for(const char of String(value)){if(char==='\n'){lines.push(line);line='';continue;}if(font.widthOfTextAtSize(line+char,size)>width&&line){const space=line.lastIndexOf(' ');if(space>line.length/2){lines.push(line.slice(0,space));line=line.slice(space+1)+char;}else{lines.push(line);line=char;}}else line+=char;}if(line)lines.push(line);return lines;}
 if(kind==='qr'){
  fresh('DEIN TURNIER. DEIN ÜBERBLICK.');const qr=await doc.embedPng(bytes[3]);page.drawText('Spielplan · Live-Ergebnisse · Regeln · Vereinsseite',{x:42,y:629,size:14,font:normal,color:gray});page.drawImage(qr,{x:132,y:242,width:330,height:330});page.drawText('JETZT SCANNEN',{x:172,y:191,size:25,font:bold,color:black});page.drawText('beerpongev.github.io',{x:187,y:153,size:18,font:normal,color:black});page.drawText('Mit der Handykamera öffnen – keine zusätzliche App nötig.',{x:91,y:106,size:12,font:normal,color:gray});
 }else{
  fresh('GETRÄNKE');let group='';for(const item of plan.sales){
   const names=wrap(item.name,18,350,bold),notes=wrap(item.note||'',11,475),needed=names.length*24+notes.length*16+46+(group!==item.group?38:0);
   if(y-needed<65){fresh('GETRÄNKE');group='';}
   if(group!==item.group){group=item.group;page.drawText(group.toLocaleUpperCase('de-DE'),{x:42,y,size:13,font:bold,color:red});y-=30;}
   const price=(item.price/100).toLocaleString('de-DE',{minimumFractionDigits:item.price%100?2:0})+' €';page.drawText(price,{x:552-bold.widthOfTextAtSize(price,20),y,size:20,font:bold,color:black});
   for(const line of names){page.drawText(line,{x:42,y,size:18,font:bold,color:black});y-=24;}
   if(item.amount){page.drawText(item.amount,{x:42,y,size:12,font:normal,color:gray});y-=21;}
   for(const line of notes){page.drawText(line,{x:42,y,size:11,font:normal,color:gray});y-=16;}y-=23;
  }
 }
 doc.setTitle(kind==='qr'?'Beerpong Academy – Vereinsseite':'Beerpong Academy – Getränkepreise');doc.setCreator('Beerpong Academy Vereinsanwendung');return doc.save();
}
