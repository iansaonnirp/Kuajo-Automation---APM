import { check } from './domain.mjs';

const text=(max=100)=>value=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const key=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:-]{1,120}$/.test(value);
const integer=(min,max)=>value=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const qty=integer(1,1_000_000), nonnegative=integer(0,1_000_000_000);
const price=integer(0,1_000_000_000), tax=integer(0,10000);
const oneOf=(...list)=>value=>list.includes(value);
const date=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const instant=value=>typeof value==='string'&&value.endsWith('Z')&&Number.isFinite(Date.parse(value));

export function fields(data,required,optional={}) {
  check(data&&typeof data==='object'&&!Array.isArray(data),'Se esperaba un objeto JSON.',400);
  for(const [field,valid] of Object.entries(required)) check(Object.hasOwn(data,field)&&valid(data[field]),'Campo inválido: '+field,400);
  for(const name of Object.keys(data)) if(!Object.hasOwn(required,name)) {
    check(Object.hasOwn(optional,name)&&optional[name](data[name]),'Campo inesperado o inválido: '+name,400);
  }
  return data;
}

export const login=data=>fields(data,{username:key,password:text(200)});
const order={sku:key,qty,due:date};
const trade={...order,partner:key};
const priced={price,tax};
const bomLine=line=>fields(line,{component:key,qty});
const unique=(list,identity)=>new Set(list.map(identity)).size===list.length;

export function actionInput(action,value) {
  switch(action) {
    case 'approve': case 'confirm': case 'release': case 'simulate': return fields(value,{id:key});
    case 'mrp': return fields(value,{due:date});
    case 'production': case 'request': return fields(value,order);
    case 'quote': return fields(value,trade,priced);
    case 'sale': case 'purchase': return Object.hasOwn(value??{},'id')?fields(value,{id:key}):
      fields(value,trade,priced);
    case 'supplierQuote': return fields(value,{id:key,partner:key,...priced});
    case 'receive': return fields(value,{id:key,qty,lot:key});
    case 'ship': return fields(value,{id:key,qty});
    case 'vendorBill': return fields(value,{id:key,number:key,qty,...priced});
    case 'pay': return fields(value,{id:key,amount:integer(1,1_000_000_000)});
    case 'bank': return fields(value,{id:key,reference:key,amount:integer(1,1_000_000_000)});
    case 'adjust': return fields(value,{id:key,count:integer(0,1_000_000),reason:text(160)});
    case 'item': return fields(value,{sku:key,name:text(),kind:oneOf('raw','assembly','finished'),uom:key,
      standard:price,minimum:integer(0,1_000_000),method:oneOf('average','fifo'),price},{recipe:key});
    case 'partner': return fields(value,{kind:oneOf('customer','supplier'),name:text(),creditDays:integer(0,180)});
    case 'bom': {
      const result=fields(value,{sku:key,routing:text(200),minutes:integer(0,1440),rate:price,
        lines:x=>Array.isArray(x)&&x.length>0&&x.length<=40&&x.every(bomLine)});
      check(unique(result.lines,line=>line.component),'El componente está repetido.',400);
      return result;
    }
    default: check(false,'Acción desconocida.',404);
  }
}

const parts={sku:key,lotId:key,quantity:qty,uom:key};
const counters={good:nonnegative,scrap:nonnegative,minutes:nonnegative};
export function plantEvent(data) {
  const common={id:key,source:key,orderId:key,at:instant};
  if(data?.type==='production.material.consumed.v1') return fields(data,{...common,type:oneOf(data.type),...parts});
  if(data?.type==='production.progress.v1') return fields(data,{...common,type:oneOf(data.type),...counters});
  const result=fields(data,{...common,type:oneOf('production.closed.v1'),...counters,batchId:key,
    disposition:oneOf('released','quarantine','rejected'),
    consumptions:x=>Array.isArray(x)&&x.length<=1000&&x.every(line=>fields(line,parts))});
  check(unique(result.consumptions,line=>line.sku+'|'+line.lotId),'El cierre repite un lote de consumo.',400);
  return result;
}
