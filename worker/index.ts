import {campaigns} from './campaigns';
import {voice} from './voice';
import {mcp} from './mcp';
import handler from 'vinext/server/fetch-handler';
import {portal} from './portal';
import {integrations} from './integrations';
import {loginGate} from './session';
export default {
 async fetch(request:Request,env:Cloudflare.Env,ctx:ExecutionContext){
  if(import.meta.env.DEV){
   const headers=new Headers(request.headers);
   for(const name of [...headers.keys()])if(name.startsWith('oai-authenticated-user-'))headers.delete(name);
   return handler.fetch(new Request(request,{headers}),env,ctx);
  }
  const publicPortal=await voice(request,env,true)||await mcp(request,env)||await portal(request,env);
  if(publicPortal)return publicPortal;
  const authorized=await loginGate(request,env);
  if(authorized instanceof Response)return authorized;
  const integration=await campaigns(authorized,env)||await voice(authorized,env)||await mcp(authorized,env,true)||await portal(authorized,env,true)||await integrations(authorized,env);
  const response=integration||await handler.fetch(authorized,env,ctx);
  const headers=new Headers(response.headers);
  headers.set('Cache-Control','private, no-store');
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('Referrer-Policy','same-origin');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
 }
};
