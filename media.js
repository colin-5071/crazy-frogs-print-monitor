const fs=require('node:fs');
const path=require('node:path');
const {Worker}=require('node:worker_threads');
const {spawn}=require('node:child_process');

module.exports=function media(app,dir,notify,options){
  const folder=path.join(dir,'timelapses');
  const model=path.join(__dirname,'data','detector.onnx');
  fs.mkdirSync(folder,{recursive:true});
  const state={available:fs.existsSync(model)};
  let current,worker,lastFrame=0,strikes=0,busy=false;
  const key=job=>String(Date.parse(job.startedAt));
  const enabled=()=>options().record!==false || (options().detect!==false && state.available);
  function encode(id){
    const src=path.join(folder,id);
    if(!fs.existsSync(path.join(src,'000000.jpg')))return;
    const dest=src+'.mp4';
    const ff=spawn(require('@ffmpeg-installer/ffmpeg').path,[
      '-nostdin','-loglevel','error','-y','-framerate','12','-i',path.join(src,'%06d.jpg'),
      '-vf','scale=960:-2','-threads','2','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',dest
    ],{windowsHide:true,stdio:'ignore'});
    ff.on('error',()=>state.recordError='Video encoder unavailable');
    ff.on('close',code=>{
      if(code!==0){state.recordError='Video encoding failed. Frames retained.';return}
      try{
        for(const file of fs.readdirSync(src))if(/^\d{6}\.jpg$/.test(file))fs.unlinkSync(path.join(src,file));
        fs.rmdirSync(src);
      }catch{state.recordError='Video saved. Check temporary frames.'}
    });
  }
  function jobChanged(job){
    const id=job?key(job):null;
    if(current===id)return;
    if(current)encode(current);
    current=id;
    strikes=lastFrame=0;
    state.alert=false;
    state.score=null;
    state.frames=0;
    if(current&&fs.existsSync(path.join(folder,current)))state.frames=fs.readdirSync(path.join(folder,current)).filter(f=>f.endsWith('.jpg')).length;
  }
  function frame(bytes){
    if(!current||Date.now()-lastFrame<15000)return;
    lastFrame=Date.now();
    if(options().record!==false){
      try{
        const target=path.join(folder,current);
        fs.mkdirSync(target,{recursive:true});
        const stat=fs.statfsSync(target);
        if(stat.bavail*stat.bsize<2e9)throw Error('Low disk space');
        fs.writeFileSync(path.join(target,String(state.frames).padStart(6,'0')+'.jpg'),bytes);
        state.frames++;
        state.recordError=null;
      }catch(err){state.recordError='Recording paused. '+err.code}
    }
    if(!state.available||options().detect===false||busy)return;
    busy=true;
    if(!worker){
      worker=new Worker(path.join(__dirname,'detector.js'),{workerData:model});
      worker.on('error',()=>{state.aiError='Detector unavailable';worker=null;busy=false});
    }
    const job=current;
    worker.once('message',result=>{
      busy=false;
      if(current!==job||options().detect===false)return;
      if(result.error){state.aiError='Detector unavailable';return}
      state.aiError=null;
      state.score=result.score;
      strikes=result.anomaly?strikes+1:0;
      if(strikes===3)notify('Unusual print image. Inspect the print for loose filament or detachment.');
      state.alert=strikes>=3;
    });
    worker.postMessage(bytes);
  }
  app.get('/api/videos',(req,res)=>res.json(fs.readdirSync(folder).filter(f=>/^\d+\.mp4$/.test(f)&&!fs.existsSync(path.join(folder,f.slice(0,-4)))).sort().reverse()));
  app.get('/videos/:file',(req,res)=>{
    if(!/^\d+\.mp4$/.test(req.params.file))return res.sendStatus(404);
    res.sendFile(req.params.file,{root:folder});
  });
  return {enabled,jobChanged,frame,state};
};
