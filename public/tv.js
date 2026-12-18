const byId=id=>document.getElementById(id);
const show=(id,value)=>byId(id).textContent=value;
const time=date=>date.toLocaleTimeString('en-AU',{hour:'numeric',minute:'2-digit'});
const states={RUNNING:'Printing',PREPARE:'Preparing',PAUSE:'Paused',FINISH:'Completed',FAILED:'Failed',IDLE:'Idle'};
function render(d,serverTime=Date.now()){
  const last=Date.parse(d.lastSeen);
  const stale=!last || serverTime-last>90000;
  const state=d.active ? d.state : 'IDLE';
  const warning=!d.connected||stale||+d.error||state==='PAUSE'||(d.hms && d.hms.length);
  byId('status').classList.toggle('warn',!!warning);
  show('status',d.offline?'Monitor offline · retrying':!d.connected?'Printer disconnected':stale?'Waiting for report':+d.error?'Error '+d.error:(d.hms && d.hms.length)?'Check printer':states[state]||state||'Connected');
  const ready=d.connected&&!stale;
  const active=ready && ['RUNNING','PREPARE','PAUSE'].includes(d.state) && d.active;
  wall({...d,connected:ready,active:active||null});
  byId('camera').parentElement.classList.toggle('idle',!active);
  if(!active){
    stopFeed();
    for(const id of ['job','pct','left','finish','layer','bed','nozzle','caption'])show(id,'');
    byId('fill').style.width='0';
    return;
  }
  show('job',active.name||'Bambu Lab A1');
  const progress=d.progress;
  show('pct',progress==null?'—':progress+'%');
  byId('fill').style.width=(progress||0)+'%';
  const m=active?d.remaining:null;
  const end=new Date(last+m*60000);
  show('left',m==null?'—':m<60?m+' min':Math.floor(m/60)+' h '+m%60+' m');
  show('finish',m==null?'—':time(end)+(end.toDateString()===new Date().toDateString()?'':' +1d'));
  show('layer',active&&d.layer!=null?d.layer+' / '+(d.layers??'—'):'—');
  for(const key of ['bed','nozzle'])show(key,ready&&d[key]!=null?Math.round(d[key])+' °C':'—');
  if(!byId('camera').firstChild && !retryTimer)camera();
}
let nextPoll, request;
function poll(){
  clearTimeout(nextPoll);
  if(request)return;
  const xhr=request=new XMLHttpRequest();
  xhr.open('GET','/api/status?t='+Date.now());
  xhr.timeout=8000;
  xhr.onloadend=()=>{
    if(request!==xhr)return;
    request=null;
    nextPoll=setTimeout(poll,2000);
    if(xhr.status===401){
      stopFeed();
      location.replace('/tv.html');
      return;
    }
    let data;
    try{
      if(xhr.status===200)data=JSON.parse(xhr.responseText);
    }catch{}
    const serverTime=Date.parse(xhr.getResponseHeader('Date')) || Date.now();
    render(data||{offline:true},serverTime);
  };
  xhr.send();
}
function resume(){
  if(document.hidden)return;
  const previous=request;
  request=null;
  if(previous)previous.abort();
  poll();
  keepAwake();
}
let retryTimer,loadTimer;
function stopFeed(){
  clearTimeout(retryTimer);
  clearTimeout(loadTimer);
  retryTimer=null;
  const img=byId('camera').firstChild;
  if(img){
    img.onload=img.onerror=null;
    img.removeAttribute('src');
    img.remove();
  }
}
function camera(){
  retryTimer=null;
  show('caption','Connecting to camera...');
  const img=new Image();
  const retry=()=>{
    if(!img.isConnected)return;
    clearTimeout(timeout);
    img.remove();
    img.removeAttribute('src');
    show('caption','Camera unavailable · retrying');
    retryTimer=setTimeout(camera,10000);
  };
  const timeout=loadTimer=setTimeout(()=>{if(!img.naturalWidth)retry()},18000);
  img.onerror=retry;
  img.onload=()=>{clearTimeout(timeout);show('caption','● Live camera')};
  byId('camera').appendChild(img);
  img.src='/camera?t='+Date.now();
}
let lock;
async function keepAwake(){
  if(document.hidden||!navigator.wakeLock||lock&&!lock.released)return;
  try{lock=await navigator.wakeLock.request('screen')}catch{}
}
document.addEventListener('visibilitychange',resume);
window.addEventListener('online',resume);
window.addEventListener('focus',resume);
window.addEventListener('pageshow',event=>{if(event.persisted)resume()});
byId('full').hidden=!document.fullscreenEnabled;
byId('full').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
    keepAwake();
  }catch{show('full','Use browser full screen')}
};
document.addEventListener('fullscreenchange',()=>show('full',document.fullscreenElement?'Exit full screen':'Full screen'));
function tick(){show('clock',time(new Date()))}
tick();setInterval(tick,1000);
poll();keepAwake();
