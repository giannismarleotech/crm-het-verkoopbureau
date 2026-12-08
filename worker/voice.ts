import {SignJWT} from 'jose';
import {z} from 'zod';
import {seal,unseal,type IntegrationEnv} from './integrations';
import {remote} from './portal';
import {number,queueState,remainingQueue} from '../app/campaign/domain';
const json=(data:any,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const xml=(s:string)=>new Response('<?xml version="1.0" encoding="UTF-8"?><Response>'+s+'</Response>',{headers:{'Content-Type':'text/xml','Cache-Control':'no-store'}});
const escape=(s:string)=>s.replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c]!));
const configSchema=z.object({accountSid:z.string().regex(/^AC[a-f0-9]{32}$/i),authToken:z.string().min(20).max(200),apiKeySid:z.string().regex(/^SK[a-f0-9]{32}$/i),apiKeySecret:z.string().min(20).max(200),applicationSid:z.string().regex(/^AP[a-f0-9]{32}$/i),callerId:z.string().refine(v=>!!number(v))});
export async function signatureValid(request:Request,params:URLSearchParams,secret:string){const signature=request.headers.get('X-Twilio-Signature');if(!signature)return false;const keys=[...new Set(params.keys())].sort();let value=request.url;for(const k of keys){const values=[...new Set(params.getAll(k))].sort();for(const v of values)value+=k+v;}const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-1'},false,['sign']);const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)));const actual=btoa(String.fromCharCode(...bytes));if(actual.length!==signature.length)return false;let mismatch=0;for(let i=0;i<actual.length;i++)mismatch|=actual.charCodeAt(i)^signature.charCodeAt(i);return mismatch===0;}
async function configuration(env:IntegrationEnv,actor:string){const context=await remote(env,actor,'context'),{connection}=await remote(env,actor,'connection_get',{provider:'twilio'});return {context,config:connection?await unseal(connection.secret,context.owner,env):null};}
export async function voice(request:Request,env:IntegrationEnv,publicRoute=false):Promise<Response|null>{
 const url=new URL(request.url),path=url.pathname;if(publicRoute?!['/api/voice/twiml','/api/voice/events'].includes(path):!path.startsWith('/api/voice/'))return null;
 try{
 if(publicRoute){
  if(request.method!=='POST')return json({error:'Method not allowed'},405);const raw=await request.text();if(raw.length>16000)return json({error:'Too large'},413);const params=new URLSearchParams(raw),ticket=params.get('ticket')||url.searchParams.get('ticket');if(!ticket||ticket.length>6000)return json({error:'Invalid call'},403);
  let access:any;try{access=await unseal(ticket,'hvb-voice',env)}catch{return json({error:'Invalid call'},403)}
  const {config}=await configuration(env,access.actor);if(!config||params.get('AccountSid')!==config.accountSid||!await signatureValid(request,params,config.authToken))return json({error:'Invalid signature'},403);
  const {records}=await remote(env,access.actor,'list'),intent=records.find((r:any)=>r.kind==='call-intent'&&r.id===access.intentId&&r.data.nonce===access.nonce);if(!intent)return json({error:'Call not found'},404);
  if(path==='/api/voice/twiml'){
   const sid=params.get('CallSid');if(!/^CA[a-f0-9]{32}$/i.test(sid||'')||params.get('From')!=='client:'+access.identity)return xml('<Reject/>');
   if(intent.data.parentSid&&intent.data.parentSid!==sid)return xml('<Reject/>');if(intent.data.cancelled)return xml('<Reject/>');
   const p=records.find((r:any)=>r.kind==='prospect'&&r.id===intent.data.prospectId);if(!p||!queueState(p,records).ready||(number(p.data.phone)||number(p.data.generalPhone))!==access.phone)return xml('<Reject/>');
   const lease=await remote(env,access.actor,'lease_update',{nonce:access.nonce});if(!lease.ok)return xml('<Reject/>');
   if(!intent.data.parentSid)await remote(env,access.actor,'batch',{ops:[{type:'update',row:{...intent,data:{...intent.data,parentSid:sid,state:'provider-started'}},version:intent.version}]});
   const callback=url.origin+'/api/voice/events?ticket='+encodeURIComponent(ticket);return xml('<Dial callerId="'+escape(config.callerId)+'" answerOnBridge="true" timeout="30" timeLimit="3600"><Number statusCallback="'+escape(callback)+'" statusCallbackMethod="POST" statusCallbackEvent="initiated ringing answered completed">'+escape(access.phone)+'</Number></Dial>');
  }
  const sid=params.get('CallSid')||'',parent=params.get('ParentCallSid'),status=params.get('CallStatus')||'',sequence=Number(params.get('SequenceNumber'));
  if(!/^CA[a-f0-9]{32}$/i.test(sid)||parent!==intent.data.parentSid||params.get('To')!==access.phone||!['initiated','ringing','in-progress','completed','busy','failed','no-answer','canceled'].includes(status)||!Number.isSafeInteger(sequence)||sequence<0)return json({error:'Invalid event'},400);
  const old=records.find((r:any)=>r.kind==='call'&&r.data.providerSid===sid);if(old&&sequence<=old.data.sequence)return json({ok:true,duplicate:true});
  const terminal=['completed','busy','failed','no-answer','canceled'].includes(status);if(old?.data.terminal)return json({ok:true,duplicate:true});
  const seconds=Number(params.get('CallDuration')||0);if(!Number.isFinite(seconds)||seconds<0||seconds>7200)return json({error:'Invalid duration'},400);
  const date=new Date().toISOString(),p=records.find((r:any)=>r.id===intent.data.prospectId&&r.kind==='prospect');if(!p)return json({error:'Contact missing'},409);
  const row=old||{id:intent.data.callId,kind:'call',clientId:intent.clientId,version:1,data:{prospectId:p.id,company:p.data.company,name:p.data.name,date,phone:access.phone,outgoingNumber:config.callerId,actorId:access.actor,employee:access.actor,sessionId:intent.data.sessionId,source:'twilio',providerSid:sid,results:[],notes:'',needsResult:true}};
  const data={...row.data,technical:status,sequence,terminal,duration:terminal?Math.floor(seconds):Number(row.data.duration||0),connectedAt:status==='in-progress'?date:row.data.connectedAt,attempted:row.data.attempted||['initiated','ringing','in-progress','completed','busy','no-answer'].includes(status)};
  await remote(env,access.actor,'batch',{ops:[{type:old?'update':'insert',row:{...row,data},...(old?{version:old.version}:{})},{type:'audit',id:row.id,action:'Twilio: '+status}]});
  if(terminal)await remote(env,access.actor,'lease_update',{nonce:access.nonce,release:true});return json({ok:true});
 }
 const actor=request.headers.get('oai-authenticated-user-id');if(!actor)return json({error:'Aanmelden vereist.'},401);if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return json({error:'Ongeldige oorsprong.'},403);
 const {context,config}=await configuration(env,actor);
 if(path==='/api/voice/status'&&request.method==='GET')return json({configured:!!config,callerId:config?.callerId||'',admin:context.role==='admin',voiceUrl:url.origin+'/api/voice/twiml'});
 const raw=request.method==='GET'?'{}':await request.text();if(raw.length>10000)throw Error('Aanvraag te groot.');const b=JSON.parse(raw);
 if(path==='/api/voice/config'&&request.method==='POST'){
  if(context.role!=='admin')return json({error:'Alleen de beheerder kan telefonie instellen.'},403);const value=configSchema.parse(b);
  const response=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+value.accountSid+'/Applications/'+value.applicationSid+'.json',{headers:{Authorization:'Basic '+btoa(value.accountSid+':'+value.authToken)},signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Twilio-account of TwiML-app kon niet worden gecontroleerd.');const app:any=await response.json();if(app.voice_url!==url.origin+'/api/voice/twiml'||app.voice_method!=='POST')throw Error('Zet de Voice URL van je TwiML-app op '+url.origin+'/api/voice/twiml met methode POST.');
  await remote(env,actor,'connection_put',{provider:'twilio',label:value.callerId,secret:await seal(value,context.owner,env)});return json({ok:true});
 }
 if(!config)return json({error:'Verbind eerst Twilio bij Koppelingen. Er is nog geen oproep gestart.'},409);
 if(path==='/api/voice/start'&&request.method==='POST'){
  const {records}=await remote(env,actor,'list');const q=remainingQueue(records,b.clientId,b.listId,actor),p=q.queue.find((p:any)=>p.id===b.prospectId);if(!p)throw Error('Contact niet beschikbaar in deze bellijst.');if(!q.session||q.session.data.state!=='running')throw Error('Start of hervat eerst je belsessie.');
  const phone=number(p.data.phone)||number(p.data.generalPhone);if(!phone)throw Error('Controleer het internationale telefoonnummer.');const nonce=crypto.randomUUID(),id=crypto.randomUUID(),identity='hvb_'+crypto.randomUUID().replaceAll('-','');await remote(env,actor,'claim',{prospectId:p.id,nonce});
  const intent={id,kind:'call-intent',clientId:p.clientId,version:1,data:{actorId:actor,prospectId:p.id,sessionId:q.session.id,nonce,phone,callId:crypto.randomUUID(),createdAt:new Date().toISOString(),state:'prepared'}};
  try{await remote(env,actor,'batch',{ops:[{type:'insert',row:intent}]})}catch(e){await remote(env,actor,'lease_update',{nonce,release:true});throw e;}
  const now=Math.floor(Date.now()/1000),token=await new SignJWT({jti:config.apiKeySid+'-'+crypto.randomUUID(),grants:{identity,voice:{outgoing:{application_sid:config.applicationSid},incoming:{allow:false}}}}).setProtectedHeader({alg:'HS256',typ:'JWT',cty:'twilio-fpa;v=1'}).setIssuer(config.apiKeySid).setSubject(config.accountSid).setIssuedAt(now).setExpirationTime(now+300).sign(new TextEncoder().encode(config.apiKeySecret));
  const ticket=await seal({actor,intentId:id,nonce,identity,phone},'hvb-voice',env,'2h');return json({token,ticket,intentId:id,callId:intent.data.callId});
 }
 if(path==='/api/voice/cancel'&&request.method==='POST'){
  const {records}=await remote(env,actor,'list'),intent=records.find((r:any)=>r.kind==='call-intent'&&r.id===b.intentId&&r.data.actorId===actor);if(!intent)throw Error('Oproep niet gevonden.');if(intent.data.parentSid)throw Error('Oproep is al bij de provider. Hang op via de belknop.');await remote(env,actor,'batch',{ops:[{type:'update',row:{...intent,data:{...intent.data,cancelled:true}},version:intent.version}]});await remote(env,actor,'lease_update',{nonce:intent.data.nonce,release:true});return json({ok:true});
 }
 return json({error:'Niet gevonden'},404);
 }catch(e){return json({error:e instanceof z.ZodError?'Controleer de Twilio-instellingen.':(e as Error).message},publicRoute?503:400)}
}
