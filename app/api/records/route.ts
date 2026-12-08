import {clientKeys} from '../../import-utils';
import {validateFinance,financeKinds} from '../../finance-model';
import {listRecords,listAudit,mutate,Mutation} from '../../store';
import { z } from 'zod';
import { getChatGPTUser } from '../../chatgpt-auth';
const kinds=['client','campaign','prospect','list','followup','call','script','time','employee','settings','report','task','goal','revenue','quote','invoice'] as const;
const input=z.object({id:z.string().min(1).max(100).optional(),kind:z.enum(kinds),clientId:z.string().max(100).default(''),data:z.record(z.unknown()),version:z.number().int().optional()});
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
async function identity(){return (await getChatGPTUser())?.userId;}
export async function GET(){const owner=await identity();if(!owner)return json({error:'Meld je aan om echte gegevens te gebruiken.'},401);try{return json({records:await listRecords(owner),audit:await listAudit(owner)})}catch{return json({error:'Database niet bereikbaar. Probeer opnieuw.'},503)}}
export async function POST(request:Request){return write(request);}
export async function PUT(request:Request){return write(request);}
async function write(request:Request){
 const owner=await identity();if(!owner)return json({error:'Aanmelden vereist.'},401);
 if(request.headers.get('origin') && request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Ongeldige oorsprong.'},403);
 try{
 const raw=await request.text();if(raw.length>2000000)return json({error:'Bestand te groot. Maximaal 2 MB per import.'},413);
 const body=JSON.parse(raw);const rows=Array.isArray(body)?body:[body];if(rows.length>1000)return json({error:'Importeer maximaal 1.000 rijen per keer.'},400);
 const parsed=rows.map(r=>input.parse(r));
 const existing=await listRecords(owner);
 const map=new Map(existing.map(r=>[r.id,r]));const keys=new Set<string>();
 const key=(d:any,c:string)=>[d.email?c+':mail:'+d.email.toLowerCase().trim():'',d.phone?c+':phone:'+d.phone.replace(/\D/g,''):'',d.company&&d.name?c+':name:'+d.company.toLowerCase().trim()+':'+d.name.toLowerCase().trim():''].filter(Boolean);
 existing.filter(r=>r.kind==='prospect').forEach(r=>key(r.data,r.clientId).forEach(k=>keys.add(k)));
 const clientSeen=new Set(existing.filter(r=>r.kind==='client').flatMap(r=>clientKeys(r.data)));
 const writes:Mutation[]=[];const saved:any[]=[];let skipped=0;const now=new Date().toISOString();
 for(const row of parsed){
  if(row.kind!=='client'&&row.kind!=='settings'&&row.kind!=='employee'&&!(['task','goal','revenue'].includes(row.kind)&&!row.clientId)&&(!row.clientId||map.get(row.clientId)?.kind!=='client'))return json({error:'Selecteer een bestaande klant.'},400);
  if(['client','campaign','list','script','employee'].includes(row.kind)&&!(row.data.name as string)?.trim())return json({error:'Naam is verplicht.'},400);
  if(row.kind==='prospect'&&!(row.data.company as string)?.trim())return json({error:'Bedrijfsnaam is verplicht.'},400);
  if(row.kind==='task'){const d=row.data;if(typeof d.name!=='string'||!d.name.trim()||d.name.length>180||!['Te doen','Bezig','Afgerond'].includes(String(d.status))||!['Laag','Normaal','Hoog'].includes(String(d.priority))||(d.due&&!/^\d{4}-\d{2}-\d{2}$/.test(String(d.due))))return json({error:'Controleer de taak, prioriteit en deadline.'},400);}
  if(financeKinds.includes(row.kind)){try{row.data=validateFinance(row.kind,row.data)}catch(e){return json({error:(e as Error).message},400)}if(row.kind==='goal'&&row.clientId)return json({error:'Een doel geldt voor alle klanten.'},400);if([...existing,...saved].some(r=>r.id!==row.id&&r.kind===row.kind&&(row.kind==='goal'?r.data.month===row.data.month:['quote','invoice'].includes(row.kind)&&String(r.data.number).toLowerCase()===String(row.data.number).toLowerCase())))return json({error:'Dit doel of documentnummer bestaat al.'},409);}
  const old=row.id?map.get(row.id):undefined;
  if(row.id&&!old)return json({error:'Gegeven bestaat niet.'},404);
  if(old&&(old.kind!==row.kind||old.clientId!==row.clientId))return json({error:'Type of klant wijzigen is niet toegestaan.'},400);
  if(old&&old.version!==row.version)return json({error:'Dit gegeven is intussen gewijzigd. Vernieuw de pagina.'},409);
  if(row.kind==='client'&&!old){const kk=clientKeys(row.data);if(kk.some(k=>clientSeen.has(k))){skipped++;continue;}kk.forEach(k=>clientSeen.add(k));}
  if(row.kind==='prospect'&&!old){const kk=key(row.data,row.clientId);if(kk.some(k=>keys.has(k))){skipped++;continue;}kk.forEach(k=>keys.add(k));}
  if(row.kind==='call'&&old&&['iphone','twilio'].includes(String(old.data.source))){if(typeof row.data.notes!=='string'||row.data.notes.length>15000)return json({error:'Controleer de notities.'},400);row.data={...old.data,notes:row.data.notes};}else if(row.kind==='call'&&(row.data.technical!=='Handmatig geregistreerd'||['iphone','twilio'].includes(String(row.data.source))||row.data.providerSid||row.data.terminal))return json({error:'Automatische oproepen worden uitsluitend door de telefoniekoppeling geregistreerd.'},400);
  if(row.kind==='call'&&!['iphone','twilio'].includes(String(old?.data.source))&&(!(row.data.results as any[])?.length))return json({error:'Kies minimaal één resultaat.'},400);
  if(row.kind==='call'){const p=map.get(String(row.data.prospectId));if(!p||p.clientId!==row.clientId)return json({error:'Ongeldige prospect.'},400);if(p.data.blocked)return json({error:'Deze prospect mag niet gecontacteerd worden.'},400);}
  if(row.kind==='time'&&(!Number.isFinite(Number(row.data.minutes))||Number(row.data.minutes)<=0))return json({error:'Vul een positieve tijdsduur in.'},400);
  const id=row.id||crypto.randomUUID(),version=(old?.version||0)+1;
  writes.push({type:old?'update':'insert',row:{...row,id,version},version:row.version});
  writes.push({type:'audit',id,action:(old?'Bijgewerkt: ':'Aangemaakt: ')+row.kind});saved.push({...row,id,version});
 }
 await mutate(owner,writes);
 return json({records:saved,skipped});
 }catch(e){return json({error:e instanceof z.ZodError?'Controleer de ingevulde velden.':'Opslaan mislukt. Probeer opnieuw.'},400);}
}
export async function DELETE(request:Request){const owner=await identity();if(!owner)return json({error:'Aanmelden vereist.'},401);if(request.headers.get('origin')&&request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Ongeldige oorsprong.'},403);try{const {id}=await request.json() as {id:string};const records=await listRecords(owner),row=records.find(r=>r.id===id);if(!row)return json({error:'Niet gevonden'},404);if(row.kind==='client'&&records.some(r=>r.clientId===id))return json({error:'Verwijder eerst de gekoppelde klantgegevens.'},409);await mutate(owner,[{type:'delete',id},{type:'audit',id,action:'Verwijderd: '+row.kind}]);return json({ok:true})}catch{return json({error:'Verwijderen mislukt.'},400)}}
