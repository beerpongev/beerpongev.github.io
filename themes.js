/** Gestaltung ist eine persönliche Browsereinstellung; Rechte und Vereinsdaten bleiben getrennt. */
export const DESIGNS=Object.freeze({
 legacy:Object.freeze({id:'legacy',label:'Altes Logo',logo:'brand/legacy/logo.png',inkHex:'#111111',pdf:{ink:[.067,.067,.067],muted:[.39,.39,.39],accent:[176/255,24/255,24/255],surface:[.965,.965,.965],line:[.85,.85,.85]}}),
 academy:Object.freeze({id:'academy',label:'Neues Logo',logo:'icons/academy-512.png',inkHex:'#011e35',pdf:{ink:[.004,.118,.208],muted:[.36,.43,.48],accent:[.82,0,.08],surface:[.985,.965,.915],line:[.83,.85,.83]}})
});
export const designById=id=>DESIGNS[id==='academy'?'academy':'legacy'];
export const currentDesign=()=>designById(globalThis.document?.documentElement?.dataset.design);
export function bindDesignSwitch(){
 const input=document.querySelector('[data-design-switch]');if(!input)return;
 input.checked=currentDesign().id==='academy';input.setAttribute('aria-checked',String(input.checked));
 input.addEventListener('change',()=>window.BeerpongDesign.set(input.checked?'academy':'legacy'));
}
