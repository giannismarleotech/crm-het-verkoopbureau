import {build} from 'esbuild';import assert from 'node:assert/strict';
const b=await build({entryPoints:['worker/mcp-records.ts'],bundle:true,format:'esm',platform:'node',write:false});const {readRecords,prepareRecordChanges,validateRecordChange}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].text).toString('base64'));
const rows=[{id:'c1',kind:'client',clientId:'',version:1,data:{name:'Acme',status:'Actief',hours:10}},{id:'p1',kind:'prospect',clientId:'c1',version:1,data:{name:'Jan',company:'Test',blocked:true}},{id:'s',kind:'settings',data:{secret:'SECRET'}}];
assert.throws(()=>readRecords({kind:'settings'},rows));assert.equal(readRecords({kind:'client'},rows).records.length,1);
assert.throws(()=>prepareRecordChanges([{kind:'settings',data:{name:'x'}}],rows));
assert.throws(()=>prepareRecordChanges([{kind:'client',data:{name:'New',token:'secret'}}],rows));
assert.throws(()=>prepareRecordChanges([{kind:'client',data:{name:'Acme'}}],rows));
assert.throws(()=>prepareRecordChanges([{kind:'client',id:'c1',version:0,data:{name:'Updated'}}],rows));
assert.throws(()=>prepareRecordChanges([{kind:'prospect',id:'p1',version:1,data:{blocked:false}}],rows));
assert.throws(()=>prepareRecordChanges([{kind:'list',clientId:'c1',data:{name:'List',year:2026,week:50,prospectIds:['p1']}}],rows));
assert.throws(()=>prepareRecordChanges([{kind:'task',clientId:'foreign',data:{name:'Task'}}],rows));
const finance={name:'Service',date:'2026-12-08',due:'2026-12-31',amountCents:10000,number:'2026-001',vat:21,status:'Concept'};
const plan=prepareRecordChanges([{kind:'invoice',clientId:'c1',data:finance},{kind:'task',data:{name:'Call tomorrow'}}],rows);assert.equal(plan.ops.length,4);assert.equal(rows.length,3);assert.equal(plan.ops[0].row.data.amountCents,10000);
assert.throws(()=>prepareRecordChanges([{kind:'invoice',clientId:'c1',data:finance},{kind:'invoice',clientId:'c1',data:finance}],rows));
assert.throws(()=>validateRecordChange(plan.ops[0].row,[...rows,{...plan.ops[0].row,id:'other'}]));
const update=prepareRecordChanges([{kind:'client',id:'c1',version:1,data:{contact:'Nicolas'}}],rows);assert.equal(update.ops[0].row.data.name,'Acme');assert.equal(update.ops[0].version,1);
for(const [kind,data] of Object.entries({campaign:{name:'Campaign',start:'2026-12-08'},script:{name:'Intro',intro:'Hello'},time:{employee:'Nicolas',date:'2026-12-08',minutes:60,type:'Bellen'},report:{name:'Week',year:2026,week:50,text:'Summary'},revenue:{name:'Revenue',date:'2026-12-08',amountCents:1000},quote:finance})){assert.equal(prepareRecordChanges([{kind,clientId:'c1',data}],rows).ops[0].row.kind,kind)}
console.log('PASS: expanded CRM proposals, field allowlists, customer scope, duplicates, versions, blocked prospects and finance validation');
