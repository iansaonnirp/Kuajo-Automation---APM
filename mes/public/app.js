const root = document.querySelector('#root');
const toast = document.querySelector('#toast');
const labels = {
  draft:'Borrador',released:'Liberada',executing:'En ejecución',executed:'Ejecutada',closed:'Cerrada',cancelled:'Cancelada',
  idle:'En espera',running:'En marcha',held:'Pausada',complete:'Completada',aborted:'Abortada',
  available:'Disponible',setup:'En preparación',down:'Detenida',stale:'Sin señal reciente',
  pending:'Pendiente',quarantine:'En cuarentena',rejected:'Rechazado',
};
const actions = {
  release:'Liberar a planta',start:'Iniciar lote',hold:'Pausar',resume:'Reanudar',complete:'Terminar ejecución',
  abort:'Abortar lote',close:'Cerrar orden',
};
const pages = {
  overview:['Resumen','kpi'], orders:['Órdenes','mes'], assets:['Planta en vivo','scada'],
  quality:['Calidad','quality'], trace:['Trazabilidad','trace'], recipes:['Recetas','recipe'],
};
const intro = {
  overview:['Resumen de planta','Producción, paradas y rendimiento del turno.'],
  orders:['Órdenes de producción','Despacha y sigue la ejecución de cada orden.'],
  assets:['Planta en vivo','Estado de estaciones y últimas variables observadas.'],
  quality:['Calidad en línea','Registra controles y define la disposición del lote.'],
  trace:['Trazabilidad','Consulta insumos, producto terminado y eventos de cada lote.'],
  recipes:['Recetas de producción','Versiones, fases y parámetros de control de la Línea 1.'],
  audit:['Auditoría operativa','Últimos 150 registros de cambios, solicitudes y confirmaciones.'],
};
const n = new Intl.NumberFormat('es-CO',{maximumFractionDigits:2});
const hour = new Intl.DateTimeFormat('es-CO',{timeStyle:'short',timeZone:'America/Bogota'});
const date = new Intl.DateTimeFormat('es-CO',{dateStyle:'long',timeZone:'America/Bogota'});
const esc = value => String(value ?? '').replace(/[&<>"']/g,char => ({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;',
})[char]);
const fmt = value => value == null ? '—' : n.format(value);
const percent = value => value == null ? '—' : fmt(value*100)+' %';
const tm = value => value == null ? '—' : hour.format(value);
const mins = ms => fmt(ms/60_000)+' min';
const badge = (value,label = labels[value] ?? value) => `<span class="badge ${esc(value)}"><i></i>${esc(label)}</span>`;
const code = x => `<code>${esc(x)}</code>`;
const icon = name => `<img class="icon" src="/brand/ico-${name}.svg" alt="">`;
const empty = x => `<p class="empty">${esc(x)}</p>`;
const button = (name, label, css = '') => `<button class="btn ${css}" type="button" data-action="${esc(name)}">${esc(label)}</button>`;
const option = (value,label) => `<option value="${esc(value)}">${esc(label)}</option>`;
const progress = (value,max) => `<progress max="${max||1}" value="${Math.min(value,max)}">${value}</progress>`;
const has = permission => actor.permissions.includes(permission);
let actor, data, stream, toastTimer, loading = false;
let mode = 'simulation', view = 'overview', orderId, query = '', filter = 'all';

async function api(path, input) {
  const response = await fetch('/api/v1'+path, input === undefined ? {} : {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error ?? 'Error de conexión.'),{status:response.status});
  return body;
}

function alert(message,error = false) {
  clearTimeout(toastTimer);
  toast.className = error?'shown error':'shown';
  toast.textContent = message;
  toastTimer = setTimeout(()=>toast.className='',4200);
}

const logo = () => '<div class="brand"><img src="/brand/mark.svg" alt=""><span>Kuajo<span class="brand-product">MES</span></span></div>';

function login() {
  stream?.close();
  root.innerHTML = `<main class="login"><section class="login-intro">
      ${logo()}<div><p class="eyebrow">Línea 1 · Yogures</p><h1>Conectamos cada lote con cada decisión.</h1>
      <p>Órdenes, planta y trazabilidad en un solo lugar.</p></div></section>
    <section class="login-panel"><form data-form="login" class="login-form">
      <p class="eyebrow">Kuajo MES</p><h2>Ingresa a operaciones</h2>
      <label>Usuario<input name="username" autocomplete="username" required></label>
      <label>Contraseña<input name="password" type="password" autocomplete="current-password" required></label>
      <button class="btn primary">Iniciar sesión</button>
      ${mode==='simulation'?'<p class="hint">Accesos de demostración</p><div class="demo-roles">'+
      [['supervisor','Supervisor'],['operador','Operador'],['calidad','Calidad']].map(([key,value])=>
        button('demo:'+key,value,'secondary')).join('')+'</div>':''}
    </form></section></main>`;
}

async function refresh(force = false) {
  if (loading && !force) return;
  // Conservar el foco y los valores mientras se diligencia un formulario.
  if (!force && document.activeElement?.matches('input, select, textarea')) return;
  loading = true;
  try {
    data = await api('/snapshot');
    render();
  } catch (error) {
    if (error.status===401) login();
    else alert(error.message,true);
  } finally {
    loading = false;
  }
}

async function begin(user) {
  actor = user;
  await refresh(true);
  stream?.close();
  stream = new EventSource('/api/v1/events');
  stream.addEventListener('refresh',()=>refresh());
  stream.onerror = () => { if (stream.readyState===EventSource.CLOSED) refresh(true); };
}

function render() {
  const choices = actor.role==='supervisor' ? {...pages,audit:['Auditoría','trace']} : pages;
  if (!Object.hasOwn(choices,view)) view='overview';
  const [title,description] = intro[view];
  const content = ({overview,orders,assets,quality,trace,recipes,audit})[view]();
  root.innerHTML = `<div class="shell"><aside class="sidebar">
    ${logo()}
    <div class="side-scope"><span>PLANTA CAJICÁ</span><strong>Línea 1 · Yogures</strong></div>
    <nav aria-label="Módulos">${Object.entries(choices).map(([id,[label,glyph]])=>
      `<button data-view="${id}" ${view===id?'aria-current="page"':''}>${icon(glyph)}${label}</button>`).join('')}</nav>
    <div class="side-foot"><span class="s-dot"></span>${data.mode==='simulation'?'Simulación local':'Observación de planta'}${data.integration?.erp
      ?`<br><small>ERP · ${data.integration.erp.connected?'conectado':'sin conexión'} · ${fmt(data.integration.erp.pending)} eventos pendientes${data.integration.erp.error?' · '+esc(data.integration.erp.error):''}</small>`:''}</div>
  </aside><div class="workspace">
    <header class="top"><div class="top-context">Operaciones <span>/</span> ${esc(choices[view][0])}</div>
      <div class="user"><span class="avatar">${esc(actor.name.slice(0,2).toUpperCase())}</span>
      <span class="user-name">${esc(actor.name)}</span>${button('logout','Salir','quiet')}</div></header>
    <main class="content" id="main"><div class="heading">
      <div><p class="eyebrow">${esc(data.shift.label)} · ${esc(date.format(data.now))}</p>
      <h1>${title}</h1><p class="subtitle">${description}</p></div>
      ${data.mode==='simulation'?'<span class="mode">Entorno de simulación</span>':''}</div>
      ${content}
    </main></div></div>`;
}

const metricsRows = m => [['Disponibilidad',m.availability],['Rendimiento',m.performance],['Calidad',m.quality]]
  .map(([label,value])=>`<div class="metric-row"><div><span>${label}</span><strong>${percent(value)}</strong></div>
     ${progress(value??0,1)}</div>`).join('');

function stat(title,value,foot) {
  return `<article class="panel stat"><span>${title}</span><strong>${value}</strong><small>${foot}</small></article>`;
}
function overview() {
  const m = data.metrics;
  const active = data.orders.filter(row=>row.status==='executing');
  const visible = data.orders.filter(row=>['executing','released','executed'].includes(row.status)).slice(0,6);
  const losses = new Map();
  for (const stop of data.stops) {
    const duration = Math.max(0,Math.min(stop.end_ms??data.now,data.shift.end_ms)-Math.max(stop.start_ms,data.shift.start_ms));
    if (duration) losses.set(stop.reason,(losses.get(stop.reason)??0)+duration);
  }
  return `<section class="stats" aria-label="Indicadores del turno">
    ${stat('OEE del turno',percent(m.oee),'Disponibilidad × rendimiento × calidad')}
    ${stat('Unidades buenas',fmt(m.good),fmt(m.scrap)+' rechazos · '+percent(m.quality===null?null:1-m.quality)+' de merma')}
    ${stat('Tiempo en parada',mins(m.stopMs),'Sobre el tiempo de producción registrado')}
    ${stat('Lotes en ejecución',fmt(active.length),fmt(data.orders.filter(x=>x.status==='released').length)+' órdenes en cola')}
    </section><div class="grid-two">
      <section class="panel"><div class="section-head"><div><h2>Cola de producción</h2><p>Órdenes en planta y listas para despachar</p></div>
      ${button('nav:orders','Ver órdenes','quiet')}</div>
      ${visible.length?table(['Orden','Producto','Estado','Avance'], visible.map(o=>[
        button('order:'+o.id,o.id,'link'),esc(o.snapshot.name),state(o),`${fmt(o.good+o.scrap)} / ${fmt(o.target)}`
      ])):empty('Todavía no hay órdenes en planta.')}</section>
      <section class="panel"><div class="section-head"><div><h2>Desglose del OEE</h2><p>Turno en curso</p></div></div>
      <div class="metric-list">${metricsRows(m)}</div>
      <p class="hint metrics-note">Ciclo real ${m.cycleMs==null?'—':fmt(m.cycleMs/1000)+' s'} · estándar ${m.idealCycleMs==null?'—':fmt(m.idealCycleMs/1000)+' s'}
        ${m.performance>1?' · Revisa el estándar de ciclo.':''}</p></section>
    </div><section class="panel spaced"><div class="section-head"><div><h2>Estado de estaciones</h2><p>Últimas señales de cada unidad</p></div>${button('nav:assets','Ver planta','quiet')}</div>
      ${assetCards(data.assets.filter(x=>['U-232','U-233','U-234','U-242'].includes(x.unit)))}
    </section><section class="panel spaced"><div class="section-head"><h2>Paradas del turno por motivo</h2></div>
      ${losses.size?table(['Motivo','Tiempo'],[...losses].sort((a,b)=>b[1]-a[1]).map(([reason,duration])=>[esc(reason),mins(duration)])):
        empty('Sin paradas registradas para el turno.')}</section>`;
}

function table(columns,rows) {
  return `<div class="table-wrap"><table><thead><tr>${columns.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')}</tr></thead>
    <tbody>${rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
}

const state = o => o.status==='executing'?badge(o.batch_state):badge(o.status);
const disposition = o => badge(o.disposition,o.disposition==='released'?'Lote liberado':labels[o.disposition]);
const selected = () => data.orders.find(x=>x.id===orderId);
function availableActions(o) {
  const candidates = {
    draft:['release'],released:['start'],executing:o.batch_state==='held'?['resume','abort']:['hold','complete','abort'],
    executed:['close'],
  }[o.status] ?? [];
  const pending = data.commands.find(c=>c.order_id===o.id && c.status==='pending');
  if (pending) return '<p class="hint">Esperando confirmación del simulador…</p>';
  const failure = data.commands.find(c=>c.order_id===o.id);
  return `<div class="actions">${candidates.filter(a=>has(a)&&
    (data.mode==='simulation'||['release','close'].includes(a))&&
    (a!=='close'||['released','rejected'].includes(o.disposition))).map((a,i)=>
    button('change:'+a,actions[a],a==='abort'?'danger':i===0?'primary':'secondary')).join('')}</div>
    ${['expired','rejected'].includes(failure?.status)?`<p class="hint">${esc(failure.result)}</p>`:''}
    ${data.mode!=='simulation'&&['released','executing'].includes(o.status)?'<p class="hint">El inicio, las pausas y el fin del lote llegan desde el PLC por el puente de planta.</p>':''}`;
}
function detail(o) {
  const rows = data.stops.filter(s=>s.order_id===o.id);
  const isOpen = ['released','executing'].includes(o.status);
  return `<section class="panel order-detail"><div class="section-head"><div><p class="eyebrow">${esc(o.id)} · ${esc(o.unit)}${o.external_id?' · ERP '+esc(o.external_id):''}</p>
    <h2>${esc(o.snapshot.name)}</h2><p>Lote ${code(o.batch_id)} · ${esc(o.recipe)} v${o.recipe_version}</p></div>
    <div class="actions">${state(o)}${disposition(o)}</div></div>
    <div class="detail-body"><div class="inline-stats">
      <div>Buenas<strong>${fmt(o.good)}</strong></div><div>Rechazos<strong>${fmt(o.scrap)}</strong></div><div>Objetivo<strong>${fmt(o.target)}</strong></div>
    </div>${progress(o.good+o.scrap,o.target)}${availableActions(o)}
    <div class="actions subtle">${button('nav:quality','Ver controles','quiet')}${button('trace:'+o.batch_id,'Ver genealogía','quiet')}</div>
    ${isOpen&&has('consume')?form('consume','Registrar insumo',`<label>Lote de insumo<select name="lot" required>${data.lots.filter(l=>l.kind==='input'&&l.amount>0)
      .map(l=>option(l.id,`${l.id} · ${l.material} (${fmt(l.amount)} ${l.uom} disponibles)`)).join('')}</select></label>
      <label>Cantidad<input name="quantity" type="number" min=".001" step="any" required></label>`):''}
    ${o.batch_state==='running'&&has('count')?form('count','Registrar conteo manual',
      '<label>Buenas<input name="good" type="number" min="0" value="0" required></label><label>Rechazos<input name="scrap" type="number" min="0" value="0" required></label><label>Motivo<input name="note" maxlength="160" required></label>'):''}
    ${rows.length?'<h3 class="inner-title">Paradas registradas</h3>'+table(['Inicio','Tiempo','Motivo'],rows.map(s=>[
      tm(s.start_ms),mins((s.end_ms??data.now)-s.start_ms),esc(s.reason)
    ])):''}
    ${rows.length&&has('reason')?form('reason','Clasificar parada',`<label>Parada<select name="stop">${rows.map(s=>option(s.id,tm(s.start_ms)+' · '+s.reason)).join('')}</select></label>
      <label>Motivo<input name="note" maxlength="160" required></label>`):''}</div></section>`;
}

function form(name,label,fields) {
  return `<form class="inline-form" data-form="${name}">${fields}<button class="btn secondary">${label}</button></form>`;
}

function orders() {
  const list = data.orders.filter(o=> filter==='all'||o.status===filter);
  return `<section class="panel"><div class="section-head"><div><h2>Órdenes de la línea</h2><p>${list.length} órdenes visibles</p></div>
    <label class="filter">Estado<select id="order-filter">
      ${['all','draft','released','executing','executed','closed'].map(x=>
        `<option value="${x}" ${x===filter?'selected':''}>${labels[x]??'Todos'}</option>`).join('')}
    </select></label></div>
    ${has('create')?form('create','Crear orden',`<label>Receta<select name="recipe">${data.recipes.map(r=>option(r.code,r.code+' · '+r.name)).join('')}</select></label>
      <label>Cantidad objetivo<input name="target" type="number" min="1" max="1000000" value="120" required></label>`):''}
    ${list.length?table(['Orden','Producto','Unidad','Unidades','Estado'],list.map(o=>[
      button('order:'+o.id,o.id,'link'),esc(o.snapshot.name),code(o.unit),fmt(o.good+o.scrap)+' / '+fmt(o.target),state(o),
    ])):empty('No hay órdenes en este estado.')}</section>
    ${selected()?detail(selected()):''}`;
}

function assetCards(entries) {
  return `<div class="assets-grid">${entries.map(x=>{
    const unit=data.plant.find(p=>p.id===x.unit);
    return `<article class="asset"><div class="asset-top">${code(x.unit)} ${badge(x.stale?'stale':x.status)}</div>
      <h3>${esc(unit?.name??x.unit)}</h3>
      <p>${x.stale?'Última señal '+tm(x.last_ms):`Temp. ${fmt(x.temperature)} °C · pH ${fmt(x.ph)}`}</p>
      ${x.alarm?'<small class="alarm">'+esc(x.alarm)+'</small>':''}</article>`;
  }).join('')}</div>`;
}

function assets() {
  const groups=data.plant.filter(x=>x.kind==='center');
  return `<div class="plant-path">Lácteos Pomar <span>›</span> Cajicá <span>›</span> Área 200 · Yogures</div>
    ${groups.map(group=>`<section class="panel spaced"><div class="section-head"><div><p class="eyebrow">Centro ${esc(group.id)}</p>
     <h2>${esc(group.name)}</h2></div></div>${assetCards(data.assets.filter(a=>data.plant.some(p=>p.id===a.unit&&p.parent===group.id)))}</section>`).join('')}`;
}

function quality() {
  const choices = data.orders.filter(o=>['executing','executed','closed'].includes(o.status));
  const o = choices.find(x=>x.id===orderId) ?? choices[0];
  if (!o) return empty('Aún no hay lotes para inspeccionar.');
  const checks = o.snapshot.checks;
  const history = data.inspections.filter(x=>x.order_id===o.id);
  const final = ['released','rejected'].includes(o.disposition) || o.status==='closed';
  const series = checks.map(point=>{
    const readings = history.filter(x=>x.point===point.id);
    return { point,readings,values:readings.map(x=>x.value) };
  }).filter(x=>x.readings.length);
  return `<section class="panel"><div class="section-head"><div><h2>Verificación del lote</h2><p>${esc(o.snapshot.name)} · control v${o.recipe_version}</p></div>
    <label class="filter">Lote<select id="quality-order">${choices.map(x=>`<option value="${x.id}" ${x.id===o.id?'selected':''}>${esc(x.batch_id)}</option>`).join('')}</select></label></div>
    <div class="detail-body">${disposition(o)}</div>
    ${table(['Punto de control','Límite','Última lectura','Resultado'],checks.map(p=>{
      const reading = history.find(r=>r.point===p.id);
      return [esc(p.label),fmt(p.min)+' a '+fmt(p.max)+' '+esc(p.uom),reading?fmt(reading.value):'—',
        reading?badge(reading.passed?'available':'down',reading.passed?'Conforme':'No conforme'):badge('pending','Por medir')];
    }))}
    ${!final&&has('inspect')?form('inspect:'+o.id,'Guardar lectura',`<label>Punto<select name="point">${checks.map(p=>option(p.id,p.label)).join('')}</select></label>
      <label>Valor<input name="value" type="number" step="any" required></label><label>Observación<input name="note" maxlength="250"></label>`):''}
    ${!final&&o.status==='executed'&&has('disposition')?form('disposition:'+o.id,'Registrar disposición',
      '<label>Decisión<select name="value"><option value="released">Liberar lote</option><option value="quarantine">Retener en cuarentena</option><option value="rejected">Rechazar lote</option></select></label><label>Motivo<input name="note" maxlength="250" required></label>'):''}
    </section>${series.length?'<section class="panel spaced"><div class="section-head"><div><h2>Variación del proceso</h2><p>Resumen de las lecturas del lote</p></div></div>'+
      table(['Control','Muestras','Mínimo','Promedio','Máximo','Fuera de límite'],series.map(({point,readings,values})=>[
        esc(point.label),fmt(values.length),fmt(values.reduce((a,b)=>Math.min(a,b))),fmt(values.reduce((a,b)=>a+b,0)/values.length),
        fmt(values.reduce((a,b)=>Math.max(a,b))),fmt(readings.filter(x=>!x.passed).length),
      ]))+'</section>':''}
    <section class="panel spaced"><div class="section-head"><h2>Lecturas registradas</h2></div>
    ${history.length?table(['Hora','Control','Valor','Usuario','Observación'],history.map(r=>[
      tm(r.created_ms),esc(checks.find(x=>x.id===r.point)?.label),fmt(r.value),esc(r.actor),esc(r.note)||'—',
    ])):empty('Todavía no hay lecturas.')}</section>`;
}

function trace() {
  const term = query.trim().toUpperCase();
  const input = data.lots.find(l=>l.kind==='input'&&l.id.toUpperCase()===term);
  const list = data.orders.filter(o=> input?data.consumptions.some(c=>c.lot_id===input.id&&c.order_id===o.id):
    !term||[o.id,o.batch_id,o.recipe].some(x=>x.includes(term)));
  return `<section class="panel"><div class="section-head"><div><h2>Buscar genealogía</h2><p>Consulta por lote de insumo, lote producido u orden.</p></div></div>
    ${form('trace','Buscar','<label>Código<input name="query" placeholder="Ej. MP-LECHE-021" value="'+esc(query)+'"></label>')}
    ${input?`<div class="detail-body">${code(input.id)} · ${esc(input.material)} · ${fmt(input.amount)} ${esc(input.uom)} disponibles</div>`:''}
    </section>${list.length?list.map(o=>{
      const usage=data.consumptions.filter(c=>c.order_id===o.id);
      const output=data.lots.find(x=>x.order_id===o.id);
      const events=data.lotEvents.filter(x=>x.entity===o.id).slice(0,8);
      return `<section class="panel spaced"><div class="section-head"><div><h2>${esc(o.batch_id)}</h2>
      <p>${esc(o.id)} · ${esc(o.unit)} · receta ${esc(o.recipe)} v${o.recipe_version}</p></div>${disposition(o)}</div>
      <div class="detail-body"><strong>${output?'Producto terminado: '+fmt(output.amount)+' '+esc(output.uom):'Producción registrada: '+fmt(o.good)+' un'}</strong>
      <p class="hint">Inicio ${tm(o.started_ms)} · Fin ${tm(o.ended_ms)} · ${esc(o.snapshot.name)}</p>
      <p class="hint">Turno de despacho ${esc(date.format(Number(o.shift)))} · ${tm(Number(o.shift))}</p></div>
      ${usage.length?table(['Insumo','Material','Consumo'],usage.map(c=>{
        const lot=data.lots.find(x=>x.id===c.lot_id);
        return [button('trace:'+c.lot_id,c.lot_id,'link'),esc(lot?.material),fmt(c.quantity)+' '+esc(lot?.uom)];
      })):empty('Sin consumos registrados.')}
      ${events.length?'<div class="section-head"><h3>Eventos recientes del lote</h3></div>'+table(['Hora','Usuario','Evento'],events.map(x=>[
        tm(x.at_ms),esc(x.actor),code(x.action),
      ])):''}</section>`;
    }).join(''):empty('Sin resultados para la búsqueda.')}`;
}

function recipes() {
  return `<div class="recipe-grid">${data.recipes.map(r=>`<article class="panel recipe-card">
      <div class="section-head"><div><p class="eyebrow">${esc(r.code)} · Versión ${r.version}</p><h2>${esc(r.name)}</h2></div>${code(r.unit)}</div>
      <div class="detail-body"><p class="phase-list">${r.parameters.procedure.map(esc).join(' → ')}</p>
      <p class="hint">Ciclo ideal de simulación · ${fmt(r.cycle_ms/1000)} s</p></div>
      ${table(['Parámetro','Consigna'],r.parameters.values.map(p=>[esc(p.label),fmt(p.value)+' '+esc(p.uom)]))}
    </article>`).join('')}</div>`;
}

function audit() {
  return `<section class="panel"><div class="section-head"><h2>Registro de operaciones</h2></div>
    ${data.audit.length?table(['Hora (Bogotá)','Usuario','Acción','Entidad','Huella'],data.audit.map(a=>[
      tm(a.at_ms),esc(a.actor),code(a.action),code(a.entity),code(a.hash.slice(0,12)),
    ])):empty('No hay operaciones registradas.')}</section>`;
}

function openView(next) {
  view = next;
  render();
  window.scrollTo(0,0);
}
async function change(action,input = {}) {
  const o = selected();
  if (!o) return;
  const result = await api('/orders/'+o.id+'/'+action,input);
  alert(result.pending?'Solicitud enviada al simulador.':'Cambio registrado.');
  await refresh(true);
}

root.addEventListener('click',async event=>{
  const target = event.target.closest('button[data-action],button[data-view]');
  if (!target) return;
  const [action,arg] = (target.dataset.action ?? '').split(':');
  try {
    if (target.dataset.view || action==='nav') return openView(target.dataset.view ?? arg);
    if (action==='logout') { await api('/logout',{}); return login(); }
    if (action==='demo') return await begin(await api('/login',{username:arg,password:'kuajo-demo'}));
    if (action==='order') { orderId=arg; return openView('orders'); }
    if (action==='trace') { query=arg; return openView('trace'); }
    if (action==='change') {
      if (['hold','abort'].includes(arg)) {
        const note = window.prompt(arg==='hold'?'Motivo de la pausa':'Motivo del aborto del lote')?.trim();
        if (!note) return;
        return await change(arg,{note});
      }
      target.disabled = true;
      await change(arg);
    }
  } catch (error) {
    target.disabled = false;
    alert(error.message,true);
  }
});

root.addEventListener('change',event=>{
  if (event.target.id==='order-filter') { filter=event.target.value; render(); }
  if (event.target.id==='quality-order') { orderId=event.target.value; render(); }
});

root.addEventListener('submit',async event=>{
  const current = event.target;
  if (!current.dataset.form) return;
  event.preventDefault();
  const input = Object.fromEntries(new FormData(current));
  const [action,id] = current.dataset.form.split(':');
  const submit = current.querySelector('button:not([type])');
  if (submit) submit.disabled = true;
  try {
    if (action==='login') return await begin(await api('/login',input));
    if (action==='trace') { query=input.query; return render(); }
    if (action==='create') {
      const created = await api('/orders',{...input,target:Number(input.target)});
      orderId=created.id;
      filter='all';
      alert('Orden creada.');
      return await refresh(true);
    }
    if (id) orderId=id;
    for (const field of ['quantity','good','scrap',...(action==='inspect'?['value']:[])]) {
      if (Object.hasOwn(input,field)) input[field]=Number(input[field]);
    }
    await change(action,input);
  } catch (error) {
    alert(error.message,true);
  } finally {
    if (submit) submit.disabled=false;
  }
});

try {
  ({mode}=await api('/health'));
  try { await begin(await api('/session')); }
  catch (error) { if (error.status!==401) alert(error.message,true); login(); }
} catch (error) {
  root.innerHTML=empty('No se pudo conectar con Kuajo MES.');
  alert(error.message,true);
}
