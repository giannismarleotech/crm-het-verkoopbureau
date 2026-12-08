// Server-to-server boundary. Never ship this credential to a browser.
// This function authenticates a dedicated backend token, so verify_jwt is false.
const projectUrl = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const respond=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function rest(path:string,body?:unknown){const response=await fetch(projectUrl+'/rest/v1/'+path,{method:body?'POST':'GET',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(!response.ok)throw Error('Database operation failed');return response.json();}
Deno.serve(async(request:Request)=>{
 if(request.method!=='POST')return respond({error:'Method not allowed'},405);
 try{
 const token=request.headers.get('Authorization')?.replace(/^Bearer /,'')||'';
 if(token.length<40||token.length>256)return respond({error:'Unauthorized'},401);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))).map(b=>b.toString(16).padStart(2,'0')).join('');
 const keys=await rest('hvb_backend_keys?select=id&enabled=eq.true&token_hash=eq.'+hash);
 if(!Array.isArray(keys)||keys.length!==1)return respond({error:'Unauthorized'},401);
 const text=await request.text();if(text.length>2500000)return respond({error:'Payload too large'},413);
 const {action,owner,ops,provider,label,secret}=JSON.parse(text);
 if(typeof owner!=='string'||!owner||owner.length>250)return respond({error:'Invalid owner'},400);
 const ownerQuery=encodeURIComponent(owner);
 if(['connection_get','connection_put','connection_delete'].includes(action)){
  if(!['gmail','openai'].includes(provider))return respond({error:'Invalid provider'},400);
  const path='hvb_connections?owner=eq.'+ownerQuery+'&provider=eq.'+provider;
  if(action==='connection_get'){const found=await rest(path+'&select=label,secret,updated_at');return respond({connection:found[0]||null});}
  if(action==='connection_put'&&(typeof secret!=='string'||secret.length>16000||typeof label!=='string'||label.length>250))return respond({error:'Invalid connection'},400);
  const response=await fetch(projectUrl+'/rest/v1/'+(action==='connection_put'?'hvb_connections?on_conflict=owner,provider':path),{method:action==='connection_put'?'POST':'DELETE',headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey,'Content-Type':'application/json',Prefer:'resolution=merge-duplicates,return=minimal'},body:action==='connection_put'?JSON.stringify({owner,provider,label,secret,updated_at:new Date().toISOString()}):undefined});
  if(!response.ok)throw Error('Connection operation failed');return respond({ok:true});
 }
 if(action==='list'){
  const records=[];let start=0;
  while(true){const page=await rest(`hvb_records?owner=eq.${ownerQuery}&order=updated_at.desc,id.asc&limit=1000&offset=${start}`);records.push(...page.map((r:any)=>({id:r.id,kind:r.kind,clientId:r.client_id,data:r.data,version:r.version})));if(page.length<1000)break;start+=1000;if(start>50000)throw Error('Workspace exceeds current pagination limit');}
  return respond({records});
 }
 if(action==='audit')return respond({audit:await rest(`hvb_audit?owner=eq.${ownerQuery}&select=action,record_id,at&order=at.desc&limit=100`)});
 if(action==='batch'){if(!Array.isArray(ops)||ops.length>2200)return respond({error:'Invalid operations'},400);return respond(await rest('rpc/hvb_apply_changes',{p_owner:owner,p_ops:ops}));}
 return respond({error:'Unknown action'},400);
 }catch{return respond({error:'Database request failed'},400)}
});
