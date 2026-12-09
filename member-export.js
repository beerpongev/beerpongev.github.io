import {memberNumber,phoneNumber} from './member-format.js';

const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value??''))?String(value).split('-').reverse().join('.'):String(value??'');
/** Bewusste Spaltenauswahl: keine internen Konto-IDs, Importdaten oder Jahresbuchungen. */
export const MEMBER_EXPORT_FIELDS=Object.freeze([
 {key:'firstName',label:'Vorname',group:'Name und Kontakt'},
 {key:'lastName',label:'Nachname',group:'Name und Kontakt'},
 {key:'email',label:'E-Mail',group:'Name und Kontakt'},
 {key:'phone',label:'Telefon',group:'Name und Kontakt',read:m=>phoneNumber(m.phone)},
 {key:'street',label:'Straße und Hausnummer',group:'Name und Kontakt'},
 {key:'postalCode',label:'Postleitzahl',group:'Name und Kontakt'},
 {key:'city',label:'Wohnort',group:'Name und Kontakt'},
 {key:'birthDate',label:'Geburtsdatum',group:'Weitere Mitgliedsdaten',read:m=>date(m.birthDate)},
 {key:'occupation',label:'Beruf',group:'Weitere Mitgliedsdaten'},
 {key:'number',label:'Mitgliedsnummer',group:'Weitere Mitgliedsdaten',read:m=>memberNumber(m.number)},
 {key:'active',label:'Mitgliedsstatus',group:'Weitere Mitgliedsdaten',read:m=>m.active?'Aktiv':'Ehemalig'},
 {key:'joined',label:'Eintrittsdatum',group:'Weitere Mitgliedsdaten',read:m=>date(m.joined)},
 {key:'mandate',label:'Mandatsreferenz',group:'Bankdaten und interne Hinweise'},
 {key:'mandateDate',label:'Mandatsdatum',group:'Bankdaten und interne Hinweise',read:m=>date(m.joined)},
 {key:'accountHolder',label:'Kontoinhaber',group:'Bankdaten und interne Hinweise'},
 {key:'bank',label:'Kreditinstitut',group:'Bankdaten und interne Hinweise'},
 {key:'iban',label:'IBAN',group:'Bankdaten und interne Hinweise'},
 {key:'bankStatus',label:'Bankverbindung',group:'Bankdaten und interne Hinweise',read:m=>m.bankStatus==='unclear'?'IBAN klären':'Ohne Klärungshinweis'},
 {key:'bankNote',label:'Hinweis zur Bankverbindung',group:'Bankdaten und interne Hinweise'},
 {key:'notes',label:'Interne Hinweise',group:'Bankdaten und interne Hinweise'}
].map(Object.freeze));
export const DEFAULT_MEMBER_EXPORT_FIELDS=Object.freeze(['firstName','lastName','email']);

// Formeln in Tabellenprogrammen neutralisieren; Quotes allein reichen dafür nicht.
function csvCell(value){const text=String(value??''),safe=/^[\s\uFEFF]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text)?"'"+text:text;return '"'+safe.replace(/"/g,'""')+'"';}
/** UTF-8-BOM ist keine Zeile. Danach genau eine Kopfzeile, direkt gefolgt von Daten. */
export function memberDirectoryCSV(members,selected=DEFAULT_MEMBER_EXPORT_FIELDS){
 if(!Array.isArray(members))throw Error('Mitgliederliste fehlt.');
 if(!Array.isArray(selected)||!selected.length)throw Error('Bitte mindestens eine Spalte auswählen.');
 const allowed=new Set(MEMBER_EXPORT_FIELDS.map(f=>f.key));
 if(new Set(selected).size!==selected.length||selected.some(key=>!allowed.has(key)))throw Error('Ungültige Spaltenauswahl.');
 const fields=MEMBER_EXPORT_FIELDS.filter(f=>selected.includes(f.key));
 return '\uFEFF'+[fields.map(f=>csvCell(f.label)).join(';'),...members.map(member=>fields.map(f=>csvCell(f.read?f.read(member):member[f.key])).join(';'))].join('\r\n')+'\r\n';
}
