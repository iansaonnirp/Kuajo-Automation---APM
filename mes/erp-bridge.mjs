// Adaptador MES → ERP del contrato erp/integrations/MES.md.
//  - Lee GET /integrations/mes/outbox, crea la orden de nivel 3 (idempotente) y confirma con /ack.
//  - Envía en orden los eventos del MES: consumos, avance y cierre (POST /integrations/mes/events).
//  Un evento rechazado por el ERP (4xx) detiene la cola hasta reconciliarlo; los errores de red se reintentan.
export function createErpBridge(store, { url, token, fetch:request = globalThis.fetch, clock = Date.now } = {}) {
  if (!url || !token || token.length < 32) throw new Error('El adaptador ERP requiere ERP_URL y un token de 32 caracteres o más.');
  const base = url.replace(/\/+$/,'') + '/api/v1/integrations/mes';
  const state = { connected:false, lastSync:null, error:null, imported:0, delivered:0 };
  const headers = { authorization:'Bearer '+token, 'content-type':'application/json' };
  let busy = false;

  async function call(method, path, body) {
    const response = await request(base+path, { method, headers, body:body === undefined ? undefined : JSON.stringify(body),
      signal:AbortSignal.timeout(8000) });
    const data = await response.json().catch(() => ({}));
    return { status:response.status, ok:response.ok, data };
  }

  async function pull() {
    const outbox = await call('GET','/outbox');
    if (!outbox.ok) throw new Error('ERP outbox '+outbox.status+': '+(outbox.data.error ?? ''));
    for (const message of outbox.data) {
      if (message?.type !== 'production.order.released.v1') continue;
      try {
        const result = store.importErpOrder(message);
        if (!result.duplicate) state.imported++;
      } catch (error) {
        state.error = 'Orden '+message.orderId+': '+error.message;
        continue;                       // sin acuse: el ERP la reofrece cuando se corrija la receta o la reserva
      }
      const ack = await call('POST','/outbox/'+encodeURIComponent(message.id)+'/ack',{});
      if (!ack.ok) throw new Error('Acuse '+message.id+' rechazado ('+ack.status+')');
    }
  }

  async function push() {
    store.queueProgress(clock());
    for (const { eventId, body } of store.erpPending()) {
      const sent = await call('POST','/events',body);
      if (sent.ok) {
        store.erpDelivered(eventId,true,JSON.stringify(sent.data));
        state.delivered++;
        continue;
      }
      store.erpDelivered(eventId,false,sent.status+' '+(sent.data.error ?? ''));
      if (sent.status >= 400 && sent.status < 500) {
        state.error = body.type+' '+body.orderId+': '+(sent.data.error ?? sent.status);
        return;                         // conserva el orden: los siguientes eventos esperan la reconciliación
      }
      throw new Error('ERP '+sent.status);
    }
  }

  const status = () => ({ ...state, ...store.erpStatus() });

  async function sync() {
    if (busy) return status();
    busy = true;
    try {
      state.error = null;
      await pull();
      await push();
      state.connected = true;
    } catch (error) {
      state.connected = false;
      state.error = error.cause?.code ?? error.message;
    } finally {
      state.lastSync = clock();
      busy = false;
    }
    return status();
  }

  return { sync, status };
}
