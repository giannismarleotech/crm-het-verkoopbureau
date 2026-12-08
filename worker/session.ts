export type LoginEnv={HVB_AUTH_URL?:string;HVB_AUTH_KEY?:string;HVB_BACKEND_URL?:string;HVB_BACKEND_TOKEN?:string};
const cookieName='__Host-hvb-session';
const common={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:common});
const cookie=(token:string,age:number)=>`${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
function session(request:Request){return request.headers.get('Cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||''}
function config(env:LoginEnv){return !!(env.HVB_AUTH_URL&&env.HVB_AUTH_KEY&&env.HVB_BACKEND_URL&&env.HVB_BACKEND_TOKEN)}
async function auth(env:LoginEnv,path:string,init:RequestInit={}){return fetch(env.HVB_AUTH_URL+'/auth/v1/'+path,{...init,headers:{apikey:env.HVB_AUTH_KEY!,'Content-Type':'application/json',...init.headers},signal:AbortSignal.timeout(10000)})}
export async function loginGate(request:Request,env:LoginEnv):Promise<Request|Response>{
 const url=new URL(request.url),path=url.pathname;
 const headers=new Headers(request.headers);
 for(const name of [...headers.keys()])if(name.startsWith('oai-authenticated-user-'))headers.delete(name);
 if(path==='/login'&&request.method==='GET')return loginPage(url.searchParams.has('expired'));
 if(path==='/portal'||path.startsWith('/_next/static/')||path.startsWith('/brand/')||path==='/favicon.svg')return new Request(request,{headers});
 if(!config(env))return json({error:'De databaseverbinding wordt ingesteld. Probeer straks opnieuw.'},503);
 if(path==='/auth/login'){
  if(request.method!=='POST')return json({error:'Methode niet toegestaan'},405);
  if(request.headers.get('Origin')!==url.origin)return json({error:'Ongeldige oorsprong'},403);
  if(Number(request.headers.get('Content-Length')||0)>4096)return json({error:'Aanvraag te groot'},413);
  try{
   const raw=await request.text();if(raw.length>4096)return json({error:'Aanvraag te groot'},413);
   const {username,password}=JSON.parse(raw);const name=typeof username==='string'?username.trim().toLowerCase():'';
   if(!/^[a-z0-9._-]{3,40}$/.test(name)||typeof password!=='string'||password.length>256||password.length<1)return json({error:'Gebruikersnaam of wachtwoord is niet correct.'},401);
   const response=await auth(env,'token?grant_type=password',{method:'POST',body:JSON.stringify({email:name+'@users.hvb.invalid',password})});
   const data:any=await response.json();
   if(response.status===429)return json({error:'Te veel pogingen. Wacht even en probeer opnieuw.'},429);
   if(!response.ok||!data.access_token||data.user?.app_metadata?.hvb_enabled!==true)return json({error:'Gebruikersnaam of wachtwoord is niet correct.'},401);
   // Do not retain or expose refresh tokens. Sessions expire after at most one hour.
   const result=json({ok:true});result.headers.set('Set-Cookie',cookie(data.access_token,Math.min(3600,data.expires_in||3600)));return result;
  }catch{return json({error:'Aanmelden lukt momenteel niet. Probeer opnieuw.'},503)}
 }
 if(path==='/auth/logout'){
  if(request.method!=='POST')return json({error:'Methode niet toegestaan'},405);
  if(request.headers.get('Origin')!==url.origin)return json({error:'Ongeldige oorsprong'},403);
  const token=session(request);
  if(token){try{await auth(env,'logout?scope=local',{method:'POST',headers:{Authorization:'Bearer '+token}})}catch{}}
  const result=new Response(null,{status:303,headers:{...common,Location:'/login','Set-Cookie':cookie('',0)}});return result;
 }
 const token=session(request);
 if(token&&token.length<12000){try{
  const response=await auth(env,'user',{headers:{Authorization:'Bearer '+token}});const user:any=await response.json();
  if(response.ok&&user.id&&user.email&&user.app_metadata?.hvb_enabled===true){headers.set('oai-authenticated-user-id','supabase:'+user.id);headers.set('oai-authenticated-user-email',user.email);return new Request(request,{headers})}
 }catch{return json({error:'Aanmelding kan tijdelijk niet gecontroleerd worden.'},503)}}
 if(path.startsWith('/api/'))return json({error:'Je sessie is verlopen. Meld opnieuw aan.'},401);
 return new Response(null,{status:303,headers:{...common,Location:'/login'+(token?'?expired=1':''),'Set-Cookie':cookie('',0)}});
}
function loginPage(expired:boolean){return new Response(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inloggen | Het Verkoopbureau</title><link rel="icon" href="/favicon.svg"><style>*{box-sizing:border-box}body{margin:0;background:#f4f5ef;color:#0c4043;font:16px system-ui,sans-serif;min-height:100dvh;display:grid;grid-template-columns:1fr 1fr}.brand{background:#0c4043;padding:60px 10%;display:flex;flex-direction:column;justify-content:space-between;color:#fff;position:relative;overflow:hidden}.brand:after{content:'';position:absolute;width:700px;height:700px;border:1px solid #ffffff0f;border-radius:50%;right:-400px;bottom:-200px;pointer-events:none}.logo{width:185px}.label{letter-spacing:3px;font-size:12px;color:#cb921f}.brand h1{font-size:clamp(35px,4vw,62px);font-weight:500;line-height:1.13;letter-spacing:-2px}.brand h1 span{color:#cb921f}.brand p{color:#bac7bf;line-height:1.8;max-width:380px}.brand small{color:#9aaea4}main{display:flex;align-items:center;justify-content:center;padding:40px}form{width:100%;max-width:390px}h2{font-size:32px;font-weight:500;letter-spacing:-1px;margin:12px 0}form>p{color:#68786c;line-height:1.6;margin-bottom:32px}label{display:block;font-size:14px;margin:20px 0 9px}input{width:100%;padding:15px 16px;border:1px solid #d5dccf;border-radius:8px;font:inherit;background:#fff;color:#0c4043}input:focus{outline:2px solid #cb921f;outline-offset:2px}button{width:100%;padding:16px;border:0;border-radius:8px;background:#0c4043;color:#fff;font:inherit;cursor:pointer;margin-top:27px;transition:background .2s,transform .2s}button:hover{background:#29483d;transform:translateY(-1px)}button:disabled{opacity:.6;cursor:wait}#error{color:#9f342c;font-size:14px;min-height:20px;margin-top:18px}form small{display:block;color:#6b796e;line-height:1.6;margin-top:28px}@media(max-width:760px){body{grid-template-columns:1fr}.brand{padding:30px;gap:25px}.logo{width:145px}.brand h1{font-size:34px;margin:0}.brand p,.brand>small{display:none}main{padding:35px 25px}.brand h1 br{display:none}h2{font-size:28px}}</style></head><body><aside class="brand"><div><img class="logo" src="/brand/logo-official.webp" alt="Het Verkoopbureau"></div><div><div class="label">HVB CALL OS</div><h1>Meer gesprekken.<br><span>Meer mogelijkheden.</span></h1><p>Je klanten, prospecten en opvolgingen. Samen op één vertrouwde plek.</p></div><small>Het Verkoopbureau · Jouw commerciële werkplek</small></aside><main><form id="login"><div class="label">WELKOM TERUG</div><h2>Jouw werkdag begint hier.</h2><p>Meld je aan met je gebruikersnaam en wachtwoord.</p><label for="username">Gebruikersnaam</label><input id="username" name="username" autocomplete="username" required autofocus autocapitalize="none" spellcheck="false"><label for="password">Wachtwoord</label><input id="password" name="password" type="password" autocomplete="current-password" required><button id="submit" type="submit">Inloggen</button><div id="error" role="alert">${expired?'Je sessie is verlopen. Meld opnieuw aan.':''}</div><small>Beveiligde werkplek · Alleen voor toegelaten gebruikers.<br>Hulp nodig met je account? Neem contact op met je beheerder.</small></form></main><script>document.getElementById('login').addEventListener('submit',async e=>{e.preventDefault();const b=document.getElementById('submit'),error=document.getElementById('error');b.disabled=true;b.textContent='Even aanmelden…';error.textContent='';try{const r=await fetch('/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:document.getElementById('username').value,password:document.getElementById('password').value})});const d=await r.json();if(!r.ok)throw Error(d.error||'Aanmelden mislukt.');document.getElementById('password').value='';const next=new URLSearchParams(location.search).get('next');location.replace(next&&next.startsWith('/oauth/authorize?')?next:'/'+location.hash)}catch(err){error.textContent=err.message;b.disabled=false;b.textContent='Inloggen'}});</script></body></html>`,{headers:{...common,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}})}
