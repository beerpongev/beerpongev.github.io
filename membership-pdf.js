// Vollständig lokale PDF-Erstellung: keine Antragsdaten verlassen dabei das Gerät.
import { PDFDocument, rgb } from './vendor/pdf-lib.esm.min.js';
import fontkit from './vendor/fontkit.es.min.js';
import {annualFee} from './pricing.js';
import {currentDesign,designById} from './themes.js';
import {normalizeMembershipDeclarations,STORAGE_ACKNOWLEDGEMENT,WHATSAPP_YES,WHATSAPP_NO} from './membership-notices.js';

const W=595.28,H=841.89,M=44,CW=W-2*M;
let fonts;const logos=new Map();
const read=async path=>{const r=await fetch(new URL(path,import.meta.url));if(!r.ok)throw new Error('PDF-Datei konnte nicht geladen werden: '+path);return new Uint8Array(await r.arrayBuffer());};
export async function preloadMembershipPDF(designId=currentDesign().id){const design=designById(designId);fonts??=Promise.all([read('./vendor/fonts/NotoSans-Regular.ttf'),read('./vendor/fonts/NotoSans-Bold.ttf')]).catch(error=>{fonts=null;throw error;});if(!logos.has(design.id))logos.set(design.id,read('./'+design.logo).catch(error=>{logos.delete(design.id);throw error;}));const [typefaces,logo]=await Promise.all([fonts,logos.get(design.id)]);return [...typefaces,logo];}
export const pdfDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value??'')?value.split('-').reverse().join('.'):String(value??'');
export function membershipFilename(data){return 'Mitgliedsantrag-'+[data.firstName,data.lastName].join('-').normalize('NFKC').replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,100)+'.pdf';}

export async function createMembershipPDF(data,signatures){
  // Das beim Start gewählte Design bleibt für das gesamte Dokument konsistent.
  const declarations=normalizeMembershipDeclarations(data.declarations);
  const design=currentDesign(),colors=design.pdf,ink=rgb(...colors.ink),muted=rgb(...colors.muted),red=rgb(...colors.accent),cream=rgb(...colors.surface),line=rgb(...colors.line);
  const fee=new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(annualFee((data.requestedJoined||data.applicationDate).slice(0,4))/100);
  const [regular,bold,logoBytes]=await preloadMembershipPDF(design.id);
  const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
  const font=await pdf.embedFont(regular,{subset:true}),strong=await pdf.embedFont(bold,{subset:true}),logo=await pdf.embedPng(logoBytes);
  pdf.setTitle('Mitgliedsantrag – Beerpong Academy e. V.');pdf.setAuthor('Beerpong Academy e. V.');pdf.setSubject('Mitgliedsantrag und Einzugsermächtigung');pdf.setCreator('Beerpong Academy Turnier-App');pdf.setLanguage('de-DE');
  let page,y,title,subtitle;
  const text=(value,x,top,size=10,f=font,color=ink)=>page.drawText(String(value),{x,y:top-size,size,font:f,color});
  // Bricht auch lange E-Mail-Adressen und Namen um; Angaben werden nie abgeschnitten.
  const wrap=(value,width,size=10,f=font)=>{
    const result=[];for(const paragraph of String(value??'').split('\n')){let row='';for(const word of paragraph.split(/\s+/)){if(!word)continue;const candidate=row?row+' '+word:word;if(f.widthOfTextAtSize(candidate,size)<=width){row=candidate;continue;}if(row){result.push(row);row='';}for(const char of word){if(row&&f.widthOfTextAtSize(row+char,size)>width){result.push(row);row='';}row+=char;}}result.push(row);}return result;
  };
  const newPage=()=>{page=pdf.addPage([W,H]);if(design.id==='legacy'){const logoWidth=166,logoHeight=logoWidth*logo.height/logo.width;page.drawImage(logo,{x:W-M-logoWidth,y:H-25-logoHeight,width:logoWidth,height:logoHeight});page.drawLine({start:{x:M,y:H-132},end:{x:W-M,y:H-132},thickness:.6,color:line});}else{page.drawRectangle({x:0,y:H-132,width:W,height:132,color:cream});page.drawImage(logo,{x:W-M-84,y:H-112,width:84,height:84});}text('BEERPONG ACADEMY e. V.',M,H-31,10,strong);text(title,M,H-56,23,strong);text(subtitle,M,H-94,10,font,muted);page.drawRectangle({x:M,y:H-133,width:48,height:3,color:red});y=H-159;};
  const space=height=>{if(y-height<58)newPage();};
  const paragraph=(value,size=10)=>{for(const row of wrap(value,CW,size)){space(size*1.5);text(row,M,y,size);y-=size*1.5;}y-=8;};
  const heading=value=>{space(38);text(value,M,y,13,strong);y-=25;};
  const fields=items=>{const gap=18,width=(CW-gap*(items.length-1))/items.length;const rows=items.map(([,v])=>wrap(v||'—',width-16,10));const height=Math.max(...rows.map(r=>r.length))*15+30;space(height+9);items.forEach(([label],i)=>{const x=M+i*(width+gap);page.drawRectangle({x,y:y-height,width,height,color:cream});text(label,x+8,y-7,8,strong,muted);rows[i].forEach((row,j)=>text(row,x+8,y-23-j*15,10));});y-=height+7;};
  const signature=async(label,place,date,png)=>{
    space(154);fields([['Ort',place],['Datum',pdfDate(date)]]);text(label,M,y,9,strong);y-=17;
    const image=await pdf.embedPng(png),boxW=280,boxH=78,scale=Math.min(boxW/image.width,boxH/image.height);
    page.drawImage(image,{x:M,y:y-boxH,width:image.width*scale,height:image.height*scale});y-=boxH+3;page.drawLine({start:{x:M,y},end:{x:M+boxW,y},thickness:.7,color:line});y-=22;
  };
  title='Mitgliedsantrag';subtitle='Persönliche Angaben und Satzungsanerkennung';newPage();
  heading('01  Persönliche Angaben');
  fields([['Vorname',data.firstName],['Nachname',data.lastName]]);
  fields([['Geburtsdatum',pdfDate(data.birthDate)],['Beruf (optional)',data.occupation],...(data.requestedJoined?[['Gewünschter Eintritt',pdfDate(data.requestedJoined)]]:[])]);
  fields([['Straße und Hausnummer',data.street]]);
  fields([['Postleitzahl',data.postalCode],['Wohnort',data.city]]);
  fields([['E-Mail',data.email],['Telefon',data.phone]]);
  heading('02  Mitgliedschaft');
  paragraph(`Jahresbeitrag: ${fee}. Der volle Beitrag ist ab dem bestätigten Eintrittsjahr fällig, auch bei Eintritt am 31.12. Einen rückwirkenden Eintritt prüft der Vorstand.`);
  paragraph('Hiermit beantrage ich die Mitgliedschaft im Beerpongverein Beerpong Academy e.V. Mit meiner Unterschrift erkenne ich die Satzung des Beerpong Academy e.V. in der aktuell gültigen Fassung an. Die Mitgliedschaft im Verein ist fortlaufend, ein Austritt kann nur zum Ende des Kalenderjahres unter Einhaltung einer Kündigungsfrist von 3 Monaten erfolgen.');
  paragraph('Ich bestätige, die aktuell gültige Satzung erhalten zu haben und die vorstehenden Erklärungen anzuerkennen.');
  await signature('Unterschrift zum Mitgliedsantrag',data.applicationPlace,data.applicationDate,signatures.application);

  title='Einzugsermächtigung';subtitle='Mitgliedsbeitrag · '+fee+' pro Jahr';newPage();
  fields([['Antragstellende Person',[data.firstName,data.lastName].join(' ')]]);
  heading('03  Bankverbindung');
  fields([['Kontoinhaber',data.accountHolder||[data.firstName,data.lastName].join(' ')]]);
  fields([['Kreditinstitut',data.bank]]);
  fields([['IBAN',data.iban.replace(/\s/g,'').toUpperCase().match(/.{1,4}/g)?.join(' ')??'']]);
  heading('04  Ermächtigung');
  paragraph('Hiermit ermächtige ich den Beerpong Academy e.V., den zu entrichtenden Mitgliedsbeitrag zu Lasten des oben angeführten Kontos bei Fälligkeit abzubuchen.');
  paragraph(`Der Beitrag im gewünschten Eintrittsjahr beträgt ${fee}. Der erste Beitrag wird zum Anfang des Monats nach Antragstellung fällig. Danach werden die Beiträge am Anfang jedes Jahres fällig. Es gilt der vom Verein für das jeweilige Kalenderjahr festgelegte Jahresbeitrag.`);
  paragraph('Die Einzugsermächtigung kann jederzeit schriftlich widerrufen werden. Bei fehlender Deckung des Kontos besteht seitens des kontoführenden Kreditinstituts keine Verpflichtung zur Einlösung. Entstehende Gebühren gehen zu meinen Lasten.');
  paragraph('Ich bestätige die Einzugsermächtigung und unterschreibe als Kontoinhaber.');
  await signature('Unterschrift zur Einzugsermächtigung',data.debitPlace,data.debitDate,signatures.debit);
  if(declarations){
    title='Datenschutz';subtitle='Bestätigungen zum Mitgliedsantrag · Textversion '+declarations.version;newPage();
    heading('05  Online-Speicherung');
    paragraph('Kenntnisnahme ausdrücklich bestätigt: '+STORAGE_ACKNOWLEDGEMENT);
    for(const section of declarations.privacyText.split('\n\n'))paragraph(section,9);
    title='Kommunikation';subtitle='WhatsApp-Auswahl zum Mitgliedsantrag · Textversion '+declarations.version;newPage();
    heading('06  Freiwillige WhatsApp-Einladung');
    paragraph(declarations.whatsappChoice==='yes'?WHATSAPP_YES:WHATSAPP_NO,11);
    paragraph(declarations.whatsappText,9);
    paragraph('Datenschutzhinweise von WhatsApp: https://www.whatsapp.com/legal/privacy-policy-eea',9);
    paragraph('Die Auswahl wurde mit diesem Online-Antrag abgegeben. Das tatsächliche Eingangsdatum wird bei der Übermittlung serverseitig am Antrag gespeichert. Die ursprüngliche Erklärung dokumentiert keine späteren Widerrufe.');
  }
  const pages=pdf.getPages();pages.forEach((p,i)=>{page=p;page.drawLine({start:{x:M,y:43},end:{x:W-M,y:43},thickness:.6,color:line});text('Beerpong Academy e. V. · beerpongacademy@gmail.com',M,33,8,font,muted);const label=`${i+1} / ${pages.length}`;text(label,W-M-font.widthOfTextAtSize(label,8),33,8,font,muted);});
  return pdf.save();
}
