self.addEventListener('fetch',event=>{
  if(event.request.mode==='navigate') event.respondWith(fetch(event.request).catch(()=>new Response('Crazy Frogs is offline. Reconnect to the monitor and reload.',{headers:{'Content-Type':'text/plain'}})));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil(clients.openWindow('/#print-history'));
});
