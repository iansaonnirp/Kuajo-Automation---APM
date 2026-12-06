import { randomUUID } from 'node:crypto';
import { DomainError } from './domain.mjs';
import { envelope } from './messages.mjs';

export function simulate(store, clock = Date.now) {
  let nextTelemetry = 0;
  let sequence = 0;
  const deliver = data => store.ingest(envelope({ v:1,id:randomUUID(),at:clock(),...data }), 'simulator');
  return function tick() {
    store.atomic(store.expire);
    for (const command of store.all("SELECT * FROM outbox WHERE status='pending' ORDER BY created_ms")) {
      const unit = store.order(command.order_id).unit;
      const result = { type:'command.result',unit,command:command.id };
      try {
        deliver({ ...result,accepted:true });
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        if (clock() < command.expires_ms) deliver({ ...result,accepted:false,reason:error.message });
      }
    }
    if (clock() < nextTelemetry) return;
    nextTelemetry = clock()+2400;
    sequence++;
    for (const asset of store.all('SELECT unit,status FROM assets')) {
      const row = store.get("SELECT * FROM orders WHERE unit=? AND status='executing'",asset.unit);
      const event = {
        type:'telemetry',unit:asset.unit,status:asset.status,
        temperature:Number((5.15+0.19*Math.sin(sequence/3)).toFixed(2)),ph:4.53,
      };
      if (row?.batch_state === 'running') {
        const add = row.good + row.scrap < row.target ? 1 : 0;
        const rejected = sequence % 25 === 0 ? add : 0;
        const recipe = JSON.parse(row.snapshot);
        const weight = recipe.checks.find(check => check.id==='weight');
        Object.assign(event,{
          order:row.id,good:row.good+add-rejected,scrap:row.scrap+rejected,
          weight:Number(((weight.min+weight.max)/2 + Math.sin(sequence)).toFixed(1)),
          ph:recipe.checks[0].max-0.05,
        });
      }
      if (asset.status === 'down') event.alarm = 'Pausa de producción';
      deliver(event);
    }
  };
}
