import {seal,unseal,type IntegrationEnv} from './integrations';
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const json=(v:unknown,status=200)=>Response.json(v,{status,headers});
export async function remote(env:IntegrationEnv,owner:string,action:string,extra:any={}){const r=await fetch(env.HVB_BACKEND_URL!,{method:'POST',headers:{Authorization:'Bearer '+env.HVB_BACKEND_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({owner,action,...extra}),signal:AbortSignal.timeout(20000)});if(!r.ok){const error:any=await r.json().catch(()=>({}));throw Error(typeof error.error==='string'?error.error:'Opslaan of laden mislukt. Vernieuw en probeer opnieuw.');}return r.json() as any}
const text=(v:unknown,max=250)=>typeof v==='string'?v.trim().slice(0,max):'';
export async function portal(request:Request,env:IntegrationEnv,admin=false):Promise<Response|null>{
 const url=new URL(request.url),path=url.pathname;if(admin?!path.startsWith('/api/client-portals'):!path.startsWith('/api/portal/'))return null;
 if(!['GET','POST','DELETE'].includes(request.method))return json({error:'Methode niet toegestaan'},405);
 if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Ongeldige oorsprong'},403);
 try{
 let input:any={};if(request.method!=='GET'){const raw=await request.text();if(raw.length>1500000)return json({error:'Maximaal 1,5 MB gegevens per upload.'},413);input=raw?JSON.parse(raw):{}}
 if(admin){const owner=request.headers.get('oai-authenticated-user-id');if(!owner)return json({error:'Aanmelden vereist'},401);const {records}=await remote(env,owner,'list');
  if(request.method==='GET')return json({portals:records.filter((r:any)=>r.kind==='client').map((r:any)=>({id:r.id,name:r.data.name,active:!!r.data.portal?.nonce,expires:r.data.portal?.expires}))});
  const client=records.find((r:any)=>r.kind==='client'&&r.id===input.clientId);if(!client)return json({error:'Klant niet gevonden'},404);
  const enabled=request.method==='POST',nonce=crypto.randomUUID(),expires=new Date(Date.now()+7*86400000).toISOString();
  const data={...client.data,portal:enabled?{nonce,expires}:null};await remote(env,owner,'batch',{ops:[{type:'update',row:{...client,data},version:client.version},{type:'audit',id:client.id,action:enabled?'Klantportaal geactiveerd (7 dagen)':'Klantportaal ingetrokken'}]});
  return json({ok:true,...(enabled?{url:url.origin+'/portal#'+await seal({owner,clientId:client.id,nonce},'hvb-portal',env,'7d'),expires}: {})});
 }
 if(path==='/api/portal/logout'&&request.method==='POST')return new Response('{}',{headers:{...headers,'Content-Type':'application/json','Set-Cookie':'__Host-hvb-portal=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'}});
 const token=path==='/api/portal/enter'?input.token:request.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-hvb-portal='))?.slice(18);
 if(typeof token!=='string'||token.length>6000)return json({error:'Open de persoonlijke link die je van Het Verkoopbureau ontving.'},401);
 let access:any;try{access=await unseal(token,'hvb-portal',env)}catch{return json({error:'Deze toegang is verlopen. Vraag Het Verkoopbureau een nieuwe link.'},401)}
 const {records}=await remote(env,access.owner,'list'),client=records.find((r:any)=>r.kind==='client'&&r.id===access.clientId);
 if(!client?.data.portal?.nonce||client.data.portal.nonce!==access.nonce||Date.parse(client.data.portal.expires)<Date.now())return json({error:'Deze toegang is ingetrokken of verlopen.'},401);
 if(path==='/api/portal/enter'&&request.method==='POST')return new Response('{"ok":true}',{headers:{...headers,'Content-Type':'application/json','Set-Cookie':'__Host-hvb-portal='+token+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600'}});
 const own=records.filter((r:any)=>r.clientId===client.id);
 if(path==='/api/portal/data'&&request.method==='GET')return json({client:{name:client.data.name},expires:client.data.portal.expires,stats:{prospects:own.filter((r:any)=>r.kind==='prospect').length,calls:own.filter((r:any)=>r.kind==='call').length,meetings:own.filter((r:any)=>r.kind==='call'&&r.data.results?.includes('Meeting geboekt')).length},lists:own.filter((r:any)=>r.kind==='list').map((r:any)=>({id:r.id,name:r.data.name,count:r.data.prospectIds?.length||0,date:r.data.submittedAt||'',source:r.data.source||'Het Verkoopbureau'})),campaigns:own.filter((r:any)=>r.kind==='campaign').map((r:any)=>({name:r.data.name,status:r.data.status}))});
 if(path==='/api/portal/upload'&&request.method==='POST'){
  const name=text(input.name,180);if(!name||!Array.isArray(input.rows)||!input.rows.length||input.rows.length>500)return json({error:'Vul een lijstnaam in en selecteer 1 tot 500 contacten.'},400);
  const batch=text(input.batch,80);if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(batch))return json({error:'Ongeldige upload'},400);const listId=batch;
  if(records.some((r:any)=>r.id===listId))return json({error:'Deze lijst werd al ontvangen. Vernieuw het overzicht.'},409);
  const contacts=own.filter((r:any)=>r.kind==='prospect'),keys=new Set(contacts.flatMap((r:any)=>contactKeys(r.data)));const ops:any[]=[],ids:string[]=[];let skipped=0;
  for(const raw of input.rows){const data={company:text(raw.company),name:text(raw.name),email:text(raw.email).toLowerCase(),phone:text(raw.phone,80),notes:text(raw.notes,1000),status:'Nieuw',priority:'Normaal',source:'Klantportaal'};if(!data.company)return json({error:'Elke rij moet een bedrijfsnaam bevatten.'},400);if(data.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))return json({error:'Controleer de e-mailadressen in je lijst.'},400);const k=contactKeys(data);if(k.some(x=>keys.has(x))){skipped++;continue}k.forEach(x=>keys.add(x));const id=crypto.randomUUID();ids.push(id);ops.push({type:'insert',row:{id,kind:'prospect',clientId:client.id,data,version:1}})}
  if(!ids.length)return json({error:'Alle contacten bestaan al. Er werd niets toegevoegd.'},409);
  const now=new Date(),date=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));date.setUTCDate(date.getUTCDate()+4-(date.getUTCDay()||7));const year=date.getUTCFullYear(),week=Math.ceil((((+date-Date.UTC(year,0,1))/86400000)+1)/7);
  ops.push({type:'insert',row:{id:listId,kind:'list',clientId:client.id,version:1,data:{name,prospectIds:ids,week,year,source:'Klantportaal',submittedAt:now.toISOString()}}},{type:'audit',id:listId,action:'Klantportaal: '+ids.length+' contacten ontvangen'});
  await remote(env,access.owner,'batch',{ops});return json({ok:true,added:ids.length,skipped});
 }
 return json({error:'Niet gevonden'},404);
 }catch{return json({error:'De aanvraag kon niet worden verwerkt. Vernieuw en probeer opnieuw.'},400)}
}
function contactKeys(d:any){return [d.email?'e:'+d.email.toLowerCase():'',d.phone?'p:'+d.phone.replace(/\D/g,''):'',d.company&&d.name?'n:'+d.company.toLowerCase()+':'+d.name.toLowerCase():''].filter(Boolean)}
