const root=document.querySelector('#root');
const toast=document.querySelector('#toast');
let user,data,mode='demo',view='home',selected,filter='',plan,horizon,notice,poll;
const retries=new WeakMap();
const nav={
  home:['Resumen','kpi'],master:['Datos maestros','erp'],inventory:['Inventario','trace'],
  purchases:['Compras','erp'],sales:['Ventas','erp'],engineering:['Ingeniería','mes'],
  production:['Planeación y planta','mes'],costs:['Costeo','kpi'],finance:['Finanzas','kpi'],audit:['Auditoría','trace'],
};
const profiles={administrador:'Administrador',planeador:'Planeador',compras:'Compras',almacen:'Almacén',ventas:'Ventas',finanzas:'Finanzas'};
const states={draft:'Borrador',quoted:'Cotizada',confirmed:'Confirmada',approved:'Aprobada',
  partial:'Parcial',released:'Liberada',running:'En curso',closed:'Cerrada'};
const kinds={quote:'Cotización de venta',sale:'Pedido de venta',request:'Requisición',
  supplier_quote:'Oferta de proveedor',purchase:'Orden de compra',production:'Orden de producción'};
const rolesFor={
  master:['administrador','planeador','compras','ventas'],inventory:['administrador','planeador','almacen','compras','ventas','finanzas'],
  purchases:['administrador','compras','almacen','finanzas'],sales:['administrador','ventas','almacen','finanzas'],
  engineering:['administrador','planeador'],production:['administrador','planeador'],costs:['administrador','planeador','finanzas'],
  finance:['administrador','finanzas'],audit:['administrador'],
};
const actionsAllowed=name=>user.permissions.includes(name);
const esc=raw=>String(raw??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const qty=value=>new Intl.NumberFormat('es-CO').format(value??0);
const cop=value=>value==null?'—':new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP'}).format(value/100);
const code=value=>'<code>'+esc(value)+'</code>';
const state=value=>`<span class="badge ${value==='closed'?'complete':value==='partial'?'held':value==='running'?'running':''}"><i></i>${states[value]??value}</span>`;
const button=(action,label,appearance='secondary')=>`<button type="button" class="btn ${appearance}" data-action="${esc(action)}">${esc(label)}</button>`;
const option=(value,name)=>`<option value="${esc(value)}">${esc(name)}</option>`;
const input=(label,name,type='text',value='',extra='')=>`<label>${label}<input required name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const num=(label,name,value,min=1)=>input(label,name,'number',value,`min="${min}" step="1"`);
const dropdown=(label,name,options)=>`<label>${label}<select required name="${name}">${options}</select></label>`;
const hidden=(name,value)=>`<input type="hidden" name="${name}" value="${esc(value)}">`;
const skus=predicate=>data.items.filter(predicate??(()=>true)).map(x=>option(x.sku,x.sku+' · '+x.name)).join('');
const parties=kind=>data.partners.filter(x=>x.kind===kind).map(x=>option(x.id,x.name)).join('');
const form=(action,label,fields)=>`<form class="inline-form" data-form="${action}">${fields}<button class="btn primary">${label}</button></form>`;
const expandable=(action,label,fields)=>actionsAllowed(action)?`<details><summary>${label}</summary>${form(action,label,fields)}</details>`:'';
const empty=message=>'<p class="empty">'+esc(message)+'</p>';
const logo=()=>'<div class="brand"><img src="/brand/mark.svg" alt=""><span>Kuajo<span class="brand-product">ERP</span></span></div>';
const table=(columns,rows)=>rows.length?`<div class="table-wrap"><table><thead><tr>${columns.map(c=>'<th scope="col">'+esc(c)+'</th>').join('')}</tr></thead>
  <tbody>${rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:empty('Sin registros para esta vista.');
const panel=(title,content,summary='')=>`<section class="panel spaced"><div class="section-head"><div><h2>${title}</h2>${summary?'<p>'+summary+'</p>':''}</div></div>${content}</section>`;
const stat=(label,value,caption)=>`<article class="panel stat"><span>${label}</span><strong>${value}</strong><small>${caption}</small></article>`;
const corporateFields=()=>dropdown('Artículo','sku',skus())+num('Cantidad','qty',10)+input('Fecha requerida','due','date',data.horizon);
const commercialFields=(kind,priced)=>dropdown(kind==='customer'?'Cliente':'Proveedor','partner',parties(kind))+corporateFields()+
  (priced?num('Precio unitario en centavos','price',0,0):'')+num('Impuesto en puntos básicos','tax',0,0);
function show(message,error=false) {
  clearTimeout(notice);
  toast.className=error?'shown error':'shown';
  toast.textContent=message;
  notice=setTimeout(()=>toast.className='',4500);
}
async function api(path,body,requestId) {
  const headers={'Content-Type':'application/json'};
  if(requestId) headers['Idempotency-Key']=requestId;
  const response=await fetch('/api/v1'+path,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
  const value=await response.json();
  if(!response.ok) throw Object.assign(new Error(value.error??'La operación no se pudo completar.'),{status:response.status});
  return value;
}
function loginPage() {
  window.clearInterval(poll);
  root.innerHTML=`<main class="login"><section class="login-intro">${logo()}<div><p class="eyebrow">Gestión empresarial</p>
    <h1>Conectamos cada lote con cada decisión.</h1><p>Compras, inventario, producción y finanzas.</p></div></section>
    <section class="login-panel"><form class="login-form" data-form="login"><p class="eyebrow">Kuajo ERP</p><h2>Ingresa al ERP</h2>
      ${input('Usuario','username','text','','autocomplete="username"')}
      ${input('Contraseña','password','password','','autocomplete="current-password"')}
      <button class="btn primary">Iniciar sesión</button>
      ${mode==='demo'?'<p class="hint">Accesos de demostración</p><div class="demo-roles">'+Object.entries(profiles)
        .map(([name,label])=>button('demo:'+name,label)).join('')+'</div>':''}
    </form></section></main>`;
}
async function refresh() { data=await api('/snapshot'); render(); }
function switchView(next) {view=next;selected=undefined;filter='';render();window.scrollTo(0,0);}
function render() {
  const allowed=Object.entries(nav).filter(([key])=>key==='home'||rolesFor[key]?.includes(user.role));
  if(!allowed.some(([key])=>key===view)) view='home';
  const current=nav[view][0];
  const pages={home,master,inventory,purchases,sales,engineering,production,costs,finance,audit};
  root.innerHTML=`<div class="shell erp"><aside class="sidebar">${logo()}
    <div class="side-scope"><span>KUAJO AUTOMATION</span><strong>Planta Cajicá</strong></div>
    <nav aria-label="Módulos">${allowed.map(([key,[label,icon]])=>`<button data-view="${key}" ${key===view?'aria-current="page"':''}>
      <img class="icon" src="/brand/${icon}.svg" alt="">${label}</button>`).join('')}</nav>
    <div class="side-foot"><span class="s-dot"></span>${mode==='demo'?'Datos de demostración':'Integración habilitada'}</div></aside>
    <div class="workspace"><header class="top"><div class="top-context">Gestión empresarial <span>/</span> ${current}</div>
      <div class="user"><span class="avatar">${esc(user.name.slice(0,2).toUpperCase())}</span><span class="user-name">${esc(user.name)}</span>
      ${button('logout','Salir','quiet')}</div></header><main class="content"><div class="heading">
        <div><p class="eyebrow">Pomar · Línea 1</p><h1>${current}</h1></div>${mode==='demo'?'<span class="mode">Entorno de demostración</span>':''}
      </div>${pages[view]()}</main></div></div>`;
}

function home() {
  const pending=data.documents.filter(x=>x.type==='sale'&&x.state!=='closed'&&x.state!=='draft');
  const gaps=data.items.filter(x=>x.available<x.minimum);
  const open=data.production.filter(x=>x.state!=='closed');
  return `<div class="stats">
    ${stat('Pedidos activos',qty(pending.length),'Órdenes de venta confirmadas o parciales')}
    ${stat('Artículos bajo mínimo',qty(gaps.length),'Sobre disponibilidad después de reservas')}
    ${stat('Producción abierta',qty(open.length),'Órdenes maestras pendientes de cierre')}
    ${stat('Compras por aprobar',qty(data.documents.filter(x=>x.type==='purchase'&&x.state==='draft').length),'Órdenes listas para revisión')}
    </div><div class="summary">
    ${[['Compras','Recepción, validación de factura y pago.','purchases'],
      ['Planeación y planta','MRP, reserva de insumos e ingreso de producto terminado.','production'],
      ['Ventas','Pedido, despacho, factura y cobro.','sales']].filter(x=>rolesFor[x[2]].includes(user.role))
      .map(([title,description,page])=>`<article class="panel flow-card"><h2>${title}</h2><p>${description}</p>${button('nav:'+page,'Abrir módulo','quiet')}</article>`).join('')}
    </div>${panel('Reposición prioritaria',table(['Artículo','Disponible','Mínimo'],gaps.map(x=>[code(x.sku)+' '+esc(x.name),qty(x.available),qty(x.minimum)])))}
    ${panel('Pedidos por atender',documentTable(pending))}`;
}
function master() {
  return panel('Artículos y precios',`<div class="form-stack">${expandable('item','Crear artículo',
    input('SKU','sku')+input('Nombre','name')+dropdown('Tipo','kind',['raw','assembly','finished'].map((x,i)=>option(x,['Materia prima','Subensamble','Producto terminado'][i])).join(''))+
    dropdown('Unidad','uom',data.units.map(x=>option(x.code,x.name)).join(''))+
    num('Costo estándar en centavos','standard',0,0)+num('Precio de venta en centavos','price',0,0)+num('Stock mínimo','minimum',0,0)+
    dropdown('Valoración','method',option('average','Promedio ponderado')+option('fifo','PEPS'))+
    '<label>Receta MES<input name="recipe" placeholder="Opcional · Y1"></label>')}</div>`+
    table(['SKU','Artículo','Unidad','Mínimo','Valoración'],data.items.map(x=>[code(x.sku),esc(x.name),esc(x.uom),qty(x.minimum),x.method==='average'?'Promedio':'PEPS'])))+
    panel('Terceros',`<div class="form-stack">${expandable('partner','Crear tercero',
      dropdown('Tipo','kind',(user.role==='compras'?['supplier']:user.role==='ventas'?['customer']:['customer','supplier'])
        .map(x=>option(x,x==='customer'?'Cliente':'Proveedor')).join(''))+input('Nombre','name')+num('Crédito en días','creditDays',30,0))}</div>`+
      table(['Código','Nombre','Tipo','Crédito'],data.partners.map(x=>[code(x.id),esc(x.name),x.kind==='supplier'?'Proveedor':'Cliente',qty(x.credit_days)+' días'])))+
    panel('Gobernanza',table(['Catálogo','Registros'],[
      ['Monedas',data.currencies.map(x=>code(x.code)).join(' · ')],
      ['Unidades',data.units.map(x=>code(x.code)).join(' · ')],
      ['Centros de costo',data.centers.map(x=>code(x.code)+' '+esc(x.name)).join(' · ')],
      ['Roles',Object.values(profiles).join(' · ')],
    ]));
}
function inventory() {
  const term=filter.toUpperCase();
  const lots=data.inventory.filter(x=>[x.code,x.sku,x.warehouse].some(field=>field.includes(term)));
  const adjust=dropdown('Lote','id',lots.map(x=>option(x.id,x.code+' · '+x.warehouse+' · '+x.qty)).join(''))+
    num('Conteo físico','count',0,0)+input('Motivo','reason');
  return panel('Existencias por lote y ubicación',form('filter','Filtrar','<label>Lote, SKU o almacén<input name="term" value="'+esc(filter)+'"></label>')+
    table(['Lote','SKU','Ubicación','Físico','Reservado','Libre'],lots.map(x=>[
      code(x.code),code(x.sku),esc(data.warehouses.find(w=>w.code===x.warehouse)?.location)+' · '+code(x.warehouse),
      qty(x.qty),qty(x.reserved),qty(x.qty-x.reserved),
    ]))+`<div class="form-stack">${lots.length?expandable('adjust','Registrar ajuste de conteo',adjust):''}</div>`)+
    panel('Kardex reciente',table(['Fecha','Lote','Movimiento','Cantidad','Valor'],
      data.moves.filter(m=>[m.code,m.sku].some(x=>x.includes(term))).map(m=>[esc(m.at.slice(0,10)),code(m.code),esc(m.kind),qty(m.qty),cop(m.amount)])));
}
function documentTable(documents) {
  const term=filter.toUpperCase();
  return table(['Documento','Tipo','Artículo','Cantidad','Fecha requerida','Estado'],documents.filter(
    d=>[d.id,d.sku,d.partner_name??''].some(value=>value.toUpperCase().includes(term))).map(row=>[
    button('doc:'+row.id,row.id,'link'),esc(kinds[row.type]),code(row.sku),qty(row.qty),esc(row.due),state(row.state),
  ]));
}
const docsOf=(...types)=>data.documents.filter(x=>types.includes(x.type));
const queryForm=()=>form('filter','Filtrar','<label>Documento, SKU o tercero<input name="term" value="'+esc(filter)+'"></label>');
function sales() {
  return panel('Cotizaciones y pedidos',queryForm()+`<div class="form-stack">
    ${expandable('quote','Crear cotización',commercialFields('customer',false))}
    ${expandable('sale','Crear pedido directo',commercialFields('customer',false))}</div>`+
    documentTable(docsOf('quote','sale')))+(selected?docDetail(): '');
}
function purchases() {
  return panel('Abastecimiento',queryForm()+`<div class="form-stack">
    ${expandable('request','Crear requisición',corporateFields())}
    ${expandable('purchase','Crear orden de compra directa',commercialFields('supplier',true))}</div>`+
    documentTable(docsOf('request','supplier_quote','purchase')))+(selected?docDetail(): '');
}
function docDetail() {
  const row=data.documents.find(x=>x.id===selected);
  if(!row) return '';
  const key=hidden('id',row.id);
  let controls='';
  if(row.type==='quote'&&row.state==='quoted') controls+=expandable('sale','Convertir en pedido',key);
  if(row.type==='sale'&&row.state==='draft') controls+=expandable('confirm','Confirmar y reservar',key);
  if(row.type==='sale'&&['confirmed','partial'].includes(row.state)) {
    controls+=expandable('ship','Despachar y facturar',key+num('Cantidad a despachar','qty',row.qty-row.executed));
  }
  if(row.type==='request'&&['draft','quoted'].includes(row.state)) {
    controls+=expandable('supplierQuote','Registrar oferta',key+dropdown('Proveedor','partner',parties('supplier'))+
      num('Precio unitario en centavos','price',0,0)+num('Impuesto en puntos básicos','tax',0,0));
  }
  if(row.type==='supplier_quote'&&row.state==='quoted') controls+=expandable('purchase','Seleccionar oferta y crear compra',key);
  if(row.type==='purchase') {
    if(row.state==='draft') controls+=expandable('approve','Aprobar compra',key);
    if(['approved','partial'].includes(row.state)) controls+=expandable('receive','Recibir material',key+
      num('Cantidad recibida','qty',row.qty-row.executed)+input('Código de lote','lot'));
    if(row.executed>0) controls+=expandable('vendorBill','Cotejar factura del proveedor',key+input('Número de factura','number')+
      num('Cantidad facturada','qty',row.executed)+num('Precio unitario en centavos','price',row.price,0)+
      num('Impuesto en puntos básicos','tax',row.tax_bp,0));
  }
  if(row.type==='production'&&row.state==='draft') controls+=expandable('release','Liberar orden y reservar insumos',key);
  // En integración el MES real ejecuta las órdenes con receta; los subensambles sin receta MES se completan aquí.
  const noRecipe=!data.items.find(x=>x.sku===row.sku)?.recipe;
  if(row.type==='production'&&row.state==='released'&&(mode==='demo'||noRecipe))
    controls+=expandable('simulate',mode==='demo'?'Simular ejecución y cierre MES':'Completar subensamble (sin receta MES)',key);
  if(row.type==='production'&&['released','running'].includes(row.state)&&mode!=='demo'&&!noRecipe)
    controls+='<p class="hint">Orden en el MES. Consumos, avance y cierre llegan por la integración.</p>';
  const free=data.items.find(x=>x.sku===row.sku)?.available??0;
  const remaining=Math.max(0,row.qty-row.executed);
  const readiness=row.type==='sale'&&remaining>0?
    (row.reserved+(row.state==='draft'?free:0)>=remaining?
      (row.due>=data.today?'Fecha cubierta con existencias':'Fecha vencida · existencias disponibles'):
      'Fecha solicitada pendiente de cobertura'):'';
  return panel(esc(row.id)+' · '+esc(kinds[row.type]),`<div class="detail-body"><dl>
    <dt>Estado</dt><dd>${state(row.state)}</dd><dt>Artículo</dt><dd>${code(row.sku)}</dd>
    <dt>Plan / ejecutado</dt><dd>${qty(row.qty)} / ${qty(row.executed)}</dd>
    <dt>Reserva actual</dt><dd>${qty(row.reserved)}</dd><dt>Fecha requerida</dt><dd>${esc(row.due)}</dd>
    ${readiness?'<dt>Cobertura del pedido</dt><dd>'+readiness+'</dd>':''}
    ${row.type==='production'?'<dt>BOM y mermas</dt><dd>v'+row.bom_version+' · '+qty(row.scrap)+' unidades</dd>':''}
    </dl></div><div class="form-stack">${controls}</div>`);
}
function engineering() {
  return panel('Versiones de BOM y rutas',`<div class="form-stack">${expandable('bom','Publicar versión de BOM',
    dropdown('Producto','sku',skus(x=>x.kind!=='raw'))+input('Ruta de fabricación','routing')+num('Minutos estándar por unidad','minutes',1,0)+
    num('Tarifa por minuto en centavos','rate',0,0)+
    '<label class="wide">Componentes separados por coma<input name="components" placeholder="BASE:130, FRESA:20, VASO:1" required></label>')}</div>`+
    table(['SKU','Versión','Ruta','Componentes'],data.boms.map(x=>[
      code(x.sku),qty(x.version),esc(x.routing),x.lines.map(c=>code(c.component)+' × '+qty(c.qty)).join(' · '),
    ])));
}
function production() {
  const rows=plan??data.plan;
  return panel('Requerimientos de materiales',`<div class="form-stack">
    ${expandable('mrp','Ejecutar MRP y generar órdenes',input('Horizonte','due','date',horizon??data.horizon))}
    ${expandable('production','Crear orden maestra manual',
      dropdown('Producto','sku',skus(x=>x.kind!=='raw'))+num('Cantidad','qty',50)+input('Fecha requerida','due','date',data.horizon))}</div>`+
    table(['Artículo','Tipo','Disponible','Entradas previstas','Faltante','Acción'],rows.map(x=>[
      code(x.sku)+' '+esc(x.name),x.kind==='production'?'Fabricar':'Comprar',qty(x.onHand),qty(x.inbound),
      qty(x.quantity)+' '+esc(x.uom),x.kind==='purchase'&&actionsAllowed('request')?
        button('suggest:'+x.sku,'Generar requisición','quiet'):'—',
    ])),plan?'Resultado de la última corrida en esta sesión.':'Estimación para los próximos 14 días.')+
    panel('Órdenes maestras',documentTable(data.production))+(selected?docDetail():'')+
    panel('Intercambio con el MES',table(['Evento','Orden','Entrega'],data.outbox.map(x=>[
      code(x.id),code(x.doc),x.acknowledged?'Confirmada':'Pendiente',
    ])));
}
function costs() {
  return panel('Costo estándar frente al costo real',table(['Orden','SKU','Estándar','Real','Variación','Merma','Tiempo MES'],
    data.production.map(x=>[code(x.id),code(x.sku),cop(x.planned_cost),cop(x.actual_cost),
      x.actual_cost==null?'—':cop(x.actual_cost-x.planned_cost),qty(x.scrap),qty(x.minutes)+' min'])));
}
function finance() {
  const docs=data.vouchers??[], payments=data.payments??[], accounts=data.accounts??{};
  const outstanding=kind=>docs.filter(v=>v.kind===kind).reduce((sum,v)=>sum+v.net+v.tax-v.paid,0);
  const posting=(title,keys,sign=1)=>panel(title,table(['Cuenta','Saldo'],keys.map(k=>[esc(data.accountNames[k]),cop((accounts[k]??0)*sign)])));
  const income=-(accounts.sales??0)-(accounts.cogs??0)-(accounts.scrap??0)-(accounts.adjust??0)-(accounts.absorbed??0);
  const payForm=docs.some(x=>x.paid<x.net+x.tax)?expandable('pay','Registrar cobro o pago',
    dropdown('Documento','id',docs.filter(x=>x.paid<x.net+x.tax).map(x=>option(x.id,x.kind+' · '+x.number)).join(''))+
    num('Valor en centavos','amount',1)):'';
  const bankForm=payments.some(x=>!x.bank_ref)?expandable('bank','Conciliar con extracto',
    dropdown('Pago o cobro','id',payments.filter(x=>!x.bank_ref).map(x=>option(x.id,x.id+' · '+cop(x.amount))).join(''))+
    input('Referencia del extracto','reference')+num('Valor de extracto en centavos','amount',1)):'';
  return `<div class="stats">${stat('Bancos',cop(accounts.cash??0),'Saldo contable')}
    ${stat('Cuentas por cobrar',cop(outstanding('AR')),'Saldo abierto')}
    ${stat('Cuentas por pagar',cop(outstanding('AP')),'Saldo abierto')}
    ${stat('Resultado operativo',cop(income),'Acumulado en la demo')}</div>`+
    panel('Facturas y cartera',`<div class="form-stack">${payForm}</div>`+
      table(['Tipo','Factura','Origen','Vencimiento','Total','Saldo'],docs.map(v=>[
        v.kind==='AR'?'CxC':'CxP',code(v.number),code(v.doc),esc(v.due),cop(v.net+v.tax),cop(v.net+v.tax-v.paid),
      ])))+
    panel('Flujo de caja y conciliación',`<div class="form-stack">${bankForm}</div>`+
      table(['Fecha','Referencia','Entradas','Salidas','Extracto'],payments.map(p=>{
        const voucher=docs.find(v=>v.id===p.voucher);
        return [esc(p.at.slice(0,10)),code(p.id),cop(voucher?.kind==='AR'?p.amount:0),cop(voucher?.kind==='AP'?p.amount:0),esc(p.bank_ref??'Pendiente')];
      })))+
    `<div class="finance-grid">${posting('Balance · Activos',['cash','ar','tax_in','rm','wip','fg','qa'])}
    ${posting('Balance · Pasivos y patrimonio',['ap','grni','tax_out','equity'],-1)}
    ${posting('Estado de resultados',['sales','cogs','scrap','adjust','absorbed'],-1)}
    ${posting('Impuestos operativos',['tax_in','tax_out'])}</div>`+
    panel('Libro mayor',table(['Asiento','Origen','Cuenta','Débito','Crédito'],data.journal.map(l=>[
      code(l.id),code(l.reference),esc(data.accountNames[l.account]),cop(Math.max(0,l.amount)),cop(Math.max(0,-l.amount)),
    ])));
}
function audit() {
  return panel('Auditoría operativa y contable',table(['Hora UTC','Actor','Acción','Entidad','Cambio'],data.audit.map(a=>[
    esc(a.at),esc(a.actor),code(a.action),code(a.entity),
    '<details><summary>'+code(a.hash.slice(0,12))+'</summary><div class="audit-cell"><strong>Antes</strong><p>'+
    esc(a.before_json)+'</p><strong>Después</strong><p>'+esc(a.after_json)+'</p></div></details>',
  ])));
}
async function enter(profile) {
  user=profile;view='home';selected=undefined;filter='';plan=undefined;
  await refresh();
  window.clearInterval(poll);
  poll=window.setInterval(async()=>{
    if(document.hidden||!['home','inventory'].includes(view)||document.activeElement?.matches('input,select,button')||
      document.querySelector('details[open]')) return;
    try {await refresh();} catch(error) {if(error.status===401) loginPage();}
  },4500);
}
root.addEventListener('click',async event=>{
  const target=event.target.closest('button[data-action],button[data-view]');
  if(!target) return;
  const [action,argument]=(target.dataset.action??'').split(':');
  try {
    if(target.dataset.view||action==='nav') return switchView(target.dataset.view??argument);
    if(action==='logout') {await api('/logout',{});return loginPage();}
    if(action==='demo') return await enter(await api('/login',{username:argument,password:'kuajo-erp-demo'}));
    if(action==='doc') {selected=argument;return render();}
    if(action==='suggest') {
      const r=(plan??data.plan).find(x=>x.sku===argument);
      target.disabled=true;
      await api('/actions/request',{sku:r.sku,qty:r.quantity,due:r.due});
      show('Requisición creada en Compras.');
      await refresh();
    }
  } catch(error) {target.disabled=false;show(error.message,true);}
});
root.addEventListener('submit',async event=>{
  const element=event.target, action=element.dataset.form;
  if(!action) return;
  event.preventDefault();
  const payload=Object.fromEntries(new FormData(element));
  const submit=element.querySelector('button:not([type])');
  if(submit) submit.disabled=true;
  try {
    if(action==='login') return await enter(await api('/login',payload));
    if(action==='filter') {filter=payload.term.trim();return render();}
    for(const key of ['qty','price','tax','standard','minimum','creditDays','count','minutes','rate','amount']) if(Object.hasOwn(payload,key)) {
      payload[key]=Number(payload[key]);
    }
    if(action==='item'&&!payload.recipe) delete payload.recipe;
    if(action==='bom') {
      payload.lines=payload.components.split(',').map(segment=>{
        const [component,qty]=segment.trim().split(':');
        return {component:component.trim(),qty:Number(qty)};
      });
      delete payload.components;
    }
    const serialized=JSON.stringify(payload);
    const prior=retries.get(element);
    const requestId=prior?.serialized===serialized?prior.id:crypto.randomUUID();
    retries.set(element,{serialized,id:requestId});
    const result=await api('/actions/'+action,payload,requestId);
    if(action==='mrp') {plan=result.plan;horizon=payload.due;show(result.orders.length+' órdenes creadas.');}
    else {
      if(action!=='vendorBill'&&['sales','production','purchases'].includes(view)) selected=result.id;
      show('Operación registrada.');
    }
    await refresh();
  } catch(error) {
    if(error.status===401) loginPage();
    show(error.message,true);
  } finally {if(submit) submit.disabled=false;}
});
try {
  ({mode}=await api('/health'));
  try {await enter(await api('/session'));}
  catch(error) {loginPage();if(error.status!==401) show(error.message,true);}
} catch(error) {root.innerHTML=empty('No se pudo conectar con Kuajo ERP.');}
