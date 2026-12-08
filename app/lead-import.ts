import {z} from 'zod';
import type {Row} from './model';
const fields=['company','name','role','phone','generalPhone','email','website','sector','size','linkedin','country','language','notes'];
const input=z.object({clientId:z.string().min(1).max(100),name:z.string().trim().min(1).max(180),prospects:z.array(z.record(z.unknown())).min(1).max(1000)});
const keys=(d:any)=>[d.email?'email:'+d.email.trim().toLowerCase():'',d.phone?'phone:'+d.phone.replace(/\D/g,''):'',d.company?'name:'+d.company.trim().toLowerCase()+'|'+String(d.name||'').trim().toLowerCase():''].filter(Boolean);
export function prepareLeadImport(raw:unknown,existing:Row[]){
 const {clientId,name,prospects}=input.parse(raw);
 if(!existing.some(r=>r.kind==='client'&&r.id===clientId))throw Error('Kies een bestaande werkomgeving.');
 const index=new Map<string,Row>();for(const r of existing.filter(r=>r.kind==='prospect'&&r.clientId===clientId))for(const k of keys(r.data))index.set(k,r);
 const added:Row[]=[],ids=new Set<string>();let duplicates=0,blocked=0;
 for(const source of prospects){
  const data:any={status:'Nieuw',priority:'Normaal',country:'België',language:'Nederlands'};
  for(const key of fields)if(source[key]!==undefined){if(typeof source[key]!=='string'||(source[key] as string).length>(key==='notes'?5000:500))throw Error('Controleer de lengte en inhoud van de kolommen.');data[key]=(source[key] as string).trim();}
  if(!data.company)throw Error('Elke rij moet een bedrijfsnaam bevatten.');
  const matches=[...new Map(keys(data).map(k=>index.get(k)).filter(Boolean).map(r=>[r!.id,r!])).values()];
  if(matches.length>1)throw Error('Een rij verwijst naar meerdere bestaande contacten. Controleer e-mail en telefoonnummer.');
  let row=matches[0];if(row){duplicates++;if(row.data.blocked||row.data.status==='Niet meer contacteren'){blocked++;continue;}}
  else{row={id:crypto.randomUUID(),kind:'prospect',clientId,version:1,data};added.push(row);for(const k of keys(data))index.set(k,row);}
  ids.add(row.id);
 }
 if(!ids.size)throw Error('Deze lijst bevat geen contacteerbare leads.');
 const now=new Date();now.setUTCDate(now.getUTCDate()+4-(now.getUTCDay()||7));const year=now.getUTCFullYear(),week=Math.ceil((((+now-Date.UTC(year,0,1))/86400000)+1)/7);
 const list:Row={id:crypto.randomUUID(),kind:'list',clientId,version:1,data:{name,year,week,prospectIds:[...ids],source:'CSV / Excel-import'}};
 const records=[...added,list];const ops=records.flatMap(row=>[{type:'insert',row},{type:'audit',id:row.id,action:'Leadlijst import: '+row.kind}]);
 return {records,ops,added:added.length,duplicates,blocked,listSize:ids.size};
}
