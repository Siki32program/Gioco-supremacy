'use strict';
const $ = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('it-IT', {maximumFractionDigits: 6});
const SLOT = 'regno-mondiale.diagnostic.checkpoint.v27';
let state, selected = 'ALBA_NORD', queue = Promise.resolve(), tickBusy = false;
let last = performance.now(), connected = false;
let projection=null, projectionBasis='', directiveBasis='';
const directiveDrafts=new Map();
const publicDrafts=new Map();
let publicControlProjection=null;
let ministerProjection=null;
let premierDraft='',premierProjection=null;
let coalitionDraft={parties:[],terms:{}},coalitionProjection=null;
let appointmentProjection=null;
const appointmentDrafts=new Map();
let marketQuoteRecord=null, marketQuoteBasis='', marketQuoteBusy=false;
let sessionToken;
try { sessionToken = sessionStorage.getItem('regno.diagnostic.session'); } catch {}
function message(text, error = false) { $('message').textContent = text; $('message').classList.toggle('error', error); }
function enqueue(work) { const next = queue.then(work); queue = next.catch(error => message(error.message, true)); return next; }
async function request(path, body, raw = false) {
  const headers = sessionToken ? {'X-Regno-Session':sessionToken} : {};
  const response = await fetch(path, body === undefined ? {cache: 'no-store', headers} : {
    method: 'POST', headers: {...headers, 'Content-Type': 'application/json', 'X-Regno-Client': 'diagnostic-v1'},
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  const token = response.headers.get('X-Regno-Session');
  if (token) { sessionToken = token; try { sessionStorage.setItem('regno.diagnostic.session',token); } catch {} }
  const text = await response.text();
  if (!response.ok) { let detail; try { detail = JSON.parse(text).error; } catch {} throw new Error(detail || 'Connessione interrotta. Ricarica la pagina per riprovare.'); }
  return raw ? text : JSON.parse(text);
}
function cell(row, value) { const el = document.createElement('td'); el.textContent = value; row.append(el); }
function line(label, value) { const el = document.createElement('div'); el.className = 'line-row'; const a = document.createElement('span'); a.textContent = label; const b = document.createElement('strong'); b.textContent = value; el.append(a,b); return el; }
function total(key, rid) { return Object.values(state.production[key]).reduce((sum, p) => sum + (p[rid] || 0), 0) / state.production.scale; }
function batchSum(key) {
  const manufacturing=Object.values(state.production[key]).reduce((sum,p)=>sum+Object.values(p).reduce((a,b)=>a+b,0),0);
  return manufacturing+Object.values(state.supply||{}).reduce((sum,source)=>sum+source[key],0);
}
function render() {
  if(projection && projectionBasis!==JSON.stringify(state))projection=null;
  const {clock, scenario, production: p} = state;
  const date = new Date(clock.date + 'T12:00:00Z');
  $('date').textContent = new Intl.DateTimeFormat('it-IT', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}).format(date);
  $('elapsed').textContent = `${fmt.format(clock.days_elapsed)} giorni completati`;
  $('status').textContent = clock.paused ? 'In pausa' : 'In esecuzione';
  $('status-dot').classList.toggle('running', !clock.paused);
  $('pause').disabled = false; $('pause').textContent = clock.paused ? '▶ Avvia tempo' : 'Ⅱ Metti in pausa';
  $('progress').value = clock.progress_units;
  for (const b of document.querySelectorAll('[data-speed]')) b.setAttribute('aria-pressed', Number(b.dataset.speed) === clock.speed ? 'true' : 'false');
  $('step').disabled = $('step30').disabled = !clock.paused;
  $('province-count').textContent = scenario.provinces.length;
  $('grain').textContent = fmt.format(total('stocks','GRAIN'));
  $('flour').textContent = fmt.format(total('produced','FLOUR'));
  $('batches').textContent = fmt.format(batchSum('batches'));
  $('last-batches').textContent = `Ultima giornata: ${fmt.format(batchSum('last_day_batches'))} lotti`;
  if (!$('province').options.length) {
    for (const province of scenario.provinces) {
      const option = document.createElement('option'); option.value = province.id; option.textContent = province.name; $('province').append(option);
      const button = document.createElement('button'); button.type='button'; button.dataset.province = province.id;
      button.append(document.createTextNode(province.name)); const small = document.createElement('small'); small.textContent = state.control.countries[province.sovereign_country_id].control === 'player' ? 'ALBA · GIOCATORE' : 'BRUMA · AI'; button.append(small);
      button.addEventListener('click', () => { selected = province.id; render(); }); $('province-map').append(button);
    }
  }
  $('province').value = selected;
  for (const b of document.querySelectorAll('[data-province]')) { b.classList.toggle('selected', b.dataset.province === selected); b.setAttribute('aria-pressed', b.dataset.province === selected ? 'true' : 'false'); }
  const province = scenario.provinces.find(item => item.id === selected);
  const country = scenario.countries.find(item => item.id === province.sovereign_country_id);
  $('province-detail').textContent = `${country.name} · ${fmt.format(province.population)} abitanti · ${province.adjacent_province_ids.length} collegamenti terrestri`;
  $('stocks').replaceChildren();
  for (const resource of scenario.resources) {
    const row = document.createElement('tr'); cell(row, `${resource.name} (${resource.unit === 'tonnellate' ? 't' : resource.unit})`);
    for (const key of ['stocks','consumed','produced']) cell(row, fmt.format(p[key][selected][resource.id] / p.scale));
    $('stocks').append(row);
  }
  renderPremier();
  renderParliament();
  renderCoalition();
  renderDeliveryAudit();
  renderAppointments();
  renderMinisters();
  renderPublicControls();
  renderDirectives();
  renderActorForecast();
  renderMarket();
  renderSupply();
  renderFreight();
  $('line-details').replaceChildren();
  if (province.production.length) {
    const item = province.production[0], recipe = scenario.recipes.find(r => r.id === item.recipe_id);
    const lastCount = p.last_day_batches[selected][recipe.id];
    $('recipe').textContent = `${recipe.name} · ${province.name}`;
    $('production-badge').textContent = clock.days_elapsed === 0 ? 'IN ATTESA DEL PRIMO GIORNO' : lastCount ? 'PRODUZIONE REGISTRATA' : 'NESSUN LOTTO NELL’ULTIMO GIORNO';
    $('line-details').append(line('Capacità della linea', `${fmt.format(item.batches_per_day_capacity)} lotti/giorno`), line('Ultima giornata completata', `${lastCount} lotti`), line('Totale dal giorno iniziale', `${p.batches[selected][recipe.id]} lotti`));
    for (const installation of province.infrastructure) {
      const infra = scenario.infrastructure_types.find(i => i.id === installation.infrastructure_id);
      $('line-details').append(line(infra.name + ' · capacità condivisa', `${fmt.format(installation.capacity)} ${infra.capacity_unit}`));
    }
  } else {
    $('recipe').textContent = 'Nessuna linea manifatturiera installata nella provincia selezionata.';
    $('production-badge').textContent = (state.scenario.primary_sources||[]).some(source=>source.province_id===selected) ? 'ESTRAZIONE PRIMARIA' : 'SOLO MAGAZZINO';
    $('line-details').append(line('Manifattura locale', 'Non presente'));
  }
}
async function command(data, feedback, onApplied) { state = await request('/api/command', data); if(onApplied)onApplied(); last = performance.now(); render(); if (feedback) message(feedback); }
function action(id, work) { $(id).addEventListener('click', () => enqueue(work).catch(() => {})); }
$('province').addEventListener('change', () => { selected = $('province').value; render(); });
action('pause', () => command({action:'pause', paused:!state.clock.paused}, 'Stato del tempo aggiornato.'));
for (const b of document.querySelectorAll('[data-speed]')) b.addEventListener('click', () => enqueue(() => command({action:'speed',speed:Number(b.dataset.speed)}, 'Velocità aggiornata, progresso conservato.')).catch(() => {}));
action('step', () => command({action:'step',days:1}, 'Una giornata risolta: scorte e consuntivi aggiornati.'));
action('step30', () => command({action:'step',days:30}, 'Trenta giornate risolte in sequenza.'));
function slotInfo() { try { $('save-info').textContent = localStorage.getItem(SLOT) ? 'Checkpoint presente in questo browser. Ripristino manuale.' : 'Nessun salvataggio locale rilevato.'; } catch { $('save-info').textContent = 'Archiviazione locale non disponibile: usa Esporta JSON.'; } }
action('save', async () => { const raw = await request('/api/export', undefined, true); localStorage.setItem(SLOT,raw); slotInfo(); message('Checkpoint salvato nel browser.'); });
action('restore', async () => { const raw = localStorage.getItem(SLOT); if (!raw) throw new Error('Nessun checkpoint locale. Salva prima oppure importa un file.'); if (!confirm('Ripristinare lo slot e sostituire lo stato corrente?')) return; state = await request('/api/import',raw); directiveDrafts.clear();publicDrafts.clear();publicControlProjection=null;ministerProjection=null;appointmentProjection=null;appointmentDrafts.clear();premierDraft='';premierProjection=null;coalitionDraft={parties:[],terms:{}};coalitionProjection=null; directiveBasis=''; clearMarketQuote(); last = performance.now(); render(); message('Checkpoint ripristinato, inclusi scorte e progresso temporale.'); });
action('export', async () => { const raw = await request('/api/export', undefined, true); const url = URL.createObjectURL(new Blob([raw],{type:'application/json'})); const link = document.createElement('a'); link.href=url; link.download=`regno-mondiale-${state.clock.date}.json`; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url),1000); message('Esportazione completata. Conserva il file come backup.'); });
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { const file = $('file').files[0]; $('file').value=''; if (!file) return; enqueue(async () => { if (file.size > 1000000) throw new Error('Il file supera il limite di 1 MB.'); const raw = await file.text(); if (!confirm('Importare il checkpoint e sostituire lo stato corrente?')) return; state = await request('/api/import',raw); directiveDrafts.clear();publicDrafts.clear();publicControlProjection=null;ministerProjection=null;appointmentProjection=null;appointmentDrafts.clear();premierDraft='';premierProjection=null;coalitionDraft={parties:[],terms:{}};coalitionProjection=null; directiveBasis=''; clearMarketQuote(); last=performance.now(); render(); message('File validato e importato.'); }).catch(() => {}); });
action('reset', async () => { if (confirm('Ricominciare? Le modifiche non salvate andranno perse. Lo slot locale non verrà cancellato.')) { directiveDrafts.clear();publicDrafts.clear();publicControlProjection=null;ministerProjection=null;appointmentProjection=null;appointmentDrafts.clear();premierDraft='';premierProjection=null;coalitionDraft={parties:[],terms:{}};coalitionProjection=null;directiveBasis='';clearMarketQuote();await command({action:'reset'}, 'Scenario ricominciato in pausa.'); } });
document.addEventListener('visibilitychange', () => { last=performance.now(); if (document.hidden && connected) enqueue(() => command({action:'pause',paused:true}, 'Tempo messo in pausa perché la pagina non era visibile.')).catch(() => {}); });
setInterval(() => { const now=performance.now(), elapsed=Math.min(2000,Math.floor(now-last)); if (!connected || document.hidden || tickBusy || state.clock.paused) { last=now; return; } last=now; tickBusy=true; enqueue(async () => { state=await request('/api/command',{action:'tick',elapsed_ms:elapsed}); render(); }).catch(() => {}).finally(() => {tickBusy=false;}); },250);
slotInfo();
enqueue(async () => { await request('/api/state'); state=await request('/api/command',{action:'pause',paused:true}); connected=true; last=performance.now(); render(); message('Motore collegato. Avanza di un giorno oppure avvia il tempo.'); }).catch(() => {});

const modeLabels={road:'Strada',rail:'Ferrovia',power_grid:'Rete elettrica'};
function fillOptions(id, items) {
  const select=$(id), old=select.value; select.replaceChildren();
  for(const [value,label] of items){const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option);}
  if(items.some(([value])=>value===old))select.value=old;
}
function domesticRoutes() {
  const owned=new Set(state.scenario.provinces.filter(p=>p.controller_country_id===state.control.player_country_id && p.sovereign_country_id===state.control.player_country_id).map(p=>p.id));
  return state.scenario.transport_routes.filter(r=>owned.has(r.origin)&&owned.has(r.destination));
}
function freightDestinations() {
  const origin=$('freight-origin').value;
  const ids=new Set(domesticRoutes().filter(r=>r.origin===origin||r.destination===origin).map(r=>r.origin===origin?r.destination:r.origin));
  fillOptions('freight-destination',state.scenario.provinces.filter(p=>ids.has(p.id)).map(p=>[p.id,p.name]));
  freightRoutes();
}
function freightRoutes(){
  const origin=$('freight-origin').value,destination=$('freight-destination').value;
  fillOptions('freight-route',domesticRoutes().filter(r=>(r.origin===origin&&r.destination===destination)||(r.destination===origin&&r.origin===destination)).map(r=>[r.id,`${modeLabels[r.mode]} · ${r.id}`]));
  freightResources();
}
function freightResources(){
  const route=state.scenario.transport_routes.find(r=>r.id===$('freight-route').value);
  fillOptions('freight-resource',(route?.resource_limits||[]).map(limit=>{const r=state.scenario.resources.find(r=>r.id===limit.resource_id);return [r.id,`${r.name} (${r.unit})`];}));
  freightPolicy();
}
function freightPolicy(){
  const route=state.scenario.transport_routes.find(r=>r.id===$('freight-route').value);
  const limit=route?.resource_limits.find(l=>l.resource_id===$('freight-resource').value);
  const button=$('dispatch-form').querySelector('button');
  if(!route||!limit){button.disabled=true;$('freight-policy').textContent='Nessuna tratta domestica disponibile per questa selezione.';return;}
  const resource=state.scenario.resources.find(r=>r.id===limit.resource_id);
  const used=[...state.transport.orders,...state.public_freight.orders].filter(o=>o.route_id===route.id&&o.resource_id===resource.id&&o.departure_day===state.clock.days_elapsed).reduce((sum,o)=>sum+o.quantity,0);
  const remaining=Math.max(0,Math.round(limit.daily_capacity*state.production.scale)-used)/state.production.scale;
  const stocks=state.production.stocks[$('freight-origin').value][resource.id]/state.production.scale;
  $('freight-amount').max=String(Math.min(remaining,stocks));button.disabled=remaining<=0||stocks<=0;
  $('freight-policy').textContent=`${modeLabels[route.mode]} · viaggio: ${route.duration_days} giorni · capacità: ${fmt.format(limit.daily_capacity)} ${resource.unit}/giorno · residua oggi (due sensi): ${fmt.format(remaining)} · scorte alla partenza: ${fmt.format(stocks)} ${resource.unit}.`;
}
function renderFreight() {
  renderPublicFreight();
  if($('freight-origin').dataset.player!==state.control.player_country_id){
    $('freight-origin').dataset.player=state.control.player_country_id;
    const ids=new Set(domesticRoutes().flatMap(r=>[r.origin,r.destination]));
    fillOptions('freight-origin',state.scenario.provinces.filter(p=>ids.has(p.id)).map(p=>[p.id,p.name]));
    freightDestinations();
  }
  freightPolicy();
  const orders=state.transport.orders;
  $('freight-count').textContent=`${orders.filter(o=>o.status==='in_transit').length} SPEDIZIONI IN VIAGGIO`;
  $('freight-orders').replaceChildren();
  for (const order of orders.slice(-10).reverse()) {
    const row=document.createElement('tr');
    const province=id=>state.scenario.provinces.find(p=>p.id===id).name;
    const resource=state.scenario.resources.find(r=>r.id===order.resource_id);
    const arrival=new Date(state.scenario.reference_date+'T12:00:00Z'); arrival.setUTCDate(arrival.getUTCDate()+order.arrival_day);
    cell(row,`#${order.id}`);cell(row,`${province(order.origin)} → ${province(order.destination)} · ${modeLabels[state.scenario.transport_routes.find(r=>r.id===order.route_id).mode]}`);cell(row,`${fmt.format(order.quantity/state.production.scale)} ${resource.unit}`);cell(row,new Intl.DateTimeFormat('it-IT',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(arrival));cell(row,order.status==='delivered'?'Consegnata':'In viaggio');$('freight-orders').append(row);
  }
  if (!orders.length) { const row=document.createElement('tr'); const td=document.createElement('td');td.colSpan=5;td.textContent='Nessuna spedizione. Le scorte restano nel magazzino locale fino a un ordine.';row.append(td);$('freight-orders').append(row); }
}
$('freight-origin').addEventListener('change',freightDestinations);
$('freight-destination').addEventListener('change',freightRoutes);
$('freight-route').addEventListener('change',freightResources);
$('freight-resource').addEventListener('change',freightPolicy);
$('dispatch-form').addEventListener('submit',event=>{event.preventDefault();enqueue(()=>command({action:'dispatch',origin:$('freight-origin').value,destination:$('freight-destination').value,resource:$('freight-resource').value,amount:$('freight-amount').value,route_id:$('freight-route').value},'Spedizione partita: carico addebitato. La data di consegna è riportata nello storico.')).catch(()=>{});});

function renderPublicFreight(){
  $('public-freight-plans').replaceChildren();$('public-freight-orders').replaceChildren();
  for(const [pid,p] of Object.entries(state.scenario.public_freight||{}).sort()){
    const origin=state.scenario.ministries[p.origin_ministry_id],dest=state.scenario.ministries[p.destination_ministry_id],route=state.scenario.transport_routes.find(r=>r.id===p.route_id),r=state.scenario.resources.find(r=>r.id===p.resource_id),c=state.scenario.countries.find(c=>c.id===origin.country_id);
    const card=document.createElement('article');card.className='market-good';card.dataset.publicFreight=pid;
    const title=document.createElement('h3');title.textContent=`${origin.name} → ${dest.name}`;card.append(title);
    card.append(line('Tratta / durata',`${route.id} · ${route.duration_days} giorni · ${r.name}`));
    card.append(line('Riserva partenza / obiettivo arrivo',`${fmt.format(p.origin_reserve/1000000)} / ${fmt.format(p.target_stock/1000000)} ${r.unit}`));
    card.append(line('Limite / lotto',`${fmt.format(p.daily_limit/1000000)} / ${fmt.format(p.lot_size/1000000)} ${r.unit}`));
    card.append(line('Tetto / costo per lotto',`${money(p.daily_budget,c.currency_id)} / ${money(p.fee_per_lot,c.currency_id)}`));
    card.append(line('Controllo applicato',publicControlSummary('freight',pid,c.currency_id)));
    card.append(line('Prestatore',state.scenario.economic_actors[p.provider_id].name));$('public-freight-plans').append(card);
  }
  for(const o of state.public_freight.orders.slice(-10).reverse()){
    const row=document.createElement('tr'),d=state.scenario.ministries,origin=d[o.origin_ministry_id],c=state.scenario.countries.find(c=>c.id===origin.country_id),r=state.scenario.resources.find(r=>r.id===o.resource_id);
    cell(row,`#${o.id} · ${o.plan_id}`);cell(row,`${origin.name} → ${d[o.destination_ministry_id].name}`);cell(row,`${fmt.format(o.quantity/1000000)} ${r.unit}`);cell(row,`Giorno ${o.departure_day} → ${o.arrival_day}`);cell(row,money(o.fee,c.currency_id));cell(row,o.status==='delivered'?'Consegnata':'In viaggio');$('public-freight-orders').append(row);
  }
  if(!state.public_freight.orders.length){const row=document.createElement('tr'),td=document.createElement('td');td.colSpan=6;td.textContent='Nessuna spedizione pubblica.';row.append(td);$('public-freight-orders').append(row);}
}
function renderSupply(){
  $('supply-cards').replaceChildren();
  const sources=state.scenario.primary_sources||[];
  for(const source of sources){
    const record=state.supply[source.id], scale=state.production.scale;
    const resource=state.scenario.resources.find(r=>r.id===source.resource_id);
    const province=state.scenario.provinces.find(p=>p.id===source.province_id);
    const card=document.createElement('article');card.className='deposit-card';card.dataset.source=source.id;
    const title=document.createElement('h3');title.textContent=source.name;
    const info=document.createElement('p');info.className='muted';info.textContent=`${province.name} · ${resource.name} · ${resource.unit}`;
    const progress=document.createElement('progress');progress.max=Math.max(1,Math.round(source.reserve*scale));progress.value=record.remaining;progress.setAttribute('aria-label','Riserva naturale residua');
    card.append(title,info,progress,line('Riserva residua',`${fmt.format(record.remaining/scale)} / ${fmt.format(source.reserve)} ${resource.unit}`),line('Estratto cumulativo',`${fmt.format(record.extracted/scale)} ${resource.unit}`),line('Capacità nominale',`${fmt.format(source.batches_per_day_capacity)} lotti/giorno`),line('Ultima giornata',`${record.last_day_batches} lotti · ${fmt.format(record.last_day_batches*source.output_per_batch)} ${resource.unit}`));
    const inputs=document.createElement('p');inputs.className='muted';inputs.textContent='Per lotto: '+source.inputs.map(input=>{const r=state.scenario.resources.find(r=>r.id===input.resource_id);return `${fmt.format(input.amount)} ${r.unit} ${r.name.toLowerCase()}`;}).join(' + ')+` → ${fmt.format(source.output_per_batch)} ${resource.unit} ${resource.name.toLowerCase()}.`;
    const status=document.createElement('p');status.className='deposit-status';
    if(!state.directives[source.province_id].primary[source.id].enabled)status.textContent='Sospesa per direttiva: nessuna estrazione nella prossima giornata.';
    else if(record.remaining===0)status.textContent='Giacimento esaurito: estrazione arrestata.';
    else if(record.remaining<Math.round(source.output_per_batch*scale))status.textContent='Riserva insufficiente per un lotto intero.';
    else if(state.clock.days_elapsed===0)status.textContent='In attesa della prima giornata.';
    else if(record.last_day_batches>0)status.textContent='Estrazione registrata nell’ultima giornata.';
    else status.textContent='Nessuna estrazione nell’ultima giornata: verificare input e capacità condivisa.';
    card.append(inputs,status);$('supply-cards').append(card);
  }
  if(!sources.length){const text=document.createElement('p');text.className='muted';text.textContent='Nessun giacimento configurato nello scenario.';$('supply-cards').append(text);}
}

function renderDirectives(){
  const basis=JSON.stringify([state.control.player_country_id,state.directives]);
  if(basis!==directiveBasis){
    directiveBasis=basis;$('directive-lines').replaceChildren();
    for(const province of state.scenario.provinces){
      const lines=[...province.production.map(line=>({kind:'manufacturing',id:line.recipe_id,name:state.scenario.recipes.find(r=>r.id===line.recipe_id).name})),...(state.scenario.primary_sources||[]).filter(source=>source.province_id===province.id).map(source=>({kind:'primary',id:source.id,name:source.name}))];
      const owned=province.sovereign_country_id===state.control.player_country_id && province.controller_country_id===state.control.player_country_id;
      for(const line of lines){
        const key=`${province.id}|${line.kind}|${line.id}`;
        const setting=directiveDrafts.get(key)||state.directives[province.id][line.kind][line.id];
        const form=document.createElement('form');form.className='directive-row';form.dataset.line=line.id;form.dataset.province=province.id;form.dataset.kind=line.kind;
        const title=document.createElement('div');title.className='line-title';const name=document.createElement('strong');name.textContent=line.name;const context=document.createElement('small');context.textContent=`${province.name} · ${line.kind==='primary'?'Estrazione':'Manifattura'}${owned?'':' · AI, sola lettura'}`;title.append(name,context);
        const model=line.kind==='primary'?state.scenario.primary_sources.find(s=>s.id===line.id):state.scenario.recipes.find(r=>r.id===line.id);
        const quantityLabel=item=>{const r=state.scenario.resources.find(r=>r.id===item.resource_id);return `${fmt.format(item.amount)} ${r.unit} ${r.name.toLowerCase()}`;};
        const formula=document.createElement('small');formula.className='line-formula';formula.textContent='Per lotto: '+model.inputs.map(quantityLabel).join(' + ')+' → '+(line.kind==='primary'?quantityLabel({resource_id:model.resource_id,amount:model.output_per_batch}):model.outputs.map(quantityLabel).join(' + '));title.append(formula);const assignment=state.scenario.enterprise_production?.[province.id]?.[line.id];if(line.kind==='manufacturing'&&assignment){const owner=document.createElement('small');owner.textContent=`Impresa: ${state.scenario.economic_actors[assignment.actor_id].name} · servizi: ${fmt.format(assignment.fee_per_batch/100)} ${state.scenario.countries.find(c=>c.id===province.sovereign_country_id).currency_id} per lotto → ${state.scenario.economic_actors[assignment.fee_recipient_id].name}`;title.append(owner);}const contract=state.scenario.employment?.[province.id]?.[line.id];if(line.kind==='manufacturing'&&contract){const labor=document.createElement('small');labor.textContent=`Lavoro per lotto: ${contract.labor_per_batch} unità-lavoro · salario ${fmt.format(contract.wage_per_batch/100)} ${state.scenario.countries.find(c=>c.id===province.sovereign_country_id).currency_id} → ${state.scenario.economic_actors[contract.household_id].name}`;title.append(labor);}const dirty=document.createElement('small');dirty.className='draft-status';title.append(dirty);
        const enabledLabel=document.createElement('label'),enabled=document.createElement('input');enabled.type='checkbox';enabled.checked=setting.enabled;enabled.disabled=!owned;enabled.setAttribute('aria-label',`Attività ${line.name}`);enabledLabel.append(enabled,document.createTextNode('Attivo'));
        const priorityLabel=document.createElement('label');priorityLabel.textContent='Priorità';const priority=document.createElement('select');priority.setAttribute('aria-label',`Priorità ${line.name}`);priority.disabled=!owned;
        for(let n=1;n<=5;n++){const option=document.createElement('option');option.value=String(n);option.textContent=String(n);priority.append(option);}priority.value=String(setting.priority);priorityLabel.append(priority);
        const apply=document.createElement('button');apply.type='submit';apply.textContent='Applica';apply.disabled=!owned;
        const forecast=document.createElement('span');forecast.className='forecast';forecast.dataset.kind=line.kind;forecast.dataset.province=province.id;forecast.dataset.line=line.id;
        form.append(title,enabledLabel,priorityLabel,apply,forecast);
        const remember=()=>{directiveDrafts.set(key,{enabled:enabled.checked,priority:Number(priority.value)});renderDirectives();};enabled.addEventListener('change',remember);priority.addEventListener('change',remember);
        form.addEventListener('submit',event=>{event.preventDefault();const data={action:'directive',province_id:province.id,kind:line.kind,line_id:line.id,enabled:enabled.checked,priority:Number(priority.value)};enqueue(()=>command(data,'Direttiva applicata dalla prossima giornata. I consuntivi precedenti sono conservati.',()=>{const draft=directiveDrafts.get(key);if(draft && draft.enabled===data.enabled && draft.priority===data.priority)directiveDrafts.delete(key);})).catch(()=>{});});
        $('directive-lines').append(form);
      }
    }
  }
  for(const form of document.querySelectorAll('.directive-row')){const saved=state.directives[form.dataset.province][form.dataset.kind][form.dataset.line];const dirty=form.querySelector('input').checked!==saved.enabled||Number(form.querySelector('select').value)!==saved.priority;form.querySelector('.draft-status').textContent=dirty?'Modifiche non applicate':'Impostazione applicata';}
  for(const cell of document.querySelectorAll('.forecast')){
    const count=projection ? (cell.dataset.kind==='primary'?projection.primary[cell.dataset.line]:projection.manufacturing[cell.dataset.province][cell.dataset.line]) : null;
    const lastCount=cell.dataset.kind==='primary'?state.supply[cell.dataset.line].last_day_batches:state.production.last_day_batches[cell.dataset.province][cell.dataset.line];
    cell.textContent=`Ultima: ${lastCount} lotti · Prossima: ${count===null?'—':count}`;
  }
  $('preview-status').textContent=projection?`Proiezione al ${projection.date} · stato del ${projection.base_date}`:'Anteprima non calcolata o da aggiornare dopo le modifiche.';
  $('preview-deltas').replaceChildren();
  if(projection){for(const province of state.scenario.provinces){const card=document.createElement('div');card.className='preview-province';const title=document.createElement('h3');title.textContent=province.name;const text=document.createElement('p');text.textContent=state.scenario.resources.map(resource=>{const delta=projection.stocks_delta[province.id][resource.id]/projection.scale;return `${resource.name}: ${delta>0?'+':''}${fmt.format(delta)} ${resource.unit}`;}).join(' · ');card.append(title,text);$('preview-deltas').append(card);}}
}
action('preview',async()=>{const result=await request('/api/preview');state=result.state;projection=result.preview;projectionBasis=JSON.stringify(state);render();message('Anteprima calcolata senza modificare la simulazione.');});

function marketQuantity(){
  const text=$('market-amount').value;
  if(!/^\d+(?:\.\d{1,6})?$/.test(text))throw Error('Usa una quantità positiva con al massimo sei decimali.');
  const [whole,frac='']=text.split('.');const q=BigInt(whole)*1000000n+BigInt(frac.padEnd(6,'0'));
  if(q<=0n||q>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Quantità fuori intervallo.');
  return Number(q);
}
function marketRequest(){return {province_id:selected,resource_id:$('market-resource').value,side:$('market-side').value,quantity:marketQuantity(),actor_id:$('market-actor').value||null};}
function marketBasis(){return JSON.stringify({selected,actors:state.actors,actor:$('market-actor').value,market:state.market,stocks:state.production.stocks,control:state.control,resource:$('market-resource').value,side:$('market-side').value,amount:$('market-amount').value});}
function money(value,currency=marketCurrency()){if(!Number.isSafeInteger(value))return 'Importo fuori intervallo interfaccia';const raw=BigInt(value),n=raw<0n?-raw:raw;return `${raw<0n?'-':''}${n/100n},${String(n%100n).padStart(2,'0')} ${currency}`;}
function clearMarketQuote(){marketQuoteRecord=null;marketQuoteBasis='';$('market-submit').disabled=true;$('market-quote').textContent='Calcola un preventivo prima di confermare. Il totale include tutte le fasce attraversate.';}
function marketCurrency(){const p=state.scenario.provinces.find(p=>p.id===selected);return state.scenario.countries.find(c=>c.id===p.sovereign_country_id).currency_id;}
function currentPrices(good,stock){
  const c=good.pricing;if(!c)return {buy:good.price,sell:good.price,label:'Prezzo fisso'};
  return {buy:stock<=c.scarcity_below?c.scarcity_price:stock<=c.surplus_above?good.price:c.surplus_price,
    sell:stock<c.scarcity_below?c.scarcity_price:stock<c.surplus_above?good.price:c.surplus_price,
    label:stock<c.scarcity_below?'Scarsità':stock>c.surplus_above?'Eccedenza':'Fascia di equilibrio'};
}
function renderDistributions(){
  $('distribution-cards').replaceChildren();
  for(const [mid,p] of Object.entries(state.scenario.public_distribution||{}).sort()){
    const d=state.scenario.ministries[mid],record=state.distributions[mid],c=state.scenario.countries.find(c=>c.id===d.country_id),m=v=>money(v,c.currency_id);
    const card=document.createElement('article');card.className='market-good';card.dataset.distribution=mid;
    const title=document.createElement('h3');title.textContent=d.name;card.append(title,line('Massimale distribuzione di scenario',m(p.daily_budget)),line('Controllo applicato',publicControlSummary('distribution',mid,c.currency_id)),line('Costi ultimo giorno / cumulati',`${m(record.last_spent)} / ${m(record.spent)}`));
    for(const [did,delivery] of Object.entries(p.deliveries).sort()){
      const r=state.scenario.resources.find(r=>r.id===delivery.resource_id),l=record.deliveries[did];
      card.append(line(`${did} · ${r.name}`,`${state.scenario.economic_actors[delivery.household_id].name} · priorità per ID · limite ${fmt.format(delivery.daily_limit/1000000)} ${r.unit}/giorno`));
      card.append(line('Riserva / lotto / costo',`${fmt.format(p.reserves[r.id]/1000000)} / ${fmt.format(delivery.lot_size/1000000)} ${r.unit} · ${m(delivery.fee_per_lot)}/lotto`));
      card.append(line('Servizio locale',state.scenario.economic_actors[delivery.provider_id].name));
      card.append(line('Ultima carenza / consegna / costo',`${fmt.format(l.last_shortfall/1000000)} / ${fmt.format(l.last_quantity/1000000)} ${r.unit} / ${m(l.last_paid)}`));
      card.append(line('Consegne cumulative',`${fmt.format(l.quantity/1000000)} ${r.unit} · ${m(l.paid)}`));
    }
    $('distribution-cards').append(card);
  }
  if(!Object.keys(state.distributions).length)$('distribution-cards').textContent='Nessun piano di distribuzione configurato.';
}
function renderMinistries(){
  renderDistributions();
  $('ministry-cards').replaceChildren();
  for(const [mid,d] of Object.entries(state.scenario.ministries||{}).sort()){
    const record=state.ministries[mid],country=state.scenario.countries.find(c=>c.id===d.country_id),m=v=>money(v,country.currency_id);
    const card=document.createElement('article');card.className='market-good';card.dataset.ministry=mid;
    const title=document.createElement('h3');title.textContent=d.name;card.append(title);
    card.append(line('Massimale di scenario · non fondi assegnati',m(d.daily_budget)),line('Controllo applicato',publicControlSummary('procurement',mid,country.currency_id)),line('Spesa ultima giornata / cumulata',`${m(record.last_spent)} / ${m(record.spent)}`));
    for(const [oid,o] of Object.entries(d.orders).sort()){
      const r=state.scenario.resources.find(r=>r.id===o.resource_id),l=record.orders[oid];
      card.append(line(`${r.name} · magazzino pubblico`,`${fmt.format(record.stocks[r.id]/1000000)} ${r.unit} / obiettivo ${fmt.format(o.target_stock/1000000)}`));
      card.append(line('Contratto locale',`${state.scenario.economic_actors[o.supplier_id].name} · ${m(o.unit_price)}/${r.unit} · lotto ${fmt.format(o.lot_size/1000000)} · limite ${fmt.format(o.daily_limit/1000000)}/giorno · riserva fornitore ${fmt.format(o.supplier_reserve/1000000)} ${r.unit}`));
      card.append(line('Ultima consegna / pagamento',`${fmt.format(l.last_bought/1000000)} ${r.unit} / ${m(l.last_paid)}`));
    }
    $('ministry-cards').append(card);
  }
  if(!Object.keys(state.ministries).length)$('ministry-cards').textContent='Nessun piano ministeriale configurato.';
}
function renderTreasury(){
  renderMinistries();
  $('treasury-cards').replaceChildren();
  for(const country of state.scenario.countries){
    const t=state.treasury[country.id],policy=state.scenario.fiscal_policy?.[country.id];
    const card=document.createElement('article');card.className='market-good';card.dataset.treasury=country.id;
    const title=document.createElement('h3');title.textContent=country.name;card.append(title);
    const m=value=>money(value,country.currency_id);
    card.append(line('Tesoreria pubblica',m(t.cash)),line('Entrate da salari',m(t.wage_tax_received)),line('Entrate da incassi lordi',m(t.receipts_tax_received)),line('Acquisti pubblici cumulati',m(t.procurement_paid)),line('Distribuzione · costi cumulati',m(t.distribution_paid)),line('Trasporti pubblici cumulati',m(t.freight_paid)));
    card.append(line('Aliquote di scenario',policy?`Salari ${fmt.format(policy.wage_rate_bps/100)}% · incassi imprese ${fmt.format(policy.enterprise_receipts_rate_bps/100)}%`:'Nessun piano fiscale: aliquote zero'));
    card.append(line('Conto mercato diagnostico · distinto',m(state.market.cash[country.id])));
    $('treasury-cards').append(card);
  }
}
function renderActors(){
  const definitions=state.scenario.economic_actors||{};
  if($('market-actor').dataset.province!==selected){
    $('market-actor').replaceChildren();const country=document.createElement('option');country.value='';country.textContent='Paese · magazzino provinciale';$('market-actor').append(country);
    for(const [aid,d] of Object.entries(definitions)){if(d.province_id!==selected)continue;const o=document.createElement('option');o.value=aid;o.textContent=d.name;$('market-actor').append(o);}
    $('market-actor').dataset.province=selected;
  }
  $('actor-cards').replaceChildren();
  for(const [aid,d] of Object.entries(definitions)){
    if(d.province_id!==selected)continue;const record=state.actors[aid],card=document.createElement('article');card.className='market-good';card.dataset.actor=aid;
    const title=document.createElement('h3');title.textContent=d.name;card.append(title,line(d.kind==='households'?'Famiglie aggregate':'Impresa',`Conto separato: ${money(record.cash)}`));
    card.append(line('Imposte cumulative trattenute',`Salari ${money(record.wage_tax_paid)} · incassi lordi ${money(record.receipts_tax_paid)}`));
    card.append(line('Forniture pubbliche · incassi lordi cumulati',money(record.public_received)));
    card.append(line('Aiuti pubblici ricevuti / servizi distribuzione',`${state.scenario.resources.filter(r=>record.public_aid[r.id]).map(r=>`${fmt.format(record.public_aid[r.id]/1000000)} ${r.unit} ${r.name}`).join(', ')||'nessuno'} / ${money(record.distribution_received)} lordi`));
    card.append(line('Trasporti pubblici · incassi lordi cumulati',money(record.freight_received)));
    const policy=state.scenario.household_purchases?.[aid];
    if(policy){
      card.append(line('Piano acquisti essenziali',`Budget massimo ${money(policy.daily_budget)}/giorno · solo fabbisogno mancante`));
      const labels={inactive:'Non ancora eseguito',stock_sufficient:'Scorte proprie sufficienti',unavailable:'Mercato o risorsa non disponibili',filled:'Fabbisogno mancante coperto',limited:'Parziale o non eseguito: vincoli di fondi, budget, prezzo, scorte o lotto'};
      for(const item of policy.basket){const r=state.scenario.resources.find(r=>r.id===item.resource_id),rid=r.id;card.append(line(`${r.name} · piano automatico`,`Lotto ${fmt.format(item.lot_size/1000000)} ${r.unit} · prezzo massimo ${money(item.max_unit_price)}/${r.unit}`));card.append(line('Ultima giornata automatica',`${labels[record.last_auto_status[rid]]} · Mancavano ${fmt.format(record.last_auto_shortfall[rid]/1000000)} ${r.unit} · Acquistate ${fmt.format(record.last_auto_bought[rid]/1000000)} ${r.unit} per ${money(record.last_auto_paid[rid])}`));card.append(line('Acquisti automatici cumulati',`${fmt.format(record.auto_bought[rid]/1000000)} ${r.unit} · Spesa ${money(record.auto_paid[rid])}`));}
    }
    const firmPolicy=state.scenario.enterprise_trading?.[aid];
    if(firmPolicy){
      card.append(line('Piano autonomo impresa',`Budget input ${money(firmPolicy.daily_budget)}/giorno · riserva di cassa per acquisti ${money(firmPolicy.cash_reserve)}`));
      for(const side of ['purchases','sales'])for(const item of firmPolicy[side]){
        const rid=item.resource_id,r=state.scenario.resources.find(r=>r.id===rid),buy=side==='purchases',qkey=buy?'firm_bought':'firm_sold',mkey=buy?'firm_paid':'firm_received';
        card.append(line(`${r.name} · ${buy?'approvvigionamento':'vendita eccedenze'}`,buy?`Obiettivo scorte ${fmt.format(item.target_stock/1000000)} ${r.unit} · prezzo massimo ${money(item.max_unit_price)}/${r.unit}`:`Riserva ${fmt.format(item.reserve_stock/1000000)} ${r.unit} · limite ${fmt.format(item.daily_limit/1000000)} ${r.unit}/giorno · prezzo minimo ${money(item.min_unit_price)}/${r.unit}`));
        card.append(line('Lotto / ultimo scambio autonomo',`${fmt.format(item.lot_size/1000000)} ${r.unit} / ${fmt.format(record['last_'+qkey][rid]/1000000)} ${r.unit} per ${money(record['last_'+mkey][rid])}`));
        card.append(line('Cumulato autonomo impresa',`${fmt.format(record[qkey][rid]/1000000)} ${r.unit} per ${money(record[mkey][rid])}`));
      }
    }
    if(d.kind==='enterprise')card.append(line('Servizi operativi cumulati',`Pagati ${money(record.operating_paid)} · Ricevuti ${money(record.operating_received)}`));
    card.append(line('Salari cumulati',`Pagati ${money(record.wages_paid)} · Ricevuti ${money(record.wages_received)}`));
    if(d.kind==='households')card.append(line('Capacità lavorativa / giorno',`${d.labor_capacity_per_day||0} unità-lavoro · Ultimo impiego ${record.last_labor_supplied} · Capacità non usata ${Math.max(0,(d.labor_capacity_per_day||0)-record.last_labor_supplied)} · Fornite cumulativamente ${record.labor_supplied}`));
    else card.append(line('Lavoro utilizzato',`Ultimo giorno ${record.last_labor_used} · Cumulato ${record.labor_used} unità-lavoro`));
    for(const r of state.scenario.resources){const rid=r.id;if(!record.production_produced[rid]&&!record.production_consumed[rid]&&!record.stocks[rid]&&!d.daily_consumption[rid]&&!record.bought[rid]&&!record.sold[rid])continue;card.append(line(r.name,`Scorte ${fmt.format(record.stocks[rid]/1000000)} ${r.unit} · Consumo cumulato ${fmt.format(record.consumed[rid]/1000000)} · Carenza cumulata ${fmt.format(record.unmet[rid]/1000000)} · Produzione ${fmt.format(record.production_produced[rid]/1000000)} · Input produttivi ${fmt.format(record.production_consumed[rid]/1000000)}`));if(d.daily_consumption[rid])card.append(line('Fabbisogno / giorno',`${fmt.format(d.daily_consumption[rid]/1000000)} ${r.unit} · Ultimo consumo ${fmt.format(record.last_consumed[rid]/1000000)}`));}
    $('actor-cards').append(card);
  }
}
function renderMarket(){
  renderTreasury();
  renderActors();
  if(marketQuoteRecord&&marketQuoteBasis!==marketBasis())clearMarketQuote();
  const venue=state.market.venues[selected];const province=state.scenario.provinces.find(p=>p.id===selected);
  const allowed=venue&&province.sovereign_country_id===state.control.player_country_id&&province.controller_country_id===state.control.player_country_id;
  $('market-form').style.display=allowed?'':'none';$('market-goods').replaceChildren();
  if(!venue){$('market-cash').textContent='Nessun mercato configurato in questa provincia.';$('market-quote').textContent='';return;}
  const actor=state.actors[$('market-actor').value];
  $('market-cash').textContent=`Conto paese: ${money(state.market.cash[province.sovereign_country_id])} · Liquidità controparte: ${money(venue.cash)}${actor?' · Soggetto selezionato: '+money(actor.cash):''}`;
  const goods=state.scenario.local_market.venues[selected].goods;
  const previous=$('market-resource').value;
  if($('market-resource').dataset.province!==selected){$('market-resource').replaceChildren();for(const rid of Object.keys(goods)){const o=document.createElement('option');o.value=rid;o.textContent=state.scenario.resources.find(r=>r.id===rid).name;$('market-resource').append(o);}$('market-resource').dataset.province=selected;if(goods[previous])$('market-resource').value=previous;}
  for(const [rid,good] of Object.entries(goods)){
    const r=state.scenario.resources.find(r=>r.id===rid),prices=currentPrices(good,venue.stock[rid]);
    const card=document.createElement('div');card.className='market-good';
    card.append(line(`${r.name} · ${prices.label}`,`Mercato: ${fmt.format(venue.stock[rid]/1000000)} ${r.unit} · Magazzino: ${fmt.format((actor?actor.stocks[rid]:state.production.stocks[selected][rid])/1000000)} ${r.unit}`));
    const detail=document.createElement('p');detail.className='muted';detail.textContent=`Marginali: acquisti a ${money(prices.buy)}/${r.unit}, vendi a ${money(prices.sell)}/${r.unit}.`;
    if(good.pricing){const c=good.pricing;detail.textContent+=` Scarsità sotto ${fmt.format(c.scarcity_below/1000000)}, eccedenza sopra ${fmt.format(c.surplus_above/1000000)} ${r.unit}. Il prezzo cambia lungo lo scambio. Mancano ${fmt.format(Math.max(0,c.scarcity_below-venue.stock[rid])/1000000)} ${r.unit} per uscire dalla scarsità; eccedenza ${fmt.format(Math.max(0,venue.stock[rid]-c.surplus_above)/1000000)} ${r.unit}.`;}
    card.append(detail);$('market-goods').append(card);
  }
  $('market-calculate').disabled=marketQuoteBusy||!allowed;
  $('market-submit').disabled=!allowed||!marketQuoteRecord?.executable;
  if(!marketQuoteRecord&&!$('market-quote').textContent)clearMarketQuote();
}
for(const id of ['market-amount','market-resource','market-side','market-actor'])$(id).addEventListener(id==='market-amount'?'input':'change',()=>{clearMarketQuote();if(state)renderMarket();});
$('market-calculate').addEventListener('click',()=>{
  let data;try{data=marketRequest();}catch(e){clearMarketQuote();message(e.message,true);return;}
  clearMarketQuote();marketQuoteBusy=true;renderMarket();
  enqueue(async()=>{try{
    const result=await request('/api/quote',data);state=result.state;render();
    if(JSON.stringify(marketRequest())!==JSON.stringify(data))return;
    if(!Number.isSafeInteger(result.quote.cost))throw Error('Importo oltre l’intervallo sicuro dell’interfaccia.');
    marketQuoteRecord=result.quote;marketQuoteBasis=marketBasis();
    const q=result.quote,resource=state.scenario.resources.find(r=>r.id===data.resource_id);
    $('market-quote').textContent=`${q.side==='buy'?'Paghi':'Ricevi'} ${money(q.cost)} lordi${q.side==='sell'?` · Imposta trattenuta ${money(q.withholding)} · Netto ${money(q.net_receipt)}`:''} · Scorte mercato dopo: ${fmt.format(q.stock_after/1000000)} ${resource.unit}. Marginali dopo: acquisto ${money(q.prices_after.buy)}, vendita ${money(q.prices_after.sell)} per ${resource.unit}. ${q.executable?'Preventivo condizionato alle scorte e alla liquidità attuali.':q.reasons.join(' ')}`;
  }catch(e){clearMarketQuote();throw e;}finally{marketQuoteBusy=false;renderMarket();}});
});
$('market-form').addEventListener('submit',event=>{event.preventDefault();try{
  if(!marketQuoteRecord?.executable||marketQuoteBasis!==marketBasis())throw Error('Ricalcola il preventivo prima di confermare.');
  const data={action:'trade',...marketRequest(),expected_cost:marketQuoteRecord.cost};
  clearMarketQuote();enqueue(()=>command(data,'Scambio completato.'));
}catch(e){clearMarketQuote();message(e.message,true);}});

function renderActorForecast(){
  if(!projection)return;
  for(const e of projection.ministerial_decisions||[]){const card=document.createElement('p');card.textContent=`Riesame ministeriale previsto · giorno ${e.day} · ${decisionAuthor(e)} · scorte rilevate ${fmt.format(e.observed_stock/1000000)} ${e.resource_id||state.scenario.ministerial_governance.ministers[e.minister_id].resource_id} · profilo ${e.profile==='urgent'?'urgenza':'ordinario'} · priorità ${e.after.priority} · tetto ${e.after.daily_budget} centesimi`; $('preview-deltas').append(card);}
  for(const country of state.scenario.countries){
    const t=projection.treasury_delta[country.id],card=document.createElement('p');
    card.textContent=`${country.name} · variazione tesoreria prevista ${money(t.cash,country.currency_id)} · acquisti pubblici ${money(t.procurement_paid,country.currency_id)} · distribuzione ${money(t.distribution_paid,country.currency_id)} · trasporti ${money(t.freight_paid,country.currency_id)} · da salari ${money(t.wage_tax_received,country.currency_id)} · da incassi lordi ${money(t.receipts_tax_received,country.currency_id)}`;
    $('preview-deltas').append(card);
  }
  for(const [kind,orders] of Object.entries(projection.public_freight))for(const o of orders){
    const card=document.createElement('p'),d=state.scenario.ministries,c=state.scenario.countries.find(c=>c.id===d[o.origin_ministry_id].country_id);
    card.textContent=`Trasporto pubblico · ${kind==='departures'?'partenza prevista':'arrivo previsto'}: ${fmt.format(o.quantity/1000000)} ${o.resource_id} · ${d[o.origin_ministry_id].name} → ${d[o.destination_ministry_id].name} · giorno arrivo ${o.arrival_day} · costo alla partenza ${money(o.fee,c.currency_id)}`;
    $('preview-deltas').append(card);
  }
  for(const [mid,p] of Object.entries(projection.distributions)){
    const d=state.scenario.ministries[mid],c=state.scenario.countries.find(c=>c.id===d.country_id),card=document.createElement('p');
    const q=Object.entries(p.distributed).filter(([r,q])=>q).map(([r,q])=>`${fmt.format(q/1000000)} ${r}`).join(', ')||'nessuna';
    card.textContent=`${d.name} · distribuzione prevista ${q} · costo ${money(p.spent,c.currency_id)}`;
    $('preview-deltas').append(card);
  }
  for(const [mid,p] of Object.entries(projection.ministries)){
    const d=state.scenario.ministries[mid],c=state.scenario.countries.find(c=>c.id===d.country_id),card=document.createElement('p');
    const goods=state.scenario.resources.filter(r=>p.stocks_delta[r.id]).map(r=>`${fmt.format(p.stocks_delta[r.id]/1000000)} ${r.unit} ${r.name}`).join(', ')||'nessuna';
    card.textContent=`${d.name} · spesa pubblica prevista ${money(p.spent,c.currency_id)} · variazione scorte pubbliche ${goods} · acquisti lordi ${Object.entries(p.procured).filter(([r,q])=>q).map(([r,q])=>`${fmt.format(q/1000000)} ${r}`).join(", ")||"nessuno"}`;
    $('preview-deltas').append(card);
  }
  const quantities=map=>state.scenario.resources.filter(r=>map[r.id]).map(r=>`${fmt.format(map[r.id]/1000000)} ${r.unit} ${r.name}`).join(', ')||'nessuno';
  for(const [aid,p] of Object.entries(projection.actors||{})){
    const definition=state.scenario.economic_actors[aid];
    const province=state.scenario.provinces.find(v=>v.id===definition.province_id);
    const currency=state.scenario.countries.find(c=>c.id===province.sovereign_country_id).currency_id;
    const card=document.createElement('p');
    card.textContent=`${definition.name} · variazione conto prevista: ${fmt.format(p.cash_delta/100)} ${currency} · consumo previsto: ${quantities(p.consumed)} · output previsto: ${quantities(p.production_produced)} · salari pagati ${fmt.format(p.wages_paid/100)} ${currency}, ricevuti ${fmt.format(p.wages_received/100)} ${currency} · imposte salari ${fmt.format(p.wage_tax_paid/100)} ${currency}, incassi ${fmt.format(p.receipts_tax_paid/100)} ${currency} · forniture pubbliche lorde ${fmt.format(p.public_received/100)} ${currency} · aiuti pubblici ${quantities(p.public_aid)} · servizi distribuzione ${fmt.format(p.distribution_received/100)} ${currency} · servizi trasporto ${fmt.format(p.freight_received/100)} ${currency} · lavoro usato ${p.labor_used}, fornito ${p.labor_supplied} unità-lavoro · acquisti automatici: ${quantities(p.auto_bought)} · spesa automatica ${fmt.format(Object.values(p.auto_paid).reduce((a,b)=>a+b,0)/100)} ${currency} · input acquistati impresa: ${quantities(p.firm_bought)} per ${fmt.format(Object.values(p.firm_paid).reduce((a,b)=>a+b,0)/100)} ${currency} · vendite impresa: ${quantities(p.firm_sold)} per ${fmt.format(Object.values(p.firm_received).reduce((a,b)=>a+b,0)/100)} ${currency} · fabbisogno non soddisfatto: ${quantities(p.unmet_delta)}`;
    $('preview-deltas').append(card);
  }
}

function publicControlSummary(kind,id,currency){const c=state.public_controls[kind][id];return `${c.enabled?'Attivo':'Sospeso'} · tetto ${money(c.daily_budget,currency)} · priorità ${c.priority}`;}
function publicDefinitions(){return {procurement:state.scenario.ministries||{},distribution:state.scenario.public_distribution||{},freight:state.scenario.public_freight||{}};}
function publicGoverned(kind,id){return Object.values(state.scenario.ministerial_governance?.ministers||{}).some(m=>m.kind===kind&&m.plan_id===id);}
function publicEditable(kind,id){
  if(publicGoverned(kind,id))return false;
  const d=publicDefinitions()[kind][id],ids=kind==='freight'?[d.origin_ministry_id,d.destination_ministry_id]:[id];
  return ids.every(mid=>{const p=state.scenario.provinces.find(p=>p.id===state.scenario.ministries[mid].province_id);return p.sovereign_country_id===state.control.player_country_id&&p.controller_country_id===state.control.player_country_id;});
}
function publicChanges(){
  return [...publicDrafts.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([key,d])=>{
    const [kind,id]=JSON.parse(key);
    if(!/^\d+$/.test(d.budget)||!Number.isSafeInteger(Number(d.budget)))throw Error('Budget intero in centesimi richiesto.');
    const daily_budget=Number(d.budget),max=publicDefinitions()[kind][id].daily_budget;
    if(daily_budget<0||daily_budget>max)throw Error('Il budget non può superare il massimale di scenario.');
    return {kind,id,enabled:d.enabled,priority:d.priority,daily_budget};
  });
}
function publicDraftFresh(){
  try{return !!publicControlProjection&&typeof publicControlProjection.result.basis==='string'&&publicControlProjection.stateBasis===JSON.stringify(state)&&publicControlProjection.draftBasis===JSON.stringify(publicChanges());}catch{return false;}
}
function publicControlStatus(){
  const fresh=publicDraftFresh(),dirty=publicDrafts.size>0;
  $('public-control-apply').disabled=!fresh||!dirty;
  $('public-control-preview').disabled=!dirty;
  $('public-control-discard').disabled=!dirty;
  $('public-control-status').textContent=fresh?'Anteprima della bozza valida: nessuna modifica applicata.':dirty?'Bozza non applicata. Calcola o ricalcola l’anteprima.':'Controlli applicati visualizzati. Nessuna bozza.';
  if(!fresh)$('public-control-effects').replaceChildren();
}
function renderPublicControls(){
  $('public-control-rows').replaceChildren();
  const labels={procurement:'Acquisti pubblici',distribution:'Distribuzione',freight:'Trasporti pubblici'};
  for(const [kind,definitions] of Object.entries(publicDefinitions()))for(const [id,d] of Object.entries(definitions).sort()){
    const key=JSON.stringify([kind,id]),current=state.public_controls[kind][id],draft=publicDrafts.get(key)||{enabled:current.enabled,priority:current.priority,budget:String(current.daily_budget)},allowed=publicEditable(kind,id);
    const form=document.createElement('form');form.className='public-control-row';form.dataset.control=`${kind}:${id}`;form.addEventListener('submit',e=>e.preventDefault());
    const title=document.createElement('strong');title.textContent=`${labels[kind]} · ${id}`;form.append(title);
    const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=draft.enabled;checkbox.disabled=!allowed;checkbox.dataset.field='enabled';const active=document.createElement('label');active.append(checkbox,document.createTextNode(' Attivo'));form.append(active);
    const priority=document.createElement('select');priority.dataset.field='priority';priority.disabled=!allowed;
    for(let i=1;i<=5;i++){const option=document.createElement('option');option.value=String(i);option.textContent=String(i);priority.append(option);}priority.value=String(draft.priority);const plabel=document.createElement('label');plabel.append(document.createTextNode('Priorità'),priority);form.append(plabel);
    const budget=document.createElement('input');budget.type='number';budget.min='0';budget.max=String(d.daily_budget);budget.step='1';budget.value=draft.budget;budget.disabled=!allowed;budget.dataset.field='budget';const mid=kind==='freight'?d.origin_ministry_id:id,cid=state.scenario.ministries[mid].country_id,currency=state.scenario.countries.find(c=>c.id===cid).currency_id;const blabel=document.createElement('label');blabel.append(document.createTextNode(`Budget in centesimi ${currency} · max ${d.daily_budget}`),budget);form.append(blabel);
    const info=document.createElement('small');info.textContent=allowed?'Configurazione diagnostica, non decisione politica.':publicGoverned(kind,id)?'Affidato al ministro: usa il rendiconto e l’annullamento politico.':'Piano estero: sola lettura.';form.append(info);
    const remember=()=>{
      const value={enabled:checkbox.checked,priority:Number(priority.value),budget:budget.value};
      if(value.enabled===current.enabled&&value.priority===current.priority&&value.budget===String(current.daily_budget))publicDrafts.delete(key);else publicDrafts.set(key,value);
      publicControlProjection=null;publicControlStatus();
    };
    checkbox.addEventListener('change',remember);priority.addEventListener('change',remember);budget.addEventListener('input',remember);$('public-control-rows').append(form);
  }
  if(!Object.values(state.public_controls).some(d=>Object.keys(d).length))$('public-control-rows').textContent='Nessun piano pubblico configurato.';
  publicControlStatus();
}
function showPublicControlEffects(){
  renderOperationalForecast($('public-control-effects'),publicControlProjection.result.preview);
}
function renderOperationalForecast(box,p){
  box.replaceChildren();
  const add=text=>{const el=document.createElement('p');el.textContent=text;box.append(el);};
  for(const e of p.ministerial_decisions||[])add(`Riesame previsto giorno ${e.day}: ${decisionAuthor(e)} · profilo ${e.profile==='urgent'?'urgenza':'ordinario'}.`);
  for(const c of state.scenario.countries){const t=p.treasury_delta[c.id];add(`${c.name} · variazione tesoreria ${money(t.cash,c.currency_id)} · acquisti ${money(t.procurement_paid,c.currency_id)} · distribuzione ${money(t.distribution_paid,c.currency_id)} · trasporti ${money(t.freight_paid,c.currency_id)}`);}
  for(const [mid,m] of Object.entries(p.ministries)){const d=state.scenario.ministries[mid],c=state.scenario.countries.find(c=>c.id===d.country_id);add(`${d.name} · spesa procurement prevista ${money(m.spent,c.currency_id)}`);}
  for(const [mid,d] of Object.entries(p.distributions))add(`${state.scenario.ministries[mid].name} · aiuti previsti: ${Object.entries(d.distributed).filter(([r,q])=>q).map(([r,q])=>`${fmt.format(q/1000000)} ${r}`).join(', ')||'nessuno'}`);
  for(const o of p.public_freight.departures)add(`Partenza prevista: ${fmt.format(o.quantity/1000000)} ${o.resource_id} · ${o.plan_id} · arrivo giorno ${o.arrival_day}`);
  for(const o of p.public_freight.arrivals)add(`Arrivo previsto: ${fmt.format(o.quantity/1000000)} ${o.resource_id} · ${o.plan_id}`);
  for(const [aid,a] of Object.entries(p.actors)){if(state.scenario.economic_actors[aid].kind!=='households')continue;add(`${state.scenario.economic_actors[aid].name} · carenze previste: ${Object.entries(a.unmet_delta).filter(([r,q])=>q).map(([r,q])=>`${fmt.format(q/1000000)} ${r}`).join(', ')||'nessuna'}`);}
}
action('public-control-preview',async()=>{
  const changes=publicChanges(),signature=JSON.stringify(changes);
  const result=await request('/api/public-preview',{changes});state=result.state;
  publicControlProjection={result,stateBasis:JSON.stringify(state),draftBasis:signature};render();
  if(publicDraftFresh())showPublicControlEffects();
});
action('public-control-apply',async()=>{
  if(!publicDraftFresh())throw Error('Ricalcola l’anteprima prima di applicare.');
  const changes=publicChanges(),preview_basis=publicControlProjection.result.basis;publicControlProjection=null;publicControlStatus();await command({action:'public_controls',changes,preview_basis},'Controlli pubblici applicati alle prossime operazioni.',()=>{publicDrafts.clear();publicControlProjection=null;ministerProjection=null;});
});
action('public-control-discard',async()=>{publicDrafts.clear();publicControlProjection=null;renderPublicControls();});

function ministerFresh(){return !!ministerProjection&&ministerProjection.stateBasis===JSON.stringify(state);}
function renderMinisters(){
  if(!ministerFresh())ministerProjection=null;
  const config=state.scenario.ministerial_governance||{countries:{},ministers:{}};
  const accounts=$('political-accounts'),cards=$('minister-cards');accounts.replaceChildren();cards.replaceChildren();
  for(const [cid,c] of Object.entries(state.politics.countries)){
    const name=state.scenario.countries.find(c=>c.id===cid).name;
    accounts.append(line(`${name} · capitale politico`,`${c.capital} / ${config.countries[cid].initial_capital} · speso ${c.spent} · costo annullamento ${config.countries[cid].cancellation_cost}`));
  }
  const setting=s=>`${s.enabled?'attivo':'sospeso'} · priorità ${s.priority} · tetto ${s.daily_budget} centesimi`;
  const statuses={applied:'in vigore',cancelled:'annullata',superseded:'superata'};
  for(const [mid,m] of Object.entries(config.ministers).sort()){
    const card=document.createElement('article');card.className='deposit-card';card.dataset.minister=mid;
    const title=document.createElement('h3');title.textContent=ministerName(mid);card.append(title);
    if(state.cabinet.holders[mid])card.append(line('Portafoglio',m.name));
    const rules=programFor(mid,state.cabinet.holders[mid]);
    const review=state.politics.reviews[mid],next=review?review+m.review_interval_days:1;
    card.append(line('Programma del titolare',rules.label||'Regole del portafoglio'));
    card.append(line('Piano',`${m.kind} · ${m.plan_id}`),line('Riesame',`ultimo ${review||'nessuno'} · prossimo giorno ${next}`),line('Regola',`${m.monitor_ministry_id} · ${m.resource_id} < ${fmt.format(rules.low_stock/1000000)} → urgenza; altrimenti ordinario`),line('Profilo urgenza',setting(rules.urgent)),line('Profilo ordinario',setting(rules.normal)),line('Applicato',setting(state.public_controls[m.kind][m.plan_id])));
    const events=state.politics.history.filter(e=>e.minister_id===mid);
    const latest=events.at(-1);
    if(!latest){const p=document.createElement('p');p.textContent='Nessuna decisione emessa: prima revisione al giorno 1.';card.append(p);}
    for(const e of events.slice(-5).reverse()){
      const p=document.createElement('p');p.className='minister-event';p.textContent=`#${e.id} · ${decisionAuthor(e)} · giorno ${e.day} · ${statuses[e.status]}${e.status==='cancelled'?` al giorno ${e.cancel_day}`:''}: scorte rilevate ${fmt.format(e.observed_stock/1000000)} ${m.resource_id}, soglia del programma dell’autore ${fmt.format(programFor(mid,e.officeholder_id).low_stock/1000000)}; profilo ${e.profile==='urgent'?'urgenza':'ordinario'}. Prima: ${setting(e.before)}. Dopo: ${setting(e.after)}.`;card.append(p);
    }
    if(latest?.status==='applied'&&m.country_id===state.control.player_country_id){
      const cost=config.countries[m.country_id].cancellation_cost;
      const preview=document.createElement('button');preview.textContent=`Prevedi annullamento #${latest.id} · costo ${cost}`;preview.dataset.previewDecision=latest.id;preview.disabled=state.politics.countries[m.country_id].capital<cost;
      preview.addEventListener('click',()=>enqueue(async()=>{
        const result=await request('/api/minister-preview',{decision_id:latest.id}).catch(async error=>{state=await request('/api/state');render();throw error;});state=result.state;
        ministerProjection={id:latest.id,result,stateBasis:JSON.stringify(state)};render();
      }).catch(()=>{}));card.append(preview);
      if(ministerFresh()&&ministerProjection.id===latest.id){
        const apply=document.createElement('button');apply.className='primary';apply.dataset.cancelDecision=latest.id;apply.textContent=`Conferma annullamento · −${ministerProjection.result.cost} capitale politico`;
        apply.addEventListener('click',()=>enqueue(async()=>{
          if(!ministerFresh()||ministerProjection.id!==latest.id)throw Error('Ricalcola l’anteprima politica.');
          const preview_basis=ministerProjection.result.basis;ministerProjection=null;renderMinisters();
          await command({action:'cancel_minister_decision',decision_id:latest.id,preview_basis},'Decisione annullata: capitale politico addebitato, nessuna spesa passata rimborsata.').catch(async error=>{state=await request('/api/state');render();throw error;});
        }).catch(()=>{}));card.append(apply);
      }
      if(preview.disabled){const warning=document.createElement('p');warning.textContent='Capitale politico insufficiente per annullare.';card.append(warning);}
    }
    cards.append(card);
  }
  if(!Object.keys(config.ministers).length)cards.textContent='Nessun ministro autonomo in questo scenario. Avvia diagnostic-ministerial-decisions.json per il ciclo politico.';
  $('minister-preview-status').textContent=ministerFresh()?`Bozza non applicata: costo ${ministerProjection.result.cost}; capitale dopo annullamento ${ministerProjection.result.capital_after}. Prossimo giorno condizionato all’annullamento: previsione sotto.`:'Prevedi una decisione corrente prima di confermarne l’annullamento. Ogni cambiamento di stato invalida l’anteprima.';
  if(ministerFresh())renderOperationalForecast($('minister-preview-effects'),ministerProjection.result.preview);else $('minister-preview-effects').replaceChildren();
}


function programFor(mid,cid){return state.scenario.cabinet?.candidates[cid]?.programs?.[mid]||state.scenario.ministerial_governance.ministers[mid];}
function ministerName(mid){const id=state.cabinet.holders[mid];return state.scenario.cabinet?.candidates[id]?.name||state.scenario.ministerial_governance.ministers[mid].name;}
function decisionAuthor(e){return state.scenario.cabinet?.candidates[e.officeholder_id]?.name||state.scenario.ministerial_governance.ministers[e.minister_id].name;}
function appointmentFresh(){return !!appointmentProjection&&appointmentProjection.stateBasis===JSON.stringify(state)&&(appointmentDrafts.get(appointmentProjection.mid)||state.cabinet.holders[appointmentProjection.mid])===appointmentProjection.cid;}
async function refreshAppointmentError(error){state=await request('/api/state');render();throw error;}
function renderAppointments(){
  if(!appointmentFresh())appointmentProjection=null;
  const config=state.scenario.cabinet,box=$('appointment-cards');box.replaceChildren();
  const portfolios=state.scenario.ministerial_governance?.ministers||{};
  if(!config)box.textContent='Questo scenario conserva ministri fissi: le nomine interattive richiedono diagnostic-cabinet-appointments.json.';
  for(const [mid,holder] of Object.entries(state.cabinet.holders).sort()){
    if(appointmentDrafts.get(mid)===holder)appointmentDrafts.delete(mid);
    const m=portfolios[mid],own=m.country_id===state.control.player_country_id;
    const card=document.createElement('article');card.className='deposit-card';card.dataset.portfolio=mid;
    const heading=document.createElement('h3');heading.textContent=m.name;card.append(heading,line('Titolare',config.candidates[holder].name),line('Piano affidato',`${m.kind} · ${m.plan_id}`));
    const select=document.createElement('select');select.dataset.appointment=mid;select.disabled=!own;select.setAttribute('aria-label',`Candidato per ${m.name}`);
    for(const [cid,c] of Object.entries(config.candidates).filter(([id,c])=>c.country_id===m.country_id).sort()){
      const option=document.createElement('option');option.value=cid;option.textContent=c.name;select.append(option);
    }
    select.value=appointmentDrafts.get(mid)||holder;
    select.addEventListener('change',()=>{if(select.value===holder)appointmentDrafts.delete(mid);else appointmentDrafts.set(mid,select.value);appointmentProjection=null;renderAppointments();});
    const label=document.createElement('label');label.textContent='Titolare proposto';label.append(select);card.append(label);
    appendProgram(card,'Programma in carica',mid,holder);appendProgram(card,'Programma proposto',mid,select.value);
    const nextReview=state.politics.reviews[mid]?state.politics.reviews[mid]+m.review_interval_days:1;card.append(line('Indirizzo al prossimo riesame',`giorno ${nextReview} · nessuna applicazione immediata`));
    const preview=document.createElement('button');preview.textContent='Prevedi nomina · costo politico 0';preview.dataset.previewAppointment=mid;preview.disabled=!own||select.value===holder;
    preview.addEventListener('click',()=>{const cid=select.value;enqueue(async()=>{
      const result=await request('/api/appointment-preview',{portfolio_id:mid,candidate_id:cid}).catch(refreshAppointmentError);state=result.state;
      appointmentProjection={mid,cid,result,stateBasis:JSON.stringify(state)};render();
    }).catch(()=>{});});card.append(preview);
    if(appointmentFresh()&&appointmentProjection.mid===mid){
      const apply=document.createElement('button');apply.className='primary';apply.dataset.confirmAppointment=mid;apply.textContent=`Nomina ${config.candidates[appointmentProjection.cid].name}`;
      apply.addEventListener('click',()=>enqueue(async()=>{
        if(!appointmentFresh()||appointmentProjection.mid!==mid)throw Error('Ricalcola l’anteprima di nomina.');
        const cid=appointmentProjection.cid,preview_basis=appointmentProjection.result.basis;appointmentProjection=null;renderAppointments();
        await command({action:'appoint_minister',portfolio_id:mid,candidate_id:cid,preview_basis},'Nomina sovrana registrata: nessun costo o voto preventivo; decisioni in vigore conservate.',()=>{if(appointmentDrafts.get(mid)===cid)appointmentDrafts.delete(mid);}).catch(refreshAppointmentError);
      }).catch(()=>{}));card.append(apply);
    }
    const status=document.createElement('p');status.className='muted';status.textContent=!own?'Portafoglio estero: sola lettura.':select.value!==holder?'Bozza di nomina non applicata.':'Titolare attualmente in carica.';card.append(status);
    const recent=state.cabinet.history.filter(e=>e.portfolio_id===mid).slice(-5).reverse();
    for(const e of recent){const p=document.createElement('p');p.textContent=`Nomina #${e.id} · giorno ${e.day}: ${config.candidates[e.before].name} → ${config.candidates[e.after].name}`;card.append(p);}
    box.append(card);
  }
  $('appointment-status').textContent=appointmentFresh()?'Anteprima di nomina valida: costo 0, nessun cambiamento immediato dei piani, nessun riavvio dei riesami.':'Le bozze non vengono salvate. Un cambiamento di stato o candidato invalida l’anteprima.';
  if(appointmentFresh()){renderOperationalForecast($('appointment-effects'),appointmentProjection.result.preview);if(appointmentProjection.result.comparison)renderProgramComparison($('appointment-effects'),appointmentProjection.result.comparison);}else $('appointment-effects').replaceChildren();
  $('appointment-discard').disabled=appointmentDrafts.size===0;
}
action('appointment-discard',async()=>{appointmentDrafts.clear();appointmentProjection=null;renderAppointments();});


function appendProgram(card,label,mid,cid){
  const p=programFor(mid,cid),section=document.createElement('div');section.className='candidate-program';
  section.append(line(label,p.label||'Profili condivisi del portafoglio'));
  const text=document.createElement('p');text.textContent=p.description||'Nessun programma personale in questo scenario.';section.append(text);
  section.append(line('Soglia di urgenza',`${fmt.format(p.low_stock/1000000)} ${state.scenario.ministerial_governance.ministers[mid].resource_id}`));
  for(const key of ['urgent','normal'])section.append(line(key==='urgent'?'Urgenza':'Ordinario',`${p[key].enabled?'attivo':'sospeso'} · priorità ${p[key].priority} · tetto ${p[key].daily_budget} centesimi`));
  card.append(section);
}
function renderProgramComparison(box,c){const group=document.createElement('div');group.append(programComparisonSection(c));if(c.follow_up)group.append(programComparisonSection(c.follow_up));box.prepend(group);}
function programComparisonSection(c){
  const section=document.createElement('section');section.className='program-comparison';section.dataset.throughDay=c.through_day;
  const title=document.createElement('h3');title.textContent=`Confronto fino al riesame del giorno ${c.through_day} · ${c.days} giorni simulati`;
  const note=document.createElement('p');note.textContent='Due simulazioni dallo stesso stato: mantenere il titolare oppure nominare il candidato. Comprendono anche la giornata del riesame. Nessun comando futuro aggiuntivo, bonus o effetto anticipato: non è una previsione oltre questo orizzonte.';
  section.append(title,note);
  const wrap=document.createElement('div');wrap.className='table-wrap';const table=document.createElement('table'),head=document.createElement('thead'),hr=document.createElement('tr');
  for(const text of ['Indicatore',state.scenario.cabinet.candidates[c.baseline_holder].name,state.scenario.cabinet.candidates[c.proposed_holder].name]){const th=document.createElement('th');th.textContent=text;hr.append(th);}head.append(hr);table.append(head);
  const body=document.createElement('tbody'),add=(label,a,b)=>{const row=document.createElement('tr');cell(row,label);cell(row,a);cell(row,b);body.append(row);};
  for(const country of state.scenario.countries){
    const a=c.baseline.treasury[country.id],b=c.proposed.treasury[country.id],m=q=>money(q,country.currency_id);
    add(`${country.name} · cassa alla fine`,m(a.cash),m(b.cash));
    for(const [key,label] of [['procurement_paid','Acquisti pubblici nel periodo'],['distribution_paid','Distribuzione nel periodo'],['freight_paid','Trasporti nel periodo']])add(`${country.name} · ${label}`,m(a[key]),m(b[key]));
  }
  for(const [mid,a] of Object.entries(c.baseline.ministries)){
    const b=c.proposed.ministries[mid],d=state.scenario.ministries[mid];
    for(const r of state.scenario.resources)if(a.stocks[r.id]||b.stocks[r.id])add(`${d.name} · scorta finale ${r.name}`,`${fmt.format(a.stocks[r.id]/1000000)} ${r.unit}`,`${fmt.format(b.stocks[r.id]/1000000)} ${r.unit}`);
  }
  for(const [aid,a] of Object.entries(c.baseline.households)){
    const b=c.proposed.households[aid],name=state.scenario.economic_actors[aid].name;
    for(const rid of Object.keys(a.unmet)){const r=state.scenario.resources.find(r=>r.id===rid);add(`${name} · carenze aggiunte ${r.name}`,`${fmt.format(a.unmet[rid]/1000000)} ${r.unit}`,`${fmt.format(b.unmet[rid]/1000000)} ${r.unit}`);}
    for(const rid of Object.keys(a.public_aid)){const r=state.scenario.resources.find(r=>r.id===rid);add(`${name} · aiuti nel periodo ${r.name}`,`${fmt.format(a.public_aid[rid]/1000000)} ${r.unit}`,`${fmt.format(b.public_aid[rid]/1000000)} ${r.unit}`);}
  }
  add('Partenze pubbliche nel periodo',c.baseline.freight.departures,c.proposed.freight.departures);add('Arrivi pubblici nel periodo',c.baseline.freight.arrivals,c.proposed.freight.arrivals);
  table.append(body);wrap.append(table);section.append(wrap);return section;
}


function premierFresh(){return !!premierProjection&&premierProjection.stateBasis===JSON.stringify(state)&&premierProjection.cid===premierDraft;}
function renderPremier(){
  if(!premierFresh())premierProjection=null;
  const config=state.scenario.premiership||{},box=$('premier-cards');box.replaceChildren();
  const roster=state.scenario.cabinet?.candidates||{},portfolios=state.scenario.ministerial_governance?.ministers||{};
  for(const [cid,seat] of Object.entries(config)){
    const holder=state.prime_minister.holders[cid],country=state.scenario.countries.find(c=>c.id===cid),own=cid===state.control.player_country_id;
    const card=document.createElement('article');card.className='deposit-card';card.dataset.premierCountry=cid;
    const title=document.createElement('h3');title.textContent=`${country.name} · ${seat.title}`;card.append(title,line('Incarico',holder?roster[holder].name:'Incarico vacante'));
    const record=state.prime_minister.appointments[cid];card.append(line('Origine incarico',record?`Nomina sovrana · giorno ${record.day}`:holder?'Titolare iniziale di scenario':'Nessuna nomina emessa'));
    if(own){
      const label=document.createElement('label');label.textContent=holder?'Nuovo titolare proposto':'Candidato alla nomina';const select=document.createElement('select');select.id='premier-candidate';select.setAttribute('aria-label','Candidato Presidente del Consiglio');
      const blank=document.createElement('option');blank.value='';blank.textContent='Scegli una persona';select.append(blank);
      for(const [id,c] of Object.entries(roster).filter(([id,c])=>c.country_id===cid).sort()){
        const option=document.createElement('option');option.value=id;option.textContent=c.name;select.append(option);
      }select.value=premierDraft;label.append(select);card.append(label);
      select.addEventListener('change',()=>{premierDraft=select.value;premierProjection=null;renderPremier();});
      const preview=document.createElement('button');preview.id='premier-preview';preview.textContent=holder?'Verifica sostituzione · costo 0':'Verifica nomina · costo 0';preview.disabled=!premierDraft||premierDraft===holder;
      preview.addEventListener('click',()=>{const candidate_id=premierDraft,change=holder?'replace':'appoint';enqueue(async()=>{
        const result=await request(change==='appoint'?'/api/prime-minister-preview':'/api/premier-change-preview',change==='appoint'?{candidate_id}:{action:change,candidate_id}).catch(refreshAppointmentError);state=result.state;
        premierProjection={cid:candidate_id,change,result,stateBasis:JSON.stringify(state)};render();
      }).catch(()=>{});});card.append(preview);
      if(holder){
        const revoke=document.createElement('button');revoke.id='premier-dismiss-preview';revoke.textContent='Verifica revoca · costo 0';
        revoke.addEventListener('click',()=>{premierDraft='';premierProjection=null;enqueue(async()=>{
          const result=await request('/api/premier-change-preview',{action:'dismiss',candidate_id:null}).catch(refreshAppointmentError);state=result.state;
          premierProjection={cid:'',change:'dismiss',result,stateBasis:JSON.stringify(state)};render();
        }).catch(()=>{});});card.append(revoke);
      }
      if(premierFresh()){
        const change=premierProjection.change;
        const confirm=document.createElement('button');confirm.id='premier-confirm';confirm.className='primary';confirm.textContent=change==='dismiss'?`Revoca ${roster[holder].name} · costo 0`:`${change==='replace'?'Sostituisci con':'Nomina'} ${roster[premierDraft].name} · costo 0`;
        confirm.addEventListener('click',()=>enqueue(async()=>{
          if(!premierFresh()||premierProjection.change!==change)throw Error('Ricalcola l’anteprima del cambio premier.');
          const draft=premierDraft,candidate_id=change==='dismiss'?null:premierDraft,preview_basis=premierProjection.result.basis;premierProjection=null;renderPremier();
          const data=change==='appoint'?{action:'appoint_prime_minister',candidate_id,preview_basis}:{action:'change_prime_minister',change,candidate_id,preview_basis};
          await command(data,'Cambio del premier registrato dal sovrano: nessun costo, voto o rollback delle politiche.',()=>{if(premierDraft===draft)premierDraft='';}).catch(refreshAppointmentError);
        }).catch(()=>{}));card.append(confirm);
      }
    }else{const note=document.createElement('p');note.textContent='Paese estero: incarico iniziale conservato, sola lettura.';card.append(note);}
    const labels={appoint:'nomina',dismiss:'revoca',replace:'sostituzione'};
    for(const e of state.prime_minister.history.filter(e=>e.country_id===cid).slice(-5).reverse()){
      const text=document.createElement('p');text.textContent=`#${e.id} · giorno ${e.day} · ${labels[e.action]}: ${e.before?roster[e.before].name:'vacante'} → ${e.after?roster[e.after].name:'vacante'}`;card.append(text);
    }
    const account=state.politics.countries[cid],cash=state.treasury[cid];
    if(account)card.append(line('Capitale politico effettivo',String(account.capital)));
    if(cash)card.append(line('Tesoreria effettiva',money(cash.cash,country.currency_id)));
    for(const [mid,m] of Object.entries(portfolios).filter(([id,m])=>m.country_id===cid).sort()){
      const p=document.createElement('p');const review=state.politics.reviews[mid],next=review?review+m.review_interval_days:1;
      const latest=state.politics.history.filter(e=>e.minister_id===mid).at(-1);
      p.textContent=`${m.name} · ${ministerName(mid)} · ${programFor(mid,state.cabinet.holders[mid]).label||'Profili del portafoglio'} · prossimo riesame ${next} · ${publicControlSummary(m.kind,m.plan_id,country.currency_id)}${latest?` · ultima decisione #${latest.id} (${({applied:'in vigore',cancelled:'annullata',superseded:'superata'})[latest.status]})`:''}`;card.append(p);
    }
    box.append(card);
  }
  if(!Object.keys(config).length)box.textContent='Primo incarico del premier non configurato in questo scenario. Usa diagnostic-prime-minister.json.';
  $('premier-status').textContent=premierFresh()?`Bozza non applicata: ${premierProjection.change==='dismiss'?'revoca e incarico vacante':state.scenario.cabinet.candidates[premierDraft].name}, costo politico 0. Portafogli, programmi, decisioni, conti e calendario restano invariati.`:'Il quadro mostra il governo effettivo. Le bozze non sono salvate; ogni cambio di candidato o stato invalida la conferma.';
  $('premier-discard').disabled=!premierDraft&&!premierProjection;
}
action('premier-discard',async()=>{premierDraft='';premierProjection=null;renderPremier();});
action('government-refresh',async()=>{const result=await request('/api/government');state=result.state;render();message('Quadro del governo aggiornato senza avanzare il tempo o applicare decisioni.');});


function renderParliament(){
  const box=$('parliament-cards');box.replaceChildren();
  const config=state.scenario.parliaments||{};
  for(const [cid,chamber] of Object.entries(config)){
    const country=state.scenario.countries.find(c=>c.id===cid),seats=state.parliament.seats[cid],half=Math.floor(chamber.total_seats/2)+1;
    const card=document.createElement('article');card.className='deposit-card';card.dataset.parliamentCountry=cid;
    const heading=document.createElement('h3');heading.textContent=`${country.name} · ${chamber.title}`;
    card.append(heading,line('Seggi totali',String(chamber.total_seats)),line('Oltre metà dei seggi',String(half)),line('Contesto',cid===state.control.player_country_id?'Il tuo paese':'Paese estero · rappresentanza di scenario'));
    const wrap=document.createElement('div');wrap.className='table-wrap';const table=document.createElement('table');
    const caption=document.createElement('caption');caption.textContent='Rappresentanza dichiarata · non è una votazione di fiducia';table.append(caption);
    const thead=document.createElement('thead'),tr=document.createElement('tr');
    for(const title of ['Partito','Seggi','Mancanti per superare metà']){const th=document.createElement('th');th.scope='col';th.textContent=title;tr.append(th);}thead.append(tr);table.append(thead);
    const tbody=document.createElement('tbody');
    for(const [pid,party] of Object.entries(chamber.parties).sort((a,b)=>seats[b[0]]-seats[a[0]]||a[0].localeCompare(b[0]))){
      const row=document.createElement('tr');row.dataset.partyId=pid;
      for(const value of [party.name,String(seats[pid]),String(Math.max(0,half-seats[pid]))]){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}tbody.append(row);
    }table.append(tbody);wrap.append(table);card.append(wrap);
    const over=Object.keys(seats).filter(pid=>seats[pid]>=half),note=document.createElement('p');
    note.textContent=over.length?`${chamber.parties[over[0]].name} supera metà dei seggi. Questo non attribuisce il diritto di nominare il premier né dichiara sostegno al governo.`:'Nessun partito supera metà dei seggi. Non significa sfiducia, obbligo di coalizione o blocco delle nomine sovrane.';
    card.append(note);box.append(card);
  }
  if(!Object.keys(config).length)box.textContent='Rappresentanza parlamentare non configurata in questo scenario. Non significa che il paese non abbia un parlamento: manca il dato nel laboratorio. Usa diagnostic-parliament.json.';
  $('parliament-status').textContent=`Giorno ${state.clock.days_elapsed} · lettura effettiva, nessun voto, sostegno al governo o coalizione dedotto dai seggi.`;
}
action('parliament-refresh',async()=>{const result=await request('/api/parliament');state=result.state;render();message('Rappresentanza aggiornata senza avanzare il tempo, spendere risorse o cambiare incarichi.');});


function coalitionFresh(){return !!coalitionProjection&&coalitionProjection.stateBasis===JSON.stringify(state)&&coalitionProjection.draftBasis===JSON.stringify(coalitionDraft);}
function renderCoalition(){
  if(!coalitionFresh())coalitionProjection=null;
  const box=$('coalition-cards');box.replaceChildren();const cid=state.control.player_country_id,rules=state.scenario.coalition_rules?.[cid];
  if(!rules){box.textContent='Condizioni di adesione non configurate per il tuo paese. Nessun sostegno dedotto dai seggi.';return;}
  const parties=state.scenario.parliaments[cid].parties,roster=state.scenario.cabinet.candidates;
  const commitments=state.scenario.coalition_commitments?.[cid];
  if(commitments){
    box.append(line('Verifiche dichiarate',`Ogni ${commitments.review_interval_days} giorni dalla firma; ${commitments.grace_days} giorni dopo il primo avviso. Ritiro alla prima verifica negativa dopo il termine, senza caduta del premier.`));
    for(const [tid,options] of Object.entries(commitments.criteria))for(const [oid,c] of Object.entries(options))box.append(line(`${rules.topics[tid].label} · ${rules.topics[tid].options[oid]}`,c.kind==='policy'?`Politica: ${c.domain}/${c.plan_id} deve essere ${c.enabled?'attivo':'disattivo'} alla verifica`:`Risultato: almeno ${fmt.format(c.minimum/state.production.scale)} ${state.scenario.resources.find(r=>r.id===c.resource_id).unit} di ${c.resource_id} effettivamente distribuite da ${c.plan_id} nel periodo, senza conteggiare aiuti precedenti alla firma`));
  }
  const holder=state.prime_minister.holders[cid];box.append(line('Premier attuale',holder?roster[holder].name:'Incarico vacante: nomina prima un premier'));
  for(const [pid,party] of Object.entries(rules.parties)){
    const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.dataset.coalitionParty=pid;input.checked=coalitionDraft.parties.includes(pid);
    input.addEventListener('change',()=>{coalitionDraft.parties=input.checked?[...coalitionDraft.parties,pid].sort():coalitionDraft.parties.filter(p=>p!==pid);coalitionProjection=null;renderCoalition();});
    label.append(input,document.createTextNode(`Invita ${parties[pid].name} · ${state.parliament.seats[cid][pid]} seggi`));box.append(label);
    const requirements=Object.entries(party.requirements).map(([topic,options])=>`${rules.topics[topic].label}: ${options.map(o=>rules.topics[topic].options[o]).join(' oppure ')}`).join('; ');
    box.append(line('Condizioni dichiarate',requirements||'Nessuna condizione aggiuntiva dichiarata'));
  }
  for(const [tid,topic] of Object.entries(rules.topics)){
    const label=document.createElement('label');label.textContent=topic.label;const select=document.createElement('select');select.dataset.coalitionTopic=tid;
    const blank=document.createElement('option');blank.value='';blank.textContent='Scegli un impegno dichiarato';select.append(blank);
    for(const [oid,name] of Object.entries(topic.options)){const o=document.createElement('option');o.value=oid;o.textContent=name;select.append(o);}select.value=coalitionDraft.terms[tid]||'';
    select.addEventListener('change',()=>{if(select.value)coalitionDraft.terms[tid]=select.value;else delete coalitionDraft.terms[tid];coalitionProjection=null;renderCoalition();});label.append(select);box.append(label);
  }
  const preview=document.createElement('button');preview.id='coalition-preview';preview.textContent='Verifica proposta · costo 0';preview.disabled=!holder||!coalitionDraft.parties.length||Object.keys(coalitionDraft.terms).length!==Object.keys(rules.topics).length;
  preview.addEventListener('click',()=>{const draft=JSON.parse(JSON.stringify(coalitionDraft));enqueue(async()=>{
    const result=await request('/api/coalition-preview',draft).catch(refreshAppointmentError);state=result.state;
    coalitionProjection={result,stateBasis:JSON.stringify(state),draftBasis:JSON.stringify(draft)};render();
  }).catch(()=>{});});box.append(preview);
  function show(result,title){
    const section=document.createElement('article');section.className='deposit-card';const h=document.createElement('h3');h.textContent=title;section.append(h);
    if(!result){section.append(document.createTextNode('Nessun accordo. Questo non impedisce al premier di restare in carica.'));box.append(section);return;}
    section.append(line('Proposta',`#${result.record.id} · giorno ${result.record.day} · ${roster[result.record.premier_id].name}`));
    for(const [tid,oid] of Object.entries(result.record.terms))section.append(line(rules.topics[tid].label,rules.topics[tid].options[oid]));
    for(const [pid,d] of Object.entries(result.decisions)){
      const reasons=d.unmet.map(r=>`${rules.topics[r.topic].label}: richiede ${r.allowed.map(o=>rules.topics[r.topic].options[o]).join(' oppure ')}`).join('; ');
      section.append(line(parties[pid].name,d.accepted?'Accetta: condizioni soddisfatte':`Rifiuta: ${reasons}`));
    }
    section.append(line('Seggi aderenti',`${result.accepted_seats} · ${result.over_half?'oltre metà':'non oltre metà'} (solo conteggio)`),line('Incarico di riferimento',result.current_premier?'Premier ancora in questo incarico':'Incarico terminato: nessun sostegno trasferito al successore'));box.append(section);
  }
  const actual=coalitionClientReport(cid);show(actual.proposal,'Ultima proposta confermata');show(actual.agreement,'Ultimo accordo accettato');box.append(line('Sostegno corrente',`${actual.current_support_seats} seggi · nessuna fiducia o sfiducia automatica`));
  const monitor=state.coalition.monitoring[cid];
  if(monitor){
    box.append(line('Ultima verifica',`Giorno ${monitor.last_review_day}; prossimo controllo ${actual.agreement?.current_premier?monitor.last_review_day+commitments.review_interval_days:'sospeso: incarico terminato'}`));
    for(const [pid,p] of Object.entries(monitor.parties)){
      box.append(line(parties[pid].name,`${({supporting:'Sostiene',warned:'Avviso: sostiene ancora',withdrawn:'Sostegno ritirato'})[p.status]}${p.warning_day!==null?` · avviso al giorno ${p.warning_day}, termine ${p.warning_day+commitments.grace_days}`:''}${p.withdrawn_day!==null?` · ritiro al giorno ${p.withdrawn_day}`:''}`));
      for(const [tid,c] of Object.entries(p.checks)){
        box.append(line(rules.topics[tid].label,`${c.met?'Rispettato':'Non rispettato'} · osservato ${c.actual}, richiesto ${c.required} (${c.kind==='policy'?'impostazione alla verifica':'consegne effettive nel periodo'})`));
        if(c.explanation){
          const rid=commitments.criteria[tid][actual.agreement.record.terms[tid]].resource_id;
          const section=document.createElement('section');section.className='deposit-card';section.dataset.commitmentEvidence=tid;
          const h=document.createElement('h4');h.textContent=`Osservazioni nel periodo ${c.explanation.start_day}–${c.explanation.end_day}`;section.append(h);
          for(const [did,record] of Object.entries(c.explanation.deliveries))appendDeliveryEvidence(section,record,rid,did);
          box.append(section);
        }
      }
    }
  }
  if(coalitionFresh()){
    const proposed=coalitionProjection.result.coalition.countries[cid];show(proposed.proposal,'Anteprima non applicata');
    box.append(line('Sostegno dopo conferma',`${proposed.current_support_seats} seggi. Una proposta accettata sostituisce il precedente accordo; se tutti rifiutano, quello precedente resta.`));
    const confirm=document.createElement('button');confirm.id='coalition-confirm';confirm.className='primary';confirm.textContent='Conferma invio della proposta · costo 0';
    confirm.addEventListener('click',()=>enqueue(async()=>{
      if(!coalitionFresh())throw Error('Ricalcola l’anteprima della coalizione.');
      const draft=JSON.parse(JSON.stringify(coalitionDraft)),preview_basis=coalitionProjection.result.basis;coalitionProjection=null;renderCoalition();
      await command({action:'propose_coalition',...draft,preview_basis},'Proposta registrata: adesioni volontarie, nessuna politica economica applicata.',()=>{}).catch(refreshAppointmentError);
    }).catch(()=>{}));box.append(confirm);
  }
}
function coalitionClientReport(cid){
  const describe=record=>{
    if(!record)return null;
    const rules=state.scenario.coalition_rules[cid],decisions={};let accepted_seats=0;
    for(const pid of record.parties){const unmet=[];for(const [topic,allowed] of Object.entries(rules.parties[pid].requirements))if(!allowed.includes(record.terms[topic]))unmet.push({topic,allowed});
      decisions[pid]={accepted:!unmet.length,unmet};if(!unmet.length)accepted_seats+=state.parliament.seats[cid][pid];}
    const event=state.prime_minister.history.filter(e=>e.country_id===cid).at(-1);
    return {record,decisions,accepted_seats,over_half:accepted_seats>state.scenario.parliaments[cid].total_seats/2,current_premier:state.prime_minister.holders[cid]===record.premier_id&&(event?.id||0)===record.premier_event_id};
  };
  const agreement=describe(state.coalition.agreements[cid]),monitor=state.coalition.monitoring[cid];let current_support_seats=agreement?.current_premier?agreement.accepted_seats:0;
  if(agreement?.current_premier&&monitor)current_support_seats=Object.entries(monitor.parties).filter(([pid,p])=>p.status!=='withdrawn').reduce((sum,[pid])=>sum+state.parliament.seats[cid][pid],0);
  return {proposal:describe(state.coalition.proposals[cid]),agreement,current_support_seats};
}
action('coalition-discard',async()=>{coalitionDraft={parties:[],terms:{}};coalitionProjection=null;renderCoalition();});


function appendDeliveryEvidence(box,record,rid,name){
  const unit=state.scenario.resources.find(r=>r.id===rid).unit;
  const amount=n=>`${fmt.format(n/state.production.scale)} ${unit}`;
  box.append(line('Contratto osservato',name),line('Giorni osservati / senza bisogno residuo',`${record.totals.observations} / ${record.totals.no_need_days}`),line('Bisogno residuo osservato per contratto',amount(record.totals.need)),line('Consegne effettive',amount(record.totals.delivered)));
  const labels={limit:'Limite giornaliero',stock:'Scorte sopra riserva insufficienti',lot:'Arrotondamento ai lotti',disabled:'Piano disattivato',budget:'Budget operativo esaurito',cash:'Liquidità catturata insufficiente'};
  for(const [key,label] of Object.entries(labels))if(record.totals[key])box.append(line(label,amount(record.totals[key])));
  if(record.last){const l=record.last;box.append(line('Ultimo contesto osservato',`Giorno ${l.day} · piano ${l.enabled?'attivo':'disattivo'} · bisogno ${amount(l.shortfall)} · scorte lorde ${amount(l.stock)} · budget residuo ${l.budget_remaining} centesimi · liquidità residua catturata ${l.cash_remaining} centesimi`));}
  else box.append(line('Contesto','Nessuna giornata di distribuzione ancora osservata'));
}
function renderDeliveryAudit(){
  const box=$('delivery-audit-cards');box.replaceChildren();
  for(const [mid,deliveries] of Object.entries(state.delivery_audit)){
    const ministry=state.scenario.ministries[mid],country=state.scenario.countries.find(c=>c.id===ministry.country_id);
    for(const [did,record] of Object.entries(deliveries)){
      const section=document.createElement('article');section.className='deposit-card';section.dataset.deliveryEvidence=did;
      const h=document.createElement('h3');h.textContent=`${country.name} · ${mid}`;section.append(h);
      const rid=state.scenario.public_distribution[mid].deliveries[did].resource_id;
      appendDeliveryEvidence(section,record,rid,did);box.append(section);
    }
  }
  if(!Object.keys(state.delivery_audit).length)box.textContent='Nessun contratto di distribuzione configurato in questo scenario: nessuna causa inventata.';
  $('delivery-audit-status').textContent=`Giorno ${state.clock.days_elapsed} · dati osservati, non ricostruiti dal saldo finale. Quantità per contratto, non bisogni unici della popolazione.`;
}
action('delivery-audit-refresh',async()=>{const result=await request('/api/delivery-audit');state=result.state;render();message('Rendiconto aggiornato senza simulare giornate o modificare il governo.');});
