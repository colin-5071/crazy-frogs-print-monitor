const $ = id => document.getElementById(id);
let fetching = false;
let lastHistory;
const drafts = new Map();

function badge(id, text, tone = '') {
  $(id).textContent = text;
  $(id).className = 'badge ' + tone;
}

function renderHistory(jobs) {
  const signature = JSON.stringify([jobs,filters()]);
  if (signature === lastHistory || $('rows').contains(document.activeElement)) return;
  const completed = jobs.filter(job => job.result === 'Completed').length;
  $('summary').textContent = jobs.length + (jobs.length === 1 ? ' recorded job' : ' recorded jobs') + ' · ' + completed + ' completed';
  $('empty').hidden = jobs.length > 0;
  $('rows').replaceChildren();
  jobs.forEach((job,index) => {
    if (!matches(job)) return;
    const row = $('rows').insertRow();
    for (const value of [job.name, job.result, job.hours.toFixed(2)]) {
      row.insertCell().textContent = value;
    }
    const input = document.createElement('input');
    const button = document.createElement('button');
    input.type = 'number';
    input.min = 0;
    input.step = 'any';
    input.required = true;
    input.setAttribute('aria-label', 'Filament in grams for ' + job.name);
    input.value = drafts.get(job.startedAt) ?? job.grams ?? '';
    input.oninput = () => {
      drafts.set(job.startedAt,input.value);
      button.textContent = 'Save';
    };
    button.textContent = 'Save';
    button.onclick = async () => {
      if (!input.reportValidity()) return;
      button.disabled = input.disabled = true;
      try {
        const response = await fetch('/api/grams/' + index, {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({grams:Number(input.value), startedAt:job.startedAt})
        });
        if (!response.ok) throw Error();
        drafts.delete(job.startedAt);
        button.textContent = 'Saved';
      } catch {
        button.textContent = 'Retry';
      } finally {
        button.disabled = input.disabled = false;
        refresh();
      }
    };
    row.cells[0].append(el('p',dateText(job.endedAt)),el('p',job.source||''));
    if(job.reason)row.cells[0].append(el('p',job.reason));
    if(job.changes?.length){
      const details=el('details');
      details.append(el('summary',job.changes.length+' filament changes'));
      for(const c of job.changes)details.append(el('p','Layer '+c.layer+' \u00b7 Slot '+(c.from+1)+' \u2192 '+(c.to+1)));
      row.cells[0].append(details);
    }
    row.insertCell().append(input,button);
    row.insertCell().textContent = job.cost == null ? '—' : '$' + job.cost.toFixed(2);
    row.cells[4].append(el('p',money(job.power)+' power'));
    const edit=el('button',job.sale==null?'Set price & spool':money(job.sale));
    edit.onclick=()=>editJob(job,index);
    row.insertCell().append(edit,el('p',job.sale!=null && job.cost!=null ? money(job.sale-job.cost)+' profit':''));
    if(job.spool) row.cells[3].append(el('p',studio?.spools.find(s=>s.id===job.spool)?.name||''));
  });
  lastHistory = signature;
}

function clearPrint(){
  $('watch').disabled=true;
  $('insights').replaceChildren();
  document.querySelector('.art img').setAttribute('src','printer.svg');
  stopCamera();
  $('progress').value=0;
  for(const key of ['current','percent','nozzle','bed','remaining','extra','temps','ams','feed']){
    $(key).replaceChildren();
  }
}

async function refresh() {
  if (fetching) return;
  fetching = true;
  try {
    const response = await fetch('/api/status',{signal:AbortSignal.timeout(9000)});
    if (!response.ok) throw Error();
    const d = await response.json();
    badge('connection', d.connected ? 'Connected' : 'Disconnected', d.connected ? 'good' : 'bad');
    const states = {RUNNING:'Printing', PREPARE:'Preparing', PAUSE:'Paused', FINISH:'Completed', FAILED:'Failed', IDLE:'Idle'};
    const fresh = d.connected && Date.now()-Date.parse(d.lastSeen)<90000;
    const state = !fresh ? null : d.active ? d.state : 'IDLE';
    badge('state', states[state] || state || 'Waiting for report',
      state === 'PAUSE' ? 'warn' : state && d.active ? 'good' : '');
    $('report').textContent = d.lastSeen ? new Date(d.lastSeen).toLocaleString('en-AU',{dateStyle:'medium',timeStyle:'medium'}) : 'Never';
    d.printing=Boolean(d.connected && d.active && ['RUNNING','PREPARE','PAUSE'].includes(d.state)
      && Date.now()-Date.parse(d.lastSeen)<90000);
    if(!d.printing) clearPrint();
    else {
    $('watch').disabled=false;
    $('current').textContent = d.active?.name || 'No active print';
    $('progress').value = d.progress ?? 0;
    $('percent').textContent = d.progress == null ? '—' : d.progress + '%';
    for (const key of ['nozzle','bed']) {
      $(key).textContent = d[key] == null ? '—' : Number(d[key]).toFixed(1) + ' °C';
    }
    const m = d.remaining;
    $('remaining').textContent = m == null ? '—' : m < 60 ? m + ' min' : Math.floor(m/60) + ' h ' + m%60 + ' min';
    }
    await updateStudio(d);
    if(!displayOnly) renderHistory(d.jobs);
  } catch {
    clearPrint();
    badge('connection','Dashboard offline','bad');
    if (!lastHistory) $('summary').textContent = 'History unavailable';
  } finally {
    fetching = false;
  }
}

