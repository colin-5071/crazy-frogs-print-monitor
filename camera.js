const tls = require('node:tls');

module.exports = function camera(app, env, active=()=>true, media) {
  const viewers = new Set();
  let socket,retryAt=0;
  function connect() {
    const stream = socket = tls.connect({
      host:env.PRINTER_IP, port:6000, rejectUnauthorized:false
    }, () => {
      const auth = Buffer.alloc(80);
      auth.writeUInt32LE(64);
      auth.writeUInt32LE(0x3000,4);
      auth.write('bblp',16);
      auth.write(env.PRINTER_ACCESS_CODE,48,32,'ascii');
      stream.write(auth);
    });
    let data = Buffer.alloc(0);
    stream.setTimeout(12000, () => stream.destroy());
    stream.on('error', () => stream.destroy());
    stream.on('close', () => {
      if (socket !== stream) return;
      socket = null;
      retryAt=Date.now()+10000;
      for (const res of viewers) res.end();
      viewers.clear();
    });
    stream.on('data', chunk => {
      data = Buffer.concat([data, chunk]);
      while (data.length >= 16) {
        const size = data.readUInt32LE();
        if (size < 4 || size > 5000000) return stream.destroy();
        if (data.length < size + 16) return;
        const frame = data.subarray(16,16+size);
        data = data.subarray(size+16);
        if (frame.readUInt16BE() !== 0xffd8 || frame.readUInt16BE(size-2) !== 0xffd9) continue;
        if(active())media?.frame(frame);
        for (const res of viewers) {
          if (res.writableNeedDrain) continue;
          res.write('--frog\r\nContent-Type: image/jpeg\r\nContent-Length: '+size+'\r\n\r\n');
          res.write(frame);
          res.write('\r\n');
        }
      }
    });
  }
  app.get('/camera', (req,res) => {
    if (req.get('Sec-Fetch-Site') === 'cross-site') return res.sendStatus(403);
    if(!active()) return res.sendStatus(409);
    res.set({'Content-Type':'multipart/x-mixed-replace; boundary=frog','Cache-Control':'no-store'});
    viewers.add(res);
    res.on('close', () => {
      viewers.delete(res);
      if (!viewers.size && !media?.enabled()) socket?.destroy();
    });
    if (!socket || socket.destroyed) connect();
  });
  return function checkFeed(){
    if(active()){
      if(media?.enabled()){
        if(!socket && Date.now()>=retryAt)connect();
        return;
      }
      if(viewers.size)return;
    }
    socket?.destroy();
    for(const res of viewers)res.end();
    viewers.clear();
  };
};
