import {getChatGPTUser} from '../../chatgpt-auth';
import {listRecords,mutate,type Mutation} from '../../store';
import {prepareLeadImport} from '../../lead-import';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){
 const owner=(await getChatGPTUser())?.userId;if(!owner)return json({error:'Aanmelden vereist.'},401);
 if(request.headers.get('Origin')!==new URL(request.url).origin)return json({error:'Ongeldige oorsprong.'},403);
 try{const body=await request.text();if(body.length>2000000)return json({error:'Import is te groot. Gebruik maximaal 2 MB aan gegevens.'},413);
 const plan=prepareLeadImport(JSON.parse(body),await listRecords(owner));await mutate(owner,plan.ops as Mutation[]);
 return json({records:plan.records,added:plan.added,skipped:plan.duplicates,blocked:plan.blocked,listSize:plan.listSize});
 }catch(e){return json({error:e instanceof Error&&e.name!=='ZodError'?e.message:'Controleer de werkomgeving, lijstnaam en maximaal 1.000 leads.'},400)}
}
