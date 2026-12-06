// Traductor PLC KUAJO_L1 (V3) → mensajes normalizados del MES (kuajo/mes/v1/<tipo>/<unidad>).
// Entrada: tags PLC de P1 o mensaje plc/estado validado por P3. Sondeo sugerido: 0,5–1 s.
const input = msg.payload || {};
const normalized = Object.hasOwn(input, 'lote_num');
const now = Date.now();
if (normalized && (msg.retain || input.disponible !== true || !Number.isSafeInteger(input.ts)
    || input.ts <= now - 30000 || input.ts > now + 3000)) {
    node.status({ fill:'red', shape:'ring', text:'Lectura P3 inválida o vencida' });
    return null;
}
const p = normalized ? {
    Lote_Num:input.lote_num, LoteListo:input.lote_listo, LoteCerrado:input.lote_cerrado,
    Marcha:input.marcha, LineaBot:input.linea_bot, N_Buenos:input.buenos, N_Rech:input.rechazos,
    N_Lote:input.n_lote, 'Receta.Codigo':input.receta, TT226:input.temperatura_c,
    W_Medido:input.linea_bot ? input.peso_g : input.peso_vasos_g ?? input.peso_g,
    FallaActiva:input.alarmas?.activa, Falla_TT:input.alarmas?.tt_alta, Falla_Robot:input.alarmas?.robot,
} : input;
const tag = name => name.split('.').reduce((o,k) => o == null ? undefined : o[k], p) ?? p[name];
const on = name => tag(name) === true || tag(name) === 1;
const num = name => Number(tag(name));
for (const required of ['LoteListo','Lote_Num','Marcha','N_Buenos','N_Rech','Receta.Codigo']) {
    if (tag(required) == null && !(required === 'Receta.Codigo' && normalized && !on('LoteListo'))) {
        node.status({ fill:'red', shape:'ring', text:'Falta el tag '+required }); return null;
    }
}
const s = context.get('s') || { lot:null, unit:null, active:false, held:false, stopSince:null, lastTel:0, seq:0 };
if (normalized && s.epoch === input.epoch && s.sampleAt >= input.ts) return null;
const out = [];
const id = () => 'plc-' + now.toString(36) + '-' + (++s.seq).toString(36) + '-' + Math.random().toString(36).slice(2,6);
const send = (type, unit, data) => out.push({ topic:'kuajo/mes/v1/' + type + '/' + unit,
    payload:{ v:1, id:id(), type, at:normalized ? input.ts : now, unit, ...data } });
const counts = { good:num('N_Buenos'), scrap:num('N_Rech') };
if (Object.values(counts).some(value => !Number.isSafeInteger(value) || value < 0 || value > 1000000)) {
    node.status({ fill:'red', shape:'ring', text:'Contadores PLC inválidos' });
    return null;
}
const recipe = 'Y' + Math.trunc(num('Receta.Codigo'));
const unitNow = on('LineaBot') || recipe === 'Y3' ? 'U-233' : 'U-232';
const lotNum = Math.trunc(num('Lote_Num'));
const lotSize = normalized ? ({Y1:12,Y2:8,Y3:12})[recipe] :
    (Number.isFinite(num('Receta.VasosLote')) ? Math.trunc(num('Receta.VasosLote')) : undefined);
const nLote = Number.isFinite(num('N_Lote')) ? num('N_Lote') : s.lastCounts ? s.lastCounts.good + s.lastCounts.scrap : 0;

function finish(reason, final = s.lastCounts || { good:0, scrap:0 }) {
    // Fin del lote anterior: completo si alcanzó el tamaño de lote o el PLC marcó LoteCerrado; si no, abortado.
    const done = reason === 'cerrado' || (s.size && s.lastTotal >= s.size);
    if (done && final.good + final.scrap > 0) send('batch', s.unit, { event:'completed', ...final });
    else send('batch', s.unit, { event:'aborted', reason:'Lote interrumpido en el PLC', ...(final.good + final.scrap > 0 ? final : {}) });
    s.active = false; s.held = false; s.stopSince = null;
}

// 1) Cierre del lote en curso
const sameLot = lotNum === s.lot && (!normalized || (input.epoch === s.epoch && input.lote_id === s.lotId));
if (s.active) {
    if (!sameLot) finish('nuevo lote');
    else if (on('LoteCerrado')) finish('cerrado', counts);
    else if (!on('LoteListo')) finish('descargado');
}
// 2) Inicio de un lote nuevo (Lote_Num identifica el lote cargado con HMI_CargarLote)
if (!s.active && on('LoteListo') && !on('LoteCerrado') && !sameLot) {
    s.lot = lotNum; s.unit = unitNow; s.size = lotSize; s.active = true; s.held = false; s.lastCounts = null;
    s.lotId = normalized ? input.lote_id : null;
    send('batch', s.unit, { event:'started', recipe, ...(lotSize ? { target:lotSize } : {}) });
}
// 3) Detenciones durante el lote (con 3 s de tolerancia al arranque)
if (s.active) {
    s.lastCounts = counts; s.lastTotal = nLote;
    const running = on('Marcha') && !on('FallaActiva');
    if (!running) s.stopSince = s.stopSince ?? now; else s.stopSince = null;
    if (!running && !s.held && now - s.stopSince >= 3000) {
        const reason = on('Falla_TT') ? 'Falla de temperatura TT-226' : on('Falla_Robot') ? 'Falla del robot de picking'
            : on('FallaActiva') ? 'Falla activa en el PLC' : 'Línea detenida desde HMI';
        send('batch', s.unit, { event:'held', reason }); s.held = true;
    } else if (running && s.held) { send('batch', s.unit, { event:'resumed' }); s.held = false; }
}
// 4) Telemetría cada 2 s de la unidad activa (o de la última usada)
if (now - s.lastTel >= 2000) {
    s.lastTel = now;
    const unit = s.active ? s.unit : unitNow;
    const fault = on('FallaActiva');
    const data = { status: fault ? 'down' : s.active && on('Marcha') ? 'running' : 'available' };
    if (tag('TT226') != null && Number.isFinite(num('TT226'))) data.temperature = Math.round(num('TT226') * 100) / 100;
    if (num('W_Medido') > 0) data.weight = Math.round(num('W_Medido') * 10) / 10;
    if (fault) data.alarm = on('Falla_TT') ? 'Falla TT-226' : on('Falla_Robot') ? 'Falla robot' : 'Falla activa';
    if (s.active) Object.assign(data, s.lastCounts);
    send('telemetry', unit, data);
}
if (normalized) { s.epoch = input.epoch; s.sampleAt = input.ts; }
context.set('s', s);
node.status({ fill:s.active?'green':'grey', shape:'dot', text:(s.active ? 'Lote ' + s.lot + ' ' + s.unit + (s.held ? ' (detenido)' : '') : 'Sin lote') });
return [out];
