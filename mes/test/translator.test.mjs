import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { envelope } from '../messages.mjs';

const source = readFileSync(new URL('../integrations/traductor-plc-mes.js',import.meta.url),'utf8');
const translate = new Function('msg','context','node',source);
function translator() {
  let state;
  return payload => (translate({payload},{get:()=>state,set:(_,value)=>{state=value;}},{status(){}})?.[0]??[])
    .map(message=>envelope(message.payload));
}

test('reporta el conteo de la muestra de cierre, con tags y con mensajes P3',()=>{
  const raw = translator();
  const tags = {Lote_Num:1,LoteListo:true,Marcha:true,N_Buenos:11,N_Rech:0,'Receta.Codigo':1};
  assert.ok(raw(tags).some(e=>e.event==='started'));
  assert.equal(raw({...tags,LoteCerrado:true,N_Buenos:12}).find(e=>e.event==='completed').good,12);

  const p3 = translator(), ts = Date.now()-2;
  const frame = {disponible:true,ts,epoch:'P1-A',lote_id:'L-Y1',lote_num:1,lote_listo:true,
    marcha:true,receta:1,buenos:11,rechazos:0,temperatura_c:null};
  assert.equal(p3(frame).find(e=>e.event==='started').target,12);
  const closed={...frame,ts:ts+1,lote_cerrado:true,buenos:12};
  assert.equal(p3(closed).find(e=>e.event==='completed').good,12);
  assert.deepEqual(p3(closed),[]);
});
