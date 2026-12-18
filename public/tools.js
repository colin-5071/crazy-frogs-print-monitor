function invoiceNumber(order){
  return 'CF-'+String(order.number).padStart(5,'0');
}
async function printLabel(item,order){
  const content=[el('h2',studio.settings.seller),el('h1',item.name)];
  if(order){
    const img=new Image();
    img.src='/api/qr/'+item.id;
    img.width=160;
    try{await img.decode()}catch{return alert('Could not load QR code')}
    content.push(el('h2',invoiceNumber(item)),el('p',item.quantity+' units · '+money(item.price*item.quantity)),img);
  }else content.push(el('h2',money(item.price)));
  $('invoice').replaceChildren(...content);
  window.print();
}
function customerList(root){
  const names=new Set([...studio.customers.map(c=>c.name),...studio.orders.map(o=>o.customer)]);
  root.append(group('line',el('h1','Customers'),action('Add customer',()=>edit('customers'))));
  const search=el('input');search.type='search';search.placeholder='Search customers';search.className='search';
  const results=group('');
  root.append(search,results);
  function populate(){
    results.replaceChildren();
    for(const name of [...names].sort()){
      const person=studio.customers.find(c=>c.name===name)||{name};
      if(!(name+' '+(person.contact||'')).toLowerCase().includes(search.value.toLowerCase()))continue;
      const orders=studio.orders.filter(o=>o.customer===name);
      const card=box(name,el('p',[person.contact,person.notes].filter(Boolean).join(' · ')),
        el('strong',money(sum(orders.filter(o=>o.status==='Delivered'),o=>o.quantity*o.price))+' delivered'));
      for(const o of orders)card.append(el('p',invoiceNumber(o)+' · '+o.name+' × '+o.quantity+' · '+o.status+' · '+money(o.quantity*o.price)));
      card.append(action('Contact details',()=>edit('customers',person),'soft'),action('New order',()=>edit('orders',{customer:name})));
      if(person.id)card.append(action('Remove contact',()=>{if(confirm('Remove contact details? Existing orders remain.'))change('customers',{id:person.id,remove:true})},'plain'));
      results.append(card);
    }
    if(!results.children.length)results.append(el('p','No matching customers.'));
  }
  search.oninput=populate;populate();
}
function reports(root){
  const items=studio.orders.filter(o=>o.status==='Delivered');
  const weekly=period==='Weekly';
  const grouped=new Map();
  for(const item of items){
    const d=new Date(item.delivered||item.created);
    if(weekly)d.setDate(d.getDate()-(d.getDay()+6)%7);
    const key=weekly?day(d):day(d).slice(0,7);
    const record=grouped.get(key)||[0,0];
    record[0]+=item.price*item.quantity;record[1]+=item.expense;
    grouped.set(key,record);
  }
  const report=box((weekly?'Weekly':'Monthly')+' order profit',el('p','Delivered orders · revenue less recorded expenses'));
  for(const [key,[sales,expense]] of [...grouped].sort().reverse())report.append(group('line',el('p',key+' · '+money(sales)+' − '+money(expense)),el('strong',money(sales-expense))));
  if(!items.length)report.append(el('p','No delivered orders yet.'));
  const waste=live.jobs.filter(j=>j.result!=='Completed');
  report.append(el('h3','Material waste'),el('p',sum(waste,j=>j.grams||0).toFixed(1)+' g recorded on failed or stopped jobs · '+waste.filter(j=>j.grams==null).length+' missing weights'));
  root.append(report);
}
function breakEven(root){
  const inputs=['Fixed costs (AUD)','Unit selling price (AUD)','Unit cost (AUD)'].map(label=>{
    const i=el('input');i.type='number';i.step='any';i.min=0;i.value=0;
    return field(label,i);
  });
  const result=el('h3');
  const panel=box('Break-even calculator',group('fields',...inputs),result);
  panel.oninput=()=>{
    const [fixed,price,cost]=inputs.map(l=>Math.max(0,+l.lastChild.value));
    result.textContent=price>cost?Math.ceil(fixed/(price-cost))+' units to break even':'Selling price must exceed unit cost.';
  };
  panel.oninput();root.append(panel);
}
async function videos(root){
  root.append(el('h1','Timelapses'),el('p','Frames are captured every 15 seconds. Videos appear after encoding finishes.'));
  try{
    const list=await (await fetch('/api/videos')).json();
    if(page!=='Timelapses')return;
    if(!list.length)root.append(box('No videos yet'));
    for(const file of list){
      const start=Number(file.split('.')[0]);
      const job=live.jobs.find(j=>Date.parse(j.startedAt)===start);
      const video=el('video');video.controls=true;video.preload='none';video.src='/videos/'+file;
      const download=el('a','Download MP4');download.href=video.src;download.download=file;
      root.append(box(job?.name||'Print',el('p',dateText(start)),video,download));
    }
  }catch{root.append(el('p','Could not load recordings.'))}
}
function applyAppearance(){
  const h=new Date().getHours();
  const auto=localStorage.theme==='auto';
  document.documentElement.classList.toggle('dark',auto?h<7||h>=18:localStorage.theme==='dark');
  document.documentElement.dataset.accent=localStorage.accent||'Green';
  for(const [key,selector] of Object.entries({stats:'#stats',camera:'.pair .box:first-child',graph:'.pair .box:last-child',ams:'#dashboard>.box'})){
    const node=document.querySelector(selector);
    if(node)node.hidden=localStorage['hide-'+key]==='yes';
  }
}
function optionsPanel(root){
  const prefs=studio.preferences;
  const theme=select([['','Light'],['dark','Dark'],['auto','Automatic · 7 am to 6 pm']],localStorage.theme||'');
  const accent=select(['Green','Blue','Purple','Black'].map(t=>[t,t]),localStorage.accent||'Green');
  theme.onchange=()=>{localStorage.theme=theme.value;applyAppearance()};
  accent.onchange=()=>{localStorage.accent=accent.value;applyAppearance()};
  const check=(name,value)=>{const input=el('input');input.type='checkbox';input.checked=value;return field(name,input)};
  const widgets=group('fields');
  for(const [key,name] of Object.entries({stats:'Statistics',camera:'Camera',graph:'Temperature graph',ams:'AMS slots'})){
    const label=check(name,localStorage['hide-'+key]!=='yes');
    label.onchange=()=>{localStorage['hide-'+key]=label.lastChild.checked?'no':'yes';applyAppearance()};
    widgets.append(label);
  }
  const logo=el('input');logo.type='file';logo.accept='image/*';
  const record=check('Automatic timelapses',prefs.record);
  const detect=check('Local AI inspection',prefs.detect);
  const reset=check('Restore frog logo',false);
  const status=el('p');
  const save=action('Save recording & logo',async()=>{
    try{
      const data=reset.lastChild.checked?'':logo.files.length?await thumbnail(logo.files[0]):prefs.logo||'';
      await post('/api/preferences',{logo:data,record:record.lastChild.checked,detect:detect.lastChild.checked});
    }catch(e){status.textContent=e.message}
  });
  root.append(box('Display',group('fields',field('Theme',theme),field('Accent',accent)),el('h3','Dashboard widgets'),widgets),
    box('Camera & branding',el('p','Local recording and experimental anomaly checks run during active prints. Always inspect alerts yourself.'),
      el('p',live.media?.available?'AI model installed':'Missing data/detector.onnx'),group('fields',record,detect,field('Logo image',logo),reset),save,status));
}
function insights(d,warnings){
  const info=d.display||{};
  const brand=document.querySelector('.brand');
  if(info.brand)brand.lastChild.textContent=info.brand;
  let logo=brand.querySelector('img');
  brand.querySelector('svg').style.display=info.logo?'none':'';
  if(info.logo&&!logo){logo=el('img');brand.prepend(logo)}
  if(logo&&!info.logo)logo.remove();
  if(info.logo && logo.getAttribute('src')!=='/api/art/logo?v='+d.revision)logo.src='/api/art/logo?v='+d.revision;
  const art=document.querySelector('.art img');
  const preview=d.printing&&info.preview?'/api/art/preview?v='+encodeURIComponent(d.active.name)+'-'+d.revision:'printer.svg';
  if(art.getAttribute('src')!==preview)art.src=preview;
  document.querySelector('.machine h2').textContent=info.printer||'Bambu Lab A1';
  if(d.fleet?.length>1&&!$('fleet')){
    const picker=select(d.fleet.map(p=>[p.port,p.name]),location.port);
    picker.id='fleet';picker.onchange=()=>location.href='http://127.0.0.1:'+picker.value+'/';
    document.querySelector('.machine').append(picker);
  }
  const ready=studio.orders.filter(o=>o.status==='Ready'&&(!o.due||o.due<=day(new Date())));
  if(ready.length)warnings.push(ready.length+' orders ready for pickup');
  for(const task of studio.tasks)if(!due(task)&&task.interval)warnings.push(task.name+' · '+(task.baseline+task.interval-hours()).toFixed(1)+' h to service');
  $('insights').replaceChildren();
  if(!d.printing)return;
  if(info.first)warnings.push('First layer · Check bed adhesion');
  const alertKey=d.active.startedAt||d.active.name;
  if(!info.alert)sessionStorage.removeItem('checkedPrint');
  if(info.alert){
    const checked=sessionStorage.checkedPrint===alertKey;
    if(!checked)warnings.push('AI inspection - check for loose filament or detachment');
    $('insights').append(action(checked?'Inspection acknowledged. Show warning':'Acknowledge AI inspection',()=>{
      if(checked)sessionStorage.removeItem('checkedPrint');
      else sessionStorage.checkedPrint=alertKey;
      refresh();
    },'soft'));
  }
  if(d.media?.recordError)warnings.push(d.media.recordError);
  if(d.media?.aiError)warnings.push(d.media.aiError);
  const pct=value=>value==null?'—':value+'%';
  const metrics=[['Speed factor',pct(info.speed)],['Part fan',pct(info.fan)],['Hotend fan',pct(info.hotend)],['Filament changes',info.changes||0]];
  $('insights').append(cards(metrics));
  if(!displayOnly){
    const line=[];
    if(studio.preferences.record)line.push((d.media?.frames||0)+' frames captured');
    if(studio.preferences.detect)line.push(d.media?.score==null?'AI awaiting frame':'AI inspection active');
    if(line.length)$('insights').append(el('p',line.join(' · ')));
  }
}
setInterval(applyAppearance,60000);
