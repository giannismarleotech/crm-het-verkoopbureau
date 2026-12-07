create table public.hvb_records (
 id uuid not null, owner text not null, kind text not null check (kind in ('client','campaign','prospect','list','followup','call','script','time','employee','settings','report')),
 client_id text not null default '', data jsonb not null, version integer not null default 1, updated_at timestamptz not null default now(), primary key(owner,id)
);
create index hvb_records_owner_kind on public.hvb_records(owner,kind);
create index hvb_records_client on public.hvb_records(owner,client_id);
create unique index hvb_prospect_email on public.hvb_records(owner,client_id,lower(btrim(data->>'email'))) where kind='prospect' and coalesce(btrim(data->>'email'),'')<>'';
create unique index hvb_prospect_phone on public.hvb_records(owner,client_id,regexp_replace(data->>'phone','[^0-9]','','g')) where kind='prospect' and coalesce(regexp_replace(data->>'phone','[^0-9]','','g'),'')<>'';
create unique index hvb_prospect_person on public.hvb_records(owner,client_id,lower(btrim(data->>'company')),lower(btrim(data->>'name'))) where kind='prospect' and coalesce(btrim(data->>'name'),'')<>'';
create table public.hvb_audit (id uuid primary key default gen_random_uuid(),owner text not null,action text not null,record_id uuid not null,at timestamptz not null default now());
create index hvb_audit_owner_at on public.hvb_audit(owner,at desc);
create table public.hvb_backend_keys (id text primary key,token_hash text not null unique,enabled boolean not null default true,created_at timestamptz not null default now());
alter table public.hvb_records enable row level security;
alter table public.hvb_audit enable row level security;
alter table public.hvb_backend_keys enable row level security;
revoke all on public.hvb_records,public.hvb_audit,public.hvb_backend_keys from anon,authenticated;
grant select,insert,update,delete on public.hvb_records,public.hvb_audit to service_role;
grant select on public.hvb_backend_keys to service_role;
-- No anonymous/authenticated policies: the owner-private app is the authorization boundary.
-- Edge Function verifies its scoped backend key; only its built-in service role invokes this RPC.
create function public.hvb_apply_changes(p_owner text,p_ops jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare op jsonb; r jsonb; affected integer; k text; cid text; current_kind text; current_client text;
begin
 if p_owner is null or length(p_owner)=0 or length(p_owner)>250 then raise exception 'Invalid owner'; end if;
 if jsonb_typeof(p_ops)<>'array' or jsonb_array_length(p_ops)>2200 then raise exception 'Invalid batch';end if;
 for op in select value from jsonb_array_elements(p_ops) loop
  r:=op->'row';k:=r->>'kind';cid:=coalesce(r->>'clientId','');
  if op->>'type' in ('insert','update') then
   if k not in ('client','employee','settings') and not exists(select 1 from public.hvb_records where owner=p_owner and id::text=cid and kind='client') then raise exception 'Invalid client';end if;
   if op->>'type'='insert' then
    insert into public.hvb_records(id,owner,kind,client_id,data,version) values((r->>'id')::uuid,p_owner,k,cid,r->'data',1);
   else
    select kind,client_id into current_kind,current_client from public.hvb_records where owner=p_owner and id=(r->>'id')::uuid for update;
    if current_kind is null or current_kind<>k or current_client<>cid then raise exception 'Invalid record';end if;
    update public.hvb_records set data=r->'data',version=version+1,updated_at=now() where owner=p_owner and id=(r->>'id')::uuid and version=(op->>'version')::integer;
    get diagnostics affected=row_count;
    if affected<>1 then raise exception 'Version conflict' using errcode='40001';end if;
   end if;
  elsif op->>'type'='delete' then
   if exists(select 1 from public.hvb_records where owner=p_owner and client_id=op->>'id') then raise exception 'Linked records exist';end if;
   delete from public.hvb_records where owner=p_owner and id=(op->>'id')::uuid;
  elsif op->>'type'='audit' then
   insert into public.hvb_audit(owner,action,record_id) values(p_owner,op->>'action',(op->>'id')::uuid);
  else raise exception 'Invalid operation';end if;
 end loop;
 return jsonb_build_object('ok',true);
end; $$;
revoke all on function public.hvb_apply_changes(text,jsonb) from public,anon,authenticated;
grant execute on function public.hvb_apply_changes(text,jsonb) to service_role;
