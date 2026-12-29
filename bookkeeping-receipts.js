// PDF copies are created on this device. Stored original receipts are never overwritten.
const MAX_SOURCE=10*1024*1024,MAX_OUTPUT=50*1024*1024,MAX_PIXELS=40000000,MAX_PAGES=25;
const safeName=(value,max=48)=>String(value||'').replace(/ß/g,'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,max).replace(/-+$/,'');
export function receiptPDFName(entry,file,index=0,owner='Verein'){
 if(entry&&Number.isSafeInteger(entry.id)&&entry.id>0){
  const date=/^\d{4}-\d{2}-\d{2}$/.test(entry.date||'')?entry.date:'Datum-offen';
  return 'BPA-B'+String(entry.id).padStart(5,'0')+'-'+String(index+1).padStart(2,'0')+'_'+date+'_'+(safeName(owner,24)||'Verein')+'_'+(safeName(entry.text)||'Beleg')+'.pdf';
 }
 const title=file?.title||String(file?.originalName||'Beleg').replace(/\.[^.]+$/,'');
 return 'BPA-Beleg-unzugeordnet_'+(safeName(title,52)||'Beleg')+'_'+(safeName(file?.id||file?.hash,12)||String(index+1).padStart(2,'0'))+'.pdf';
}
export function jpegOrientation(bytes){
 if(!(bytes instanceof Uint8Array)||bytes[0]!==255||bytes[1]!==216)return 1;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let pos=2;
 while(pos+4<=bytes.length){
  if(bytes[pos]!==255)return 1;const marker=bytes[pos+1];pos+=2;
  if(marker===217||marker===218)return 1;if(marker===255){pos--;continue;}if(marker===1||marker>=208&&marker<=215)continue;
  const length=view.getUint16(pos);if(length<2||pos+length>bytes.length)return 1;
  if(marker===225&&length>=16&&String.fromCharCode(...bytes.slice(pos+2,pos+8))==='Exif\0\0'){
   const base=pos+8,end=pos+length,order=view.getUint16(base),little=order===0x4949;
   if(order!==0x4949&&order!==0x4d4d||base+8>end||view.getUint16(base+2,little)!==42)return 1;
   const directory=base+view.getUint32(base+4,little);if(directory<base||directory+2>end)return 1;
   const count=view.getUint16(directory,little);
   for(let i=0;i<count;i++){
    const at=directory+2+i*12;if(at+12>end)return 1;
    if(view.getUint16(at,little)===274&&view.getUint16(at+2,little)===3&&view.getUint32(at+4,little)===1){const orientation=view.getUint16(at+8,little);return orientation>=1&&orientation<=8?orientation:1;}
   }
  }
  pos+=length;
 }
 return 1;
}
export function receiptImageLayout(width,height,orientation=1){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>20000||height>20000||width*height>MAX_PIXELS)throw Error('Das Belegbild ist für die PDF-Umwandlung zu groß. Das gespeicherte Original bleibt verfügbar.');
 if(!Number.isInteger(orientation)||orientation<1||orientation>8)throw Error('Bildausrichtung ungültig.');
 const swapped=orientation>=5,w=swapped?height:width,h=swapped?width:height,landscape=w/h>1.3,pageWidth=landscape?841.89:595.28,pageHeight=landscape?595.28:841.89,margin=18,usableWidth=pageWidth-2*margin,usableHeight=pageHeight-2*margin;
 const widthScale=usableWidth/w,scale=h*widthScale<=usableHeight*1.5?Math.min(widthScale,usableHeight/h):widthScale,pages=Math.max(1,Math.ceil((h*scale-0.01)/usableHeight));
 if(pages>MAX_PAGES)throw Error('Das Belegbild würde mehr als25 PDF-Seiten ergeben. Bitte das Original in einzelne Belege aufteilen.');
 const matrices={1:[1,0,0,1,0,0],2:[-1,0,0,1,width,0],3:[-1,0,0,-1,width,height],4:[1,0,0,-1,0,height],5:[0,-1,-1,0,height,width],6:[0,-1,1,0,0,width],7:[0,1,1,0,0,0],8:[0,1,-1,0,height,0]};
 return{pageWidth,pageHeight,margin,usableWidth,usableHeight,scale,pages,width:w,height:h,matrix:matrices[orientation]};
}
async function webPAsPNG(bytes){
 let bitmap,url;
 try{
  const blob=new Blob([bytes],{type:'image/webp'});
  if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(blob,{imageOrientation:'from-image'});
  else{url=URL.createObjectURL(blob);bitmap=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('WebP-Bild konnte nicht gelesen werden.'));image.src=url;});}
  const width=bitmap.width||bitmap.naturalWidth,height=bitmap.height||bitmap.naturalHeight;receiptImageLayout(width,height);
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const context=canvas.getContext('2d');if(!context)throw Error('PDF-Umwandlung wird in diesem Browser nicht unterstützt.');context.drawImage(bitmap,0,0);
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=1;
  if(!png)throw Error('Das WebP-Bild konnte nicht für die PDF-Ausgabe vorbereitet werden.');return new Uint8Array(await png.arrayBuffer());
 }finally{bitmap?.close?.();if(url)URL.revokeObjectURL(url);}
}
export async function createReceiptPDF(file){
 const bytes=file?.bytes;
 if(!(bytes instanceof Uint8Array)||bytes.length<5||bytes.length>MAX_SOURCE)throw Error('Bitte einen gültigen Beleg bis10 MB verwenden.');
 if(String.fromCharCode(...bytes.slice(0,5))==='%PDF-')return{bytes,mime:'application/pdf',converted:false};
 const png=bytes.length>=24&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255,webp=bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 if(!png&&!jpeg&&!webp)throw Error('Dieser Beleg kann nicht als PDF ausgegeben werden. Unterstützt sind PDF, JPG, PNG und WebP.');
 if(png){const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);receiptImageLayout(view.getUint32(16),view.getUint32(20));}
 const lib=await import('./vendor/pdf-lib.esm.min.js'),pdf=await lib.PDFDocument.create(),prepared=webp?await webPAsPNG(bytes):bytes,image=jpeg?await pdf.embedJpg(prepared):await pdf.embedPng(prepared),layout=receiptImageLayout(image.width,image.height,jpeg?jpegOrientation(bytes):1);
 const [a,b,c,d,e,f]=layout.matrix,k=layout.scale,fullHeight=layout.height*k;
 pdf.setTitle('Beleg');pdf.setCreator('Beerpong Academy e. V.');
 for(let i=0;i<layout.pages;i++){
  const page=pdf.addPage([layout.pageWidth,layout.pageHeight]),x=(layout.pageWidth-layout.width*k)/2,y=layout.pages===1?(layout.pageHeight-fullHeight)/2:layout.pageHeight-layout.margin-fullHeight+i*layout.usableHeight;
  page.pushOperators(lib.pushGraphicsState(),lib.rectangle(layout.margin,layout.margin,layout.usableWidth,layout.usableHeight),lib.clip(),lib.endPath(),lib.concatTransformationMatrix(k*a,k*b,k*c,k*d,x+k*e,y+k*f));
  page.drawImage(image,{x:0,y:0,width:image.width,height:image.height});page.pushOperators(lib.popGraphicsState());
 }
 const output=await pdf.save();if(output.length>MAX_OUTPUT)throw Error('Die erzeugte PDF ist größer als50 MB. Das Original bleibt verfügbar.');
 return{bytes:output,mime:'application/pdf',converted:true,pages:layout.pages};
}
