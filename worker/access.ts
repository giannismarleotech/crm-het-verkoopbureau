import {createRemoteJWKSet,jwtVerify} from 'jose';
export type AccessEnv={ACCESS_TEAM_DOMAIN?:string;ACCESS_AUD?:string;HVB_BACKEND_TOKEN?:string;HVB_BACKEND_URL?:string};
const keysets=new Map<string,ReturnType<typeof createRemoteJWKSet>>();
function denial(status:number,message:string){return new Response(message,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}})}
export async function authorizeRequest(request:Request,env:AccessEnv):Promise<Request|Response>{
 const clean=new Headers(request.headers);
 for(const name of [...clean.keys()])if(name.startsWith('oai-authenticated-user-'))clean.delete(name);
 const domain=(env.ACCESS_TEAM_DOMAIN||'').trim();
 const aud=(env.ACCESS_AUD||'').trim();
 if(!/^[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/.test(domain)||!aud||!env.HVB_BACKEND_TOKEN||!env.HVB_BACKEND_URL)return denial(503,'HVB Call OS is gebouwd. De beheerder moet Cloudflare Access en de databaseverbinding nog instellen. Zie docs/CLOUDFLARE.md in de repository.');
 const token=request.headers.get('Cf-Access-Jwt-Assertion');
 if(!token)return denial(401,'Meld je aan via de beveiligde Cloudflare Access-link van Het Verkoopbureau.');
 try{
  let jwks=keysets.get(domain);
  if(!jwks){jwks=createRemoteJWKSet(new URL(`https://${domain}/cdn-cgi/access/certs`));keysets.set(domain,jwks)}
  const {payload}=await jwtVerify(token,jwks,{issuer:`https://${domain}`,audience:aud,algorithms:['RS256'],requiredClaims:['sub','email','exp','iat'],clockTolerance:5});
  if(typeof payload.sub!=='string'||typeof payload.email!=='string'||!payload.email.includes('@'))return denial(401,'Ongeldige gebruikersidentiteit.');
  clean.set('oai-authenticated-user-id',`access:${domain}:${payload.sub}`);
  clean.set('oai-authenticated-user-email',payload.email);
  return new Request(request,{headers:clean});
 }catch{return denial(401,'Je sessie is verlopen of ongeldig. Meld opnieuw aan via Cloudflare Access.')}
}
