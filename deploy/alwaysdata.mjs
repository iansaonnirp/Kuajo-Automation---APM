import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { createErp } from '../erp/server.mjs';
import { createMes } from '../mes/server.mjs';

const routes = {
  mes: { '/':'../mes/public/index.html', '/app.js':'../mes/public/app.js', '/styles.css':'../mes/public/styles.css' },
  erp: { '/':'../erp/public/index.html', '/app.js':'../erp/public/app.js', '/brand/base.css':'../mes/public/styles.css' },
};
const contentTypes = {
  html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8', css:'text/css; charset=utf-8',
};

function internalFetch(app, origin) {
  return async (input, options) => new Promise(resolve => {
    const url = new URL(input);
    const req = Readable.from(options.body === undefined ? [] : [Buffer.from(options.body)]);
    Object.assign(req, {
      method:options.method, url:url.pathname+url.search, socket:{remoteAddress:'127.0.0.1'},
      headers:{...options.headers,host:new URL(origin).host},
    });
    app.server.emit('request',req,{
      statusCode:200, setHeader() {},
      writeHead(status) { this.statusCode = status; },
      end(payload) { resolve(new Response(payload,{status:this.statusCode})); },
    });
  });
}

export function createCloud({origin, directory, mesPasswords, erpPasswords, bridgeToken, erpToken, seed=false}) {
  const site=new URL(origin);
  if (site.protocol!=='https:' || site.origin!==origin) throw new Error('KUAJO_ORIGIN debe ser un origen HTTPS sin ruta.');
  if (!directory) throw new Error('Configura KUAJO_DATA_DIR con una ruta privada persistente.');
  if (!bridgeToken || !erpToken || bridgeToken.length<32 || erpToken.length<32 || bridgeToken===erpToken) {
    throw new Error('Configura tokens distintos de al menos 32 caracteres para P3 y ERP–MES.');
  }
  if ([...Object.values(mesPasswords),...Object.values(erpPasswords)].some(value=>!value || value.length<16)) {
    throw new Error('Configura una contraseña de al menos 16 caracteres para cada cuenta.');
  }
  const erp=createErp({mode:'integration',host:'127.0.0.1',origin,token:erpToken,seed,
    path:join(directory,'erp.sqlite'),passwords:erpPasswords});
  const mes=createMes({mode:'observer',host:'127.0.0.1',origin,bridgeToken,
    dbPath:join(directory,'mes.sqlite'),passwords:mesPasswords,
    erp:{url:'http://127.0.0.1:4320',token:erpToken,fetch:internalFetch(erp,origin)}});
  const apps={erp,mes};
  const server=createServer((req,res)=>{
    const {pathname,search}=new URL(req.url,origin);
    if (req.headers.host!==site.host) { res.writeHead(421); return res.end(); }
    // alwaysdata elimina y construye esta cabecera en su proxy de entrada.
    if (req.headers['x-forwarded-proto']!=='https') { res.writeHead(403); return res.end('Usa HTTPS.'); }
    res.setHeader('Strict-Transport-Security','max-age=31536000');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
    if (pathname==='/' || pathname==='/mes' || pathname==='/erp') {
      res.writeHead(302,{ Location:pathname==='/'?'/mes/':pathname+'/' });
      return res.end();
    }
    const scope=/^\/(mes|erp)(\/.*)$/.exec(pathname);
    if (!scope) { res.writeHead(404); return res.end(); }
    const [,app,path]=scope;
    if (app==='erp' && path.startsWith('/api/v1/integrations/mes/')) {
      res.writeHead(404);
      return res.end();
    }
    const asset=Object.hasOwn(routes[app],path)?routes[app][path]:null;
    if (req.method==='GET' && asset) {
      const original=readFileSync(new URL(asset,import.meta.url),'utf8');
      const content=original.replace(/(["'])(\/(?:api\/|brand\/|styles\.css|app\.js))/g,'$1/'+app+'$2');
      res.writeHead(200,{'Content-Type':contentTypes[asset.split('.').at(-1)]});
      return res.end(content);
    }
    req.url=path+search;
    const setHeader=res.setHeader.bind(res);
    res.setHeader=(name,value)=>setHeader(name,name.toLowerCase()==='set-cookie'
      ? value.replace('Path=/;', 'Path=/'+app+'/;')+'; Secure' : value);
    apps[app].server.emit('request',req,res);
  });
  server.requestTimeout=15000;
  return { server, apps, stop() { server.close(); mes.stop(); erp.stop(); } };
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const env=process.env;
  const passwords=(app,roles)=>Object.fromEntries(roles.map(role=>[role,env[app+'_PASSWORD_'+role.toUpperCase()]]));
  const app=createCloud({
    origin:env.KUAJO_ORIGIN,directory:env.KUAJO_DATA_DIR,bridgeToken:env.MES_BRIDGE_TOKEN,
    erpToken:env.ERP_MES_TOKEN,seed:env.ERP_SEED==='demo',
    mesPasswords:passwords('MES',['supervisor','operador','calidad']),
    erpPasswords:passwords('ERP',['administrador','planeador','compras','almacen','ventas','finanzas']),
  });
  app.server.listen(Number(env.PORT),env.IP||env.HOST,()=>console.log('Kuajo en '+env.KUAJO_ORIGIN));
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>app.stop());
}
