import type {Row} from './model';
export const financeKinds=['goal','revenue','quote','invoice'];
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels'}).format(new Date());
export const euros=(c:number)=>new Intl.NumberFormat('nl-BE',{style:'currency',currency:'EUR'}).format(c/100);
const date=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T12:00:00Z').toISOString().slice(0,10)===v;
export function validateFinance(kind:string,d:Record<string,any>){
 if(kind==='goal'){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.month)||!Number.isSafeInteger(d.amountCents)||d.amountCents<=0||d.amountCents>1e11)throw Error('Kies een maand en een positief doelbedrag.');return {month:d.month,amountCents:d.amountCents};}
 if(typeof d.name!=='string'||!d.name.trim()||d.name.length>180||!date(d.date)||!Number.isSafeInteger(d.amountCents)||d.amountCents<=0||d.amountCents>1e11)throw Error('Controleer omschrijving, datum en bedrag.');
 const clean:any={name:d.name.trim(),date:d.date,amountCents:d.amountCents,notes:String(d.notes||'').slice(0,5000)};
 if(kind!=='revenue'){
  const statuses=kind==='quote'?['Concept','Verstuurd','Geaccepteerd','Afgewezen']:['Concept','Open','Betaald','Geannuleerd'];
  if(typeof d.number!=='string'||!d.number.trim()||d.number.length>60||!statuses.includes(d.status)||!date(d.due)||d.due<d.date||![0,6,12,21].includes(d.vat))throw Error('Controleer nummer, status, vervaldatum en btw.');
  Object.assign(clean,{number:d.number.trim(),status:d.status,due:d.due,vat:d.vat});
 }
 return clean;
}
export function monthStats(rows:Row[],month:string){
 const selected=rows.filter(r=>r.data.date?.slice(0,7)===month);
 const invoices=selected.filter(r=>r.kind==='invoice'&&['Open','Betaald'].includes(r.data.status));
 const manual=selected.filter(r=>r.kind==='revenue').reduce((s,r)=>s+r.data.amountCents,0);
 const billed=invoices.reduce((s,r)=>s+r.data.amountCents,0);
 const paid=invoices.filter(r=>r.data.status==='Betaald').reduce((s,r)=>s+r.data.amountCents,0);
 const target=rows.find(r=>r.kind==='goal'&&r.data.month===month)?.data.amountCents||0;
 return {manual,billed,paid,total:manual+billed,target,remaining:Math.max(0,target-manual-billed),percent:target?Math.round((manual+billed)/target*100):0};
}
