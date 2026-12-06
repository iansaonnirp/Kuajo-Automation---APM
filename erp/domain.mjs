import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const hash = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value);
const prefixes = { quote:'COT',sale:'PV',request:'REQ',supplier_quote:'CP',purchase:'OC',production:'OP' };
const id = prefix => prefix+'-'+randomUUID().slice(0,12).toUpperCase();
const dayMs = 86_400_000;
const today = () => new Date().toISOString().slice(0,10);
const later = n => new Date(Date.now()+n*dayMs).toISOString().slice(0,10);
const dueAfter = (date,n) => new Date(Date.parse(date)+n*dayMs).toISOString().slice(0,10);
const now = () => new Date().toISOString();

export class ErpError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
export function check(condition,message,status=409) {
  if (!condition) throw new ErpError(status,message);
}
export const permissions = {
  administrador:['item','partner','bom','quote','sale','confirm','ship','request','supplierQuote','purchase','approve','receive','vendorBill','pay','bank','adjust','production','release','simulate','mrp'],
  planeador:['bom','production','release','simulate','mrp','request'],
  compras:['partner','request','supplierQuote','purchase','approve'],
  almacen:['receive','ship','adjust'],
  ventas:['partner','quote','sale','confirm'],
  finanzas:['vendorBill','pay','bank'],
};
export const accountNames = {
  cash:'Bancos',ar:'Cuentas por cobrar',ap:'Cuentas por pagar',grni:'Recepciones por facturar',
  tax_in:'Impuestos descontables',tax_out:'Impuestos por pagar',rm:'Materias primas',
  wip:'Producción en proceso',fg:'Producto terminado',qa:'Producto retenido',sales:'Ventas',
  cogs:'Costo de ventas',scrap:'Pérdida de fabricación',adjust:'Ajustes de inventario',
  absorbed:'Contrapartida de costos de fabricación',equity:'Patrimonio de apertura',
};
const inventoryAccount = { MP:'rm', WIP:'wip', PT:'fg', QA:'qa' };
const issueWarehouse = item => item.kind==='raw'?'MP':item.kind==='assembly'?'WIP':'PT';

export function openErp(path=':memory:',{seed=true}={}) {
  if(path!==':memory:') mkdirSync(dirname(path),{recursive:true});
  const db=new DatabaseSync(path);
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const get=(sql,...params)=>db.prepare(sql).get(...params);
  const all=(sql,...params)=>db.prepare(sql).all(...params);
  const run=(sql,...params)=>db.prepare(sql).run(...params);
  function atomic(operation) {
    db.exec('BEGIN IMMEDIATE');
    try { const value=operation(); db.exec('COMMIT'); return value; }
    catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  function audit(actor,action,entity,before,after) {
    const previous=get('SELECT hash FROM audit ORDER BY seq DESC LIMIT 1')?.hash??'';
    const at=now(), old=json(before??null), next=json(after??null);
    const digest=hash(json([at,actor,action,entity,old,next,previous]));
    run('INSERT INTO audit(at,actor,action,entity,before_json,after_json,previous,hash) VALUES(?,?,?,?,?,?,?,?)',
      at,actor,action,entity,old,next,previous,digest);
  }
  function post(reference,actor,lines) {
    const entries=Object.entries(lines).filter(([,amount])=>amount!==0);
    if(!entries.length) return;
    check(entries.every(([account,amount])=>Object.hasOwn(accountNames,account)&&Number.isSafeInteger(amount))
      && entries.reduce((sum,[,amount])=>sum+amount,0)===0,'Asiento contable descuadrado o fuera de rango.');
    const key=id('J');
    run('INSERT INTO journal VALUES(?,?,?,?)',key,reference,now(),actor);
    for(const [account,amount] of entries) run('INSERT INTO journal_lines VALUES(?,?,?)',key,account,amount);
  }
  function item(sku) {
    const row=get('SELECT * FROM items WHERE sku=?',sku);
    check(row,'SKU inexistente.',404);
    return row;
  }
  function doc(key,type) {
    const row=get('SELECT * FROM docs WHERE id=?',key);
    check(row&&(!type||row.type===type),'Documento inexistente o incorrecto.',404);
    return row;
  }
  function amount(value) {
    check(Number.isSafeInteger(value)&&Math.abs(value)<=9_000_000_000_000_000,'Valor monetario fuera de rango.',422);
    return value;
  }
  const valuation=(sku,warehouse)=>get(`SELECT coalesce(sum(m.amount),0) value FROM moves m
    JOIN lots l ON l.id=m.lot WHERE l.sku=? AND l.warehouse=?`,sku,warehouse).value;
  const available=(sku,warehouse)=>get(`SELECT coalesce(sum(l.qty-coalesce((SELECT sum(r.qty) FROM reservations r WHERE r.lot=l.id),0)),0) qty
    FROM lots l WHERE sku=? AND warehouse=?`,sku,warehouse).qty;
  function totalStock(sku,warehouse) {
    return get('SELECT coalesce(sum(qty),0) qty FROM lots WHERE sku=? AND warehouse=?',sku,warehouse).qty;
  }
  function addLot(sku,warehouse,code,qty,total,kind,reference) {
    let lot=get('SELECT * FROM lots WHERE sku=? AND warehouse=? AND code=?',sku,warehouse,code);
    if(!lot) {
      const key=id('L');
      run('INSERT INTO lots VALUES(?,?,?,?,?,0)',key,sku,code,warehouse,now());
      lot=get('SELECT * FROM lots WHERE id=?',key);
    }
    run('UPDATE lots SET qty=qty+? WHERE id=?',qty,lot.id);
    run('INSERT INTO moves VALUES(?,?,?,?,?,?,?)',id('M'),lot.id,kind,qty,amount(total),reference??null,now());
    if(item(sku).method==='fifo') run('INSERT INTO fifo_layers(lot,qty,amount) VALUES(?,?,?)',lot.id,qty,total);
    return lot.id;
  }
  function takeLayers(lot,quantity) {
    let remaining=quantity,cost=0;
    for(const layer of all('SELECT * FROM fifo_layers WHERE lot=? AND qty>0 ORDER BY seq',lot)) {
      const issued=Math.min(remaining,layer.qty);
      const portion=issued===layer.qty?layer.amount:Math.round(layer.amount*(issued/layer.qty));
      run('UPDATE fifo_layers SET qty=qty-?,amount=amount-? WHERE seq=?',issued,portion,layer.seq);
      cost+=portion;
      remaining-=issued;
      if(!remaining) return cost;
    }
    throw new ErpError(409,'Las capas PEPS no coinciden con el saldo del lote.');
  }
  function take(lot,qty,kind,reference) {
    check(qty>0 && lot.qty>=qty,'Stock insuficiente para el movimiento.');
    const subject=item(lot.sku);
    const pool=subject.method==='average';
    const cost=pool?Math.round(valuation(lot.sku,lot.warehouse)*(qty/totalStock(lot.sku,lot.warehouse))):takeLayers(lot.id,qty);
    run('UPDATE lots SET qty=qty-? WHERE id=?',qty,lot.id);
    run('INSERT INTO moves VALUES(?,?,?,?,?,?,?)',id('M'),lot.id,kind,-qty,-cost,reference??null,now());
    return cost;
  }
  function reserve(reference,sku,warehouse,needed) {
    const candidates=all(`SELECT l.*,l.qty-coalesce((SELECT sum(r.qty) FROM reservations r WHERE r.lot=l.id),0) free
      FROM lots l WHERE l.sku=? AND l.warehouse=? AND l.qty>0 ORDER BY l.at,l.rowid`,sku,warehouse);
    let remaining=needed;
    for(const lot of candidates) {
      const qty=Math.min(remaining,lot.free);
      if(qty<=0) continue;
      run(`INSERT INTO reservations VALUES(?,?,?) ON CONFLICT(doc,lot) DO UPDATE SET qty=qty+excluded.qty`,reference,lot.id,qty);
      remaining-=qty;
      if(!remaining) break;
    }
    return needed-remaining;
  }
  function reserved(reference,sku) {
    return get(`SELECT coalesce(sum(r.qty),0) qty FROM reservations r JOIN lots l ON l.id=r.lot
      WHERE r.doc=? AND l.sku=?`,reference,sku).qty;
  }
  function allocateSales(sku) {
    for(const sale of all(`SELECT * FROM docs WHERE type='sale' AND sku=? AND state IN ('confirmed','partial')
      ORDER BY due,at,rowid`,sku)) {
      reserve(sale.id,sku,'PT',Math.max(0,sale.qty-sale.executed-reserved(sale.id,sku)));
    }
  }
  function issueReserved(reference,sku,quantity,kind) {
    check(reserved(reference,sku)>=quantity,'La cantidad supera los lotes reservados.');
    let remaining=quantity,cost=0;
    for(const lot of all(`SELECT l.*,r.qty allocated FROM reservations r JOIN lots l ON l.id=r.lot
      WHERE r.doc=? AND l.sku=? AND r.qty>0 ORDER BY l.at,l.rowid`,reference,sku)) {
      if(!remaining) break;
      const qty=Math.min(remaining,lot.allocated);
      cost+=take(lot,qty,kind,reference);
      run('UPDATE reservations SET qty=qty-? WHERE doc=? AND lot=?',qty,reference,lot.id);
      remaining-=qty;
    }
    return { cost,warehouse:issueWarehouse(item(sku)) };
  }
  function bom(sku) {
    const row=get('SELECT * FROM boms WHERE sku=? ORDER BY version DESC LIMIT 1',sku);
    return row&&{...row,lines:all('SELECT component,qty FROM bom_lines WHERE sku=? AND version=?',sku,row.version)};
  }
  function standard(sku,seen=new Set()) {
    check(!seen.has(sku),'La lista de materiales contiene un ciclo.');
    const entry=bom(sku);
    if(!entry) return item(sku).standard;
    const next=new Set(seen).add(sku);
    return amount(entry.lines.reduce((sum,l)=>sum+l.qty*standard(l.component,next),entry.minutes*entry.rate));
  }
  function createDoc(type,input,extra={}) {
    const key=id(prefixes[type]);
    const subject=item(input.sku);
    const party=input.partner?get('SELECT * FROM partners WHERE id=?',input.partner):null;
    if(['quote','sale'].includes(type)) check(party?.kind==='customer','Selecciona un cliente.');
    if(['supplier_quote','purchase'].includes(type)) check(party?.kind==='supplier','Selecciona un proveedor.');
    const entry=type==='production'?bom(subject.sku):null;
    if(type==='production') check(entry&&entry.lines.length,'El producto requiere una BOM.');
    const sell=type==='quote'||type==='sale';
    const price=input.price??(sell?get('SELECT cents FROM prices WHERE sku=?',subject.sku)?.cents??subject.standard:subject.standard);
    run(`INSERT INTO docs(id,type,state,partner,sku,qty,price,tax_bp,due,source,bom_version,planned_cost,rate,at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,key,type,extra.state??'draft',party?.id??null,subject.sku,input.qty,
      price,input.tax??0,input.due,extra.source??null,entry?.version??null,
      entry?amount(standard(subject.sku)*input.qty):null,entry?.rate??0,now());
    return key;
  }
  function voucher(kind,row,number,qty,actor) {
    const net=amount(qty*row.price);
    const tax=amount(Math.round(net*(row.tax_bp/10000)));
    const credit=get('SELECT credit_days FROM partners WHERE id=?',row.partner).credit_days;
    const key=id(kind);
    run('INSERT INTO vouchers VALUES(?,?,?,?,?,?,?,0,?,?)',key,kind,row.id,number,qty,net,tax,dueAfter(today(),credit),now());
    post(key,actor,kind==='AR'?{ar:net+tax,sales:-net,tax_out:-tax}:{grni:net,tax_in:tax,ap:-net-tax});
    return key;
  }
  function release(row) {
    check(row.state==='draft','La orden ya fue liberada.');
    const lines=all('SELECT * FROM bom_lines WHERE sku=? AND version=?',row.sku,row.bom_version);
    check(lines.length,'No se encontró la versión de BOM de esta orden.');
    for(const line of lines) {
      const quantity=amount(line.qty*row.qty);
      check(reserve(row.id,line.component,issueWarehouse(item(line.component)),quantity)===quantity,
        'Inventario insuficiente para liberar '+line.component+'.');
    }
    const eventId=id('EV');
    const message={ id:eventId,type:'production.order.released.v1',source:'kuajo-erp',at:now(),orderId:row.id,
      sku:row.sku,recipe:item(row.sku).recipe,quantity:row.qty,uom:item(row.sku).uom,requiredDate:row.due,
      bomVersion:row.bom_version,reservations:all(`SELECT l.code lotId,l.sku,i.uom,r.qty quantity FROM reservations r
        JOIN lots l ON l.id=r.lot JOIN items i ON i.sku=l.sku WHERE r.doc=? ORDER BY l.at,l.rowid`,row.id) };
    run("UPDATE docs SET state='released' WHERE id=?",row.id);
    run('INSERT INTO outbox VALUES(?,?,?,?,NULL)',eventId,row.id,json(message),now());
  }

  function mrpPlan(horizon) {
    const articles=all('SELECT * FROM items');
    const demand=new Map(), depth=new Map(), tree=new Map();
    for(const a of articles) { tree.set(a.sku,bom(a.sku)); demand.set(a.sku,0); }
    for(const sale of all("SELECT * FROM docs WHERE type='sale' AND state IN ('confirmed','partial') AND due<=?",horizon)) {
      demand.set(sale.sku,demand.get(sale.sku)+Math.max(0,sale.qty-sale.executed-reserved(sale.id,sale.sku)));
    }
    function level(sku,ancestors=new Set()) {
      check(!ancestors.has(sku),'La lista de materiales contiene un ciclo.');
      if(depth.has(sku)) return depth.get(sku);
      const next=new Set(ancestors).add(sku);
      const value=1+Math.max(-1,...(tree.get(sku)?.lines??[]).map(l=>level(l.component,next)));
      depth.set(sku,value);
      return value;
    }
    for(const a of articles) level(a.sku);
    for(const order of all("SELECT * FROM docs WHERE type='production' AND state='draft' AND due<=?",horizon)) {
      for(const line of all('SELECT * FROM bom_lines WHERE sku=? AND version=?',order.sku,order.bom_version)) {
        demand.set(line.component,demand.get(line.component)+line.qty*order.qty);
      }
    }
    return articles.sort((a,b)=>depth.get(b.sku)-depth.get(a.sku)).flatMap(a=>{
      const onHand=available(a.sku,issueWarehouse(a));
      const inbound=get(`SELECT coalesce(sum(qty-executed),0) qty FROM docs WHERE sku=? AND due<=? AND
        ((type='purchase' AND state IN ('approved','partial')) OR (type='production' AND state IN ('draft','released','running')))`,a.sku,horizon).qty;
      const required=demand.get(a.sku)+a.minimum;
      const quantity=Math.max(0,required-onHand-inbound);
      if(!quantity) return [];
      const entry=tree.get(a.sku);
      for(const line of entry?.lines??[]) demand.set(line.component,demand.get(line.component)+line.qty*quantity);
      return [{sku:a.sku,name:a.name,uom:a.uom,kind:entry?'production':'purchase',required,onHand,inbound,quantity,due:horizon}];
    });
  }

  function eventUpdate(event,actor) {
    const {id:key,orderId,type}=event;
    const source='mes:'+(event.source??'kuajo-mes');
    const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
      ?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
    const fingerprint=hash(json(canonical(event)));
    const prior=get('SELECT * FROM inbox WHERE source=? AND id=?',source,key);
    if(prior) {
      check(prior.content_hash===fingerprint,'El identificador ya existe con otro contenido.');
      return {...JSON.parse(prior.result),duplicate:true};
    }
    const row=doc(orderId,'production');
    check(['released','running'].includes(row.state),'La orden no está habilitada para resultados.');
    if(type!=='production.material.consumed.v1') check(event.good+event.scrap<=row.qty,
      'La producción informada supera la cantidad autorizada.');
    if(type==='production.progress.v1') {
      check(event.good>=row.executed&&event.scrap>=row.scrap&&event.minutes>=row.minutes,'El avance acumulado retrocedió.');
      run("UPDATE docs SET state='running',executed=?,scrap=?,minutes=? WHERE id=?",event.good,event.scrap,event.minutes,row.id);
    } else if(type==='production.material.consumed.v1') {
      const lot=get(`SELECT l.*,r.qty allocated FROM reservations r JOIN lots l ON l.id=r.lot
        WHERE r.doc=? AND l.sku=? AND l.code=?`,row.id,event.sku,event.lotId);
      check(lot&&lot.allocated>=event.quantity&&item(event.sku).uom===event.uom,'El consumo no coincide con la reserva.');
      const cost=take(lot,event.quantity,'material-consumption',row.id);
      run('UPDATE reservations SET qty=qty-? WHERE doc=? AND lot=?',event.quantity,row.id,lot.id);
      run("UPDATE docs SET state='running',wip_cost=wip_cost+? WHERE id=?",cost,row.id);
      if(inventoryAccount[lot.warehouse]!=='wip') post(row.id,actor,{wip:cost,[inventoryAccount[lot.warehouse]]:-cost});
    } else {
      check(type==='production.closed.v1','Tipo de evento no compatible.',422);
      check(event.good>=row.executed&&event.scrap>=row.scrap&&event.minutes>=row.minutes,'El cierre contradice el avance.');
      const declared=new Map((event.consumptions??[]).map(x=>[x.sku+'|'+x.lotId,x]));
      const actual=all(`SELECT l.sku,l.code lotId,-sum(m.qty) quantity FROM moves m JOIN lots l ON l.id=m.lot
        WHERE m.doc=? AND m.kind='material-consumption' GROUP BY l.sku,l.code`,row.id);
      check(declared.size===actual.length&&actual.every(x=>{
        const line=declared.get(x.sku+'|'+x.lotId);
        return line?.quantity===x.quantity&&line.uom===item(x.sku).uom;
      }),
        'El cierre no coincide con los consumos aplicados.');
      const warehouse=event.disposition==='released'?issueWarehouse(item(row.sku)):'QA';
      const labor=amount(event.minutes*row.rate), real=amount(row.wip_cost+labor);
      post(row.id,actor,{wip:labor,absorbed:-labor});
      if(event.good>0) {
        check(!get('SELECT 1 FROM lots WHERE sku=? AND code=?',row.sku,event.batchId),'El lote de producto terminado ya existe.');
        addLot(row.sku,warehouse,event.batchId,event.good,real,'production-receipt',row.id);
        if(warehouse==='PT') allocateSales(row.sku);
        if(inventoryAccount[warehouse]!=='wip') post(row.id,actor,{wip:-real,[inventoryAccount[warehouse]]:real});
      } else post(row.id,actor,{wip:-real,scrap:real});
      run('UPDATE reservations SET qty=0 WHERE doc=?',row.id);
      run(`UPDATE docs SET state='closed',executed=?,scrap=?,minutes=?,actual_cost=? WHERE id=?`,
        event.good,event.scrap,event.minutes,real,row.id);
    }
    const result={orderId:row.id,state:doc(row.id).state};
    run('INSERT INTO inbox VALUES(?,?,?,?,?)',source,key,fingerprint,json(result),now());
    audit(actor,type,row.id,row,doc(row.id));
    return result;
  }

  function perform(action,input,actor,retryKey) {
    check(permissions[actor.role]?.includes(action),'El rol no permite esta acción.',403);
    return atomic(()=>{
      const source='operator:'+actor.username, fingerprint=retryKey?hash(json([action,input])):null;
      const prior=retryKey&&get('SELECT * FROM inbox WHERE source=? AND id=?',source,retryKey);
      if(prior) {
        check(prior.content_hash===fingerprint,'La clave de operación ya se usó con otros datos.');
        return JSON.parse(prior.result);
      }
      const remember=result=>{
        if(retryKey) run('INSERT INTO inbox VALUES(?,?,?,?,?)',source,retryKey,fingerprint,json(result),now());
        return result;
      };
      let key=input.id, before=key?get('SELECT * FROM docs WHERE id=?',key):null, after;
      switch(action) {
        case 'item': {
          check(!get('SELECT 1 FROM items WHERE sku=?',input.sku),'El SKU ya existe.');
          check(get('SELECT 1 FROM units WHERE code=?',input.uom),'Unidad desconocida.');
          run('INSERT INTO items VALUES(?,?,?,?,?,?,?,?)',input.sku,input.name,input.kind,input.uom,
            input.standard,input.minimum,input.method,input.recipe??null);
          run('INSERT INTO prices VALUES(?,?)',input.sku,input.price);
          key=input.sku; after=item(key); break;
        }
        case 'partner':
          check(actor.role==='administrador'||(actor.role==='ventas'&&input.kind==='customer')||
            (actor.role==='compras'&&input.kind==='supplier'),'El rol no administra este tipo de tercero.',403);
          key=id('TER');
          run('INSERT INTO partners VALUES(?,?,?,?)',key,input.kind,input.name,input.creditDays);
          after=get('SELECT * FROM partners WHERE id=?',key); break;
        case 'bom': {
          const subject=item(input.sku);
          check(subject.kind!=='raw','La materia prima es un material comprado.');
          before=bom(input.sku);
          const version=(before?.version??0)+1;
          run('INSERT INTO boms VALUES(?,?,?,?,?)',input.sku,version,input.routing,input.minutes,input.rate);
          for(const line of input.lines) {
            item(line.component);
            run('INSERT INTO bom_lines VALUES(?,?,?,?)',input.sku,version,line.component,line.qty);
          }
          standard(input.sku);
          key=input.sku; after=bom(key); break;
        }
        case 'quote':
          key=createDoc('quote',input,{state:'quoted'}); break;
        case 'sale':
          if(input.id) {
            const quote=doc(input.id,'quote');
            check(quote.state==='quoted','La cotización ya fue convertida.');
            key=createDoc('sale',{...quote,tax:quote.tax_bp},{source:quote.id});
            run("UPDATE docs SET state='closed' WHERE id=?",quote.id);
          } else key=createDoc('sale',input);
          break;
        case 'confirm': {
          const row=doc(key,'sale');
          check(row.state==='draft','El pedido ya fue confirmado.');
          reserve(row.id,row.sku,'PT',row.qty);
          run("UPDATE docs SET state='confirmed' WHERE id=?",key);
          break;
        }
        case 'ship': {
          const row=doc(key,'sale');
          check(['confirmed','partial'].includes(row.state)&&input.qty<=row.qty-row.executed,'Despacho fuera del saldo del pedido.');
          reserve(row.id,row.sku,'PT',Math.max(0,input.qty-reserved(row.id,row.sku)));
          const {cost}=issueReserved(row.id,row.sku,input.qty,'shipment');
          post(key,actor.username,{fg:-cost,cogs:cost});
          voucher('AR',row,id('FV'),input.qty,actor.username);
          run('UPDATE docs SET executed=executed+?,state=? WHERE id=?',input.qty,
            row.executed+input.qty===row.qty?'closed':'partial',key);
          break;
        }
        case 'request': key=createDoc('request',input); break;
        case 'supplierQuote': {
          const request=doc(key,'request');
          check(['draft','quoted'].includes(request.state),'La requisición ya está cerrada.');
          key=createDoc('supplier_quote',{...request,partner:input.partner,price:input.price,tax:input.tax},{state:'quoted',source:request.id});
          run("UPDATE docs SET state='quoted' WHERE id=?",request.id);
          break;
        }
        case 'purchase':
          if(input.id) {
            const offer=doc(input.id,'supplier_quote');
            check(offer.state==='quoted'&&doc(offer.source,'request').state==='quoted','La requisición ya tiene compra.');
            key=createDoc('purchase',{...offer,tax:offer.tax_bp},{source:offer.id});
            run("UPDATE docs SET state='closed' WHERE id IN (?,?)",offer.id,offer.source);
          } else key=createDoc('purchase',input);
          break;
        case 'approve':
          check(doc(key,'purchase').state==='draft','La orden de compra ya fue aprobada.');
          run("UPDATE docs SET state='approved' WHERE id=?",key); break;
        case 'receive': {
          const row=doc(key,'purchase');
          check(['approved','partial'].includes(row.state)&&input.qty<=row.qty-row.executed,'Recepción fuera del saldo aprobado.');
          const subject=item(row.sku), warehouse=issueWarehouse(subject);
          const cost=amount(row.price*input.qty);
          addLot(row.sku,warehouse,input.lot,input.qty,cost,'purchase-receipt',key);
          if(warehouse==='PT') allocateSales(row.sku);
          post(key,actor.username,{[inventoryAccount[warehouse]]:cost,grni:-cost});
          run('UPDATE docs SET executed=executed+?,state=? WHERE id=?',input.qty,
            row.executed+input.qty===row.qty?'closed':'partial',key); break;
        }
        case 'vendorBill': {
          const row=doc(key,'purchase');
          const invoiced=get("SELECT coalesce(sum(qty),0) qty FROM vouchers WHERE doc=? AND kind='AP'",key).qty;
          check(input.qty<=row.executed-invoiced&&input.price===row.price&&input.tax===row.tax_bp,
            'La factura no coincide con la orden y las recepciones pendientes de facturar.');
          check(!get(`SELECT 1 FROM vouchers v JOIN docs d ON d.id=v.doc WHERE v.kind='AP' AND d.partner=? AND v.number=?`,
            row.partner,input.number),'La factura del proveedor ya está registrada.');
          key=voucher('AP',row,input.number,input.qty,actor.username);
          after=get('SELECT * FROM vouchers WHERE id=?',key); break;
        }
        case 'pay': {
          before=get('SELECT * FROM vouchers WHERE id=?',key);
          check(before && input.amount<=before.net+before.tax-before.paid,'El pago excede el saldo del documento.');
          run('UPDATE vouchers SET paid=paid+? WHERE id=?',input.amount,key);
          const payment=id('PAG');
          run('INSERT INTO payments VALUES(?,?,?,NULL,?)',payment,key,input.amount,now());
          post(payment,actor.username,before.kind==='AP'?{ap:input.amount,cash:-input.amount}:{ar:-input.amount,cash:input.amount});
          after=get('SELECT * FROM vouchers WHERE id=?',key); break;
        }
        case 'bank':
          before=get('SELECT * FROM payments WHERE id=?',key);
          check(before&&!before.bank_ref&&before.amount===input.amount&&!get('SELECT 1 FROM payments WHERE bank_ref=?',input.reference),
            'El valor del extracto difiere o ya fue conciliado.');
          run('UPDATE payments SET bank_ref=? WHERE id=?',input.reference,key);
          after=get('SELECT * FROM payments WHERE id=?',key); break;
        case 'adjust': {
          before=get('SELECT * FROM lots WHERE id=?',key);
          check(before&&before.qty!==input.count,'Selecciona un lote con una diferencia de conteo.');
          const free=before.qty-get('SELECT coalesce(sum(qty),0) qty FROM reservations WHERE lot=?',key).qty;
          const delta=input.count-before.qty;
          check(delta>=-free,'El ajuste dejaría existencias reservadas sin respaldo.');
          let value;
          if(delta>0) {
            value=amount(delta*item(before.sku).standard);
            addLot(before.sku,before.warehouse,before.code,delta,value,'cycle-count-gain');
            if(before.warehouse==='PT') allocateSales(before.sku);
          } else value=-take(before,-delta,'cycle-count-loss',null);
          post(key,actor.username,{[inventoryAccount[before.warehouse]]:value,adjust:-value});
          after={...get('SELECT * FROM lots WHERE id=?',key),reason:input.reason}; break;
        }
        case 'mrp': {
          const plan=mrpPlan(input.due);
          const orders=plan.filter(x=>x.kind==='production').map(l=>createDoc('production',{...l,qty:l.quantity}));
          audit(actor.username,'mrp.run',input.due,null,{plan,orders});
          return remember({plan,orders});
        }
        case 'production': key=createDoc('production',input); break;
        case 'release': release(doc(key,'production')); break;
        case 'simulate': {
          const row=doc(key,'production');
          check(row.state==='released','El simulador requiere una orden recién liberada.');
          const message=JSON.parse(get('SELECT payload FROM outbox WHERE doc=?',key).payload);
          const cons=message.reservations;
          const report=(suffix,type,body)=>eventUpdate({id:message.id+':'+suffix,source:'simulador-mes',type,
            orderId:row.id,at:now(),...body},'simulador-mes');
          for(const [index,line] of cons.entries()) report('material:'+index,'production.material.consumed.v1',line);
          const good=Math.max(1,row.qty-Math.floor(row.qty/30)),scrap=row.qty-good;
          const minutes=get('SELECT minutes FROM boms WHERE sku=? AND version=?',row.sku,row.bom_version).minutes*row.qty;
          report('progress','production.progress.v1',{good,scrap,minutes});
          report('close','production.closed.v1',{good,scrap,minutes,batchId:'PT-'+row.id,disposition:'released',consumptions:cons});
          run('UPDATE outbox SET acknowledged=? WHERE doc=?',now(),row.id);
          break;
        }
        default: throw new ErpError(404,'Acción desconocida.');
      }
      after??=get('SELECT * FROM docs WHERE id=?',key);
      audit(actor.username,action,key,before,after);
      return remember({id:key});
    });
  }

  atomic(()=>{
    for(const row of [['un','Unidad'],['g','Gramo'],['ml','Mililitro']]) run('INSERT OR IGNORE INTO units VALUES(?,?)',...row);
    for(const row of [['MP','Materia prima','raw','Cajicá / A'],['WIP','Producto en proceso','wip','Cajicá / B'],
      ['PT','Producto terminado','finished','Cajicá / C'],['QA','Retención de calidad','quarantine','Cajicá / Q']]) {
      run('INSERT OR IGNORE INTO warehouses VALUES(?,?,?,?)',...row);
    }
    run("INSERT OR IGNORE INTO currencies VALUES('COP',2)");
    run("INSERT OR IGNORE INTO centers VALUES('L1','Línea de yogures')");
    if(!seed||get('SELECT 1 FROM items LIMIT 1')) return;
    for(const [sku,name,kind,uom,std,min,method,recipe,price] of [
      ['LECHE','Leche pasteurizada','raw','ml',180,5000,'average',null,0],
      ['CULTIVO','Cultivo láctico','raw','g',850,200,'fifo',null,0],
      ['FRESA','Preparado de fresa','raw','g',450,500,'average',null,0],
      ['VASO','Vaso 150 g','raw','un',12000,100,'fifo',null,0],
      ['BOT','Botella 1 L','raw','un',38000,20,'fifo',null,0],
      ['BASE','Base fermentada','assembly','ml',220,0,'average',null,0],
      ['Y1','Yogur de fresa','finished','un',95000,20,'average','Y1',240000],
      ['Y2','Yogur griego','finished','un',190000,0,'average','Y2',580000],
      ['Y3','Kéfir 1 L','finished','un',270000,0,'average','Y3',850000],
    ]) {
      run('INSERT INTO items VALUES(?,?,?,?,?,?,?,?)',sku,name,kind,uom,std,min,method,recipe);
      run('INSERT INTO prices VALUES(?,?)',sku,price);
    }
    for(const [sku,route,min,rate,lines] of [
      ['BASE','Preparar → Fermentar',0,0,[['LECHE',1]]],
      ['Y1','Preparar → Mezclar → Envasar',1,1200,[['BASE',130],['CULTIVO',1],['FRESA',20],['VASO',1]]],
      ['Y2','Concentrar → Envasar',2,1500,[['BASE',480],['CULTIVO',2],['VASO',1]]],
      ['Y3','Madurar → Embotellar',1,1600,[['BASE',960],['CULTIVO',3],['BOT',1]]],
    ]) {
      run('INSERT INTO boms VALUES(?,1,?,?,?)',sku,route,min,rate);
      for(const [component,qty] of lines) run('INSERT INTO bom_lines VALUES(?,1,?,?)',sku,component,qty);
    }
    for(const row of [['CLI-001','customer','Mercados del Norte',30],['CLI-002','customer','Tiendas Sabana',15],
      ['PRO-001','supplier','Lácteos Sabana',30],['PRO-002','supplier','Envases Andinos',15]]) run('INSERT INTO partners VALUES(?,?,?,?)',...row);
    for(const [sku,code,qty] of [
      ['LECHE','MP-LECHE-021',150000],['CULTIVO','MP-CULT-008',1200],['FRESA','MP-FRESA-014',24000],
      ['VASO','MP-VASO-033',600],['BOT','MP-BOT-011',200],['BASE','WIP-BASE-001',18000],['Y1','PT-Y1-001',24],
    ]) {
      const subject=item(sku), warehouse=issueWarehouse(subject), value=qty*subject.standard;
      addLot(sku,warehouse,code,qty,value,'opening');
      post(code,'simulador',{[inventoryAccount[warehouse]]:value,equity:-value});
    }
    post('Apertura bancos','simulador',{cash:250000000,equity:-250000000});
    const sale=createDoc('sale',{sku:'Y1',qty:60,partner:'CLI-001',due:later(4),tax:0},{state:'confirmed'});
    reserve(sale,'Y1','PT',60);
    createDoc('purchase',{sku:'VASO',qty:160,partner:'PRO-002',due:later(2),price:11800,tax:0},{state:'approved'});
    audit('simulador','apertura','ERP',null,{sale});
  });

  function snapshot(access) {
    const documents=all(`SELECT d.*,p.name partner_name,coalesce((SELECT sum(r.qty) FROM reservations r WHERE r.doc=d.id),0) reserved
      FROM docs d LEFT JOIN partners p ON p.id=d.partner ORDER BY d.at DESC,d.rowid DESC`);
    const inventory=all('SELECT * FROM lots ORDER BY warehouse,sku,at').map(l=>({...l,
      reserved:get('SELECT coalesce(sum(qty),0) qty FROM reservations WHERE lot=?',l.id).qty}));
    const book=all('SELECT account,sum(amount) amount FROM journal_lines GROUP BY account');
    const accounts=Object.fromEntries(book.map(x=>[x.account,x.amount]));
    const inventorySummary=all('SELECT * FROM items').map(i=>({...i,stock:totalStock(i.sku,issueWarehouse(i)),
      available:available(i.sku,issueWarehouse(i)),value:valuation(i.sku,issueWarehouse(i))}));
    const finance=access==='finanzas'||access==='administrador';
    return {today:today(),horizon:later(14),documents,inventory,items:inventorySummary,
      partners:all('SELECT * FROM partners ORDER BY kind,name'),warehouses:all('SELECT * FROM warehouses'),
      units:all('SELECT * FROM units'),currencies:all('SELECT * FROM currencies'),centers:all('SELECT * FROM centers'),
      boms:all('SELECT sku,version,routing FROM boms ORDER BY sku,version DESC').map(b=>({...b,
        lines:all('SELECT component,qty FROM bom_lines WHERE sku=? AND version=?',b.sku,b.version)})),
      moves:all(`SELECT m.*,l.sku,l.code FROM moves m JOIN lots l ON l.id=m.lot
        ORDER BY m.at DESC,m.rowid DESC LIMIT 150`),
      production:documents.filter(d=>d.type==='production'),plan:mrpPlan(later(14)),
      outbox:all('SELECT id,doc,acknowledged FROM outbox'),
      ...(finance?{vouchers:all('SELECT * FROM vouchers ORDER BY at DESC'),payments:all('SELECT * FROM payments ORDER BY at DESC'),
        journal:all(`SELECT j.id,j.reference,j.at,j.actor,l.account,l.amount FROM journal j
          JOIN journal_lines l ON l.journal=j.id ORDER BY j.at DESC,j.rowid DESC LIMIT 200`),accounts,accountNames}:{}),
      audit:access==='administrador'?all('SELECT * FROM audit ORDER BY seq DESC LIMIT 120'):[] };
  }
  return {db,get,all,run,atomic,perform,snapshot,mrpPlan,event:event=>atomic(()=>eventUpdate(event,'bridge:'+event.source)),
    outbox:()=>all('SELECT payload FROM outbox WHERE acknowledged IS NULL ORDER BY at').map(x=>JSON.parse(x.payload)),
    acknowledge(key) {
      check(run('UPDATE outbox SET acknowledged=coalesce(acknowledged,?) WHERE id=?',now(),key).changes,'Evento inexistente.',404);
    },
  };
}
