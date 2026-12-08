import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new DatabaseSync(':memory:');db.exec(fs.readFileSync('drizzle/0000_spicy_pyro.sql','utf8').replaceAll('--> statement-breakpoint',''));
const D1={prepare(sql){const stmt={sql,args:[],bind(...args){return {...stmt,args}},async all(){return {results:db.prepare(this.sql).all(...this.args)}},async first(){return db.prepare(this.sql).get(...this.args)||null}};return stmt},async batch(stmts){db.exec('BEGIN');try{const results=stmts.map(s=>db.prepare(s.sql).run(...s.args));db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};
globalThis.__hvbEnv={DB:D1};globalThis.__hvbUser={userId:'owner',displayName:'QA',email:'qa@example.com'};
async function route(path){const result=await build({entryPoints:[path],bundle:true,format:'esm',platform:'node',write:false,plugins:[{name:'test-bindings',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));b.onResolve({filter:/chatgpt-auth$/},()=>({path:'auth',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='env'?'export const env=globalThis.__hvbEnv':'export async function getChatGPTUser(){return globalThis.__hvbUser}',loader:'js'}))}}]});return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'))}
const records=await route('app/api/records/route.ts'),calls=await route('app/api/call/route.ts');
async function send(module,method,data){const r=await module[method](new Request('https://qa.local/api/'+(module===records?'records':'call'),{method,headers:{'Content-Type':'application/json','Origin':'https://qa.local'},body:data?JSON.stringify(data):undefined}));return {status:r.status,...await r.json()}}
globalThis.__hvbUser=null;assert.equal((await send(records,'GET')).status,401);globalThis.__hvbUser={userId:'owner',displayName:'QA',email:'qa@example.com'};
const c=(await send(records,'POST',{kind:'client',clientId:'',data:{name:'QA'}})).records[0];
assert.equal((await send(records,'POST',{kind:'prospect',clientId:'wrong',data:{company:'No'}})).status,400);
const imported=await send(records,'POST',[1,2].map(()=>({kind:'prospect',clientId:c.id,data:{company:'Example',name:'Person',email:'test@example.com'}})));
assert.equal(imported.records.length,1);assert.equal(imported.skipped,1);const p=imported.records[0];
assert.equal((await send(records,'PUT',{...p,version:99,data:{...p.data,name:'lost update'}})).status,409);
const payload={prospectId:p.id,version:p.version,results:['Terugbellen'],notes:'QA note',due:'',duration:60};
assert.equal((await send(calls,'POST',payload)).status,400);assert.equal((await send(records,'GET')).records.filter(r=>r.kind==='call').length,0);
const logged=await send(calls,'POST',{...payload,due:'2026-12-10T12:00'});assert.equal(logged.status,200);assert.equal(logged.records.length,3);assert.ok(logged.records.some(r=>r.kind==='followup'));
assert.equal((await send(calls,'POST',{...payload,due:'2026-12-10T12:00'})).status,409);
const updated=logged.records.find(r=>r.kind==='prospect');const blocked=await send(calls,'POST',{...payload,version:updated.version,results:['Niet meer contacteren']});assert.equal(blocked.status,200);
assert.equal((await send(calls,'POST',{...payload,version:updated.version+1,results:['Niet opgenomen']})).status,400);
assert.equal((await send(records,'DELETE',{id:c.id})).status,409);
const task=(await send(records,'POST',{kind:'task',clientId:'',data:{name:'Prepare call',status:'Te doen',priority:'Hoog',due:'2026-12-10'}})).records[0];assert.ok(task);
assert.equal((await send(records,'POST',{kind:'task',clientId:'',data:{name:'',status:'wrong',priority:'Hoog'}})).status,400);
assert.equal((await send(records,'POST',{kind:'task',clientId:'wrong',data:{name:'No access',status:'Te doen',priority:'Hoog'}})).status,400);
assert.equal((await send(records,'PUT',{...task,data:{...task.data,status:'Afgerond'}})).status,200);
assert.equal((await send(records,'PUT',{...task,data:{...task.data,status:'Bezig'}})).status,409);
globalThis.__hvbUser={userId:'other',email:'other@example.com'};assert.equal((await send(records,'GET')).records.length,0);assert.equal((await send(records,'PUT',p)).status,400);assert.equal((await send(records,'PUT',task)).status,404); // client validation also enforces ownership
console.log('PASS: authentication, tenant isolation, duplicate import, stale updates, required callback, atomic call+followup, repeat-submit prevention, do-not-contact, linked-client deletion');

const clientsImport=await send(records,'POST',[{kind:'client',data:{name:'Import klant',email:'import@example.com'}},{kind:'client',data:{name:' IMPORT KLANT '}},{kind:'client',data:{name:'Andere naam',email:'IMPORT@example.com'}}]);
assert.equal(clientsImport.records.length,1);assert.equal(clientsImport.skipped,2);
assert.equal((await send(records,'POST',{kind:'client',data:{name:'Import klant'}})).skipped,1);
console.log('PASS: client batch and repeat import duplicates skipped');
const leads=await route('app/api/import-leads/route.ts');
globalThis.__hvbUser=null;assert.equal((await send(leads,'POST',{})).status,401);
globalThis.__hvbUser={userId:'lead-owner',email:'lead@example.com'};
const leadClient=(await send(records,'POST',{kind:'client',data:{name:'Lead workspace'}})).records[0];
const leadPayload={clientId:leadClient.id,name:'Imported leads',prospects:[{company:'Lead A',email:'a@example.com'},{company:'Lead A',email:'a@example.com'}]};
assert.equal((await leads.POST(new Request('https://qa.local/api/import-leads',{method:'POST',headers:{Origin:'https://evil.example'},body:JSON.stringify(leadPayload)}))).status,403);
const leadResult=await send(leads,'POST',leadPayload);assert.equal(leadResult.status,200);assert.equal(leadResult.added,1);assert.equal(leadResult.listSize,1);assert.equal((await send(records,'GET')).records.filter(r=>r.kind==='list').length,1);
const before=(await send(records,'GET')).records.length;assert.equal((await send(leads,'POST',{...leadPayload,prospects:[{company:'Not saved'},{company:''}]})).status,400);assert.equal((await send(records,'GET')).records.length,before);
globalThis.__hvbUser={userId:'different-owner',email:'different@example.com'};assert.equal((await send(leads,'POST',leadPayload)).status,400);assert.equal((await send(records,'GET')).records.length,0);
console.log('PASS: lead-list endpoint authentication, CSRF, persistence, invalid-import rollback and owner isolation');
