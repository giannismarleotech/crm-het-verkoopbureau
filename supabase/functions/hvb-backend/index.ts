// Server-to-server boundary. Never ship this credential to a browser.
// This function authenticates a dedicated backend token, so verify_jwt is false.
const projectUrl = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function rest(path:string,body?:unknown){const response=await fetch(projectUrl+'/rest/v1/'+path,{method:body?'POST':'GET',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json',Prefer:'return=representation'},body:body?JSON.stringify(body):undefined});if(!response.ok){const e=await response.json().catch(()=>({}));const known:Record<string,string>={'Version conflict':'Gegevens zijn intussen gewijzigd. Maak een nieuwe preview.','Preview expired':'De preview is verlopen. Maak een nieuwe preview.','Contact is already reserved by a caller':'Een andere beller heeft dit contact al gereserveerd.','Outside assigned workspace':'Geen toegang tot deze klantomgeving.','Contact identity already exists':'Dit contact is intussen geïmporteerd. Maak een nieuwe preview.','Access revoked':'Je toegang is ingetrokken.'};throw Error(known[e.message]||'Databasebewerking mislukt. Vernieuw en probeer opnieuw.');}return response.json();}
Deno.serve(async(request:Request)=>{
 if(request.method!=='POST')return respond({error:'Method not allowed'},405);
 try{
 const token=request.headers.get('Authorization')?.replace(/^Bearer /,'')||'';
 if(token.length<40||token.length>256)return respond({error:'Unauthorized'},401);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))).map(b=>b.toString(16).padStart(2,'0')).join('');
 const keys=await rest('hvb_backend_keys?select=id&enabled=eq.true&token_hash=eq.'+hash);
 if(!Array.isArray(keys)||keys.length!==1)return respond({error:'Unauthorized'},401);
 const text=await request.text();if(text.length>25000000)return respond({error:'Payload too large'},413);
 const input=JSON.parse(text);const {action,owner,ops,provider,label,secret}=input;
 if(typeof owner!=='string'||!owner||owner.length>250)return respond({error:'Invalid owner'},400);
 const memberships=await rest('hvb_memberships?actor=eq.'+encodeURIComponent(owner));const membership=memberships[0];
 if(membership&&!membership.active)return respond({error:'Access revoked'},403);
 const root=membership?.owner||owner,clientIds:string[]=membership?.client_ids||[];
 const ownerQuery=encodeURIComponent(root);
 const visible=(r:any)=>!membership||((r.kind==='client'?clientIds.includes(r.id):clientIds.includes(r.client_id))&&!['settings','employee','goal','revenue','quote','invoice'].includes(r.kind));
 if(action==='context')return respond({actor:owner,owner:root,role:membership?'caller':'admin',clientIds});
 if(action==='members'){
  if(membership)return respond({error:'Administrator required'},403);
  return respond({members:await rest('hvb_memberships?owner=eq.'+ownerQuery+'&select=actor,client_ids,active')});
 }
 if(action==='member_put'){
  if(membership||typeof input.actor!=='string'||!/^supabase:[0-9a-f-]{36}$/.test(input.actor)||!Array.isArray(input.clientIds)||input.clientIds.length>100)return respond({error:'Invalid membership'},400);
  if(input.actor===owner)return respond({error:'Cannot assign the administrator as caller'},400);const children=await rest('hvb_memberships?owner=eq.'+encodeURIComponent(input.actor)+'&select=actor&limit=1');if(children.length)return respond({error:'Account manages another workspace'},400);const user=await fetch(projectUrl+'/auth/v1/admin/users/'+input.actor.slice(9),{headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey}});if(!user.ok)return respond({error:'User must already have an account'},400);
  for(const id of input.clientIds){const found=await rest('hvb_records?owner=eq.'+ownerQuery+'&kind=eq.client&id=eq.'+encodeURIComponent(id)+'&select=id');if(!found.length)return respond({error:'Unknown client'},400)}
  const previous=await rest('hvb_memberships?actor=eq.'+encodeURIComponent(input.actor));if(previous[0]&&previous[0].owner!==root)return respond({error:'User belongs to another workspace'},409);
  const r=await fetch(projectUrl+'/rest/v1/hvb_memberships?on_conflict=actor',{method:'POST',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates'},body:JSON.stringify({actor:input.actor,owner:root,client_ids:input.clientIds,active:input.active!==false})});if(!r.ok)throw Error('Membership failed');return respond({ok:true});
 }
 if(action==='plan_prepare'){
  if(typeof input.fingerprint!=='string'||input.fingerprint.length!==64||!input.plan?.ops||input.plan.ops.length>40000)return respond({error:'Invalid plan'},400);
  const prior=await rest('hvb_batches?actor=eq.'+encodeURIComponent(owner)+'&fingerprint=eq.'+input.fingerprint+'&select=id,state,expires_at');
  if(prior[0]&& (prior[0].state==='done'||Date.parse(prior[0].expires_at)>Date.now()))return respond({batch:prior[0]});if(prior[0]){const expired=await fetch(projectUrl+'/rest/v1/hvb_batches?id=eq.'+prior[0].id,{method:'PATCH',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'},body:JSON.stringify({fingerprint:crypto.randomUUID()})});if(!expired.ok)throw Error('Expired preview could not be retired');}
  const result=await rest('hvb_batches?select=id,state,expires_at',{actor:owner,owner:root,fingerprint:input.fingerprint,plan:input.plan});
  const saved=await rest('hvb_batches?actor=eq.'+encodeURIComponent(owner)+'&fingerprint=eq.'+input.fingerprint+'&select=id,state,expires_at');return respond({batch:saved[0]});
 }
 if(action==='plan_get'){
  const found=await rest('hvb_batches?actor=eq.'+encodeURIComponent(owner)+'&id=eq.'+encodeURIComponent(input.id));if(!found[0])return respond({error:'Batch not found'},404);const b=found[0];return respond({batch:{id:b.id,state:b.state,expiresAt:b.expires_at,...b.plan,ops:undefined}});
 }
 if(action==='plan_execute')return respond(await rest('rpc/hvb_execute_batch',{p_actor:owner,p_id:input.id}));
 if(action==='claim')return respond(await rest('rpc/hvb_claim_call',{p_actor:owner,p_prospect:input.prospectId,p_nonce:input.nonce}));
 if(action==='lease_update'){
  const path='hvb_call_leases?owner=eq.'+ownerQuery+'&actor=eq.'+encodeURIComponent(owner)+'&nonce=eq.'+encodeURIComponent(input.nonce);
  const r=await fetch(projectUrl+'/rest/v1/'+path,{method:input.release?'DELETE':'PATCH',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json',Prefer:'return=representation'},body:input.release?undefined:JSON.stringify({expires_at:new Date(Date.now()+7200000).toISOString()})});if(!r.ok)throw Error('Lease update failed');const updated=await r.json();return respond({ok:updated.length===1});
 }

 if(['connection_get','connection_put','connection_delete'].includes(action)){
  if(!['gmail','openai','twilio'].includes(provider))return respond({error:'Invalid provider'},400);
  if(provider==='twilio'&&membership&&action!=='connection_get')return respond({error:'Administrator required'},403);
  const connectionOwner=provider==='twilio'?root:owner;const path='hvb_connections?owner=eq.'+encodeURIComponent(connectionOwner)+'&provider=eq.'+provider;
  if(action==='connection_get'){const found=await rest(path+'&select=label,secret,updated_at');return respond({connection:found[0]||null});}
  if(action==='connection_put'&&(typeof secret!=='string'||secret.length>16000||typeof label!=='string'||label.length>250))return respond({error:'Invalid connection'},400);
  const response=await fetch(projectUrl+'/rest/v1/'+(action==='connection_put'?'hvb_connections?on_conflict=owner,provider':path),{method:action==='connection_put'?'POST':'DELETE',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},body:action==='connection_put'?JSON.stringify({owner:connectionOwner,provider,label,secret,updated_at:new Date().toISOString()}):undefined});
  if(!response.ok)throw Error('Connection operation failed');return respond({ok:true});
 }
 if(action==='list'){
  const records=[];let start=0;
  while(true){const page=await rest(`hvb_records?owner=eq.${ownerQuery}&order=updated_at.desc,id.asc&limit=1000&offset=${start}`);records.push(...page.filter(visible).map((r:any)=>({id:r.id,kind:r.kind,clientId:r.client_id,data:r.data,version:r.version})));if(page.length<1000)break;start+=1000;if(start>50000)throw Error('Workspace exceeds current pagination limit');}
  if(membership){const own=await rest('hvb_records?owner=eq.'+encodeURIComponent(owner)+'&kind=eq.settings');records.push(...own.filter((r:any)=>r.data.integration==='mcp-oauth').map((r:any)=>({id:r.id,kind:r.kind,clientId:r.client_id,data:r.data,version:r.version})));}return respond({records});
 }
 if(action==='audit'&&membership)return respond({audit:[]});
 if(action==='audit')return respond({audit:await rest(`hvb_audit?owner=eq.${ownerQuery}&select=action,record_id,at&order=at.desc&limit=100`)});
 if(action==='batch'){if(!Array.isArray(ops)||ops.length>40000)return respond({error:'Invalid operations'},400);return respond(await rest('rpc/hvb_apply_changes',{p_owner:owner,p_ops:ops}));}
 return respond({error:'Unknown action'},400);
 }catch(e){return respond({error:e instanceof Error?e.message:'Database request failed'},400)}
});
