/** Datenformat für den lokalen Login-Adresswechsel. Enthält keine Zugangsschlüssel. */
export const EMAIL_CHANGE_FORMAT='beerpong-login-email-change-v1';
const keys=['format','requestId','projectId','uid','memberId','oldEmail','newEmail','createdAt'];
const address=value=>typeof value==='string'?value.trim().toLowerCase():'';
const identifier=value=>typeof value==='string'&&value.length>0&&value.length<=128&&!/[\/\\\s]/.test(value)&&value!=='.'&&value!=='..';
export function normalizeEmailChangeRequest(input,{projectId,now=Date.now()}={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(input,k))||input.format!==EMAIL_CHANGE_FORMAT)throw Error('Keine gültige Beerpong-Datei für einen Anmeldeadressenwechsel.');
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(input.requestId))throw Error('Ungültige Vorgangskennung.');
 if(typeof input.projectId!=='string'||!/^[a-z][a-z0-9-]{4,62}$/.test(input.projectId)||projectId&&input.projectId!==projectId)throw Error('Die Datei gehört nicht zum eingerichteten Firebase-Projekt.');
 if(!identifier(input.uid)||!identifier(input.memberId))throw Error('Konto- oder Mitgliedskennung fehlt oder ist ungültig.');
 const oldEmail=address(input.oldEmail),newEmail=address(input.newEmail),valid=v=>v.length<=254&&/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(v);
 if(!valid(oldEmail)||!valid(newEmail)||oldEmail===newEmail)throw Error('Bisherige und neue Anmeldeadresse müssen gültig und unterschiedlich sein.');
 const time=Date.parse(input.createdAt);if(typeof input.createdAt!=='string'||!Number.isFinite(time)||time>now+300000||now-time>7*86400000)throw Error('Die Änderungsdatei ist abgelaufen oder hat ein ungültiges Datum. Bitte neu herunterladen (höchstens sieben Tage alt).');
 return{format:EMAIL_CHANGE_FORMAT,requestId:input.requestId,projectId:input.projectId,uid:input.uid,memberId:input.memberId,oldEmail,newEmail,createdAt:new Date(time).toISOString()};
}
export function createEmailChangeRequest({projectId,uid,memberId,oldEmail,newEmail}){
 return normalizeEmailChangeRequest({format:EMAIL_CHANGE_FORMAT,requestId:crypto.randomUUID(),projectId,uid,memberId,oldEmail,newEmail,createdAt:new Date().toISOString()},{projectId});
}