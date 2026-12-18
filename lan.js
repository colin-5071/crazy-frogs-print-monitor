const http = require('node:http');
const express = require('express');

function listenLAN(env) {
  const host = env.LAN_IP;
  if (!host || env.HOST !== '127.0.0.1') return;
  const port = Number(env.PORT || 4000);
  const network = host.slice(0,host.lastIndexOf('.')+1);
  const app = express();

  const {randomInt,randomBytes}=require('node:crypto');
  const sessions=new Map();
  let pin,expires=0,attempts=0;
  const local=express();
  const html='<meta name="viewport" content="width=device-width,initial-scale=1"><title>Crazy Frogs</title><style>body{font:22px system-ui;background:#09141c;color:white;text-align:center;padding:10vh 4vw}h1{color:#57edb0}input,button{font:inherit;padding:12px;border-radius:10px;margin:6px;max-width:90%}button{background:#57edb0}</style><h1>Crazy Frogs</h1>';
  local.get('/',(req,res)=>{
    if(!['127.0.0.1','localhost'].includes(req.hostname))return res.status(403).send('Open the pairing page on the monitor computer using 127.0.0.1.');
    if(Date.now()>=expires){
      pin=String(randomInt(10000000,100000000));
      expires=Date.now()+300000;
      attempts=0;
    }
    res.set({'Cache-Control':'no-store','X-Frame-Options':'DENY'}).send(html+'<p>Open http://'+host+':'+port+' on your device and enter</p><h2>'+pin+'</h2><p>This code grants read-only printer and camera access. Single use &middot; expires in five minutes. Refresh for a code after expiry.</p>');
  });
  const pairing=local.listen(port+1,'127.0.0.1');
  pairing.on('error',err=>{expires=0;console.error('Local pairing unavailable',err.message)});
  const form=tv=>html+'<p>On the monitor computer open http://127.0.0.1:'+(port+1)+' to get a pairing code.</p><form method="post" action="/pair'+(tv?'-tv':'')+'"><input name="pin" aria-label="Pairing code" type="password" inputmode="numeric" maxlength="8" required placeholder="8-digit code"><button>Open '+(tv?'TV display':'dashboard')+'</button></form>';
  app.use(['/pair','/pair-tv'],express.urlencoded({extended:false,limit:'1kb'}));
  const paths = new Set(['/tv.html','/tv.js','/icon.svg','/printer.svg','/camera','/api/status','/api/art/logo','/api/art/preview','/wall.js','/wall.css']);
  const dashboard=new Set([...paths,'/','/index.html','/monitor.js','/studio.js','/studio.css','/tools.js','/tools.css','/style.css','/manifest.webmanifest','/icon-192.png','/icon-512.png','/sw.js','/api/studio']);
  app.use((req,res)=>{
    if (!req.socket.remoteAddress.startsWith(network))
      return res.status(403).send('Connect to the same home network as the monitor ('+network+'x).');
    if (req.headers.host !== host+':'+port)
      return res.status(403).send('Open http://'+host+':'+port+' directly.');
    const entry=req.method==='GET' && ['/', '/tv.html'].includes(req.path);
    if (req.get('Sec-Fetch-Site')==='cross-site' && !entry)
      return res.status(403).send('Open the TV display directly before using this resource.');
    res.set({'Cache-Control':'no-store','X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin'});
    if(req.method==='POST' && ['/pair','/pair-tv'].includes(req.path)){
      const tv=req.path==='/pair-tv';
      if(Date.now()>=expires||++attempts>10||req.body?.pin!==pin)
        return res.status(401).send(form(tv)+'<p>Invalid or expired code. Check the monitor computer.</p>');
      expires=0;
      const key=randomBytes(32).toString('hex');
      for(const [id,session] of sessions)if(session.end<Date.now())sessions.delete(id);
      sessions.set(key,{tv,end:Date.now()+30*86400000});
      res.cookie('frogTV',key,{httpOnly:true,sameSite:'lax',maxAge:30*86400000});
      return res.redirect(303,tv?'/tv.html':'/');
    }
    const path=req.path;
    const token=req.headers.cookie?.match(/(?:^|; *)frogTV=([a-f0-9]{64})/i)?.[1];
    const session=sessions.get(token);
    if(!session || session.end<=Date.now() || (session.tv && !paths.has(path))) {
      if(entry)return res.send(form(path==='/tv.html'));
      return res.sendStatus(401);
    }
    if(req.method!=='GET'||!dashboard.has(path))return res.sendStatus(404);
    if(path==='/'||path==='/index.html'){
      const file=require('node:path').join(__dirname,'public','index.html');
      return res.send(require('node:fs').readFileSync(file,'utf8').replace('<html lang="en">','<html lang="en" data-display-only>'));
    }
    if(path==='/api/studio')return res.json({revision:0,orders:[],spools:[],tasks:[]});
    const headers={};
    for(const key of ['content-type','content-length','accept']) {
      if(req.headers[key]) headers[key]=req.headers[key];
    }
    const upstream=http.request({hostname:'127.0.0.1',port,method:req.method,
      path,headers},response=>{
      response.on('error',()=>res.destroy());
      if(path==='/api/status'){
        let body='';
        response.setEncoding('utf8');
        response.on('data',chunk=>body+=chunk);
        response.on('end',()=>{
          try{
            const {display,connected,lastSeen,state,progress,nozzle,bed,remaining,layer,layers,error,hms,active,samples,jobs,ams}=JSON.parse(body);
            res.json({display,connected,lastSeen,state,progress,nozzle,bed,remaining,layer,layers,error,
              revision:Number.isInteger(display?.revision)?display.revision:0,samples,
              jobs:jobs.map(({hours,result})=>({hours,result})),
              ams:{tray_now:ams?.tray_now,ams:ams?.ams?.map(unit=>({id:unit.id,tray:unit.tray?.map(({id,tray_color,tray_type,remain})=>({id,tray_color,tray_type,remain}))}))},
              hms:hms?.length?[{}]:[],active:active?{name:active.name}:null});
          }catch{res.sendStatus(502)}
        });
      }else{
        res.writeHead(response.statusCode,response.headers);
        response.pipe(res);
      }
    });
    upstream.on('error',()=>{if(!res.headersSent)res.sendStatus(502);else res.destroy()});
    res.on('close',()=>upstream.destroy());
    req.pipe(upstream);
  });
  const server=app.listen(port,host,()=>console.log('LAN display on http://'+host+':'+port));
  server.on('error',err=>console.error('LAN listener:',err.message));
  server.on('close',()=>pairing.close());
  server.on('error',()=>pairing.close());
  return server;
}
module.exports=listenLAN;
if(require.main===module){
  require('dotenv').config();
  listenLAN(process.env);
}
