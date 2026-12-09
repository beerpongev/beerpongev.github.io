/* Vor dem ersten Zeichnen: Design laden, ohne Nutzer- oder Turnierdaten anzufassen. */
(()=>{
 const key='beerpong-design-v1',valid=id=>id==='academy'?'academy':'legacy';
 const assets={legacy:{color:'#ffffff',icon:'icons/legacy-32.png',touch:'icons/legacy-192.png',manifest:'manifest.json'},academy:{color:'#011e35',icon:'icons/academy-32.png',touch:'icons/academy-192.png',manifest:'manifest-academy.json'}};
 const apply=(value,persist=false)=>{
  const design=valid(value),meta=assets[design];document.documentElement.dataset.design=design;
  document.querySelectorAll('link[data-design-style]').forEach(link=>{link.media=link.dataset.designStyle===design?'all':'not all';});
  document.querySelector('[data-design-browser-color]')?.setAttribute('content',meta.color);
  document.querySelector('[data-design-icon]')?.setAttribute('href',meta.icon);
  document.querySelector('[data-design-touch-icon]')?.setAttribute('href',meta.touch);
  document.querySelector('[data-design-manifest]')?.setAttribute('href',meta.manifest);
  document.querySelectorAll('[data-design-switch]').forEach(input=>{input.checked=design==='academy';input.setAttribute('aria-checked',String(input.checked));});
  if(persist)try{localStorage.setItem(key,design);}catch{/* Die Auswahl funktioniert für diese Sitzung auch ohne lokalen Speicher. */}
  window.dispatchEvent(new CustomEvent('beerpong-design-change',{detail:{design}}));return design;
 };
 window.BeerpongDesign=Object.freeze({get:()=>valid(document.documentElement.dataset.design),set:value=>apply(value,true),storageKey:key});
 let saved;try{saved=localStorage.getItem(key);}catch{}
 apply(saved);
 window.addEventListener('storage',event=>{if(event.key===key||event.key===null)apply(event.key===null?'legacy':event.newValue);});
})();
