import {randomBytes,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const token=randomBytes(48).toString('base64url');
const hash=createHash('sha256').update(token).digest('hex');
const wrangler=fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js',import.meta.url));
const result=spawnSync(process.execPath,[wrangler,'secret','put','HVB_BACKEND_TOKEN','--name','crm-het-verkoopbureau'],{input:token+'\n',stdio:['pipe','inherit','inherit']});
if(result.error||result.status!==0){console.error('De sleutel is niet geïnstalleerd. Controleer je Wrangler-login en probeer opnieuw.');process.exit(1)}
const id='worker-'+randomBytes(12).toString('hex');
console.log('\nVoer uitsluitend deze SQL uit in Supabase project nyeovdpntczfsnykyhrv:\n');
console.log(`INSERT INTO public.hvb_backend_keys (id, token_hash, enabled) VALUES ('${id}', '${hash}', true);`);
console.log('\nDe geheime sleutel zelf wordt niet getoond of op schijf opgeslagen.');
