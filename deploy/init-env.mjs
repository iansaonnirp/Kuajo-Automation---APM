import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const origin = new URL(process.argv[2] ?? '');
if (origin.protocol!=='https:' || !/^[a-z0-9-]+\.alwaysdata\.net$/.test(origin.hostname)
    || origin.href!==origin.origin+'/') {
  throw new Error('Indica el origen HTTPS de tu cuenta alwaysdata, sin ruta.');
}
const privateDir=join(homedir(),'.kuajo');
mkdirSync(privateDir,{mode:0o700,recursive:true});
const secret=()=>randomBytes(24).toString('hex');
const values={
  KUAJO_ORIGIN:origin.origin,
  KUAJO_DATA_DIR:join(privateDir,'data'),
  ERP_SEED:'demo',
  MES_BRIDGE_TOKEN:secret(),
  ERP_MES_TOKEN:secret(),
};
for (const name of [
  'MES_PASSWORD_SUPERVISOR','MES_PASSWORD_OPERADOR','MES_PASSWORD_CALIDAD',
  'ERP_PASSWORD_ADMINISTRADOR','ERP_PASSWORD_PLANEADOR','ERP_PASSWORD_COMPRAS',
  'ERP_PASSWORD_ALMACEN','ERP_PASSWORD_VENTAS','ERP_PASSWORD_FINANZAS',
]) values[name]=secret();
const envPath=join(privateDir,'alwaysdata.env');
writeFileSync(envPath,Object.entries(values).map(([key,value])=>key+'='+JSON.stringify(value)).join('\n')+'\n',
  {mode:0o600,flag:'wx'});
console.log('Configuración privada creada en '+envPath);
