const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');

module.exports = function studio(app, dir, db, save, env) {
  const file = path.join(dir,'studio.json');
  const defaults = {
    kg:+(env.FILAMENT_COST_KG || 25), kw:+(env.POWER_KW || .12),
    electricity:+(env.ELECTRICITY_KWH || .30), low:100, seller:'Crazy Frogs'
  };
  let store = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) :
    {revision:0, settings:defaults, spools:[], products:[], orders:[], tasks:[]};
  store.customers??=[];
  store.preferences??={record:true,detect:true};
  store.nextInvoice??=1;
  for(const order of store.orders)order.number??=store.nextInvoice++;
  const valid = n => Number.isFinite(n) && n >= 0 && n < 1e9;
  const schemas = {
    customers:'name contact notes',
    settings:'seller kg kw electricity low',
    spools:'name colour supplier weight price',
    products:'name price model grams photo',
    orders:'customer name quantity price expense status due notes',
    tasks:'name due interval baseline'
  };
  const numeric = 'kg kw electricity low weight price grams quantity expense interval baseline'.split(' ');
  const used = id => db.jobs.reduce((n,j)=>n+(j.spool===id ? j.grams || 0 : 0),0);
  function cost(j) {
    const s = store.settings;
    const spool = store.spools.find(p=>p.id===j.spool);
    const kg = spool ? spool.price*1000/spool.weight : s.kg;
    const power = j.hours*s.kw*s.electricity;
    return {...j,power,cost:j.grams==null ? null : power+j.grams*kg/1000};
  }
  function estimate(job) {
    const product = store.products.find(p=>p.model && p.model===job.name && p.grams>0);
    if (product && job.result==='Completed' && job.grams==null) {
      job.grams=product.grams;
      job.source='Catalogue estimate';
    }
  }
  let alertFailed = false;
  async function notify(message) {
    if (!env.NTFY_TOPIC) return;
    try {
      const response = await fetch('https://ntfy.sh/'+encodeURIComponent(env.NTFY_TOPIC), {
        method:'POST',body:'Crazy Frogs · '+message,signal:AbortSignal.timeout(10000)
      });
      alertFailed = !response.ok;
    } catch { alertFailed = true; }
  }
  app.get('/api/studio',(req,res)=>res.json({...store,
    spools:store.spools.map(p=>({...p,used:used(p.id)})),
    phone:!!env.NTFY_TOPIC,alertFailed
  }));
  app.post('/api/studio/:type',(req,res)=>{
    const type=req.params.type;
    if (!Object.hasOwn(schemas,type)) return res.sendStatus(404);
    const {revision,id,values,remove,move}=req.body;
    if (revision!==store.revision) return res.status(409).send('Records changed. Reopen this page and try again.');
    const next=structuredClone(store);
    const list=next[type];
    const index=id && Array.isArray(list) ? list.findIndex(x=>x.id===id) : -1;
    if (id && index<0) return res.sendStatus(404);
    if (remove && id) {
      if (type==='spools' && db.jobs.some(j=>j.spool===id)) return res.status(409).send('Unassign this spool from print history first.');
      if(type==='orders'&&list[index].status==='Delivered'){
        const product=next.products.find(p=>p.id===list[index].productId);
        if(product)product.stock=(product.stock||0)+list[index].quantity;
      }
      list.splice(index,1);
    } else if (move && id && type==='orders') {
      list.splice(Math.max(0,index+Math.sign(move)),0,list.splice(index,1)[0]);
    } else {
      const item={};
      for (const key of schemas[type].split(' ')) {
        const v=values?.[key];
        if (numeric.includes(key) ? !valid(v) : typeof v!=='string' || v.length>(key==='photo'?500000:500)) return res.status(400).send('Check '+key);
        item[key]=v;
      }
      if (item.photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(item.photo)) return res.sendStatus(400);
      if (item.weight===0 || (type==='orders' && (!Number.isInteger(item.quantity)||!item.quantity))) return res.sendStatus(400);
      if(type==='products'){
        if(!Number.isInteger(values.stock??0)||!valid(values.stock??0))return res.status(400).send('Check stock');
        item.stock=values.stock??0;
      }
      if(type==='orders'){
        const previous=list[index];
        item.number=previous?.number??next.nextInvoice++;
        item.delivered=item.status==='Delivered'?(previous?.delivered||new Date().toISOString()):null;
        item.productId=previous?.name===item.name?previous.productId:next.products.find(p=>p.name===item.name)?.id;
        const old=next.products.find(p=>p.id===previous?.productId);
        if(old && previous?.status==='Delivered')old.stock=(old.stock||0)+previous.quantity;
        const product=next.products.find(p=>p.id===item.productId);
        if(product && item.status==='Delivered'){
          if((product.stock||0)<item.quantity)return res.status(409).send('Increase finished stock in Products before delivery.');
          product.stock-=item.quantity;
        }
      }
      if (type==='settings') next.settings=item;
      else if (id) list[index]={...list[index],...item};
      else list.push({...item,id:randomUUID(),created:new Date().toISOString()});
    }
    commit(next);
    res.sendStatus(204);
  });
  function commit(next){
    next.revision++;
    fs.writeFileSync(file+'.tmp',JSON.stringify(next));
    fs.renameSync(file+'.tmp',file);
    store=next;
  }
  app.post('/api/preferences',(req,res)=>{
    const {record,detect,logo}=req.body;
    if(typeof record!=='boolean'||typeof detect!=='boolean'||typeof logo!=='string'||logo.length>500000||
      (logo&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(logo)))return res.sendStatus(400);
    commit({...store,preferences:{record,detect,logo}});
    res.sendStatus(204);
  });
  app.post('/api/grams/:index',(req,res)=>{
    const {startedAt,grams,spool,sale}=req.body;
    const job=startedAt ? db.jobs.find(j=>j.startedAt===startedAt) : db.jobs[Number(req.params.index)];
    if (!job || !valid(grams) || (sale!=null && !valid(sale)) ||
        (spool && !store.spools.some(p=>p.id===spool))) return res.sendStatus(400);
    if (spool!==undefined) job.spool=spool;
    if (sale!==undefined) job.sale=sale;
    job.grams=grams;
    job.source='Manual';
    save();
    res.sendStatus(204);
  });
  const folder=path.join(dir,'backups');
  function backup() {
    try {
      fs.mkdirSync(folder,{recursive:true});
      const dest=path.join(folder,new Date().toISOString().slice(0,10)+'.json');
      fs.writeFileSync(dest+'.tmp',JSON.stringify({history:db,studio:store}));
      fs.renameSync(dest+'.tmp',dest);
      const files=fs.readdirSync(folder).filter(f=>/^\d{4}-\d\d-\d\d\.json$/.test(f)).sort();
      for (const f of files.slice(0,-30)) fs.unlinkSync(path.join(folder,f));
    } catch(err) { console.error('Backup failed',err.message); }
  }
  backup();
  setInterval(backup,3600000).unref();
  app.get('/backup.json',(req,res)=>res.attachment('crazy-frogs.json').json({history:db,studio:store}));
  return {cost,estimate,notify,getStore:()=>store,revision:()=>store.revision};
};
