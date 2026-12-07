import {build} from 'esbuild';
import assert from 'node:assert/strict';
const b=await build({entryPoints:['worker/session.ts'],bundle:true,format:'esm',platform:'node',write:false});
const {loginGate}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const env={HVB_AUTH_URL:'https://auth.example',HVB_AUTH_KEY:'public-test',HVB_BACKEND_URL:'https://backend.example',HVB_BACKEND_TOKEN:'server-only'};
const original=globalThis.fetch;let mode='ok',calls=0;
globalThis.fetch=async(url,init)=>{calls++;if(url.includes('token?'))return Response.json(mode==='bad'?{error:'invalid'}:{access_token:'test-session-token',expires_in:3600,user:{app_metadata:{hvb_enabled:mode!=='unapproved'}}},{status:mode==='bad'?400:200});if(url.includes('logout'))return new Response(null,{status:204});return Response.json({id:'user-123',email:'nicolas@users.hvb.invalid',app_metadata:{hvb_enabled:mode!=='unapproved'}},{status:mode==='expired'?401:200})};
const request=(path,init={})=>new Request('https://crm.example'+path,init);
const post=(path,body,origin='https://crm.example')=>request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
try{
 assert.equal((await loginGate(request('/api/records'),env)).status,401);
 assert.equal((await loginGate(request('/',{headers:{'oai-authenticated-user-id':'spoof','oai-authenticated-user-email':'spoof@example.com'}}),env)).status,303);
 assert.equal((await loginGate(post('/auth/login',{username:'nicolas',password:'test-password'},'https://evil.example'),env)).status,403);
 assert.equal((await loginGate(post('/auth/login',{username:'nicolas',password:'x'.repeat(5000)}),env)).status,413);
 mode='bad';assert.equal((await loginGate(post('/auth/login',{username:'nicolas',password:'wrong'}),env)).status,401);
 mode='unapproved';assert.equal((await loginGate(post('/auth/login',{username:'nicolas',password:'test-password'}),env)).status,401);
 mode='ok';const login=await loginGate(post('/auth/login',{username:'nicolas',password:'test-password'}),env);assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);assert.deepEqual(await login.json(),{ok:true});
 const signed=request('/api/records',{headers:{cookie:'__Host-hvb-session=test-session-token','oai-authenticated-user-id':'spoof'}});
 const trusted=await loginGate(signed,env);assert.ok(trusted instanceof Request);assert.equal(trusted.headers.get('oai-authenticated-user-id'),'supabase:user-123');
 mode='unapproved';assert.equal((await loginGate(signed,env)).status,401);
 mode='expired';assert.equal((await loginGate(signed,env)).status,401);
 mode='ok';const logout=await loginGate(post('/auth/logout',{}),env);assert.equal(logout.status,303);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await loginGate(post('/auth/logout',{},'https://evil.example'),env)).status,403);
 assert.equal((await loginGate(request('/api/records'),{})).status,503);
 console.log('PASS: protected routes, spoof prevention, origin checks, bad passwords, app authorization, secure session cookie, expiration, logout');
}finally{globalThis.fetch=original}
