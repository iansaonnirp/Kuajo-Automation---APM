import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createMes } from '../server.mjs';
import { digest, openStore } from '../domain.mjs';
import { envelope } from '../messages.mjs';

test('recorrido HTTP de despacho, operación, calidad, trazabilidad y auditoría',async t=>{
  const app = createMes({autoTick:false});
  t.after(()=>app.stop());
  const origin = 'http://127.0.0.1:4310';
  const call = (path, data, cookie, status = 200, claimedOrigin = origin) => new Promise((resolve,reject)=>{
    const request = Readable.from(data===undefined?[]:[Buffer.from(JSON.stringify(data))]);
    Object.assign(request,{
      method:data===undefined?'GET':'POST',url:'/api/v1'+path,socket:{ remoteAddress:'127.0.0.1' },
      headers:{ host:new URL(origin).host,'content-type':'application/json',origin:claimedOrigin,cookie },
    });
    const headers = new Map();
    const response = {
      setHeader(name,value) { headers.set(name.toLowerCase(),value); },
      writeHead(code) { this.statusCode=code; },
      end(payload) {
        try {
          const body = JSON.parse(payload);
          assert.equal(this.statusCode,status,JSON.stringify(body));
          resolve({ body,cookie:headers.get('set-cookie')?.split(';')[0] });
        } catch (error) { reject(error); }
      },
    };
    app.server.emit('request',request,response);
  });
  const signIn = async username => (await call('/login',{ username,password:'kuajo-demo' })).cookie;
  await call('/snapshot',undefined,undefined,401);
  await call('/login',{username:'supervisor',password:'bad-login'},undefined,401);
  const supervisor = await signIn('supervisor');
  const operator = await signIn('operador');
  const quality = await signIn('calidad');
  await call('/orders',{recipe:'Y1',target:12},operator,403);
  await call('/orders',{recipe:'Y1',target:12},supervisor,403,'https://external.example');
  await call('/orders',{recipe:'Y1',target:'12'},supervisor,400);
  const { body:{id} } = await call('/orders',{recipe:'Y3',target:12},supervisor,201);
  const action = (name,data,cookie,status) => call('/orders/'+id+'/'+name,data,cookie,status);
  await action('start',{},operator,409);
  await action('release',{},supervisor);
  await action('consume',{lot:'MP-BOT-011',quantity:1e6},operator,409);
  await action('consume',{lot:'MP-BOT-011',quantity:12},operator);
  await action('start',{},quality,403);
  await action('start',{},operator,202);
  await action('start',{},operator,409);
  assert.equal(app.store.order(id).batch_state,'idle');
  app.tick();
  assert.equal(app.store.order(id).batch_state,'running');
  await action('count',{good:11,scrap:1,note:'Verificación de conteo'},operator);
  await action('hold',{note:'Ajuste de tapadora'},operator,202);
  app.tick();
  assert.equal(app.store.order(id).batch_state,'held');
  assert.equal(app.store.get('SELECT reason FROM stops WHERE order_id=?',id).reason,'Ajuste de tapadora');
  await action('resume',{},operator,202);
  app.tick();
  assert.ok(app.store.get('SELECT end_ms FROM stops WHERE order_id=?',id).end_ms);
  await action('complete',{},operator,202);
  app.tick();
  await action('close',{},supervisor,409);
  await action('disposition',{value:'released',note:'Falta control'},quality,409);
  await action('inspect',{point:'weight',value:980},operator);
  assert.equal(app.store.order(id).disposition,'quarantine');
  for (const [point,value] of [['ph',4.42],['temperature',5],['weight',1005]]) {
    await action('inspect',{point,value},operator);
  }
  await action('disposition',{value:'released',note:'Controles conformes'},quality);
  await action('close',{},supervisor);
  const { body:state } = await call('/snapshot',undefined,supervisor);
  const order = state.orders.find(o=>o.id===id);
  assert.equal(order.status,'closed');
  assert.equal(order.disposition,'released');
  assert.equal(state.lots.find(l=>l.id===order.batch_id).order_id,id);
  assert.equal(state.consumptions.find(c=>c.order_id===id).lot_id,'MP-BOT-011');
  assert.ok(state.metrics.good >= 11);
  assert.ok(state.lotEvents.some(x=>x.entity===id && x.action==='order.close'));
  const saved = JSON.parse(app.store.get('SELECT payload FROM integration_events WHERE order_id=?',id).payload);
  assert.equal(saved.batchId,order.batch_id);
  assert.throws(()=>app.store.run('DELETE FROM audit'));
  assert.throws(()=>app.store.run("UPDATE audit SET actor='unknown'"));
  let previous = '';
  for (const row of state.audit.toReversed()) {
    assert.equal(row.prior,previous);
    assert.equal(row.hash,digest(JSON.stringify([previous,row.at_ms,row.actor,row.action,row.entity,row.detail])));
    previous = row.hash;
  }
  await call('/integrations/node-red/events',{},undefined,403);
  await call('/logout',{},operator);
  await call('/session',undefined,operator,401);
});

test('el adaptador rechaza mensajes vencidos e inválidos y deduplica retransmisiones', () => {
  let now = Date.parse('2026-12-05T18:24:00Z');
  const store = openStore(':memory:','observer',()=>now);
  try {
    const packet = { v:1,id:'1',at:now,unit:'U-232',type:'telemetry',status:'available',temperature:5 };
    assert.deepEqual(store.ingest(envelope(packet),'node-red'),{ accepted:true });
    assert.deepEqual(store.ingest(envelope(packet),'node-red'),{ duplicate:true });
    assert.deepEqual(store.ingest(envelope({...packet,id:'2',at:now-1,status:'down'}),'node-red'),{ stale:true });
    assert.equal(store.snapshot().assets.find(x=>x.unit==='U-232').status,'available');
    assert.throws(()=>envelope({...packet,temperature:'5'}));
    assert.throws(()=>envelope({...packet,extra:true}));
    now += 31_000;
    assert.throws(()=>store.ingest(envelope({...packet,id:'3'}),'node-red'),/fuera de ventana/);
    assert.equal(store.snapshot().assets.find(x=>x.unit==='U-232').stale,true);
    assert.equal(store.get('SELECT count(*) n FROM inbox').n,1);
  } finally {
    store.db.close();
  }
});
