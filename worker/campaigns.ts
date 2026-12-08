import {z} from 'zod';
import {remote} from './portal';
import {seal,unseal,type IntegrationEnv} from './integrations';
import {planImport,csvRows,planOutcome,remainingQueue,report,defaultRules,number} from '../app/campaign/domain';
import {prepareRecordChanges} from './mcp-records';
const json=(data:any,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function hash(value:any){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))].map(b=>b.toString(16).padStart(2,'0')).join('')}
export async function prepareCampaign(input:any,records:any[],actor:string,env:IntegrationEnv){
 const importFingerprint=await hash(input);let plan:any;
 if(input.type==='import'){let prospects=input.prospects;if(input.csv!==undefined){if(typeof input.csv!=='string'||input.csv.length>12000000)throw Error('CSV te groot. Maximaal 12 MB.');prospects=csvRows(input.csv,input.mapping||{});}plan=planImport({...input,prospects},records);const prior=records.find(r=>r.kind==='list'&&r.clientId===input.clientId&&r.data.importFingerprint===importFingerprint);if(prior){plan.ops=plan.ops.filter((op:any)=>op.row?.id!==plan.listId&&op.id!==plan.listId);plan.listId=prior.id;}else{const list=plan.ops.find((op:any)=>op.row?.kind==='list');list.row.data.importFingerprint=importFingerprint;}}
 else if(input.type==='outcome'){plan=planOutcome(input,records,actor);}
 else if(input.type==='changes'){
  if(!Array.isArray(input.changes)||input.changes.length>10000||!input.changes.length)throw Error('Geef 1 tot 10.000 wijzigingen.');let work=[...records];const ops:any[]=[],summary:any[]=[];const touched=new Set<string>();
  for(const c of input.changes){if(c.kind==='client'||c.kind==='goal')throw Error('Gebruik voor klant- en financiële instellingen de bestaande beheerfuncties.');if(c.id&&touched.has(c.id))throw Error('Een record mag maar één keer in de batch staan.');if(c.id)touched.add(c.id);const part=prepareRecordChanges([c],work);ops.push(...part.ops);summary.push(...part.summary);for(const op of part.ops)if(op.row){work=work.filter(r=>r.id!==op.row.id);work.push(op.row)}}
  plan={ops,summary:{changes:summary.length},preview:summary.slice(0,30),errors:[]};
 }else throw Error('Onbekend batchtype.');
 const fingerprint=await hash({input,versions:records.filter(r=>!['settings','session','call-intent'].includes(r.kind)).map(r=>[r.id,r.version]).sort((a,b)=>a[0].localeCompare(b[0]))}),result=await remote(env,actor,'plan_prepare',{fingerprint,plan});return {...result,summary:plan.summary,preview:plan.preview||[],errors:plan.errors||[]};
}
export async function campaigns(request:Request,env:IntegrationEnv):Promise<Response|null>{
 const url=new URL(request.url);if(!url.pathname.startsWith('/api/campaigns'))return null;const actor=request.headers.get('oai-authenticated-user-id');if(!actor)return json({error:'Aanmelden vereist.'},401);
 if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Ongeldige oorsprong.'},403);
 try{
 const path=url.pathname.slice('/api/campaigns'.length);let b:any={};if(request.method!=='GET'){const text=await request.text();if(text.length>18000000)return json({error:'Aanvraag te groot (maximaal 18 MB).'},413);b=JSON.parse(text);}
 const context=await remote(env,actor,'context');
 if(path==='/context')return json(context);
 if(path==='/team'&&request.method==='GET')return json(await remote(env,actor,'members'));
 if(path==='/team'&&request.method==='POST')return json(await remote(env,actor,'member_put',b));
 if(path==='/batch'&&request.method==='GET')return json(await remote(env,actor,'plan_get',{id:url.searchParams.get('id')}));
 if(path==='/execute'&&request.method==='POST')return json(await remote(env,actor,'plan_execute',{id:z.string().uuid().parse(b.id)}));
 const {records}=await remote(env,actor,'list');
 if(path==='/prepare'&&request.method==='POST')return json(await prepareCampaign(b,records,actor,env));
 if(path==='/queue'&&request.method==='GET'){const q=remainingQueue(records,url.searchParams.get('clientId')||'',url.searchParams.get('listId')||'',actor);return json({...q,queue:q.queue.slice(0,100),total:q.queue.length});}
 if(path==='/outcome'&&request.method==='POST'){const plan=planOutcome(b,records,actor);await remote(env,actor,'batch',{ops:plan.ops});return json({ok:true,summary:plan.summary});}
 if(path==='/number'&&request.method==='POST'){const p=records.find((r:any)=>r.kind==='prospect'&&r.id===b.prospectId);const phone=number(b.phone);if(!p||!phone)throw Error('Kies een contact en een geldig internationaal nummer.');const ops:any[]=[{type:'update',row:{...p,data:{...p.data,phone,invalidNumber:false,numberNeedsResearch:false,status:p.data.status==='Verkeerd nummer'?'Nieuw':p.data.status}},version:p.version},{type:'audit',id:p.id,action:'Nummer gecontroleerd en aangepast'}];for(const f of records.filter((r:any)=>r.kind==='followup'&&r.data.prospectId===p.id&&r.data.type==='Research'&&r.data.status!=='Afgerond'))ops.push({type:'update',row:{...f,data:{...f.data,status:'Afgerond'}},version:f.version});await remote(env,actor,'batch',{ops});return json({ok:true});}
 if(path==='/assign'&&request.method==='POST'){if(context.role!=='admin')return json({error:'Alleen beheerders wijzen lijsten toe.'},403);const list=records.find((r:any)=>r.kind==='list'&&r.id===b.listId);if(!list)throw Error('Bellijst niet gevonden.');const {members}=await remote(env,actor,'members');if(b.assignee&&b.assignee!==actor&&!members.some((m:any)=>m.actor===b.assignee&&m.active&&m.client_ids.includes(list.clientId)))throw Error('Medewerker heeft geen toegang tot deze klant.');await remote(env,actor,'batch',{ops:[{type:'update',row:{...list,data:{...list.data,assignee:b.assignee||''}},version:list.version},{type:'audit',id:list.id,action:'Bellijst toegewezen'}]});return json({ok:true});}
 if(path==='/rules'&&request.method==='POST'){
  if(context.role!=='admin')return json({error:'Alleen de beheerder kan belregels wijzigen.'},403);
  const c=records.find((r:any)=>r.id===b.clientId&&r.kind==='client');if(!c)throw Error('Klant niet gevonden.');const rules=z.object({maxNoAnswer:z.number().int().min(1).max(10),noAnswerDays:z.number().int().min(1).max(30),reconsiderDays:z.number().int().min(1).max(365),noNeedDays:z.number().int().min(1).max(365),informationDays:z.number().int().min(0).max(30)}).parse(b.rules);
  await remote(env,actor,'batch',{ops:[{type:'update',row:{...c,data:{...c.data,callRules:rules}},version:c.version},{type:'audit',id:c.id,action:'Belregels gewijzigd'}]});return json({ok:true});
 }
 if(path==='/session'&&request.method==='POST'){
  const q=remainingQueue(records,b.clientId,b.listId,actor),old=q.session,now=Date.now();if(!['start','pause','resume','heartbeat','stop','select'].includes(b.action))throw Error('Ongeldige sessieactie.');
  if(!old&&b.action!=='start')throw Error('Start eerst een sessie.');if(old&&b.action==='start')return json({session:old});
  const data:Record<string,any>={...(old?.data||{actorId:actor,listId:b.listId,completedIds:[],elapsedSeconds:0,state:'paused'}),lastHeartbeat:new Date(now).toISOString()};
  if(old?.data.state==='running')data.elapsedSeconds+=Math.max(0,Math.min(30,Math.floor((now-Date.parse(old.data.lastHeartbeat))/1000)));
  if(['start','resume'].includes(b.action))data.state='running';if(['pause','stop'].includes(b.action))data.state='paused';
  if(b.action==='select'){if(!q.queue.some((p:any)=>p.id===b.prospectId))throw Error('Contact staat niet in de beschikbare queue.');data.currentId=b.prospectId;}
  const row=old?{...old,data}:{id:crypto.randomUUID(),kind:'session',clientId:b.clientId,data,version:1};const ops:any[]=[{type:old?'update':'insert',row,...(old?{version:old.version}:{})}];
  const unrecorded=data.elapsedSeconds-(data.recordedSeconds||0);if(unrecorded>0){const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels'}).format(new Date(now)),prior=records.find((r:any)=>r.kind==='time'&&r.data.sessionId===row.id&&r.data.date===date);const time={id:prior?.id||crypto.randomUUID(),kind:'time',clientId:b.clientId,version:prior?.version||1,data:{date,minutes:Number(prior?.data.minutes||0)+unrecorded/60,type:'Bellen',employee:actor,actorId:actor,sessionId:row.id,notes:'Automatisch: actieve sessietijd, zonder pauzes'}};ops.push({type:prior?'update':'insert',row:time,...(prior?{version:prior.version}:{})});data.recordedSeconds=data.elapsedSeconds;}

  await remote(env,actor,'batch',{ops});return json({session:row});
 }
 if(path==='/report'&&request.method==='GET')return json(report(records,url.searchParams.get('clientId')||'',url.searchParams.get('from')||'',url.searchParams.get('to')||'',url.searchParams.get('actor')||''));
 if(path==='/export'&&request.method==='GET'){
  const cid=url.searchParams.get('clientId');if(!records.some((r:any)=>r.kind==='client'&&r.id===cid))throw Error('Klant niet gevonden.');const selected=records.filter((r:any)=>r.clientId===cid&&!['settings','call-intent','iphone-request'].includes(r.kind));
  return new Response(JSON.stringify({clientId:cid,exportedAt:new Date().toISOString(),records:selected},null,2),{headers:{'Content-Type':'application/json','Content-Disposition':'attachment; filename="hvb-klantexport.json"','Cache-Control':'no-store'}});
 }
 return json({error:'Niet gevonden.'},404);
 }catch(e){return json({error:e instanceof z.ZodError?'Controleer de invoervelden.':(e as Error).message},400)}
}
