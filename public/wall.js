const wall=(()=>{
  const figure=document.querySelector('figure'),brand=document.querySelector('.brand');
  const make=(tag,id,parent)=>{
    const node=document.createElement(tag);node.id=id;parent.append(node);return node;
  };
  const brandText=brand.lastChild;
  const actions=document.querySelector('.actions');
  const layout=make('select','layout',actions);
  layout.setAttribute('aria-label','TV layout');
  for(const label of ['Rotate','Camera','Model','Statistics','Queue','Cinema'])layout.add(new Option(label,label));
  layout.value=localStorage.layout||'Rotate';
  const pane=make('div','pane',figure);
  const screen=make('div','screen',document.body);
  const image=make('img','mascot',screen);
  const headline=make('div','headline',screen);
  const detail=make('div','detail',screen);
  const notice=make('div','check',document.querySelector('main'));
  const pct=document.getElementById('pct');
  const ring=make('div','ring',pct.parentNode);
  ring.append(pct);
  const zoom=make('button','zoom',figure);
  zoom.textContent='⛶';
  zoom.title='Enlarge or restore camera';
  let previous,until=0,result,rotation=0,next=0,data;
  function choose(value){
    layout.value=value;
    localStorage.layout=value;
    next=rotation=0;
    if(data)draw(data);
  }
  layout.onchange=()=>choose(layout.value);
  zoom.onclick=()=>choose(layout.value==='Cinema'?'Rotate':'Cinema');
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&layout.value==='Cinema')choose('Rotate')});
  function draw(d){
    data=d;
    const info=d.display||{};
    const now=Date.now();
    const logo=info.logo?'/api/art/logo?v='+d.revision:'/icon.svg';
    brandText.textContent=info.brand||'Crazy Frogs';
    for(const img of [image,brand.firstElementChild])if(img.getAttribute('src')!==logo)img.src=logo;
    const active=!!d.active && ['PREPARE','RUNNING','PAUSE'].includes(d.state);
    const idle=!active && d.connected && !d.active && !+d.error && !d.hms?.length;
    if(previous && !active && info.last && info.last.endedAt!==previous.endedAt && ['Completed','Failed'].includes(info.last.result)){
      result=info.last;until=now+15000;
    }
    if(d.connected)previous=active?{endedAt:info.last?.endedAt}:null;
    if(active)until=0;
    screen.hidden=!(idle||now<until);
    screen.className=now<until?result.result:'';
    if(!screen.hidden){
      headline.textContent=now<until?(result.result==='Completed'?'Print complete!':'Print failed'):time(new Date());
      detail.textContent=now<until?(result.reason||'Ready for the next print'):new Date().toLocaleDateString('en-AU',{weekday:'long',day:'numeric',month:'long'});
    }
    const alertKey=info.last?.endedAt||'first';
    if(!info.alert)sessionStorage.removeItem('wallChecked');
    notice.onclick=()=>{sessionStorage.wallChecked=alertKey;notice.textContent=''};
    notice.title='Dismiss this warning until the alert clears';
    notice.textContent=info.alert&&sessionStorage.wallChecked!==alertKey?'Check for loose filament or detachment':info.first?'Check first-layer adhesion':'';
    const views=['Camera',...(info.preview?['Model']:[]),'Statistics','Queue'];
    if(now>=next){rotation=(rotation+1)%views.length;next=now+18000}
    const mode=layout.value==='Rotate'?views[(rotation+views.length-1)%views.length]:layout.value;
    document.body.classList.toggle('cinema',active&&mode==='Cinema');
    document.body.classList.toggle('sleeping',!screen.hidden);
    document.body.classList.toggle('running',active);
    ring.style.setProperty('--angle',Math.max(0,Math.min(100,d.progress||0))*3.6+'deg');
    zoom.hidden=!active;
    pane.hidden=!active||mode==='Camera'||mode==='Cinema';
    if(pane.hidden)return;
    if(mode==='Model'&&info.preview){
      const src='/api/art/preview?v='+encodeURIComponent(d.active.name)+'-'+d.revision;
      if(pane.firstChild?.getAttribute('src')!==src){
        const img=new Image();img.src=src;img.alt='Model preview';pane.replaceChildren(img);
      }
      return;
    }
    const jobs=d.jobs||[],queue=info.queue||[];
    const rows=mode==='Model'?['No matching product preview']:mode==='Statistics'?
      [jobs.length+' recorded prints',jobs.filter(j=>j.result==='Completed').length+' completed',jobs.reduce((sum,j)=>sum+j.hours,0).toFixed(1)+' observed hours',(info.changes||0)+' filament changes']:
      [queue.length+' open orders',...queue.slice(0,4).map((o,i)=>(i+1)+' · '+o.status+' × '+o.quantity)];
    pane.replaceChildren();
    make('strong','paneTitle',pane).textContent=mode;
    for(const row of rows){const line=document.createElement('div');line.textContent=row;pane.append(line)}
  }
  return draw;
})();
