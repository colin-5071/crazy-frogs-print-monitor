const displayOnly=document.documentElement.hasAttribute('data-display-only');
const pages=displayOnly?['Dashboard']:['Dashboard','Print history','Filament','Analytics','Products','Orders','Customers','Timelapses','Maintenance','Calculator','Settings'];
const nav=document.querySelector('nav'), historyPanel=document.querySelector('.history');
const dialog=document.querySelector('dialog');
let studio, live, page, period='Monthly', installPrompt, cameraTimer;
const money=n=>n.toLocaleString('en-AU',{style:'currency',currency:'AUD'});
const dateText=d=>new Date(d).toLocaleString('en-AU',{dateStyle:'medium',timeStyle:'short'});
const sum=(items,fn)=>items.reduce((n,x)=>n+fn(x),0);
const hours=()=>sum(live.jobs,j=>j.hours);
const day=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const filters=()=>[$('query').value.toLowerCase(),$('result').value,$('month').value];
function matches(j){
  const [q,r,m]=filters();
  return j.name.toLowerCase().includes(q)&&(!r||j.result===r)&&day(new Date(j.endedAt)).startsWith(m);
}
function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
function action(text,fn,cls){
  const b=el('button',text,cls);
  b.type='button';
  b.onclick=fn;
  return b;
}
function group(cls,...nodes){
  const div=el('div',null,cls);
  div.append(...nodes);
  return div;
}
function cards(pairs){
  return group('cards',...pairs.map(([label,value])=>group('tile',el('p',label),el('strong',value))));
}
function box(title,...nodes){return group('panel box',el('h2',title),...nodes)}
function select(items,value){
  const field=el('select');
  for(const [v,label] of items) field.add(new Option(label,v));
  field.value=value;
  return field;
}
function field(label,input){
  const holder=el('label',label);
  input.setAttribute('aria-label',label);
  holder.append(input);
  return holder;
}
async function post(url,data){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(!r.ok) throw Error(r.status===409?await r.text():'Could not save. Check the fields and try again.');
  lastHistory=null;
  if(studio) studio.revision=-1;
  await refresh();
}
async function change(type,data){
  try{await post('/api/studio/'+type,{revision:studio.revision,...data})}
  catch(e){alert(e.message)}
}
const descriptions={
  customers:['Customer name','Phone or email','Notes'],
  settings:['Business name','Filament AUD/kg','Average power (kW)','Electricity AUD/kWh','Low stock threshold (g)'],
  spools:['Spool name / material','Colour','Supplier','Starting weight (g)','Purchase price (AUD)'],
  products:['Product name','Unit price (AUD)','Exact print filename for automatic estimates','Estimated grams per print','Product photo','Finished stock (units)'],
  orders:['Customer','Product','Quantity','Unit price (AUD)','Total order expenses (AUD)','Status','Due date','Notes'],
  tasks:['Maintenance task','Due date','Repeat after observed hours (0 disables)','Hours at last service'],
  job:['Filament (g)','Spool','Selling price (AUD)']
};
const keys={
  customers:'name contact notes',
  settings:'seller kg kw electricity low',spools:'name colour supplier weight price',
  products:'name price model grams photo stock',orders:'customer name quantity price expense status due notes',
  tasks:'name due interval baseline',job:'grams spool sale'
};
const labels={customers:'customer',spools:'spool',orders:'order',products:'product',tasks:'reminder',settings:'settings',job:'print'};
const statuses=['Queued','Printing','Ready','Delivered','Cancelled'];
async function thumbnail(file){
  const img=await createImageBitmap(file);
  const canvas=el('canvas');
  const scale=Math.min(1,600/Math.max(img.width,img.height));
  canvas.width=img.width*scale;
  canvas.height=img.height*scale;
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  img.close();
  return canvas.toDataURL('image/jpeg',.76);
}
function editJob(job,index){edit('job',job,index)}
function edit(type,item={},index){
  const revision=studio.revision;
  const form=$('editor'), fields={};
  form.replaceChildren(group('line',el('h2',(item.id||type==='settings'||type==='job'?'Edit ':'Add ')+labels[type]),action('Close',()=>dialog.close(),'soft')));
  if(type==='orders' && studio.products.length){
    const picker=select([['','Choose a product'],...studio.products.map(p=>[p.id,p.name])],'');
    picker.onchange=()=>{
      const p=studio.products.find(p=>p.id===picker.value);
      if(p){fields.name.value=p.name;fields.price.value=p.price}
    };
    form.append(field('Fill from catalogue',picker));
  }
  keys[type].split(' ').forEach((k,i)=>{
    let input=el('input');
    const value=item[k]??({quantity:1,baseline:+hours().toFixed(2),status:'Queued'}[k]);
    if(k==='status') input=select(statuses.map(s=>[s,s]),value);
    else if(k==='spool') input=select([['','Use default rate'],...studio.spools.map(p=>[p.id,p.name+' · '+p.colour])],value||'');
    else {
      input.type=k==='photo'?'file':k==='due'?'date':'kg kw electricity low weight price grams quantity expense interval baseline sale stock'.split(' ').includes(k)?'number':'text';
      input.maxLength=500;
      if(input.type==='number'){
        input.step=['quantity','stock'].includes(k)?'1':'any';
        input.min=k==='quantity'?1:k==='weight'?.01:0;
      }
      if(k==='photo') input.accept='image/*';
      else input.value=value??(input.type==='number'&& !['sale','grams'].includes(k)?0:'');
    }
    input.required=!['contact','notes','due','photo','model','supplier','colour','sale','spool'].includes(k)&&!(type==='products'&&k==='grams');
    fields[k]=input;
    form.append(field(descriptions[type][i],input));
  });
  let snapshot;
  if(type==='products'){
    const file=el('input'),viewer=group('viewer');
    file.type='file';file.accept='.stl,.3mf';
    form.append(field('Model preview (STL or 3MF)',file),viewer);
    file.onchange=async()=>{
      const model=file.files[0];snapshot=null;if(!model)return;
      submit.disabled=true;
      try{
        const module=await import('./model.js');
        snapshot=await module.modelPreview(model,viewer);
        if(!fields.model.value)fields.model.value=model.name;
      }catch{viewer.textContent='Unable to open model. Try an STL or photo.'}
      finally{submit.disabled=false}
    };
  }
  if(type==='orders'){
    const names=el('datalist');names.id='customer-names';
    for(const c of studio.customers)names.append(new Option(c.name,c.name));
    fields.customer.setAttribute('list',names.id);form.append(names);
  }
  const submit=el('button','Save'), error=el('p','','error');
  form.append(error,submit);
  form.onsubmit=async event=>{
    event.preventDefault();
    submit.disabled=true;
    try{
      const values={};
      for(const [k,input] of Object.entries(fields)){
        values[k]=input.type==='number'?(k==='sale'&&!input.value?null:+input.value):input.value.trim();
        if(k==='photo') values.photo=snapshot?snapshot():input.files[0]?await thumbnail(input.files[0]):item.photo||'';
        if(input.required && values[k]==='') throw Error('Enter '+k);
      }
      if(type==='job') await post('/api/grams/'+index,{...values,startedAt:item.startedAt});
      else await post('/api/studio/'+type,{revision,id:item.id,values});
      dialog.close();
      if(type==='orders' && ['Products','Customers'].includes(page))location.hash='orders';
    }catch(e){error.textContent=e.message}
    finally{submit.disabled=false}
  };
  dialog.showModal();
}
function due(t){return (t.due && t.due<=day(new Date())) || (t.interval>0 && hours()>=t.baseline+t.interval)}
function invoice(o){
  $('invoice').replaceChildren(el('h1',studio.settings.seller),el('h2','Invoice '+invoiceNumber(o)),
    el('p','Issued '+day(new Date())),el('h3','Bill to '+o.customer),
    group('line',el('strong',o.name),el('span',o.quantity+' × '+money(o.price))),
    el('h2','Total AUD '+money(o.quantity*o.price)),el('p',o.notes));
  window.print();
}
function records(type,root){
  const list=studio[type];
  root.append(group('line heading',el('h1',page),action('Add '+labels[type],()=>edit(type))));
  if(type==='products') root.append(el('p','Match the exact filename and enter grams to cost future completed prints automatically.'));
  if(type==='orders'){
    const sold=list.filter(o=>o.status==='Delivered');
    const revenue=sum(sold,o=>o.quantity*o.price);
    root.append(cards([['Open orders',list.filter(o=>!['Delivered','Cancelled'].includes(o.status)).length],['Delivered revenue',money(revenue)],['Order profit',money(revenue-sum(sold,o=>o.expense))]]),el('p','Queue order is manual. Use the arrows to prioritise work. Status changes do not control the printer.'));
  }
  if(type==='spools') root.append(el('p','Assign a spool in Print history to deduct grams and apply its purchase price.'));
  if(type==='tasks') root.append(el('p','Use a date or a repeating interval based on recorded print hours.'));
  if(!list.length) root.append(box('No records yet',el('p','Add your first '+labels[type]+' to get started.')));
  list.forEach((item,i)=>{
    const info=group('details',el('h3',item.name));
    const controls=group('controls',action('Edit',()=>edit(type,item),'soft'),action('Delete',()=>{
      if(confirm('Delete '+item.name+'?')) change(type,{id:item.id,remove:true});
    },'plain'));
    const row=group('panel box record',info,controls);
    if(type==='products'){
      info.append(el('p',(item.stock||0)+' in stock'));
      controls.append(action('Price label',()=>printLabel(item,false),'soft'));
      if(item.photo){const img=el('img');img.src=item.photo;img.alt=item.name;row.prepend(img)}
      info.append(el('p',[money(item.price),item.model,item.grams?item.grams+' g':''].filter(Boolean).join(' · ')));
      controls.prepend(action('New order',()=>edit('orders',{name:item.name,price:item.price})));
    }
    if(type==='orders'){
      const status=select(statuses.map(s=>[s,s]),item.status);
      status.setAttribute('aria-label','Order status');
      status.onchange=async()=>{await change(type,{id:item.id,values:{...item,status:status.value}});if(status.isConnected)status.value=item.status};
      controls.append(action('QR label',()=>printLabel(item,true),'soft'));
      info.prepend(el('p',invoiceNumber(item)+' \u00b7 #'+(i+1)+' · '+item.customer+(item.due?' · Due '+item.due:'')));
      info.append(el('p',item.quantity+' × '+money(item.price)+' · Profit '+money(item.quantity*item.price-item.expense)),el('p',item.notes));
      controls.prepend(action('↑',()=>change(type,{id:item.id,move:-1}),'soft'),action('↓',()=>change(type,{id:item.id,move:1}),'soft'),status,action('Invoice',()=>invoice(item)));
    }
    if(type==='spools'){
      const left=item.weight-item.used;
      info.append(el('p',[item.colour,item.supplier,money(item.price),item.weight+' g'].filter(Boolean).join(' · ')),el('strong',left.toFixed(1)+' g remaining'+(left<=studio.settings.low?' · Low stock':''),left<=studio.settings.low?'error':''));
      const meter=el('progress');meter.max=item.weight;meter.value=Math.max(0,left);info.append(meter);
    }
    if(type==='tasks'){
      info.append(el('p',[item.due,item.interval?'At '+(item.baseline+item.interval).toFixed(1)+' h':'',due(item)?'Due now':''].filter(Boolean).join(' · ')));
      controls.prepend(action('Mark done',()=>edit(type,{...item,baseline:+hours().toFixed(2),due:''})));
    }
    root.append(row);
  });
}
function analytics(root){
  const jobs=live.jobs, priced=jobs.filter(j=>j.cost!=null), sold=jobs.filter(j=>j.sale!=null);
  const month=day(new Date()).slice(0,7);
  const elapsed=jobs.length?(Date.now()-Math.min(...jobs.map(j=>Date.parse(j.startedAt))))/3600000:0;
  const picker=select(['Daily','Weekly','Monthly'].map(s=>[s,s]),period);
  picker.onchange=()=>{period=picker.value;render()};
  const total=items=>sum(items,j=>j.cost??j.power);
  root.append(group('line heading',el('h1','Analytics'),picker),
    cards([['Print hours',hours().toFixed(1)],['Filament logged',sum(jobs,j=>j.grams||0).toFixed(1)+' g'],
      ['Utilisation',elapsed?(100*hours()/elapsed).toFixed(1)+'%':'—'],
      ['Success rate',jobs.length?Math.round(100*jobs.filter(j=>j.result==='Completed').length/jobs.length)+'%':'—'],
      ['This month',money(total(jobs.filter(j=>day(new Date(j.endedAt)).startsWith(month))))],
      ['Failed print cost',money(total(jobs.filter(j=>j.result==='Failed')))],
      ['Print sales',money(sum(sold,j=>j.sale))],['Priced print profit',money(sum(sold.filter(j=>j.cost!=null),j=>j.sale-j.cost))]]),
    el('p','Utilisation counts closed jobs since first observation, including pauses. '+(jobs.length-priced.length)+' prints include power only. Sales entered in history are separate from orders.'));
  const buckets=[];
  for(let i=7;i>=0;i--){
    const start=new Date();start.setHours(0,0,0,0);
    if(period==='Monthly') start.setMonth(start.getMonth()-i,1);
    else start.setDate(start.getDate()-(period==='Daily'?i:i*7+(start.getDay()+6)%7));
    buckets.push({start,jobs:[]});
  }
  for(const j of jobs) buckets.findLast(b=>b.start<=new Date(j.endedAt))?.jobs.push(j);
  const chart=box(period+' activity',el('p','Period starting · prints · hours · expenses'));
  const max=Math.max(1,...buckets.map(b=>b.jobs.length));
  for(const b of buckets){
    const bar=el('progress');bar.value=b.jobs.length;bar.max=max;
    chart.append(group('bar',el('span',day(b.start)),bar,el('span',b.jobs.length+' · '+sum(b.jobs,j=>j.hours).toFixed(1)+' h · '+money(total(b.jobs)))));
  }
  const counts=new Map();
  for(const j of jobs) counts.set(j.name,(counts.get(j.name)||0)+1);
  const popular=box('Most printed models');
  for(const [name,n] of [...counts].sort((a,b)=>b[1]-a[1]).slice(0,10)) popular.append(group('line',el('p',name),el('strong',n)));
  if(!jobs.length) popular.append(el('p','No recorded prints yet.'));
  root.append(chart,popular);
}
function calculator(root){
  const s=studio.settings;
  const values=[0,0,s.kg,s.kw,s.electricity,0,0,30];
  const inputs=values.map(v=>{const input=el('input');input.type='number';input.min=0;input.step='any';input.value=v;return input});
  const result=group('output');
  function compute(){
    const [g,h,kg,kw,rate,labour,other,markup]=inputs.map(x=>Math.max(0,+x.value));
    const cost=g*kg/1000+h*kw*rate+labour+other;
    result.replaceChildren(cards([['Total cost',money(cost)],['Selling price',money(cost*(1+markup/100))],['Profit',money(cost*markup/100)]]));
  }
  const form=group('fields',...['Filament (g)','Print hours','AUD/kg','Average kW','AUD/kWh','Labour (AUD)','Other costs (AUD)','Markup (%)'].map((l,i)=>field(l,inputs[i])));
  form.oninput=compute;
  root.append(el('h1',page),box('Pricing in AUD',form,result));compute();
}
function settings(root){
  const s=studio.settings;
  const download=el('a','Download backup');download.href='/backup.json';
  const alerts=action(localStorage.alerts==='on'?'Disable browser alerts':'Enable browser alerts',async()=>{
    if(localStorage.alerts==='on') localStorage.alerts='off';
    else if('Notification' in window && await Notification.requestPermission()==='granted') localStorage.alerts='on';
    else return alert('Allow notifications on localhost or HTTPS, or configure ntfy for phone alerts.');
    render();
  });
  const install=action('Install app',async()=>{await installPrompt.prompt();installPrompt=null;render()});
  root.append(el('h1',page),
    box('Business & rates',el('p',s.seller+' · '+money(s.kg)+'/kg · '+s.kw+' kW · '+money(s.electricity)+'/kWh · Low stock at '+s.low+' g'),el('p','Changing rates recalculates history.'),action('Edit settings',()=>edit('settings',s))),
    box('Notifications',el('p',studio.alertFailed?'Last phone notification failed.':studio.phone?'ntfy phone notifications configured.':'For phone alerts, configure NTFY_TOPIC in .env and subscribe in ntfy. See README.'),el('p','Browser alerts require this page to stay open.'),alerts),
    box('Home screen',installPrompt?install:el('p','Open the browser menu or Share on HTTPS and choose Add to Home Screen or Install app.')),
    box('Backups',el('p','Hourly snapshots in data/backups. Up to 30 daily files are retained.'),download));
}
function render(){
  const root=$('workspace');root.replaceChildren();
  $('dashboard').hidden=page!=='Dashboard';
  historyPanel.hidden=page!=='Print history';
  if(page!=='Dashboard') stopCamera();
  for(const link of nav.children) link.classList.toggle('selected',link.textContent===page);
  if(!studio||!live)return;
  const type={Products:'products',Orders:'orders',Filament:'spools',Maintenance:'tasks'}[page];
  if(type) records(type,root);
  if(page==='Analytics'){analytics(root);reports(root)}
  if(page==='Customers') customerList(root);
  if(page==='Timelapses')videos(root);
  if(page==='Settings'){settings(root);optionsPanel(root)}
  if(page==='Calculator'){calculator(root);breakEven(root)}
}
function stopCamera(){
  clearTimeout(cameraTimer);
  $('feed').querySelector('img')?.removeAttribute('src');
  $('feed').textContent=$('watch').disabled?'':'Camera off';
  $('watch').textContent='Start';
}
$('watch').onclick=()=>{
  if($('feed').querySelector('img'))return stopCamera();
  const img=el('img');img.alt='Connecting to A1…';
  const failed=()=>{
    if(!img.isConnected)return;
    stopCamera();$('feed').textContent='Camera unavailable. Check LAN live view and port 6000.';
  };
  img.onerror=failed;
  img.onload=()=>clearTimeout(cameraTimer);
  $('watch').textContent='Stop';
  $('feed').replaceChildren(img);
  cameraTimer=setTimeout(()=>{if(!img.naturalWidth)failed()},16000);
  img.src='/camera';
};
function temperatures(samples){
  const target=$('temps');
  target.replaceChildren(el('p','Nozzle (green) · Bed (orange) · °C'));
  if(samples.length<2)return target.append(el('p','Waiting for temperature readings…'));
  const canvas=el('canvas');canvas.width=720;canvas.height=240;
  const ctx=canvas.getContext('2d');ctx.font='20px sans-serif';
  const start=samples[0].time,end=samples.at(-1).time;
  for(let i=0;i<=300;i+=100){
    ctx.fillStyle='#849799';ctx.fillText(i,0,220-i*.67);
    ctx.fillRect(50,214-i*.67,670,1);
  }
  for(const key of ['nozzle','bed']){
    ctx.beginPath();ctx.lineWidth=4;ctx.strokeStyle=key==='bed'?'#ed953b':'#13b582';
    for(const s of samples) if(s[key]!=null) ctx.lineTo(50+665*(s.time-start)/(end-start),214-s[key]*.67);
    ctx.stroke();
  }
  target.append(canvas,el('p',new Date(start).toLocaleTimeString()+' – '+new Date(end).toLocaleTimeString()));
}
async function updateStudio(d){
  const old=live;
  const changed=!studio||d.revision!==studio.revision||JSON.stringify(d.jobs)!==JSON.stringify(old?.jobs);
  if(changed){
    const response=await fetch('/api/studio');
    if(!response.ok)throw Error();
    studio=await response.json();
  }
  live=d;
  if(changed)render();
  const warnings=[];
  if(+d.error) warnings.push('Printer error '+d.error);
  for(const h of d.hms||[])warnings.push('HMS '+h.attr+' / '+h.code);
  for(const s of studio.spools)if(s.weight-s.used<=studio.settings.low)warnings.push('Low stock · '+s.name);
  for(const t of studio.tasks)if(due(t))warnings.push('Maintenance due · '+t.name);
  insights(d,warnings);
  $('alerts').replaceChildren(...warnings.map(w=>el('p',w,'notice')));
  if(old && localStorage.alerts==='on' && window.Notification?.permission==='granted'){
    const job=d.jobs[0];
    const message=d.display?.alert&&!old.display?.alert?'Check for loose filament or detachment':d.display?.first&&!old.display?.first?'Check first-layer adhesion':job&&job.startedAt!==old.jobs[0]?.startedAt?job.result+' · '+job.name:+d.error&&d.error!==old.error?'Printer error '+d.error:null;
    if(message)navigator.serviceWorker?.getRegistration().then(reg=>reg?reg.showNotification('Crazy Frogs',{body:message}):new Notification(message)).catch(()=>{});
  }
  const complete=d.jobs.filter(j=>j.result==='Completed').length;
  $('stats').replaceChildren(...cards([['Recorded prints',d.jobs.length],['Print hours',hours().toFixed(1)],['Success rate',d.jobs.length?Math.round(100*complete/d.jobs.length)+'%':'—'],displayOnly?['Access','Read only']:['Open orders',studio.orders.filter(o=>!['Delivered','Cancelled'].includes(o.status)).length]]).children);
  if(!d.printing)return;
  const finish=d.active && d.remaining!=null && d.lastSeen?dateText(Date.parse(d.lastSeen)+d.remaining*60000):'—';
  $('extra').replaceChildren(el('span','Layer '+(d.layer??'—')+' / '+(d.layers??'—')),el('span','Estimated finish · '+finish));
  temperatures(d.samples||[]);
  const trays=(d.ams?.ams||[]).flatMap(unit=>(unit.tray||[]).map(t=>{
    const n=Number(unit.id)*4+Number(t.id);
    const chip=el('i');
    if(/^[a-f0-9]{6,8}$/i.test(t.tray_color))chip.style.background='#'+t.tray_color.slice(0,6);
    return group('slot',chip,el('span','Slot '+(n+1)+' · '+(t.tray_type||'Empty')+(t.remain>=0?' · '+t.remain+'%':'')+(Number(d.ams.tray_now)===n?' · Active':'')));
  }));
  $('ams').replaceChildren(...(trays.length?trays:[el('p','No AMS slot data reported.')]));
}
function route(){
  page=pages.find(p=>p.replace(' ','-').toLowerCase()===location.hash.slice(1))||pages[0];
  render();
}
for(const name of pages){
  const a=el('a',name);
  a.href='#'+name.replace(' ','-').toLowerCase();
  nav.append(a);
}
applyAppearance();
for(const id of ['query','month','result'])$(id).oninput=()=>{if(live)renderHistory(live.jobs)};
window.addEventListener('hashchange',route);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;if(page==='Settings')render()});
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
route();
refresh();
setInterval(refresh,3000);
