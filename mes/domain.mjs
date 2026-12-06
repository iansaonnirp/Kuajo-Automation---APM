import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const roles = {
  supervisor: ['create','release','close','start','hold','resume','complete','abort','reason','consume','count'],
  operador: ['start','hold','resume','complete','reason','consume','inspect','count'],
  calidad: ['inspect','disposition'],
};

const equipment = [
  ['POM', null, 'enterprise', 'Lácteos Pomar'],
  ['CAJ', 'POM', 'site', 'Cajicá'],
  ['200', 'CAJ', 'area', 'Línea 1 · Yogures'],
  ['220', '200', 'center', 'Fermentación'],
  ['230', '200', 'center', 'Llenado e inspección'],
  ['240', '200', 'center', 'Encajonado y despacho'],
  ['U-221', '220', 'unit', 'Fermentador 1'],
  ['U-232', '230', 'unit', 'Llenado de vasos'],
  ['U-233', '230', 'unit', 'Llenado de botellas'],
  ['U-234', '230', 'unit', 'Inspección'],
  ['U-242', '240', 'unit', 'Encajonado'],
  ['U-241', '240', 'unit', 'Salida de cajas'],
];

// Versión 2: límites alineados con Recetas[] del PLC KUAJO_L1 (V3). El PLC rechaza por peso con estos mismos
// límites y declara falla de temperatura TT-226 por encima de tMax. plc.code es Receta.Codigo / HMI_Receta.
export const catalog = [
  { code:'Y1', version:2, name:'Yogur de fresa', unit:'U-232', weight:[150,156], ph:4.60, cycle:2500,
    plc:{ code:1, nominal:152, fillMs:2000, perBox:6, perLot:12, tMax:22 } },
  { code:'Y2', version:2, name:'Yogur griego', unit:'U-232', weight:[500,512], ph:4.50, cycle:7000,
    plc:{ code:2, nominal:505, fillMs:6600, perBox:4, perLot:8, tMax:12 } },
  { code:'Y3', version:2, name:'Kéfir', unit:'U-233', weight:[990,1015], ph:4.50, cycle:3500,
    plc:{ code:3, nominal:1000, fillMs:3000, perBox:6, perLot:12, tMax:12 } },
];
const transitions = {
  start: ['released','idle','executing','running'],
  hold: ['executing','running','executing','held'],
  resume: ['executing','held','executing','running'],
  complete: ['executing','running','executed','complete'],
  abort: ['executing',null,'executed','aborted'],
};

export class DomainError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireThat(condition, status, message) {
  if (!condition) throw new DomainError(status, message);
}
export const digest = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value);
const parse = value => JSON.parse(value);

export function openStore(path, mode, clock = Date.now) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive:true });
  const db = new DatabaseSync(path);
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const atomic = operation => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  function audit(actor, action, entity, detail = {}) {
    const prior = get('SELECT hash FROM audit ORDER BY seq DESC LIMIT 1')?.hash ?? '';
    const at = clock();
    const data = json(detail);
    const hash = digest(json([prior, at, actor, action, entity, data]));
    run('INSERT INTO audit(at_ms,actor,action,entity,detail,prior,hash) VALUES (?,?,?,?,?,?,?)',
      at, actor, action, entity, data, prior, hash);
  }

  function shift() {
    // Dos turnos demostrativos de ocho horas y una ventana nocturna de ensayo.
    const hours = 8 * 3600_000;
    const epoch = new Date('2026-01-01T11:00:00Z').getTime();
    const index = Math.floor((clock() - epoch) / hours);
    const start = epoch + index * hours;
    const label = ['Turno mañana','Turno tarde','Turno noche'][((index % 3) + 3) % 3];
    const id = String(start);
    run('INSERT OR IGNORE INTO shifts VALUES (?,?,?,?)', id, label, start, start + hours);
    return get('SELECT * FROM shifts WHERE id=?', id);
  }

  function createOrder(input, actor) {
    const recipe = get('SELECT * FROM recipes WHERE code=? ORDER BY version DESC LIMIT 1', input.recipe);
    requireThat(recipe, 400, 'Selecciona una receta existente.');
    const id = 'OP-' + randomUUID().slice(0,8).toUpperCase();
    const batch = recipe.code + '-' + id.slice(3);
    const { parameters, checks, ...description } = recipe;
    const snapshot = json({ ...description, parameters:parse(parameters), checks:parse(checks) });
    run(`INSERT INTO orders(id,recipe,recipe_version,snapshot,unit,target,shift,status,batch_state,batch_id,created_ms)
      VALUES (?,?,?,?,?,?,?,'draft','idle',?,?)`, id, recipe.code, recipe.version, snapshot,
      recipe.unit, input.target, shift().id, batch, clock());
    audit(actor, 'order.created', id, { recipe:recipe.code, target:input.target, batch });
    return id;
  }

  atomic(() => {
    for (const item of equipment) run('INSERT OR IGNORE INTO plant VALUES (?,?,?,?)', ...item);
    for (const [id,,kind] of equipment) {
      if (kind === 'unit') run("INSERT OR IGNORE INTO assets(unit,status) VALUES (?,'available')", id);
    }
    for (const recipe of catalog) {
      const checks = [
        { id:'ph', label:'pH de fermentación', uom:'pH', min:Number((recipe.ph-0.15).toFixed(2)), max:recipe.ph },
        { id:'temperature', label:'Temperatura de producto (TT-226)', uom:'°C', min:2, max:recipe.plc.tMax },
        { id:'weight', label:'Peso de llenado (WT-234)', uom:'g', min:recipe.weight[0], max:recipe.weight[1] },
      ];
      const parameters = {
        procedure:['Preparar','Fermentar','Envasar','Inspeccionar','Encajonar'],
        values:[
          { label:'pH objetivo', value:recipe.ph, uom:'pH' },
          { label:'Peso nominal', value:recipe.plc.nominal, uom:'g' },
          { label:'Tiempo de llenado', value:recipe.plc.fillMs/1000, uom:'s' },
          { label:'Unidades por caja', value:recipe.plc.perBox, uom:'un' },
          { label:'Unidades por lote PLC', value:recipe.plc.perLot, uom:'un' },
          { label:'Temperatura máxima TT-226', value:recipe.plc.tMax, uom:'°C' },
        ],
        plc:recipe.plc,
      };
      run('INSERT OR IGNORE INTO recipes VALUES (?,?,?,?,?,?,?)', recipe.code, recipe.version, recipe.name, recipe.unit,
        recipe.cycle, json(parameters), json(checks));
    }
    const current = shift();
    run(`INSERT INTO production_counts(order_id,at_ms,good,scrap)
      SELECT o.id,COALESCE(o.ended_ms,o.started_ms,o.created_ms),o.good,o.scrap FROM orders o
      WHERE o.good+o.scrap>0 AND NOT EXISTS (SELECT 1 FROM production_counts c WHERE c.order_id=o.id)`);
    if (mode !== 'simulation' || get('SELECT 1 FROM orders LIMIT 1')) return;
    for (const entry of [
      ['MP-LECHE-021','Leche pasteurizada',1250,'kg'],
      ['MP-CULT-008','Cultivo láctico',20,'kg'],
      ['MP-FRESA-014','Preparado de fresa',165,'kg'],
      ['MP-VASO-033','Vasos de 150 g',6000,'un'],
      ['MP-BOT-011','Botellas de kéfir',3400,'un'],
    ]) run("INSERT OR IGNORE INTO lots(id,material,kind,amount,uom) VALUES (?,?,'input',?,?)", ...entry);
    const active = createOrder({ recipe:'Y1', target:480 }, 'simulador');
    const elapsed = Math.min(18 * 60_000, Math.max(1, clock() - current.start_ms));
    run("UPDATE orders SET status='executing',batch_state='running',good=283,scrap=7,started_ms=? WHERE id=?",
      clock()-elapsed, active);
    run("UPDATE assets SET status='running',last_ms=?,temperature=5.2,ph=4.55,weight=151 WHERE unit='U-232'", clock());
    run('INSERT INTO production_counts(order_id,at_ms,good,scrap) VALUES (?,?,283,7)', active,clock());
    if (elapsed > 360_000) {
      run('INSERT INTO stops VALUES (?,?,?,?,?)', randomUUID(), active, clock()-360_000, clock()-120_000, 'Ajuste de sellado');
    }
    for (const [lot,quantity] of [['MP-LECHE-021',76],['MP-CULT-008',0.32],['MP-VASO-033',480]]) {
      run('UPDATE lots SET amount=amount-? WHERE id=?', quantity, lot);
      run('INSERT INTO consumptions VALUES (?,?,?,?,?)', randomUUID(), active, lot, quantity, clock());
    }
    audit('simulador','demo.seeded',active);
    const next = createOrder({ recipe:'Y3',target:120 }, 'simulador');
    run("UPDATE orders SET status='released' WHERE id=?", next);
    audit('simulador','order.released',next);
    createOrder({ recipe:'Y2',target:80 }, 'simulador');
  });

  function order(id) {
    const row = get('SELECT * FROM orders WHERE id=?', id);
    requireThat(row,404,'No se encontró la orden.');
    return row;
  }

  function transition(row, action) {
    const [before, state, after, next] = transitions[action];
    requireThat(row.status === before && (!state || state === row.batch_state),409,'La acción no corresponde al estado actual.');
    return { after, next };
  }

  function expire() {
    for (const command of all("SELECT id FROM outbox WHERE status='pending' AND expires_ms<=?", clock())) {
      run("UPDATE outbox SET status='expired',result='Tiempo de confirmación agotado' WHERE id=?", command.id);
      audit('mes','command.expired',command.id);
    }
  }

  function integrationEvent(type, orderId, at, payload) {
    const id = randomUUID();
    run('INSERT INTO integration_events VALUES (?,?,?,?,?)', id, type, orderId, at, json(payload));
    return id;
  }

  // Tiempo de ejecución observado: arranque a fin (o ahora) menos paradas.
  function runMs(row, now) {
    if (row.started_ms === null) return 0;
    const end = row.ended_ms ?? now;
    const down = all('SELECT start_ms,end_ms FROM stops WHERE order_id=?', row.id)
      .reduce((sum, stop) => sum + Math.max(0, Math.min(stop.end_ms ?? end, end) - stop.start_ms), 0);
    return Math.max(0, end - row.started_ms - down);
  }

  function reservedLeft(orderId, lotId) {
    const reserved = get('SELECT quantity FROM erp_reservations WHERE order_id=? AND lot_id=?', orderId, lotId)?.quantity ?? 0;
    const used = get('SELECT quantity FROM consumptions WHERE order_id=? AND lot_id=?', orderId, lotId)?.quantity ?? 0;
    return reserved - used;
  }

  // Descarga automática (backflush) al cerrar una orden del ERP: los lotes reservados que el operador no registró
  // se consumen en proporción a lo producido frente a lo planeado.
  function backflush(row, now) {
    const share = Math.min(1, (row.good + row.scrap) / row.target);
    for (const reservation of all('SELECT * FROM erp_reservations WHERE order_id=?', row.id)) {
      if (get('SELECT 1 FROM consumptions WHERE order_id=? AND lot_id=?', row.id, reservation.lot_id)) continue;
      const quantity = Math.min(reservedLeft(row.id, reservation.lot_id), Math.round(reservation.quantity * share));
      const lot = get('SELECT * FROM lots WHERE id=?', reservation.lot_id);
      if (quantity <= 0 || lot.amount < quantity) continue;
      const erpLot = get('SELECT * FROM erp_lots WHERE lot_id=?', reservation.lot_id);
      run('UPDATE lots SET amount=amount-? WHERE id=?', quantity, lot.id);
      run('INSERT INTO consumptions VALUES (?,?,?,?,?)', randomUUID(), row.id, lot.id, quantity, now);
      integrationEvent('production.material.consumed.v1', row.id, now,
        { lotId:erpLot.erp_lot, sku:erpLot.sku, quantity, uom:erpLot.uom });
      audit('mes','order.backflush',row.id,{ lot:lot.id, quantity });
    }
  }

  function action(id, name, input, actor) {
    requireThat(roles[actor.role]?.includes(name),403,'Tu perfil no permite esta acción.');
    return atomic(() => {
      const row = order(id);
      const now = clock();
      if (name === 'release') {
        requireThat(row.status === 'draft',409,'Solo puedes liberar una orden en borrador.');
        run("UPDATE orders SET status='released' WHERE id=?", id);
      } else if (name === 'close') {
        requireThat(row.status === 'executed' && ['released','rejected'].includes(row.disposition),409,
          'Concluye la ejecución y registra la decisión de calidad antes de cerrar.');
        if (row.external_system === 'erp') backflush(row, now);
        run("UPDATE orders SET status='closed' WHERE id=?", id);
        const sent = get('SELECT minutes FROM erp_progress WHERE order_id=?', id)?.minutes ?? 0;
        integrationEvent('production.closed.v1', id, now,
          { orderId:id, externalId:row.external_id, recipe:row.recipe, recipeVersion:row.recipe_version,
            batchId:row.batch_id, good:row.good, scrap:row.scrap, disposition:row.disposition,
            minutes:Math.max(sent, Math.ceil(runMs(row, now)/60_000)),
            consumptions:all('SELECT lot_id,quantity FROM consumptions WHERE order_id=?',id) });
      } else if (name === 'reason') {
        const stop = get('SELECT id FROM stops WHERE id=? AND order_id=?', input.stop, id);
        requireThat(stop,404,'No se encontró la parada.');
        run('UPDATE stops SET reason=? WHERE id=?', input.note, input.stop);
      } else if (name === 'consume') {
        requireThat(['released','executing'].includes(row.status),409,'Registra los insumos durante el despacho o la ejecución.');
        const lot = get('SELECT * FROM lots WHERE id=?', input.lot);
        requireThat(lot?.kind === 'input' && lot.amount >= input.quantity,409,'El lote de insumo no tiene saldo suficiente.');
        const erpLot = get('SELECT * FROM erp_lots WHERE lot_id=?', input.lot);
        if (row.external_system === 'erp' || erpLot) {
          requireThat(row.external_system === 'erp' && erpLot,409,
            erpLot ? 'Ese lote está reservado por el ERP para otra orden.' : 'Las órdenes del ERP solo consumen sus lotes reservados.');
          requireThat(Number.isInteger(input.quantity),400,'El ERP registra consumos en unidades enteras de '+erpLot.uom+'.');
          requireThat(input.quantity <= reservedLeft(id,input.lot),409,'El consumo supera la reserva del ERP para este lote.');
          integrationEvent('production.material.consumed.v1', id, now,
            { lotId:erpLot.erp_lot, sku:erpLot.sku, quantity:input.quantity, uom:erpLot.uom });
        }
        run('UPDATE lots SET amount=amount-? WHERE id=?', input.quantity, input.lot);
        run(`INSERT INTO consumptions VALUES (?,?,?,?,?)
          ON CONFLICT(order_id,lot_id) DO UPDATE SET quantity=quantity+excluded.quantity`,
          randomUUID(),id,input.lot,input.quantity,now);
      } else if (name === 'count') {
        requireThat(row.status === 'executing' && row.batch_state === 'running', 409, 'Registra conteos durante la ejecución.');
        run('UPDATE orders SET good=good+?,scrap=scrap+? WHERE id=?',input.good,input.scrap,id);
        run('INSERT INTO production_counts(order_id,at_ms,good,scrap) VALUES (?,?,?,?)',id,now,input.good,input.scrap);
      } else if (name === 'inspect') {
        requireThat(['executing','executed'].includes(row.status) && !['released','rejected'].includes(row.disposition),
          409,'Esta orden ya no admite inspecciones.');
        const point = parse(row.snapshot).checks.find(check => check.id === input.point);
        requireThat(point,400,'Punto de control desconocido.');
        const passed = input.value >= point.min && input.value <= point.max;
        run('INSERT INTO inspections VALUES (?,?,?,?,?,?,?,?)', randomUUID(),id,input.point,input.value,
          Number(passed),actor.username,input.note ?? '',now);
        if (!passed) run("UPDATE orders SET disposition='quarantine' WHERE id=?", id);
      } else if (name === 'disposition') {
        requireThat(row.status === 'executed' && !['released','rejected'].includes(row.disposition),
          409,'La disposición requiere un lote terminado sin decisión definitiva.');
        if (input.value === 'released') {
          const inspections = all('SELECT point,passed FROM inspections WHERE order_id=? ORDER BY created_ms DESC,rowid DESC',id);
          requireThat(row.batch_state === 'complete' && row.good > 0 && parse(row.snapshot).checks.every(point =>
            inspections.find(item => item.point === point.id)?.passed === 1),409,'Completa y aprueba todos los controles antes de liberar.');
        }
        run('UPDATE orders SET disposition=? WHERE id=?', input.value,id);
      } else {
        requireThat(mode === 'simulation',403,'El enlace de observación no admite comandos a planta.');
        transition(row,name);
        expire();
        requireThat(!get("SELECT 1 FROM outbox WHERE order_id=? AND status='pending'",id),409,'Hay un comando en espera.');
        if (name === 'start') {
          requireThat(!get("SELECT 1 FROM orders WHERE unit=? AND status='executing'",row.unit),409,'La unidad ya está ocupada.');
          requireThat(!get(`SELECT 1 FROM outbox c JOIN orders o ON o.id=c.order_id
            WHERE o.unit=? AND c.status='pending' AND c.action='start'`,row.unit),409,'Hay un arranque pendiente para la unidad.');
          const asset = get('SELECT status FROM assets WHERE unit=?',row.unit);
          requireThat(asset.status === 'available',409,'La unidad no está disponible.');
        }
        const command = randomUUID();
        run("INSERT INTO outbox VALUES (?,?,?,?,'pending',?,?,?,NULL)",
          command,id,actor.username,name,now,now+15_000,input.note ?? '');
        audit(actor.username,'command.requested',id,{ command, name, ...input });
        return { pending:command };
      }
      audit(actor.username,'order.'+name,id,input);
      return { id };
    });
  }

  function confirm(command, at) {
    apply(order(command.order_id), command.action, at, command.note);
  }

  // Aplica una transición confirmada por planta: acuse del simulador o evento de lote observado por el puente.
  function apply(row, action, at, note) {
    const command = { action, note };
    const { after,next } = transition(row,command.action);
    const finished = ['complete','abort'].includes(command.action);
    if (command.action === 'complete') requireThat(row.good + row.scrap > 0,409,'No hay producción registrada.');
    run(`UPDATE orders SET status=?,batch_state=?,started_ms=COALESCE(started_ms,?),
      ended_ms=?,disposition=CASE WHEN ?='abort' THEN 'quarantine' ELSE disposition END WHERE id=?`,
      after,next,at, finished ? at : null,command.action,row.id);
    if (command.action === 'hold') {
      run('INSERT INTO stops VALUES (?,?,?,NULL,?)',randomUUID(),row.id,at,command.note || 'Sin clasificar');
    }
    if (command.action === 'resume' || finished) {
      run('UPDATE stops SET end_ms=? WHERE order_id=? AND end_ms IS NULL',at,row.id);
    }
    if (finished) {
      run("INSERT INTO lots VALUES (?,?,'output',?,?,'un')", row.batch_id,parse(row.snapshot).name,row.id,row.good);
    }
    const status = ['start','resume'].includes(command.action) ? 'running' : command.action === 'hold' ? 'down' : 'available';
    run('UPDATE assets SET status=?,last_ms=? WHERE unit=?',status,at,row.unit);
  }

  function count(row, good, scrap, at) {
    run('UPDATE orders SET good=?,scrap=? WHERE id=?',good,scrap,row.id);
    if (good > row.good || scrap > row.scrap) {
      run('INSERT INTO production_counts(order_id,at_ms,good,scrap) VALUES (?,?,?,?)',row.id,at,good-row.good,scrap-row.scrap);
    }
    return true;
  }

  // Eventos de lote observados en el PLC (puente Node-RED). El MES no manda a planta: registra lo que ocurrió.
  const plantActions = { started:'start', held:'hold', resumed:'resume', completed:'complete', aborted:'abort' };
  function plantBatch(event, source) {
    const name = plantActions[event.event];
    let row;
    if (name === 'start') {
      const running = get("SELECT id FROM orders WHERE unit=? AND status='executing'",event.unit);
      requireThat(!running,409,'La unidad ya tiene un lote en ejecución ('+running?.id+').');
      if (event.order) row = order(event.order);
      else {
        row = get(`SELECT * FROM orders WHERE unit=? AND status='released' AND (? IS NULL OR recipe=?)
          ORDER BY created_ms,rowid LIMIT 1`,event.unit,event.recipe ?? null,event.recipe ?? null);
        if (!row && event.recipe) {
          // Lote cargado en planta sin orden despachada: se registra como orden no planificada.
          const recipe = catalog.find(item => item.code === event.recipe);
          requireThat(recipe?.unit === event.unit,422,'La receta '+event.recipe+' no corresponde a la unidad '+event.unit+'.');
          const id = createOrder({ recipe:event.recipe,target:event.target ?? recipe.plc.perLot },source);
          run("UPDATE orders SET status='released' WHERE id=?",id);
          audit(source,'order.unplanned',id,{ unit:event.unit,recipe:event.recipe });
          row = order(id);
        }
      }
      requireThat(row && row.unit === event.unit && row.status === 'released',409,'No hay una orden liberada para '+event.unit+'.');
      requireThat(!event.recipe || row.recipe === event.recipe,409,'La receta del PLC ('+event.recipe+') no coincide con la orden '+row.id+'.');
    } else {
      row = event.order ? order(event.order) : get("SELECT * FROM orders WHERE unit=? AND status='executing'",event.unit);
      requireThat(row && row.unit === event.unit && row.status === 'executing',409,'No hay un lote en ejecución en '+event.unit+'.');
      if ((name === 'hold' && row.batch_state === 'held') || (name === 'resume' && row.batch_state === 'running')) {
        return { order:row.id,unchanged:true };
      }
    }
    if (Object.hasOwn(event,'good') && row.status === 'executing') {
      requireThat(event.good >= row.good && event.scrap >= row.scrap,422,'El contador retrocedió.');
      count(row,event.good,event.scrap,event.at);
      row = order(row.id);
    }
    if (name === 'complete' && row.batch_state === 'held') apply(row,'resume',event.at,'');
    apply(order(row.id),name,event.at,event.reason ?? (name === 'hold' ? 'Detención reportada por el PLC' : ''));
    audit(source,'plant.'+event.event,row.id,event);
    return { order:row.id };
  }

  function ingest(event, source) {
    return atomic(() => {
      if (get('SELECT 1 FROM inbox WHERE source=? AND id=?',source,event.id)) return { duplicate:true };
      requireThat(event.at <= clock()+3000 && event.at >= clock()-30_000,422,'Marca de tiempo fuera de ventana.');
      const asset = get('SELECT * FROM assets WHERE unit=?', event.unit);
      requireThat(asset,422,'Unidad desconocida.');
      if (event.type === 'command.result') {
        requireThat(source === 'simulator',403,'La identidad del adaptador no permite confirmar comandos.');
        const command = get('SELECT * FROM outbox WHERE id=?',event.command);
        requireThat(command && order(command.order_id).unit === event.unit,422,'Comando o unidad incorrectos.');
        if (command.status !== 'pending') return { duplicate:true };
        requireThat(event.at >= command.created_ms && clock() < command.expires_ms,409,'El comando venció o no coincide.');
        if (event.accepted) confirm(command,event.at);
        run('UPDATE outbox SET status=?,result=? WHERE id=?',event.accepted?'applied':'rejected',event.reason ?? null,event.command);
        audit(source,'command.'+(event.accepted?'applied':'rejected'),command.order_id,event);
      } else if (event.type === 'telemetry') {
        if (asset.last_ms !== null && event.at < asset.last_ms) return { stale:true };
        let counts;
        if (event.order) {
          const row = order(event.order);
          requireThat(row.unit === event.unit && row.status === 'executing' && row.batch_state === 'running',
            409,'La telemetría de producción no corresponde a un lote en marcha.');
          requireThat(event.good >= row.good && event.scrap >= row.scrap,422,'El contador retrocedió.');
          count(row,event.good,event.scrap,event.at);
        } else if (Object.hasOwn(event,'good')) {
          // Contadores del PLC sin identidad de orden: se imputan al lote en ejecución de la unidad.
          const row = get("SELECT * FROM orders WHERE unit=? AND status='executing'",event.unit);
          counts = !row ? 'sin lote en ejecución' : event.good < row.good || event.scrap < row.scrap
            ? 'contador anterior al lote' : count(row,event.good,event.scrap,event.at);
        }
        run('UPDATE assets SET status=?,last_ms=?,temperature=?,ph=?,weight=?,alarm=? WHERE unit=?',
          event.status,event.at,event.temperature ?? null,event.ph ?? null,event.weight ?? null,event.alarm ?? null,event.unit);
        if (counts && counts !== true) {
          run('INSERT INTO inbox VALUES (?,?,?,?,?)',event.id,source,event.at,clock(),json(event));
          return { accepted:true,counts };
        }
      } else if (event.type === 'batch') {
        requireThat(source !== 'simulator' || mode === 'simulation',403,'Origen no autorizado.');
        const result = plantBatch(event,source);
        run('INSERT INTO inbox VALUES (?,?,?,?,?)',event.id,source,event.at,clock(),json(event));
        return { accepted:true,...result };
      }
      run('INSERT INTO inbox VALUES (?,?,?,?,?)',event.id,source,event.at,clock(),json(event));
      return { accepted:true };
    });
  }

  function metrics(orders, stops, selectedShift, now) {
    let runMs = 0, plannedMs = 0, idealMs = 0, good = 0, scrap = 0;
    for (const row of orders) {
      if (row.started_ms === null) continue;
      const left = Math.max(row.started_ms,selectedShift.start_ms);
      const right = Math.min(row.ended_ms ?? now,selectedShift.end_ms);
      const planned = Math.max(0,right-left);
      const down = stops.filter(stop => stop.order_id === row.id).reduce((sum,stop) =>
        sum+Math.max(0,Math.min(stop.end_ms ?? now,right)-Math.max(stop.start_ms,left)),0);
      plannedMs += planned;
      runMs += Math.max(0,planned-down);
    }
    const counts = all(`SELECT order_id,SUM(good) AS good,SUM(scrap) AS scrap
      FROM production_counts WHERE at_ms>=? AND at_ms<? GROUP BY order_id`,selectedShift.start_ms,selectedShift.end_ms);
    const cycles = new Map(orders.map(row => [row.id,row.snapshot.cycle_ms]));
    for (const row of counts) {
      good += row.good;
      scrap += row.scrap;
      idealMs += (row.good+row.scrap)*cycles.get(row.order_id);
    }
    const availability = plannedMs ? runMs/plannedMs : null;
    const performance = runMs && good+scrap ? idealMs/runMs : null;
    const quality = good+scrap ? good/(good+scrap) : null;
    return { availability,performance,quality,oee:[availability,performance,quality].every(x => x !== null)
      ? availability*performance*quality : null,
      good,scrap,stopMs:plannedMs-runMs,cycleMs:good+scrap && runMs ? runMs/(good+scrap) : null,
      idealCycleMs:good+scrap ? idealMs/(good+scrap) : null };
  }

  function snapshot() {
    const now = clock();
    const selectedShift = shift();
    const orders = all('SELECT * FROM orders ORDER BY created_ms DESC,rowid DESC').map(row => ({...row,snapshot:parse(row.snapshot)}));
    const stops = all('SELECT * FROM stops ORDER BY start_ms DESC');
    return { mode, now, shift:selectedShift, orders, stops, metrics:metrics(orders,stops,selectedShift,now),
      plant:all('SELECT * FROM plant'),
      assets:all('SELECT * FROM assets').map(asset => ({...asset,stale:asset.last_ms === null || now-asset.last_ms>9000})),
      recipes:all('SELECT * FROM recipes r WHERE version=(SELECT max(version) FROM recipes WHERE code=r.code)').map(row => ({...row,parameters:parse(row.parameters),checks:parse(row.checks)})),
      lots:all('SELECT * FROM lots'),
      consumptions:all('SELECT * FROM consumptions'),
      inspections:all('SELECT * FROM inspections ORDER BY created_ms DESC,rowid DESC'),
      lotEvents:all(`SELECT seq,at_ms,actor,action,entity FROM audit
        WHERE entity IN (SELECT id FROM orders) ORDER BY seq DESC LIMIT 500`),
      commands:all('SELECT id,order_id,action,status,result FROM outbox ORDER BY created_ms DESC LIMIT 70'),
      audit:all('SELECT * FROM audit ORDER BY seq DESC LIMIT 150') };
  }

  // ---------- Integración ERP ----------
  // Importa production.order.released.v1. Idempotente por (external_system, external_id).
  function importErpOrder(message) {
    return atomic(() => {
      const existing = get("SELECT id FROM orders WHERE external_system='erp' AND external_id=?", message.orderId);
      if (existing) return { id:existing.id,duplicate:true };
      const recipe = get('SELECT code FROM recipes WHERE code=?', message.recipe ?? '');
      requireThat(recipe,422,'El MES no tiene receta '+message.recipe+' para el artículo '+message.sku+'.');
      requireThat(Number.isInteger(message.quantity) && message.quantity > 0,422,'Cantidad de orden inválida.');
      const id = createOrder({ recipe:message.recipe,target:message.quantity },'erp');
      run("UPDATE orders SET status='released',external_system='erp',external_id=? WHERE id=?", message.orderId, id);
      for (const line of message.reservations ?? []) {
        requireThat(Number.isInteger(line.quantity) && line.quantity > 0,422,'Reserva inválida en '+line.lotId+'.');
        const lotId = 'ERP:'+line.lotId;
        const known = get('SELECT * FROM erp_lots WHERE lot_id=?', lotId);
        requireThat(!known || (known.sku === line.sku && known.uom === line.uom),422,'El lote '+line.lotId+' cambió de artículo o unidad.');
        if (!known) {
          run("INSERT INTO lots(id,material,kind,amount,uom) VALUES (?,?,'input',0,?)", lotId, line.sku, line.uom);
          run('INSERT INTO erp_lots VALUES (?,?,?,?)', lotId, line.lotId, line.sku, line.uom);
        }
        run('UPDATE lots SET amount=amount+? WHERE id=?', line.quantity, lotId);
        run(`INSERT INTO erp_reservations VALUES (?,?,?)
          ON CONFLICT(order_id,lot_id) DO UPDATE SET quantity=quantity+excluded.quantity`, id, lotId, line.quantity);
      }
      audit('erp','order.imported',id,{ erpOrder:message.orderId,event:message.id,sku:message.sku,quantity:message.quantity });
      return { id };
    });
  }

  // Genera production.progress.v1 cuando cambian los contadores de una orden del ERP (máximo cada 20 s en marcha).
  function queueProgress(now = clock()) {
    return atomic(() => {
      let queued = 0;
      for (const row of all("SELECT * FROM orders WHERE external_system='erp' AND status IN ('executing','executed')")) {
        const last = get('SELECT * FROM erp_progress WHERE order_id=?', row.id);
        const minutes = Math.max(last?.minutes ?? 0, Math.floor(runMs(row, now)/60_000));
        if (last && last.good === row.good && last.scrap === row.scrap && last.minutes === minutes) continue;
        if (last && row.status === 'executing' && now - last.sent_ms < 20_000) continue;
        if (!last && row.good + row.scrap === 0) continue;
        integrationEvent('production.progress.v1', row.id, now, { good:row.good,scrap:row.scrap,minutes });
        run(`INSERT INTO erp_progress VALUES (?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET
          good=excluded.good,scrap=excluded.scrap,minutes=excluded.minutes,sent_ms=excluded.sent_ms`,
          row.id,row.good,row.scrap,minutes,now);
        queued++;
      }
      return queued;
    });
  }

  // Eventos pendientes hacia el ERP, en orden de creación y ya traducidos al contrato del ERP.
  function erpPending(limit = 50) {
    return all(`SELECT e.*,o.external_id,d.attempts FROM integration_events e JOIN orders o ON o.id=e.order_id
      LEFT JOIN erp_deliveries d ON d.event_id=e.id
      WHERE o.external_system='erp' AND (d.status IS NULL OR d.status='failed')
      ORDER BY e.created_ms,e.rowid LIMIT ?`, limit).map(row => {
      const data = parse(row.payload);
      const body = { id:row.id,source:'kuajo-mes',orderId:row.external_id,at:new Date(row.created_ms).toISOString(),type:row.type };
      if (row.type === 'production.closed.v1') {
        const consumptions = data.consumptions.map(line => {
          const lot = get('SELECT * FROM erp_lots WHERE lot_id=?', line.lot_id);
          return lot ? { sku:lot.sku,lotId:lot.erp_lot,quantity:Math.round(line.quantity),uom:lot.uom } : null;
        }).filter(Boolean);
        Object.assign(body,{ good:data.good,scrap:data.scrap,minutes:data.minutes,batchId:data.batchId,
          disposition:data.disposition,consumptions });
      } else Object.assign(body,data);
      return { eventId:row.id,attempts:row.attempts ?? 0,body };
    });
  }

  function erpDelivered(eventId, ok, result) {
    run(`INSERT INTO erp_deliveries VALUES (?,?,1,?,?) ON CONFLICT(event_id) DO UPDATE SET
      status=excluded.status,attempts=attempts+1,updated_ms=excluded.updated_ms,result=excluded.result`,
      eventId, ok ? 'delivered' : 'failed', clock(), result ?? null);
  }

  function erpStatus() {
    return {
      orders:get("SELECT count(*) n FROM orders WHERE external_system='erp'").n,
      pending:get(`SELECT count(*) n FROM integration_events e JOIN orders o ON o.id=e.order_id
        LEFT JOIN erp_deliveries d ON d.event_id=e.id WHERE o.external_system='erp' AND (d.status IS NULL OR d.status='failed')`).n,
      failed:all(`SELECT d.event_id,e.type,e.order_id,d.attempts,d.result FROM erp_deliveries d
        JOIN integration_events e ON e.id=d.event_id WHERE d.status='failed' ORDER BY d.updated_ms DESC LIMIT 5`),
    };
  }

  // Cola de despacho por unidad para el puente de planta (lectura).
  function dispatch() {
    return all(`SELECT id,unit,recipe,recipe_version,target,status,batch_state,good,scrap,external_id,snapshot
      FROM orders WHERE status IN ('released','executing') ORDER BY unit,status DESC,created_ms,rowid`).map(row => {
      const { snapshot:recipe,...rest } = row;
      return { ...rest,plcRecipe:parse(recipe).parameters?.plc?.code ?? null };
    });
  }

  return { db, get, all, run, atomic, expire, snapshot, action, ingest, order,
    importErpOrder, queueProgress, erpPending, erpDelivered:(...args) => atomic(() => erpDelivered(...args)), erpStatus, dispatch,
    create(input,actor) {
      requireThat(roles[actor.role]?.includes('create'),403,'Solo supervisión puede crear órdenes.');
      return atomic(() => createOrder(input,actor.username));
    },
  };
}
