const {parentPort,workerData}=require('node:worker_threads');
const ort=require('onnxruntime-node');
const jpeg=require('jpeg-js');
let session;
parentPort.on('message',async bytes=>{
  try{
    session??=await ort.InferenceSession.create(workerData,{intraOpNumThreads:2});
    const {width,height,data}=jpeg.decode(bytes,{useTArray:true,maxResolutionInMP:8});
    const pixels=new Float32Array(3*128*128);
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      const src=4*(Math.floor((y+.5)*height/128)*width+Math.floor((x+.5)*width/128));
      for(let c=0;c<3;c++)pixels[c*16384+y*128+x]=data[src+c]/255;
    }
    const result=await session.run({input:new ort.Tensor('float32',pixels,[1,3,128,128])});
    parentPort.postMessage({anomaly:!!result.pred_label.data[0],score:result.pred_score.data[0]});
  }catch(err){parentPort.postMessage({error:err.message})}
});
