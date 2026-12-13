let promptEvent=null,swStatus='pending';
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function update(){
 const panel=document.getElementById('install-panel'); if(!panel)return;
 const cs=document.documentElement.lang==='cs';
 const installed=standalone();
 const message=installed?(cs?'Aplikace běží samostatně.':'Running as a standalone app.'):(cs?'iPhone: v Safari otevřete Sdílet → Přidat na plochu → Otevřít jako webovou aplikaci (pokud je dostupné). Android: v Chrome otevřete nabídku → Instalovat aplikaci nebo Přidat na plochu.':'iPhone: in Safari use Share → Add to Home Screen → Open as Web App (if offered). Android: in Chrome use the menu → Install app or Add to Home screen.');
 const network=navigator.onLine?(cs?'Online':'Online'):(cs?'Offline — pouze místní ukázka':'Offline — local sample only');
 const status=swStatus==='ready'?(cs?'Místní mezipaměť připravena.':'Local app shell cached.'):(cs?'Mezipaměť zatím nepotvrzena.':'Offline cache not confirmed yet.');
 const signature=[cs,installed,!!promptEvent,network,status].join('|');if(panel.dataset.signature===signature)return;panel.dataset.signature=signature;
 panel.innerHTML=`<h2>${cs?'Instalace aplikace':'Install WeCanWhen'}</h2><p>${message}</p><button id="pwa-install" class="primary" ${!promptEvent||installed?'hidden':''}>${cs?'Instalovat':'Install app'}</button><p class="small" role="status">${network}. ${status}</p>`;
 panel.querySelector('button').addEventListener('click',async()=>{if(!promptEvent)return;const p=promptEvent;promptEvent=null;try{await p.prompt()}catch{}update()});
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;update()});
window.addEventListener('appinstalled',()=>{promptEvent=null;update()});
window.addEventListener('online',update);window.addEventListener('offline',update);
new MutationObserver(update).observe(document.getElementById('app'),{childList:true,subtree:true});
if('serviceWorker' in navigator&&isSecureContext){navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{swStatus='ready';update()}).catch(()=>{swStatus='unavailable';update()})}else{swStatus='unavailable'}
update();
