import {z} from 'zod';
import {validateFinance} from '../app/finance-model';
import {contactKeys} from '../app/campaign/domain';
import {clientKeys} from '../app/import-utils';
import {seal,type IntegrationEnv} from './integrations';
const text=z.string().max(5000), short=z.string().max(180), name=short.trim().min(1);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{try{return new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v}catch{return false}});
const priority=z.enum(['Laag','Normaal','Hoog']);
const fields={
 client:z.object({name,contact:short.optional(),email:z.string().email().or(z.literal('')).optional(),phone:short.optional(),sector:short.optional(),country:short.optional(),notes:text.optional(),status:z.enum(['Actief','Gepauzeerd','Afgerond']).default('Actief'),hours:z.number().min(0).max(100000).default(0)}),
 prospect:z.object({company:name,firstName:short.optional(),lastName:short.optional(),generalPhone:short.optional(),companyId:short.optional(),contactId:short.optional(),website:short.optional(),linkedin:short.optional(),language:short.optional(),history:text.optional(),description:text.optional(),reason:text.optional(),objections:text.optional(),name:short.default(''),email:z.string().email().or(z.literal('')).optional(),phone:short.optional(),role:short.optional(),sector:short.optional(),country:short.optional(),notes:text.optional(),priority:priority.default('Normaal'),status:short.default('Nieuw'),blocked:z.boolean().default(false),campaign:short.optional()}),
 task:z.object({name,notes:text.optional(),due:date.or(z.literal('')).default(''),priority:priority.default('Normaal'),status:z.enum(['Te doen','Bezig','Afgerond']).default('Te doen'),assignee:short.optional()}),
 campaign:z.object({name,target:text.optional(),start:date,status:z.enum(['Actief','Voorbereiding','Gepauzeerd','Afgerond']).default('Voorbereiding'),notes:text.optional(),meetingTarget:z.number().int().min(0).optional(),hourBudget:z.number().min(0).optional()}),
 list:z.object({name,year:z.number().int().min(2000).max(2200),week:z.number().int().min(1).max(53),prospectIds:z.array(z.string().max(100)).min(1).max(10000),assignee:z.string().max(250).optional()}),
 followup:z.object({prospectId:z.string().min(1).max(10000),due:z.string().max(40).refine(v=>/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))),type:z.enum(['Terugbellen','Informatie per mail sturen','Meetingslots versturen','Commerciële opvolging','Opvolging informatie','Informatie versturen','Meeting','Research']),status:z.enum(['Open','Afgerond']).default('Open'),notes:text.optional()}),
 script:z.object({name,intro:text.default(''),question:text.default(''),interest:text.default(''),objection:text.default(''),closing:text.default('')}),
 time:z.object({employee:name,date,minutes:z.number().int().min(1).max(1440),type:z.enum(['Bellen','Voorbereiding','Research','Administratie']),notes:text.optional()}),
 report:z.object({name,week:z.number().int().min(1).max(53),year:z.number().int().min(2000).max(2200),text}),
 goal:z.object({month:z.string(),amountCents:z.number()}),
 revenue:z.object({name,date,amountCents:z.number(),notes:text.optional()}),
 quote:z.object({name,date,amountCents:z.number(),notes:text.optional(),number:short,due:date,vat:z.number(),status:z.string()}),
 invoice:z.object({name,date,amountCents:z.number(),notes:text.optional(),number:short,due:date,vat:z.number(),status:z.string()}),
};
export const recordKinds=[...Object.keys(fields),'call'];
const readable=new Set(['name','company','contact','email','phone','sector','country','notes','status','hours','role','priority','blocked','campaign','due','assignee','target','start','meetingTarget','hourBudget','year','week','prospectIds','prospectId','type','intro','question','interest','objection','closing','employee','date','minutes','text','month','amountCents','number','vat','duration','results','technical','phase','opportunityValue','firstName','lastName','generalPhone','companyId','contactId','companyKey','description','reason','history','objections','notBefore','lastContact','previousAttempts','nextAction','followupAt','invalidNumber','opportunityOpen','actorId','source','providerSid','connectedAt','terminal','attempted','resultSavedAt']);
export function readRecords(args:any,rows:any[]){
 if(!recordKinds.includes(args.kind))throw Error('Kies een ondersteund type');
 const query=String(args.query||'').trim().toLowerCase(),offset=args.offset??0;
 if(query.length>120||!Number.isSafeInteger(offset)||offset<0)throw Error('Ongeldige zoekopdracht');
 const selected=rows.filter(r=>r.kind===args.kind&&(!args.clientId||r.clientId===args.clientId)&&(!args.id||r.id===args.id)&&(!query||[r.data.name,r.data.company,r.data.number,r.data.notes].some(v=>String(v||'').toLowerCase().includes(query))));
 return {total:selected.length,nextOffset:offset+25<selected.length?offset+25:null,records:selected.slice(offset,offset+25).map(r=>({id:r.id,kind:r.kind,clientId:r.clientId,version:r.version,data:Object.fromEntries(Object.entries(r.data).filter(([k])=>readable.has(k)))}))};
}
export function prepareRecordChanges(changes:any[],records:any[]){
 if(!Array.isArray(changes)||!changes.length||changes.length>8)throw Error('Geef 1 tot 8 wijzigingen');
 const ops:any[]=[],summary:any[]=[],working=[...records],seen=new Set();
 for(const c of changes){
  if(!Object.hasOwn(fields,c.kind)||!c.data||Array.isArray(c.data)||typeof c.data!=='object')throw Error('Ongeldig type of velden');
  const old=c.id?records.find(r=>r.id===c.id):undefined;
  if(c.id&&(!old||old.kind!==c.kind||old.version!==c.version))throw Error('Gegeven ontbreekt of is gewijzigd. Lees het opnieuw.');
  if(c.kind==='prospect'&&old&&(old.data.blocked||old.data.status==='Niet meer contacteren')&&(c.data.blocked===false||c.data.status&&c.data.status!=='Niet meer contacteren'))throw Error('Een contactblokkade kan alleen handmatig in de CRM worden opgeheven.');
  const clientId=old?.clientId??c.clientId??'';
  if(typeof clientId!=='string'||old&&c.clientId!==undefined&&c.clientId!==clientId)throw Error('Klant wijzigen is niet toegestaan');
  if(['client','goal'].includes(c.kind)?!!clientId:!(['task','revenue'].includes(c.kind)&&!clientId)&&!records.some(r=>r.id===clientId&&r.kind==='client'))throw Error('Selecteer een bestaande klant');
  const schema=fields[c.kind as keyof typeof fields];
  // Validate supplied fields strictly, preserve existing fields outside the editable subset.
  schema.partial().strict().parse(c.data);
  let data:any={...old?.data,...schema.parse({...old?.data,...c.data})};
  if(['goal','revenue','quote','invoice'].includes(c.kind))data=validateFinance(c.kind,data);
  const row={id:old?.id||crypto.randomUUID(),kind:c.kind,clientId,version:old?.version||1,data};
  validateRecordChange(row,working);
  if(seen.has(row.id))throw Error('Wijzig een gegeven maar één keer per voorstel');seen.add(row.id);
  if(row.kind==='followup'){const p=records.find(r=>r.id===data.prospectId)!;row.data={...data,name:p.data.name,company:p.data.company};}
  if(row.kind==='prospect'&&data.blocked)row.data.status='Niet meer contacteren';
  ops.push({type:old?'update':'insert',row,...(old?{version:old.version}:{})},{type:'audit',id:row.id,action:'ChatGPT: '+(old?'bijgewerkt ':'aangemaakt ')+row.kind});
  summary.push({type:(old?'Bijwerken: ':'Aanmaken: ')+row.kind,name:data.name||data.company||data.number||data.month||data.type,client:records.find(r=>r.id===clientId)?.data.name||'Werkruimte',detail:JSON.stringify(c.data)});
  const index=working.findIndex(r=>r.id===row.id);if(index>=0)working[index]=row;else working.push(row);
 }
 return {ops,summary};
}
export function validateRecordChange(row:any,records:any[]){
 const others=records.filter(r=>r.id!==row.id),d=row.data;
 if(row.kind==='client'&&others.some(r=>r.kind==='client'&&clientKeys(r.data).some((k:string)=>clientKeys(d).includes(k))))throw Error('Klant bestaat al');
 if(row.kind==='prospect'&&others.some(r=>r.kind==='prospect'&&r.clientId===row.clientId&&!(d.contactId&&r.data.contactId&&d.contactId.toLowerCase()!==r.data.contactId.toLowerCase())&&contactKeys(r.data).some(k=>contactKeys(d).includes(k))))throw Error('Prospect bestaat al');
 if(row.kind==='goal'&&others.some(r=>r.kind==='goal'&&r.data.month===d.month))throw Error('Doel voor deze maand bestaat al; werk het bestaande doel bij');
 if(['quote','invoice'].includes(row.kind)&&others.some(r=>r.kind===row.kind&&r.data.number?.toLowerCase()===d.number.toLowerCase()))throw Error('Documentnummer bestaat al');
 if(row.kind==='prospect'&&d.campaign&&!records.some(r=>r.id===d.campaign&&r.kind==='campaign'&&r.clientId===row.clientId))throw Error('Campagne hoort niet bij deze klant');
 const ids=row.kind==='list'?d.prospectIds:row.kind==='followup'?[d.prospectId]:[];
 if(ids.some((id:string)=>!records.some(r=>r.id===id&&r.kind==='prospect'&&r.clientId===row.clientId&&!r.data.blocked&&r.data.status!=='Niet meer contacteren')))throw Error('Prospect ontbreekt, is geblokkeerd of hoort bij een andere klant');
}
export async function makeRecordPlan(changes:any[],records:any[],owner:string,env:IntegrationEnv){const plan=prepareRecordChanges(changes,records);return {actions:plan.summary,planToken:await seal({purpose:'assistant-actions',recordChanges:true,ops:plan.ops,summary:plan.summary},owner,env,'10m')}}
