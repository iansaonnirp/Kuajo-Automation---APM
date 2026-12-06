import assert from 'node:assert/strict';
import test from 'node:test';
import { Readable } from 'node:stream';
import { runInNewContext } from 'node:vm';
import { readFileSync } from 'node:fs';
import { hash, openErp } from '../domain.mjs';
import { plantEvent } from '../contracts.mjs';
import { createErp } from '../server.mjs';

const administrator={username:'administrador',role:'administrador'};
const operator=role=>({username:role,role});
const due=()=>new Date(Date.now()+7*86_400_000).toISOString().slice(0,10);
const action=(erp,name,input,actor=administrator,key)=>erp.perform(name,input,actor,key);
const document=(erp,id)=>erp.get('SELECT * FROM docs WHERE id=?',id);
const ledger=erp=>erp.get('SELECT coalesce(sum(amount),0) total FROM journal_lines').total;

test('compra parcial, PEPS del mismo lote, control a tres vías y conciliación',t=>{
  const erp=openErp();
  t.after(()=>erp.db.close());
  const {id:request}=action(erp,'request',{sku:'VASO',qty:100,due:due()},operator('compras'));
  const {id:offer}=action(erp,'supplierQuote',{id:request,partner:'PRO-002',price:11000,tax:1900},operator('compras'));
  const {id:purchase}=action(erp,'purchase',{id:offer},operator('compras'));
  assert.throws(()=>action(erp,'receive',{id:purchase,qty:40,lot:'MP-VASO-033'},operator('almacen')),/saldo aprobado/);
  action(erp,'approve',{id:purchase},operator('compras'));
  const received={id:purchase,qty:40,lot:'MP-VASO-033'};
  action(erp,'receive',received,operator('almacen'),'receive-0001');
  action(erp,'receive',received,operator('almacen'),'receive-0001');
  assert.throws(()=>action(erp,'receive',{...received,qty:41},operator('almacen'),'receive-0001'),/otros datos/);
  assert.equal(document(erp,purchase).executed,40);
  assert.equal(document(erp,purchase).state,'partial');
  const bill={id:purchase,number:'FA-114',price:11000,tax:1900,qty:40};
  assert.throws(()=>action(erp,'vendorBill',{...bill,qty:41},operator('finanzas')),/no coincide/);
  assert.throws(()=>action(erp,'vendorBill',{...bill,price:11001},operator('finanzas')),/no coincide/);
  const {id:voucher}=action(erp,'vendorBill',bill,operator('finanzas'));
  assert.throws(()=>action(erp,'vendorBill',bill,operator('finanzas')),/no coincide|registrada/);
  const payable=erp.get('SELECT * FROM vouchers WHERE id=?',voucher);
  assert.equal(payable.net,440000);
  assert.equal(payable.tax,83600);
  action(erp,'pay',{id:voucher,amount:523600},operator('finanzas'));
  const payment=erp.get('SELECT * FROM payments WHERE voucher=?',voucher);
  assert.throws(()=>action(erp,'bank',{id:payment.id,amount:523601,reference:'TR-110'},operator('finanzas')),/difiere/);
  action(erp,'bank',{id:payment.id,amount:523600,reference:'TR-110'},operator('finanzas'));
  const lot=erp.get("SELECT * FROM lots WHERE code='MP-VASO-033'");
  action(erp,'adjust',{id:lot.id,count:630,reason:'Conteo cíclico'},operator('almacen'));
  assert.equal(erp.get("SELECT amount FROM moves WHERE lot=? AND kind='cycle-count-loss'",lot.id).amount,-120000);
  assert.equal(ledger(erp),0);
});

test('venta, MRP, liberación, simulador MES, costo real, despacho y cobro',t=>{
  const erp=openErp();
  t.after(()=>erp.db.close());
  const sale=erp.get("SELECT * FROM docs WHERE type='sale'");
  assert.equal(erp.snapshot('administrador').documents.find(x=>x.id===sale.id).reserved,24);
  assert.throws(()=>action(erp,'ship',{id:sale.id,qty:60},operator('almacen')),/reservados/);
  const {orders}=action(erp,'mrp',{due:due()},operator('planeador'));
  const production=orders.find(key=>document(erp,key).sku==='Y1');
  assert.ok(production);
  assert.equal(document(erp,production).qty,56);
  action(erp,'release',{id:production},operator('planeador'));
  assert.equal(erp.outbox()[0].bomVersion,1);
  assert.ok(erp.outbox()[0].reservations.every(l=>l.quantity>0&&l.uom));
  action(erp,'simulate',{id:production},operator('planeador'));
  const finished=document(erp,production);
  assert.equal(finished.state,'closed');
  assert.equal(finished.executed,55);
  assert.equal(finished.scrap,1);
  assert.ok(finished.actual_cost>0);
  assert.equal(erp.outbox().length,0);
  assert.equal(erp.get("SELECT qty FROM lots WHERE sku='Y1' AND code=?",'PT-'+production).qty,55);
  action(erp,'ship',{id:sale.id,qty:60},operator('almacen'));
  const invoice=erp.get("SELECT * FROM vouchers WHERE doc=? AND kind='AR'",sale.id);
  assert.equal(invoice.qty,60);
  assert.equal(invoice.net,60*240000);
  assert.equal(document(erp,sale.id).state,'closed');
  action(erp,'pay',{id:invoice.id,amount:invoice.net},operator('finanzas'));
  assert.equal(erp.get('SELECT paid FROM vouchers WHERE id=?',invoice.id).paid,invoice.net);
  assert.equal(ledger(erp),0);
  assert.equal(erp.get("SELECT sum(amount) amount FROM journal_lines WHERE account='wip'").amount,
    erp.get("SELECT sum(m.amount) amount FROM moves m JOIN lots l ON l.id=m.lot WHERE l.warehouse='WIP'").amount);
});

test('el contrato MES deduplica y revierte cierres inconsistentes',t=>{
  const erp=openErp();
  t.after(()=>erp.db.close());
  const {id:orderId}=action(erp,'production',{sku:'Y3',qty:2,due:due()});
  action(erp,'release',{id:orderId});
  const planned=erp.outbox()[0];
  const first={...planned.reservations[0],id:'CONSUMO-1',orderId,source:'mes',at:new Date().toISOString(),type:'production.material.consumed.v1'};
  assert.equal(erp.event(plantEvent(first)).state,'running');
  assert.equal(erp.event(plantEvent({...first})).duplicate,true);
  assert.throws(()=>erp.event(plantEvent({...first,quantity:first.quantity+1})),/otro contenido/);
  const close={id:'CIERRE-1',type:'production.closed.v1',source:'mes',orderId,at:first.at,
    good:2,scrap:0,minutes:2,batchId:'Y3-220',disposition:'quarantine',consumptions:[]};
  assert.throws(()=>erp.event(plantEvent(close)),/no coincide/);
  assert.equal(document(erp,orderId).state,'running');
  assert.equal(erp.get("SELECT 1 FROM lots WHERE code='Y3-220'"),undefined);
  close.consumptions=[planned.reservations[0]];
  assert.equal(erp.event(plantEvent(close)).state,'closed');
  assert.equal(erp.event(plantEvent(close)).duplicate,true);
  assert.equal(erp.get("SELECT qty FROM lots WHERE code='Y3-220' AND warehouse='QA'").qty,2);
  assert.equal(erp.get("SELECT sum(qty) qty FROM reservations WHERE doc=?",orderId).qty,0);
  assert.equal(ledger(erp),0);
});

test('rechaza ciclos BOM, no permite escritura sin rol y protege la auditoría',t=>{
  const erp=openErp();
  t.after(()=>erp.db.close());
  assert.throws(()=>action(erp,'approve',{id:'OC-inexistente'},operator('ventas')),/rol/);
  const cycle={sku:'BASE',routing:'Ruta cíclica',minutes:1,rate:100,lines:[{component:'Y1',qty:1}]};
  assert.throws(()=>action(erp,'bom',cycle),/ciclo/);
  assert.equal(erp.get("SELECT max(version) n FROM boms WHERE sku='BASE'").n,1);
  assert.throws(()=>erp.run('DELETE FROM audit'));
  assert.throws(()=>erp.run('DELETE FROM moves'));
  assert.throws(()=>erp.run('DELETE FROM journal_lines'));
  let previous='';
  for(const row of erp.all('SELECT * FROM audit ORDER BY seq')) {
    assert.equal(row.previous,previous);
    assert.equal(row.hash,hash(JSON.stringify([row.at,row.actor,row.action,row.entity,row.before_json,row.after_json,previous])));
    previous=row.hash;
  }
});

test('API autenticada y renderizado de todos los módulos del piloto',async t=>{
  const runtime=createErp();
  t.after(()=>runtime.stop());
  const origin='http://127.0.0.1:4320';
  const request=(path,body,cookie,claimedOrigin=origin)=>new Promise(resolve=>{
    const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);
    Object.assign(req,{method:body===undefined?'GET':'POST',url:path,socket:{remoteAddress:'test'},
      headers:{host:'127.0.0.1:4320',origin:claimedOrigin,'content-type':'application/json',cookie}});
    const headers={};
    runtime.server.emit('request',req,{
      setHeader(k,v){headers[k]=v;},writeHead(value){this.status=value;},
      end(value){resolve({status:this.status,headers,value});},
    });
  });
  assert.equal((await request('/api/v1/snapshot')).status,401);
  assert.equal((await request('/api/v1/login',{username:'administrador',password:'kuajo-erp-demo'},undefined,'https://example.com')).status,403);
  assert.equal((await request('/api/v1/integrations/mes/outbox')).status,403);
  const auth=await request('/api/v1/login',{username:'administrador',password:'kuajo-erp-demo'});
  assert.equal(auth.status,200);
  const cookie=auth.headers['Set-Cookie'].split(';')[0];
  assert.equal((await request('/api/v1/actions/request',{sku:'LECHE',qty:'99',due:due()},cookie)).status,400);
  assert.equal((await request('/api/v1/snapshot',undefined,cookie)).status,200);
  const handlers=new Map();
  const root={innerHTML:'',addEventListener:(event,callback)=>handlers.set(event,callback)};
  const browser={
    document:{querySelector:selector=>selector==='#root'?root:{}},window:{scrollTo(){},setInterval(){},clearInterval(){}},
    fetch:async(path,options)=>{
      const result=await request(path,options?.body?JSON.parse(options.body):undefined,path.endsWith('/session')?undefined:cookie);
      return {ok:result.status<400,status:result.status,json:async()=>JSON.parse(result.value)};
    },
  };
  const program=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
  await runInNewContext('(async()=>{\n'+program+'\n})()',browser);
  assert.match(root.innerHTML,/Ingresa al ERP/);
  const click=dataset=>handlers.get('click')({target:{closest:()=>({dataset})}});
  await click({action:'demo:administrador'});
  assert.match(root.innerHTML,/Pedidos activos/);
  for(const [view,label] of [['master','Artículos y precios'],['inventory','Kardex reciente'],['purchases','Abastecimiento'],
    ['sales','Cotizaciones y pedidos'],['engineering','Versiones de BOM'],['production','Órdenes maestras'],
    ['costs','Costo estándar frente al costo real'],['finance','Libro mayor'],['audit','Auditoría operativa']]) {
    await click({view});
    assert.ok(root.innerHTML.includes(label),label);
  }
  assert.equal((await request('/api/v1/logout',{},cookie)).status,200);
  assert.equal((await request('/api/v1/session',undefined,cookie)).status,401);
});
