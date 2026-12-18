const fs=require('fs');
const path=require('path');
const {spawn}=require('child_process');
const root=__dirname;
const log=path.join(root,'data','monitor.log');
fs.mkdirSync(path.dirname(log),{recursive:true});
let failures=0;
function run(){
  if(fs.existsSync(log) && fs.statSync(log).size>2000000)fs.renameSync(log,log+'.previous');
  const fd=fs.openSync(log,'a');
  const start=Date.now();
  const child=spawn(process.execPath,[path.join(root,'server.js')],{cwd:root,windowsHide:true,stdio:['ignore',fd,fd]});
  fs.closeSync(fd);
  child.once('exit',(code,signal)=>{
    if(code===0||signal==='SIGINT'||signal==='SIGTERM')return;
    failures=Date.now()-start>120000?1:failures+1;
    if(failures<=5)setTimeout(run,Math.min(60000,5000*failures));
  });
}
run();
