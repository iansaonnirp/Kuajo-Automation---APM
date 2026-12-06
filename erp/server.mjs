import { createServer as http } from 'node:http';
import { createServer as https } from 'node:https';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check, ErpError, hash, openErp, permissions } from './domain.mjs';
import { actionInput, login, plantEvent } from './contracts.mjs';

const prefix='/api/v1';
const accounts={
  administrador:'Administración',planeador:'Planeación',compras:'Compras',
  almacen:'Almacén',ventas:'Ventas',finanzas:'Finanzas',
};
const staticAssets={
  '/':['text/html; charset=utf-8','./public/index.html'],
  '/app.js':['text/javascript; charset=utf-8','./public/app.js'],
  '/styles.css':['text/css; charset=utf-8','./public/styles.css'],
  '/brand/base.css':['text/css; charset=utf-8','../mes/public/styles.css'],
  '/brand/mark.svg':['image/svg+xml','../Marca_Kuajo/01_logo/svg/kuajo-simbolo-color.svg'],
  '/brand/kpi.svg':['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-kpi.svg'],
  '/brand/erp.svg':['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-erp.svg'],
  '/brand/trace.svg':['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-trazabilidad.svg'],
  '/brand/mes.svg':['image/svg+xml','../Marca_Kuajo/05_iconos/kuajo-icono-mes.svg'],
  '/brand/bricolage.woff2':['font/woff2','../Marca_Kuajo/03_tipografia/bricolage-grotesque-latin-wght-normal.woff2'],
  '/brand/plex.woff2':['font/woff2','../Marca_Kuajo/03_tipografia/ibm-plex-sans-latin-wght-normal.woff2'],
  '/brand/mono.woff2':['font/woff2','../Marca_Kuajo/03_tipografia/ibm-plex-mono-latin-500-normal.woff2'],
};
const life=8*3600_000;
const safeEqual=(a,b)=>timingSafeEqual(Buffer.from(hash(a),'hex'),Buffer.from(hash(b),'hex'));
function reply(res,status,body) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(body));
}
async function read(req) {
  check(/^application\/json(?:\s*;|\s*$)/i.test(req.headers['content-type']??''),'Usa application/json.',415);
  check(Number(req.headers['content-length']??0)<=131072,'Cuerpo demasiado grande.',413);
  const buffers=[];
  let size=0;
  for await(const part of req) {
    size+=part.length;
    check(size<=131072,'Cuerpo demasiado grande.',413);
    buffers.push(part);
  }
  try { return JSON.parse(Buffer.concat(buffers).toString('utf8')); }
  catch { throw new ErpError(400,'JSON inválido.'); }
}

export function createErp(options={}) {
  const external=options.mode==='integration';
  check(!options.mode||['demo','integration'].includes(options.mode),'Modo ERP inválido.',500);
  // En 127.0.0.1 (laboratorio, mismo equipo que el MES) la integración puede ir sin TLS; fuera de él exige HTTPS.
  const local=['127.0.0.1','::1','localhost'].includes(options.host??'127.0.0.1');
  check(!external||((options.tls||local)&&(options.token?.length??0)>=32),'Integración requiere HTTPS (o 127.0.0.1) y token dedicado.',500);
  const credentials=new Map(Object.keys(accounts).map(username=>{
    const pass=options.passwords?.[username]??(external?'':'kuajo-erp-demo');
    check(pass.length>=(external?16:10)&&pass.length<=200,'Contraseña de cuenta ausente o insuficiente.',500);
    const salt=randomBytes(16);
    return [username,{salt,key:scryptSync(pass,salt,64)}];
  }));
  const dummy=credentials.values().next().value;
  const attempts=new Map();
  const store=openErp(options.path,{seed:!external||options.seed===true});
  const secure=Boolean(options.tls);
  const cookie=(value,time)=>`kuajo_erp=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${time}${secure?'; Secure':''}`;
  const origin=()=>options.origin??`${secure?'https':'http'}://${options.host??'127.0.0.1'}:${server.address()?.port??options.port??4320}`;
  const profile=username=>({username,role:username,name:accounts[username],permissions:permissions[username]});
  function session(req) {
    const token=/(?:^|;\s*)kuajo_erp=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie??'')?.[1];
    const key=token?hash(token):'';
    const row=store.get('SELECT * FROM sessions WHERE hash=? AND expires>?',key,Date.now());
    check(row&&Object.hasOwn(accounts,row.username),'Inicia sesión para continuar.',401);
    return { ...profile(row.username),key };
  }
  async function handle(req,res) {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if(secure) res.setHeader('Strict-Transport-Security','max-age=31536000');
    try {
      const base=new URL(origin());
      check(req.headers.host===base.host,'Host desconocido.',421);
      const path=new URL(req.url,base).pathname;
      if(req.method==='GET'&&Object.hasOwn(staticAssets,path)) {
        const [mime,file]=staticAssets[path];
        res.writeHead(200,{'Content-Type':mime});
        return res.end(readFileSync(new URL(file,import.meta.url)));
      }
      if(req.method==='GET'&&path===prefix+'/health') return reply(res,200,{mode:external?'integration':'demo'});
      if(path.startsWith(prefix+'/integrations/mes/')) {
        check(external&&safeEqual(req.headers.authorization??'','Bearer '+options.token),'Adaptador sin acceso.',403);
        if(req.method==='GET'&&path===prefix+'/integrations/mes/outbox') return reply(res,200,store.outbox());
        if(req.method==='POST'&&path===prefix+'/integrations/mes/events') return reply(res,200,store.event(plantEvent(await read(req))));
        const ack=/\/outbox\/(EV-[A-F0-9-]+)\/ack$/.exec(path);
        if(req.method==='POST'&&ack) {
          store.acknowledge(ack[1]);
          return reply(res,200,{acknowledged:true});
        }
      }
      check(path.startsWith(prefix+'/'),'Ruta desconocida.',404);
      if(req.method==='POST') check(req.headers.origin===base.origin,'Origen no permitido.',403);
      if(req.method==='POST'&&path===prefix+'/login') {
        const source=req.socket.remoteAddress??'local', time=Date.now();
        for(const [address,entry] of attempts) if(entry.until<=time) attempts.delete(address);
        const attempt=attempts.get(source);
        check(!attempt||attempt.count<8,'Demasiados intentos. Espera un minuto.',429);
        const {username,password}=login(await read(req));
        const cred=credentials.get(username);
        const equal=timingSafeEqual(scryptSync(password,(cred??dummy).salt,64),(cred??dummy).key);
        if(!equal||!cred) {
          attempts.set(source,{until:attempt?.until??time+60_000,count:(attempt?.count??0)+1});
          throw new ErpError(401,'Usuario o contraseña incorrectos.');
        }
        attempts.delete(source);
        const token=randomBytes(32).toString('hex');
        store.atomic(()=>{
          store.run('DELETE FROM sessions WHERE expires<=?',time);
          store.run('INSERT INTO sessions VALUES(?,?,?)',hash(token),username,time+life);
        });
        res.setHeader('Set-Cookie',cookie(token,life/1000));
        return reply(res,200,profile(username));
      }
      const user=session(req);
      if(req.method==='GET'&&path===prefix+'/session') return reply(res,200,profile(user.username));
      if(req.method==='GET'&&path===prefix+'/snapshot') return reply(res,200,store.snapshot(user.role));
      if(req.method==='POST'&&path===prefix+'/logout') {
        store.run('DELETE FROM sessions WHERE hash=?',user.key);
        res.setHeader('Set-Cookie',cookie('',0));
        return reply(res,200,{ok:true});
      }
      const action=/^\/api\/v1\/actions\/([a-zA-Z]+)$/.exec(path)?.[1];
      if(req.method==='POST'&&action) {
        const requestId=req.headers['idempotency-key'];
        check(requestId===undefined||(typeof requestId==='string'&&/^[a-zA-Z0-9-]{8,100}$/.test(requestId)),
          'Clave de operación inválida.',400);
        const input=actionInput(action,await read(req));
        // En integración solo se simulan subensambles sin receta MES; el resto lo ejecuta el MES.
        check(!external||action!=='simulate'||!store.get('SELECT i.recipe FROM docs d JOIN items i ON i.sku=d.sku WHERE d.id=?',input.id)?.recipe,
          'Esta orden la ejecuta el MES; la simulación solo aplica a subensambles sin receta.',403);
        return reply(res,200,store.perform(action,input,user,requestId));
      }
      return reply(res,404,{error:'Ruta desconocida.'});
    } catch(error) {
      if(res.destroyed) return;
      if(error instanceof ErpError) return reply(res,error.status,{error:error.message});
      console.error(error);
      return reply(res,500,{error:'La operación no se completó.'});
    }
  }
  const server=secure?https(options.tls,handle):http(handle);
  server.requestTimeout=15_000;
  return {server,store,stop(){server.close();store.db.close();}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const mode=process.env.ERP_MODE??'demo',host=process.env.ERP_HOST??'127.0.0.1',port=Number(process.env.ERP_PORT??4320);
  check(mode!=='demo'||host==='127.0.0.1','La demo escucha únicamente en 127.0.0.1.',500);
  const tls=process.env.ERP_TLS_KEY&&process.env.ERP_TLS_CERT?
    {key:readFileSync(process.env.ERP_TLS_KEY),cert:readFileSync(process.env.ERP_TLS_CERT),minVersion:'TLSv1.2'}:undefined;
  const app=createErp({mode,host,port,tls,origin:process.env.ERP_ORIGIN,token:process.env.ERP_MES_TOKEN,seed:process.env.ERP_SEED==='demo',
    path:process.env.ERP_DB??fileURLToPath(new URL(`./data/${mode}.sqlite`,import.meta.url)),
    passwords:Object.fromEntries(Object.keys(accounts).map(a=>[a,process.env['ERP_PASSWORD_'+a.toUpperCase()]])),
  });
  app.server.listen(port,host,()=>console.log('Kuajo ERP · '+(process.env.ERP_ORIGIN??`${tls?'https':'http'}://${host}:${port}`)));
  for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>app.stop());
}
