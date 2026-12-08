import {build} from 'esbuild';import assert from 'node:assert/strict';
const b=await build({entryPoints:['worker/portal.ts'],bundle:true,format:'esm',platform:'node',write:false});const {portal}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const env={HVB_BACKEND_URL:'https://backend.example',HVB_BACKEND_TOKEN:'test',INTEGRATION_KEY:'test-encryption-key'};
let rows=[{id:'c1',kind:'client',clientId:'',version:1,data:{name:'Client One',notes:'INTERNAL SECRET'}},{id:'c2',kind:'client',clientId:'',version:1,data:{name:'PRIVATE OTHER CLIENT'}},{id:'p2',kind:'prospect',clientId:'c2',data:{company:'PRIVATE OTHER PROSPECT'}}];
const old=globalThis.fetch;globalThis.fetch=async(url,init)=>{assert.equal(url,env.HVB_BACKEND_URL);const b=JSON.parse(init.body);assert.equal(b.owner,'admin');if(b.action==='list')return Response.json({records:rows});if(b.action==='batch'){for(const op of b.ops){if(op.type==='insert'){assert.match(op.row.id,/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);assert.ok(!rows.some(r=>r.id===op.row.id));rows.push(op.row)}if(op.type==='update'){const i=rows.findIndex(r=>r.id===op.row.id);assert.equal(rows[i].version,op.version);rows[i]={...op.row,version:op.version+1}}}return Response.json({ok:true})}throw Error('Unexpected')};
function req(path,method='GET',data,token='',owner='admin',origin='https://crm.example'){return new Request('https://crm.example'+path,{method,headers:{Origin:origin,...(owner?{'oai-authenticated-user-id':owner}:{}),...(token?{Cookie:'__Host-hvb-portal='+token}:{})},body:data?JSON.stringify(data):undefined})}
try{
assert.equal((await portal(req('/api/client-portals','POST',{clientId:'c1'},'',''),env,true)).status,401);
assert.equal((await portal(req('/api/client-portals','POST',{clientId:'c1'},'','admin','https://evil.example'),env,true)).status,403);
const created=await(await portal(req('/api/client-portals','POST',{clientId:'c1'}),env,true)).json(),token=created.url.split('#')[1];assert.ok(token);
assert.equal((await portal(req('/api/portal/enter','POST',{token}),env)).status,200);
assert.equal((await portal(req('/api/portal/data'),env)).status,401);
const result=await(await portal(req('/api/portal/data','GET',null,token),env)).json();assert.equal(result.client.name,'Client One');assert.ok(!JSON.stringify(result).includes('PRIVATE'));assert.ok(!JSON.stringify(result).includes('INTERNAL'));
const input={name:'Uploaded list',batch:crypto.randomUUID(),clientId:'c2',rows:[{company:'A',name:'Jan',email:'jan@example.com'},{company:'A',name:'Jan',email:'jan@example.com'}]};
const upload=await(await portal(req('/api/portal/upload','POST',input,token),env)).json();assert.equal(upload.added,1);assert.equal(upload.skipped,1);assert.equal(rows.find(r=>r.data?.email==='jan@example.com').clientId,'c1');assert.equal(rows.find(r=>r.data?.name==='Uploaded list').data.prospectIds.length,1);
assert.equal((await portal(req('/api/portal/upload','POST',input,token),env)).status,409);
await portal(req('/api/client-portals','DELETE',{clientId:'c1'}),env,true);assert.equal((await portal(req('/api/portal/data','GET',null,token),env)).status,401);
console.log('PASS: portal authorization, CSRF, isolated summaries, forced client scope, deduplication, upload replay, revocation');
}finally{globalThis.fetch=old}
