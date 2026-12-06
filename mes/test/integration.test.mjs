import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { openStore } from '../domain.mjs';
import { envelope } from '../messages.mjs';
import { createErpBridge } from '../erp-bridge.mjs';
import { createErp } from '../../erp/server.mjs';

const token = 'token-de-integracion-kuajo-0123456789';
const operador = { username:'operador',role:'operador' };
const calidad = { username:'calidad',role:'calidad' };
const supervisor = { username:'supervisor',role:'supervisor' };
const plant = (store,data) => store.ingest(envelope({ v:1,id:randomUUID(),at:Date.now(),...data }),'node-red');
const passwords = Object.fromEntries(['administrador','planeador','compras','almacen','ventas','finanzas']
  .map(name => [name,'clave-de-prueba-'+name]));

test('el PLC informa inicio, pausa y fin de lote en modo observación sin órdenes de planta',t=>{
  const store = openStore(':memory:','observer');
  t.after(()=>store.db.close());
  // Lote cargado en el PLC sin orden despachada: el MES registra una orden no planificada.
  const started = plant(store,{ type:'batch',unit:'U-232',event:'started',recipe:'Y1',target:12 });
  const id = started.order;
  assert.equal(store.order(id).status,'executing');
  assert.equal(store.order(id).target,12);
  assert.throws(()=>plant(store,{ type:'batch',unit:'U-232',event:'started',recipe:'Y1' }),/ya tiene un lote/);
  // Contadores acumulados del PLC sin identidad de orden.
  plant(store,{ type:'telemetry',unit:'U-232',status:'running',good:4,scrap:1,temperature:20.1,weight:152.3 });
  assert.deepEqual([store.order(id).good,store.order(id).scrap],[4,1]);
  plant(store,{ type:'batch',unit:'U-232',event:'held',reason:'Falla TT-226' });
  assert.equal(plant(store,{ type:'batch',unit:'U-232',event:'held' }).unchanged,true);
  assert.equal(store.get('SELECT reason FROM stops WHERE order_id=?',id).reason,'Falla TT-226');
  plant(store,{ type:'batch',unit:'U-232',event:'resumed' });
  plant(store,{ type:'batch',unit:'U-232',event:'completed',good:11,scrap:1 });
  const done = store.order(id);
  assert.deepEqual([done.status,done.batch_state,done.good,done.scrap],['executed','complete',11,1]);
  assert.equal(store.get("SELECT status FROM assets WHERE unit='U-232'").status,'available');
  // La receta del PLC debe coincidir con la orden liberada.
  const y3 = store.create({ recipe:'Y3',target:12 },supervisor);
  store.action(y3,'release',{},supervisor);
  assert.throws(()=>plant(store,{ type:'batch',unit:'U-233',event:'started',recipe:'Y1' }),/no corresponde/);
  assert.equal(plant(store,{ type:'batch',unit:'U-233',event:'started',recipe:'Y3' }).order,y3);
  plant(store,{ type:'batch',unit:'U-233',event:'aborted' });
  assert.equal(store.order(y3).batch_state,'aborted');
  // Las recetas del MES usan los límites del PLC.
  const weight = store.snapshot().recipes.find(r=>r.code==='Y3').checks.find(c=>c.id==='weight');
  assert.deepEqual([weight.min,weight.max],[990,1015]);
});

test('ERP → MES → ERP: importación, ejecución en planta, consumos, cierre y costeo',async t=>{
  const erp = createErp({ mode:'integration',host:'127.0.0.1',port:0,token,seed:true,passwords });
  await new Promise(done=>erp.server.listen(0,'127.0.0.1',done));
  const mes = openStore(':memory:','observer');
  t.after(()=>{ erp.stop(); mes.db.close(); });
  const bridge = createErpBridge(mes,{ url:'http://127.0.0.1:'+erp.server.address().port,token });
  const planner = { username:'planeador',role:'planeador' };
  const due = new Date(Date.now()+5*86_400_000).toISOString().slice(0,10);
  const { id:erpOrder } = erp.store.perform('production',{ sku:'Y1',qty:12,due },planner);
  erp.store.perform('release',{ id:erpOrder },planner);

  let status = await bridge.sync();
  assert.equal(status.connected,true,status.error);
  assert.equal(erp.store.outbox().length,0);
  const id = mes.get("SELECT id FROM orders WHERE external_id=?",erpOrder).id;
  assert.equal(mes.order(id).status,'released');
  await bridge.sync();
  assert.equal(mes.all("SELECT * FROM orders WHERE external_id=?",erpOrder).length,1);

  plant(mes,{ type:'batch',unit:'U-232',event:'started',recipe:'Y1' });
  assert.equal(mes.order(id).status,'executing');
  assert.throws(()=>mes.action(id,'consume',{ lot:'ERP:MP-VASO-033',quantity:2.5 },operador),/enteras/);
  assert.throws(()=>mes.action(id,'consume',{ lot:'ERP:MP-VASO-033',quantity:13 },operador),/saldo|reserva/);
  mes.action(id,'consume',{ lot:'ERP:MP-VASO-033',quantity:12 },operador);
  plant(mes,{ type:'telemetry',unit:'U-232',status:'running',good:6,scrap:0 });
  status = await bridge.sync();
  assert.equal(status.pending,0,status.error);
  assert.equal(erp.store.get('SELECT executed,state FROM docs WHERE id=?',erpOrder).executed,6);

  plant(mes,{ type:'batch',unit:'U-232',event:'completed',good:11,scrap:1 });
  for (const [point,value] of [['ph',4.52],['temperature',20],['weight',152]]) mes.action(id,'inspect',{ point,value },operador);
  mes.action(id,'disposition',{ value:'released',note:'Conforme' },calidad);
  mes.action(id,'close',{},supervisor);
  assert.ok(mes.get("SELECT 1 FROM audit WHERE action='order.backflush' AND entity=?",id));
  status = await bridge.sync();
  assert.equal(status.pending,0,status.error);
  const closed = erp.store.get('SELECT * FROM docs WHERE id=?',erpOrder);
  assert.deepEqual([closed.state,closed.executed,closed.scrap],['closed',11,1]);
  assert.ok(closed.actual_cost > 0);
  const batch = mes.order(id).batch_id;
  assert.equal(erp.store.get("SELECT qty FROM lots WHERE sku='Y1' AND code=?",batch).qty,11);
  assert.equal(erp.store.get('SELECT coalesce(sum(amount),0) total FROM journal_lines').total,0);
  // Reintento de entrega: el ERP responde duplicado sin efecto.
  mes.run('DELETE FROM erp_deliveries');
  assert.equal((await bridge.sync()).pending,0);
});
