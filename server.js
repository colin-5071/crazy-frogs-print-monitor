require('dotenv').config();
const express=require('express'), mqtt=require('mqtt'), fs=require('fs'), path=require('path');
const e=process.env; if(!e.PRINTER_IP||!e.PRINTER_SERIAL||!e.PRINTER_ACCESS_CODE) throw Error('Copy .env.example to .env and enter printer details');
const app=express();
const host=e.HOST||'127.0.0.1';
const port=Number(e.PORT||4000);
const url='http://'+(host==='0.0.0.0'?'127.0.0.1':host.includes(':')?'['+host+']':host)+':'+port;

// Bind before creating backups, opening MQTT or starting the LAN listener.
const server=require('node:http').createServer(app);
server.on('error',async err=>{
  if(err.code==='EADDRINUSE'){
    try {
      const response=await fetch(url+'/api/status',{signal:AbortSignal.timeout(2500),redirect:'error'});
      const status=await response.json();
      if(response.ok && typeof status.connected==='boolean' && Array.isArray(status.jobs) && 'lastSeen' in status){
        console.log('Crazy Frogs is already running. Open '+url+' in your browser.');
        return;
      }
    } catch {}
    console.error('Port '+port+' is in use at '+host+'. Could not confirm a running monitor. Check the existing process before restarting.');
  } else {
    console.error('Unable to start the dashboard at '+url+' ('+err.message+')');
  }
  process.exitCode=1;
});
server.listen(port,host,()=>{
  const fleet=[{name:e.PRINTER_NAME||'Bambu Lab A1',port}];
  startMonitor(app,e,path.join(__dirname,'data'),fleet);
  require('./lan')(e);
  for(let i=2;i<=16;i++){
    const prefix='PRINTER_'+i+'_';
    if(!e[prefix+'IP']||!e[prefix+'SERIAL']||!e[prefix+'ACCESS_CODE'])continue;
    const other=express();
    const settings={...e,PRINTER_IP:e[prefix+'IP'],PRINTER_SERIAL:e[prefix+'SERIAL'],PRINTER_ACCESS_CODE:e[prefix+'ACCESS_CODE'],PRINTER_NAME:e[prefix+'NAME']||'Printer '+i};
    const otherPort=Number(e[prefix+'PORT']||port+i);
    other.listen(otherPort,'127.0.0.1',()=>{
      fleet.push({name:settings.PRINTER_NAME,port:otherPort});
      startMonitor(other,settings,path.join(__dirname,'data','printer-'+i),fleet);
    }).on('error',err=>console.error('Printer '+i,err.message));
  }
  console.log('Dashboard ready at '+url);
});

function startMonitor(app,e,dir,fleet){
  fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'history.json');
  let db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{jobs:[],active:null};
  function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(db,null,2));fs.renameSync(file+'.tmp',file)}
  
  app.use(express.json({limit:'600kb'}));
  app.use(express.static(path.join(__dirname,'public')));
  const {cost,estimate,notify,revision,getStore}=require('./studio')(app,dir,db,save,e);
  function printing(){
    return connected && db.active && ['RUNNING','PREPARE','PAUSE'].includes(status.gcode_state)
      && Date.now()-Date.parse(lastSeen)<90000;
  }
  const media=require('./media')(app,dir,notify,()=>getStore().preferences);
  media.jobChanged(db.active);
  const checkFeed=require('./camera')(app,e,printing,media);
  app.use('/three',express.static(path.join(__dirname,'node_modules','three')));
  app.get('/api/qr/:id',async(req,res)=>{
    const order=getStore().orders.find(o=>o.id===req.params.id);
    if(!order)return res.sendStatus(404);
    try{
      const qr=await require('qrcode').toBuffer('Crazy Frogs | Order '+order.number+' | '+order.id);
      res.type('png').send(qr);
    }catch{res.sendStatus(500)}
  });
  app.get('/api/art/:key',(req,res)=>{
    const store=getStore();
    const image=req.params.key==='logo'?store.preferences.logo:
      req.params.key==='preview'&&printing()?store.products.find(p=>p.model===db.active.name)?.photo:null;
    if(!image)return res.sendStatus(404);
    res.set('Cache-Control','no-store').type('jpeg').send(Buffer.from(image.split(',')[1],'base64'));
  });
  function display(){
    const store=getStore();
    const queue=store.orders.filter(o=>['Queued','Printing'].includes(o.status));
    const fan=v=>v==null?null:Math.round(Number(v)*100/15);
    const last=db.jobs[0];
    return {
      revision:store.revision,printer:e.PRINTER_NAME||'Bambu Lab A1',brand:store.settings.seller,
      logo:!!store.preferences.logo,preview:!!db.active&&store.products.some(p=>p.model===db.active.name&&p.photo),
      queue:queue.map(o=>({quantity:o.quantity,status:o.status})),
      speed:status.spd_mag,fan:fan(status.cooling_fan_speed),hotend:fan(status.heatbreak_fan_speed),
      first:printing()&&Number(status.layer_num)===1,
      changes:db.active?.changes?.length||0,alert:printing()&&store.preferences.detect&&media.state.alert,
      last:last&&{endedAt:last.endedAt,result:last.result,reason:last.reason}
    };
  }
  setInterval(checkFeed,3000).unref();
  const samples=[];
  let status={},connected=false,lastSeen=null;
  const client=mqtt.connect(`mqtts://${e.PRINTER_IP}:8883`,{username:'bblp',password:e.PRINTER_ACCESS_CODE,rejectUnauthorized:false,reconnectPeriod:5000,connectTimeout:10000});
  const topic=`device/${e.PRINTER_SERIAL}`;
  client.on('connect',()=>{connected=true;client.subscribe(topic+'/report',err=>{if(!err)client.publish(topic+'/request',JSON.stringify({pushing:{sequence_id:'1',command:'pushall'}}))})});
  client.on('close',()=>{connected=false;checkFeed()});client.on('error',err=>console.error('MQTT:',err.message));
  client.on('message',(t,b)=>{try{const p=JSON.parse(b).print;if(!p)return;lastSeen=new Date().toISOString();
  if (p.print_error && Number(p.print_error) && p.print_error!==status.print_error) notify('Printer error '+p.print_error);
  if (p.ams) p.ams={...status.ams,...p.ams};
  Object.assign(status,p);
  if (!['RUNNING','PREPARE','PAUSE'].includes(status.gcode_state)) samples.length=0;
  else if ((p.nozzle_temper!=null || p.bed_temper!=null) && Date.now()-(samples.at(-1)?.time||0)>=5000) {
    samples.push({time:Date.now(),nozzle:status.nozzle_temper,bed:status.bed_temper});
    if(samples.length>360) samples.shift();
  }
  const s=p.gcode_state;const id=String(status.subtask_id||'');const name=status.subtask_name||status.gcode_file||'Unknown print';
  if(['RUNNING','PREPARE','PAUSE'].includes(s)&&!db.active){db.active={id,name,startedAt:lastSeen,observedStart:true,grams:null};save()}
  if(db.active&&['FINISH','FAILED','IDLE'].includes(s)){const job={...db.active,endedAt:lastSeen,result:s==='FINISH'?'Completed':s==='FAILED'?'Failed':'Unknown / stopped'};job.hours=(Date.parse(job.endedAt)-Date.parse(job.startedAt))/3600000;if(s==='FAILED')job.reason=Number(status.print_error)?'Printer code '+status.print_error:status.hms?.length?'HMS '+status.hms[0].code:'No reason reported';
  estimate(job);
  db.jobs.unshift(job);db.active=null;save();
  notify('Print '+job.result.toLowerCase())}
  media.jobChanged(db.active);
  if(db.active){
    const tray=Number(status.ams?.tray_now);
    if(Number.isInteger(tray)&&tray>=0&&tray<254&&tray!==db.active.tray){
      if(db.active.tray!=null){
        db.active.changes??=[];
        db.active.changes.push({at:lastSeen,from:db.active.tray,to:tray,layer:status.layer_num});
      }
      db.active.tray=tray;save();
    }
    if(Number(status.layer_num)===1&&!db.active.inspected && status.gcode_state==='RUNNING'){
      db.active.inspected=true;save();notify('First layer started. Check bed adhesion.');
    }
  }
  checkFeed();
  }catch(err){console.error('Report:',err.message)}});
  app.get('/api/status',(req,res)=>res.json({
    display:display(),fleet,media:media.state,connected,lastSeen,state:status.gcode_state,progress:status.mc_percent,
    nozzle:status.nozzle_temper,bed:status.bed_temper,remaining:status.mc_remaining_time,
    layer:status.layer_num,layers:status.total_layer_num,error:status.print_error,
    hms:status.hms,ams:status.ams,samples,revision:revision(),
    active:db.active,jobs:db.jobs.map(cost)
  }));
  app.get('/history.csv',(req,res)=>{const q=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';res.attachment('print-history.csv').type('text/csv').send(['Name,Started,Ended,Result,Hours,Grams,Estimated AUD',...db.jobs.map(cost).map(j=>[j.name,j.startedAt,j.endedAt,j.result,j.hours,j.grams,j.cost].map(q).join(','))].join('\n'))});
}
