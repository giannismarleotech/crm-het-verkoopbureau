import {z} from 'zod';
import {getChatGPTUser} from '../../chatgpt-auth';
import {listRecords,mutate,Mutation} from '../../store';
import {eligible,Row} from '../../model';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const uuid=z.string().uuid();
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('queue'),prospectId:uuid}),
 z.object({action:z.literal('cancel'),id:uuid}),
 z.object({action:z.literal('claim'),id:uuid,deviceId:uuid}),
 z.object({action:z.literal('sync'),id:uuid,deviceId:uuid,eventId:uuid,phone:z.string().max(40),date:z.string().datetime(),duration:z.number().int().min(0).max(86400),status:z.enum(['connected','cancelled','missed','answeredElsewhere','unknown'])})
]);
// No implicit country guessing: an imported number must be international before dialing.
export function phoneNumber(value:string){const s=value.trim().replace(/[\s().-]/g,'').replace(/^00/,'+');return /^\+[1-9]\d{6,14}$/.test(s)?s:null;}
const active=(r:Row)=>r.kind==='iphone-request'&&((r.data.state==='pending'&&Date.parse(r.data.expiresAt)>Date.now())||(r.data.state==='started'&&Date.parse(r.data.startedAt)>Date.now()-86400000));
export async function GET(){const u=await getChatGPTUser();if(!u)return json({error:'Aanmelden vereist.'},401);try{const all=await listRecords(u.userId);return json({requests:all.filter(active),calls:all.filter(r=>r.kind==='call'&&r.data.source==='iphone'&&r.data.needsResult).slice(0,100)})}catch{return json({error:'Oproepen ophalen mislukt.'},503)}}
export async function POST(request:Request){
 const u=await getChatGPTUser();if(!u)return json({error:'Aanmelden vereist.'},401);
 if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Ongeldige oorsprong.'},403);
 try{
 const raw=await request.text();if(raw.length>12000)return json({error:'Aanvraag te groot.'},413);
 const b=schema.parse(JSON.parse(raw)),all=await listRecords(u.userId),now=new Date().toISOString();
 const update=async(old:Row,data:Record<string,unknown>,extra:Mutation[]=[])=>{const row={...old,data:{...old.data,...data},version:(old.version||1)+1};await mutate(u.userId,[{type:'update',row,version:old.version},...extra]);return row;};
 if(b.action==='queue'){
  const p=all.find(r=>r.id===b.prospectId&&r.kind==='prospect'),cl=all.find(r=>r.id===p?.clientId&&r.kind==='client');
  if(!p||!cl)return json({error:'Prospect niet gevonden.'},404);
  const rules={...all.find(r=>r.kind==='settings'&&!r.data.integration)?.data,...cl.data.rules};
  if(!eligible(p,all.filter(r=>r.kind==='call'),rules))return json({error:'Deze prospect mag volgens de belregels niet gebeld worden.'},400);
  const phone=phoneNumber(String(p.data.phone||p.data.generalPhone||''));if(!phone)return json({error:'Vul een internationaal telefoonnummer in, bijvoorbeeld +32… of +31….'},400);
  const existing=all.find(r=>active(r)&&r.data.prospectId===p.id);if(existing)return json({request:existing});
  if(all.filter(active).length>=20)return json({error:'Werk eerst de openstaande iPhone-oproepen af (maximaal 20).'},400);
  const row:Row={id:crypto.randomUUID(),kind:'iphone-request',clientId:p.clientId,version:1,data:{prospectId:p.id,phone,name:p.data.name||'',company:p.data.company,workspace:cl.data.name,state:'pending',createdAt:now,expiresAt:new Date(Date.now()+900000).toISOString(),callId:crypto.randomUUID()}};
  const expired:Mutation[]=all.filter(r=>r.kind==='iphone-request'&&r.data.prospectId===p.id&&['pending','started'].includes(r.data.state)&&!active(r)).map(r=>({type:'update',row:{...r,data:{...r.data,state:'expired'}},version:r.version}));
  await mutate(u.userId,[...expired,{type:'insert',row},{type:'audit',id:row.id,action:'Oproep klaargezet voor iPhone (nog niet gebeld)'}]);return json({request:row});
 }
 const old=all.find(r=>r.id===b.id&&r.kind==='iphone-request');if(!old)return json({error:'Oproep niet gevonden.'},404);
 if(b.action==='cancel'){
  if(!['pending','started'].includes(old.data.state))return json({error:'Deze opdracht is al afgesloten.'},409);
  return json({request:await update(old,{state:'cancelled'})});
 }
 if(b.action==='claim'){
  if(old.data.state==='started'&&old.data.deviceId===b.deviceId)return json({request:old,alreadyStarted:true});
  if(old.data.state!=='pending'||!active(old))return json({error:'Deze oproep is al gestart of verlopen.'},409);
  const p=all.find(r=>r.kind==='prospect'&&r.id===old.data.prospectId&&r.clientId===old.clientId),cl=all.find(r=>r.kind==='client'&&r.id===old.clientId);
  if(!p||!cl||!eligible(p,all.filter(r=>r.kind==='call'),{...all.find(r=>r.kind==='settings'&&!r.data.integration)?.data,...cl.data.rules})||phoneNumber(String(p.data.phone||p.data.generalPhone||''))!==old.data.phone)return json({error:'Contact gewijzigd of uitgesloten. Maak een nieuwe oproep aan.'},409);
  return json({request:await update(old,{state:'started',startedAt:now,deviceId:b.deviceId}),alreadyStarted:false});
 }
 if(old.data.deviceId!==b.deviceId)return json({error:'Deze oproep hoort bij een andere iPhone.'},403);
 if(old.data.state==='synced')return old.data.eventId===b.eventId?json({call:all.find(r=>r.id===old.data.callId),duplicate:true}):json({error:'Oproep is al gekoppeld.'},409);
 if(old.data.state!=='started')return json({error:'Oproep is niet gestart vanuit de app.'},409);
 const stamp=Date.parse(b.date),start=Date.parse(old.data.startedAt);
 if(phoneNumber(b.phone)!==old.data.phone||stamp<start-10000||stamp>start+120000||stamp+b.duration*1000>Date.now()+10000||Date.now()-start>86400000)return json({error:'Gespreksgegevens komen niet overeen met deze belopdracht.'},400);
 if(all.some(r=>r.kind==='call'&&r.data.deviceId===b.deviceId&&r.data.eventId===b.eventId))return json({error:'Dit iPhone-gesprek is al geregistreerd.'},409);
 const p=all.find(r=>r.kind==='prospect'&&r.id===old.data.prospectId&&r.clientId===old.clientId);if(!p)return json({error:'Het contact bestaat niet meer.'},409);
 const label={connected:'Verbonden',cancelled:'Geannuleerd',missed:'Gemist',answeredElsewhere:'Op ander toestel beantwoord',unknown:'Status onbekend'}[b.status];
 const call:Row={id:old.data.callId,kind:'call',clientId:old.clientId,version:1,data:{prospectId:p.id,company:p.data.company,name:p.data.name,phone:old.data.phone,date:b.date,duration:b.duration,technical:'iPhone · '+label,source:'iphone',eventId:b.eventId,deviceId:b.deviceId,requestId:old.id,needsResult:true,results:[],notes:'',employee:u.displayName}};
 await update(old,{state:'synced',eventId:b.eventId,syncedAt:now},[{type:'insert',row:call},{type:'audit',id:call.id,action:'iPhone-oproep gesynchroniseerd; gespreksresultaat nog in te vullen'}]);
 return json({call});
 }catch(e){return json({error:e instanceof z.ZodError?'Controleer de oproepgegevens.':'Oproep gewijzigd of opslaan mislukt. Vernieuw en probeer opnieuw.'},400)}
}
