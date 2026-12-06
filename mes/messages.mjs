import { requireThat } from './domain.mjs';

const text = (limit, empty = false) => x => typeof x === 'string' && x.length <= limit && (empty || x.trim().length > 0);
const number = (min,max,integer = false) => x => Number.isFinite(x) && x >= min && x <= max && (!integer || Number.isInteger(x));
const oneOf = (...values) => x => values.includes(x);
const key = x => typeof x === 'string' && /^[a-zA-Z0-9_.:-]{1,90}$/.test(x);
const count = number(0,1_000_000,true);
const timestamp = number(0,9e15,true);

export function fields(data, required, optional = {}) {
  requireThat(data && typeof data === 'object' && !Array.isArray(data),400,'Se esperaba un objeto JSON.');
  for (const [name,validate] of Object.entries(required)) {
    requireThat(Object.hasOwn(data,name) && validate(data[name]),400,'Campo inválido: '+name);
  }
  for (const name of Object.keys(data)) {
    if (Object.hasOwn(required,name)) continue;
    requireThat(Object.hasOwn(optional,name) && optional[name](data[name]),400,'Campo inesperado o inválido: '+name);
  }
  return data;
}

export const loginInput = data => fields(data,{ username:text(80),password:text(200) });
export const orderInput = data => fields(data,{ recipe:key,target:number(1,1_000_000,true) });

export function actionInput(name,data) {
  switch (name) {
    case 'start': case 'resume': case 'complete': case 'release': case 'close': return fields(data,{});
    case 'hold': case 'abort': return fields(data,{ note:text(160) });
    case 'reason': return fields(data,{ stop:key,note:text(160) });
    case 'consume': return fields(data,{ lot:key,quantity:number(0.001,1_000_000) });
    case 'count':
      fields(data,{ good:count,scrap:count,note:text(160) });
      requireThat(data.good + data.scrap > 0,400,'Ingresa un conteo mayor a cero.');
      return data;
    case 'inspect': return fields(data,{ point:key,value:number(-1000,1_000_000) },{ note:text(250,true) });
    case 'disposition': return fields(data,{ value:oneOf('released','rejected','quarantine'),note:text(250) });
    default: requireThat(false,404,'Acción desconocida.');
  }
}

export function envelope(data) {
  const common = { v:oneOf(1),id:key,at:timestamp,unit:key };
  if (data?.type === 'command.result') {
    return fields(data,{...common,type:oneOf('command.result'),command:key,accepted:oneOf(true,false)},{ reason:text(200) });
  }
  if (data?.type === 'batch') {
    // Evento de lote observado en el PLC: inicio, detención, reanudación, fin o aborto.
    const counted = Object.hasOwn(data,'good') || Object.hasOwn(data,'scrap');
    return fields(data,{
      ...common,type:oneOf('batch'),event:oneOf('started','held','resumed','completed','aborted'),
      ...(counted ? { good:count,scrap:count } : {}),
    },{ order:key,recipe:key,target:number(1,1_000_000,true),reason:text(160) });
  }
  const assigned = Object.hasOwn(data ?? {},'order');
  const counted = assigned || Object.hasOwn(data ?? {},'good') || Object.hasOwn(data ?? {},'scrap');
  return fields(data,{
    ...common,type:oneOf('telemetry'),status:oneOf('available','running','setup','down'),
    ...(assigned ? { order:key } : {}),
    ...(counted ? { good:count,scrap:count } : {}),
  },{ temperature:number(-100,300),ph:number(0,14),weight:number(0,1_000_000),alarm:text(160) });
}
