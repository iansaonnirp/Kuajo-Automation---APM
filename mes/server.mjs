import { createServer as httpServer } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DomainError, digest, openStore, requireThat, roles } from './domain.mjs';
import { actionInput, envelope, loginInput, orderInput } from './messages.mjs';
import { simulate } from './simulation.mjs';
import { createErpBridge } from './erp-bridge.mjs';

const api = '/api/v1';
const assets = {
  '/': ['text/html; charset=utf-8','./public/index.html'],
  '/app.js': ['text/javascript; charset=utf-8','./public/app.js'],
  '/styles.css': ['text/css; charset=utf-8','./public/styles.css'],
  '/brand/mark.svg': ['image/svg+xml','../Marca_Kuajo/01_logo/svg/kuajo-simbolo-color.svg'],
  '/brand/ico-mes.svg': ['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-mes.svg'],
  '/brand/ico-kpi.svg': ['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-kpi.svg'],
  '/brand/ico-scada.svg': ['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-scada.svg'],
  '/brand/ico-trace.svg': ['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-trazabilidad.svg'],
  '/brand/ico-quality.svg': ['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-inocuidad.svg'],
  '/brand/ico-recipe.svg': ['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-fermentacion.svg'],
  '/brand/bricolage.woff2': ['font/woff2','../Marca_Kuajo/03_tipografia/bricolage-grotesque-latin-wght-normal.woff2'],
  '/brand/plex.woff2': ['font/woff2','../Marca_Kuajo/03_tipografia/ibm-plex-sans-latin-wght-normal.woff2'],
  '/brand/mono.woff2': ['font/woff2','../Marca_Kuajo/03_tipografia/ibm-plex-mono-latin-500-normal.woff2'],
};
const accounts = {
  supervisor: { role:'supervisor',name:'Supervisión' },
  operador: { role:'operador',name:'Operación' },
  calidad: { role:'calidad',name:'Control de calidad' },
};
const minutes = 60_000;
const loopback = host => ['127.0.0.1','::1','localhost'].includes(host ?? '127.0.0.1');
const equal = (left,right) => timingSafeEqual(Buffer.from(digest(left),'hex'),Buffer.from(digest(right),'hex'));

function json(response, code, data) {
  response.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  response.end(JSON.stringify(data));
}

async function body(request) {
  requireThat(/^application\/json(?:\s*;|\s*$)/i.test(request.headers['content-type'] ?? ''),
    415,'Usa application/json.');
  requireThat(Number(request.headers['content-length'] ?? 0) <= 8192,413,'Mensaje demasiado grande.');
  const parts = [];
  let count = 0;
  for await (const part of request) {
    count += part.length;
    requireThat(count <= 8192,413,'Mensaje demasiado grande.');
    parts.push(part);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new DomainError(400,'El cuerpo no es JSON válido.');
  }
}

export function createMes(options = {}) {
  const mode = options.mode ?? 'simulation';
  requireThat(['simulation','observer'].includes(mode),500,'Modo MES no válido.');
  // Fuera del equipo local el modo observación exige TLS. En 127.0.0.1 (laboratorio) basta el token.
  requireThat(mode === 'simulation' || ((options.tls || loopback(options.host)) && (options.bridgeToken?.length ?? 0)>=32),
    500,'El modo observación requiere TLS (o escuchar en 127.0.0.1) y un token de adaptador de al menos 32 caracteres.');
  const store = openStore(options.dbPath ?? ':memory:',mode);
  const secure = Boolean(options.tls);
  const credentials = new Map(Object.entries(accounts).map(([username,account]) => {
    const password = options.passwords?.[username] ?? (mode === 'simulation' ? 'kuajo-demo' : '');
    requireThat(password.length >= (mode==='simulation' ? 8 : 16),500,'Contraseña de cuenta ausente o insuficiente.');
    const salt = randomBytes(16);
    return [username,{...account,salt,hash:scryptSync(password,salt,64)}];
  }));
  const dummy = credentials.values().next().value;
  const streams = new Map();
  const attempts = new Map();
  const tick = mode === 'simulation' ? simulate(store) : null;
  const erp = options.erp?.url ? createErpBridge(store,options.erp) : null;
  const sessionTtl = 8*60*minutes;
  const cookie = (token,maxAge) => `kuajo_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure?'; Secure':''}`;
  const origin = () => options.origin ?? `${secure?'https':'http'}://${options.host ?? '127.0.0.1'}:${server.address()?.port ?? options.port ?? 4310}`;
  const notify = message => {
    for (const [res,token] of streams) {
      if (!store.get('SELECT 1 FROM sessions WHERE hash=? AND expires_ms>?',token,Date.now())) {
        res.end();
        streams.delete(res);
      } else if (res.writableLength < 65536) {
        res.write(message);
      } else {
        res.end();
        streams.delete(res);
      }
    }
  };
  const refresh = () => notify('event: refresh\ndata: {}\n\n');
  function session(request) {
    const token = /(?:^|;\s*)kuajo_session=([0-9a-f]{64})(?:;|$)/.exec(request.headers.cookie ?? '')?.[1];
    const hash = token ? digest(token) : '';
    const row = store.get('SELECT * FROM sessions WHERE hash=? AND expires_ms>?',hash,Date.now());
    requireThat(row && Object.hasOwn(accounts,row.username),401,'Inicia sesión para continuar.');
    return { ...accounts[row.username],username:row.username,hash };
  }

  async function handle(request,response) {
    response.setHeader('X-Content-Type-Options','nosniff');
    response.setHeader('Referrer-Policy','no-referrer');
    response.setHeader('X-Frame-Options','DENY');
    response.setHeader('Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
    if (secure) response.setHeader('Strict-Transport-Security','max-age=31536000');
    try {
      const base = new URL(origin());
      requireThat(request.headers.host === base.host,421,'Host desconocido.');
      const path = new URL(request.url,base).pathname;
      const method = request.method;
      if (method==='GET' && Object.hasOwn(assets,path)) {
        const [type,assetPath] = assets[path];
        response.writeHead(200,{'Content-Type':type});
        response.end(readFileSync(new URL(assetPath,import.meta.url)));
        return;
      }
      if (method==='GET' && path===api+'/health') {
        return json(response,200,{ status:'ok',mode,version:1 });
      }
      if (method==='POST' && path===api+'/integrations/node-red/events') {
        requireThat(mode==='observer' && equal(request.headers.authorization ?? '', 'Bearer '+options.bridgeToken),
          403,'Adaptador fuera de perfil o sin credenciales.');
        const event = envelope(await body(request));
        requireThat(['telemetry','batch'].includes(event.type),403,'Este enlace admite telemetría y eventos de lote.');
        const result = store.ingest(event,'node-red');
        refresh();
        return json(response,200,result);
      }
      if (method==='GET' && path===api+'/integrations/node-red/orders') {
        requireThat(mode==='observer' && equal(request.headers.authorization ?? '', 'Bearer '+options.bridgeToken),
          403,'Adaptador fuera de perfil o sin credenciales.');
        return json(response,200,store.dispatch());
      }
      requireThat(path.startsWith(api+'/'),404,'Ruta desconocida.');
      if (method==='POST') requireThat(request.headers.origin === base.origin,403,'Origen de solicitud no permitido.');
      if (method==='POST' && path===api+'/login') {
        const source = request.socket.remoteAddress ?? 'local';
        const now = Date.now();
        const window = attempts.get(source);
        requireThat(!window || window.until <= now || window.failed < 8,429,'Demasiados intentos. Espera un minuto.');
        const { username,password } = loginInput(await body(request));
        const account = credentials.get(username);
        const candidate = scryptSync(password,(account ?? dummy).salt,64);
        if (!timingSafeEqual(candidate,(account ?? dummy).hash) || !account) {
          const failed = window?.until > now ? window : { until:now+minutes,failed:0 };
          attempts.set(source,{ ...failed,failed:failed.failed+1 });
          throw new DomainError(401,'Usuario o contraseña incorrectos.');
        }
        attempts.delete(source);
        const token = randomBytes(32).toString('hex');
        store.atomic(() => {
          store.run('DELETE FROM sessions WHERE expires_ms<=?',now);
          store.run('INSERT INTO sessions VALUES (?,?,?)',digest(token),username,now+sessionTtl);
        });
        response.setHeader('Set-Cookie',cookie(token,sessionTtl/1000));
        return json(response,200,{ username,role:account.role,name:account.name,permissions:roles[account.role] });
      }
      const actor = session(request);
      if (method==='POST' && path===api+'/logout') {
        store.run('DELETE FROM sessions WHERE hash=?',actor.hash);
        response.setHeader('Set-Cookie',cookie('',0));
        refresh();
        return json(response,200,{ ok:true });
      }
      if (method==='GET' && path===api+'/session') {
        return json(response,200,{ username:actor.username,role:actor.role,name:actor.name,permissions:roles[actor.role] });
      }
      if (method==='GET' && path===api+'/snapshot') {
        const state = store.snapshot();
        if (erp) state.integration = { erp:erp.status() };
        if (actor.role !== 'supervisor') state.audit = [];
        return json(response,200,state);
      }
      if (method==='GET' && path===api+'/events') {
        requireThat(streams.size < 30,503,'Se alcanzó el límite de conexiones en vivo.');
        response.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});
        response.write('event: refresh\ndata: {}\n\n');
        streams.set(response,actor.hash);
        response.on('close',()=>streams.delete(response));
        return;
      }
      if (method==='POST' && path===api+'/orders') {
        const id = store.create(orderInput(await body(request)),actor);
        refresh();
        return json(response,201,{ id });
      }
      const action = /^\/api\/v1\/orders\/(OP-[A-F0-9]{8})\/([a-z]+)$/.exec(path);
      if (method==='POST' && action) {
        const [,id,name] = action;
        const result = store.action(id,name,actionInput(name,await body(request)),actor);
        refresh();
        return json(response,result.pending?202:200,result);
      }
      return json(response,404,{ error:'Ruta desconocida.' });
    } catch (error) {
      if (response.destroyed) return;
      if (error instanceof DomainError) return json(response,error.status,{ error:error.message });
      console.error(error);
      return json(response,500,{ error:'Hubo un error interno. La operación no se completó.' });
    }
  }
  const server = secure ? httpsServer(options.tls,handle) : httpServer(handle);
  server.requestTimeout = 15_000;
  let counter = 0;
  const timer = options.autoTick === false ? undefined : setInterval(() => {
    try {
      if (tick) {
        tick();
        if (++counter%3 === 0) refresh();
      } else {
        for (const [address,attempt] of attempts) if (attempt.until <= Date.now()) attempts.delete(address);
        refresh();
      }
    } catch (error) {
      console.error('MES:',error);
    }
  },1000).unref();
  const erpTimer = erp && options.autoTick !== false ? setInterval(() => erp.sync().then(refresh), options.erp.intervalMs ?? 5000).unref() : undefined;
  return { server,store,tick,erp,stop() {
    clearInterval(timer);
    clearInterval(erpTimer);
    for (const stream of streams.keys()) stream.end();
    server.close();
    store.db.close();
  } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const mode = process.env.MES_MODE ?? 'simulation';
  const host = process.env.MES_HOST ?? '127.0.0.1';
  const port = Number(process.env.MES_PORT ?? 4310);
  if (mode === 'simulation' && host !== '127.0.0.1') throw new Error('La simulación se sirve únicamente en 127.0.0.1.');
  if (process.env.ERP_URL && !/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(process.env.ERP_URL)) {
    throw new Error('ERP_URL debe usar HTTPS fuera de 127.0.0.1.');
  }
  const tls = process.env.MES_TLS_KEY && process.env.MES_TLS_CERT ? {
    key:readFileSync(process.env.MES_TLS_KEY),cert:readFileSync(process.env.MES_TLS_CERT),minVersion:'TLSv1.2',
  } : undefined;
  const app = createMes({
    host,port,mode,tls,origin:process.env.MES_ORIGIN,bridgeToken:process.env.MES_BRIDGE_TOKEN,
    dbPath:process.env.MES_DB ?? fileURLToPath(new URL(`./data/${mode}.sqlite`,import.meta.url)),
    erp:process.env.ERP_URL ? { url:process.env.ERP_URL,token:process.env.ERP_MES_TOKEN } : undefined,
    passwords:Object.fromEntries(Object.keys(accounts).map(username => [username,process.env['MES_PASSWORD_'+username.toUpperCase()]])),
  });
  app.server.listen(port,host,()=>console.log(`Kuajo MES · ${process.env.MES_ORIGIN ?? `${tls?'https':'http'}://${host}:${port}`}`));
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>app.stop());
}
