alter table public.hvb_records drop constraint hvb_records_kind_check;
alter table public.hvb_records add constraint hvb_records_kind_check check (kind in ('client','campaign','prospect','list','followup','call','script','time','employee','settings','report','task','goal','revenue','quote','invoice','iphone-request','session','call-intent'));
alter table public.hvb_connections drop constraint hvb_connections_provider_check;
alter table public.hvb_connections add constraint hvb_connections_provider_check check(provider in ('gmail','openai','twilio'));
create table public.hvb_memberships(actor text primary key,owner text not null,client_ids text[] not null default '{}',active boolean not null default true,created_at timestamptz not null default now(),check(actor<>owner));
create table public.hvb_batches(id uuid primary key default gen_random_uuid(),actor text not null,owner text not null,fingerprint text not null,plan jsonb not null,state text not null default 'pending' check(state in ('pending','done')),created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '30 minutes',unique(actor,fingerprint));
create table public.hvb_call_leases(owner text not null,prospect_id uuid not null,actor text not null,nonce uuid not null,expires_at timestamptz not null,primary key(owner,prospect_id));
alter table public.hvb_memberships enable row level security;
alter table public.hvb_batches enable row level security;
alter table public.hvb_call_leases enable row level security;
revoke all on public.hvb_memberships,public.hvb_batches,public.hvb_call_leases from anon,authenticated;
grant all on public.hvb_memberships,public.hvb_batches,public.hvb_call_leases to service_role;
create unique index hvb_active_session on public.hvb_records(owner,(data->>'actorId'),(data->>'listId')) where kind='session';
create unique index hvb_provider_call on public.hvb_records(owner,(data->>'providerSid')) where kind='call' and data->>'source'='twilio';
create or replace function public.hvb_apply_changes(p_owner text,p_ops jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare op jsonb; r jsonb; affected integer; k text; cid text; current_kind text; current_client text; current_data jsonb; actor text:=p_owner; root_owner text; row_owner text; private_auth boolean; membership public.hvb_memberships%rowtype;
begin
 if p_owner is null or length(p_owner)=0 or length(p_owner)>250 then raise exception 'Invalid owner';end if;
 select * into membership from public.hvb_memberships where hvb_memberships.actor=p_owner;
 if found and not membership.active then raise exception 'Access revoked';end if;
 root_owner:=coalesce(membership.owner,p_owner);perform pg_advisory_xact_lock(hashtextextended(root_owner,0));
 if jsonb_typeof(p_ops)<>'array' or jsonb_array_length(p_ops)>40000 then raise exception 'Invalid batch';end if;
 for op in select value from jsonb_array_elements(p_ops) loop
  r:=op->'row';k:=r->>'kind';cid:=coalesce(r->>'clientId','');private_auth:=k='settings' and r->'data'->>'integration'='mcp-oauth';row_owner:=case when private_auth then actor else root_owner end;
  if op->>'type' in ('insert','update') then
   if k not in ('client','employee','settings') and not (k in ('task','goal','revenue') and cid='') and not exists(select 1 from public.hvb_records where owner=root_owner and id::text=cid and kind='client') then raise exception 'Invalid client';end if;
   if membership.actor is not null and not coalesce(private_auth,false) and (not (cid=any(membership.client_ids)) or k not in ('prospect','list','followup','call','script','time','report','task','session','call-intent')) then raise exception 'Outside assigned workspace';end if;
   if k in ('session','call-intent') and r->'data'->>'actorId' is distinct from actor then raise exception 'Invalid actor';end if;
   if op->>'type'='insert' then
    if k='prospect' and coalesce(r->'data'->>'contactId','')<>'' and exists(select 1 from public.hvb_records where owner=row_owner and kind='prospect' and client_id=cid and lower(trim(data->>'contactId'))=lower(trim(r->'data'->>'contactId'))) then raise exception 'Contact identity already exists';end if;
    insert into public.hvb_records(id,owner,kind,client_id,data,version) values((r->>'id')::uuid,row_owner,k,cid,r->'data',1);
   else
    select kind,client_id,data into current_kind,current_client,current_data from public.hvb_records where owner=row_owner and id=(r->>'id')::uuid for update;
    if k in ('session','call-intent') and current_data->>'actorId' is distinct from actor then raise exception 'Invalid actor';end if;
    if current_kind is null or current_kind<>k or current_client<>cid then raise exception 'Invalid record';end if;
    update public.hvb_records set data=r->'data',version=version+1,updated_at=now() where owner=row_owner and id=(r->>'id')::uuid and version=(op->>'version')::integer;
    get diagnostics affected=row_count;if affected<>1 then raise exception 'Version conflict' using errcode='40001';end if;
   end if;
  elsif op->>'type'='delete' then
   if membership.actor is not null then raise exception 'Only administrator can delete';end if;
   if exists(select 1 from public.hvb_records where owner=root_owner and client_id=op->>'id') then raise exception 'Linked records exist';end if;
   delete from public.hvb_records where owner=root_owner and id=(op->>'id')::uuid;
  elsif op->>'type'='audit' then
   insert into public.hvb_audit(owner,action,record_id) values(root_owner,op->>'action'||' [actor:'||actor||']',(op->>'id')::uuid);
  else raise exception 'Invalid operation';end if;
 end loop;
 return jsonb_build_object('ok',true);
end;$$;
create or replace function public.hvb_execute_batch(p_actor text,p_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare b public.hvb_batches%rowtype;
begin
 select * into b from public.hvb_batches where id=p_id and actor=p_actor for update;
 if not found then raise exception 'Batch not found';end if;
 if b.state='done' then return jsonb_build_object('ok',true,'duplicate',true);end if;
 if b.expires_at<now() then raise exception 'Preview expired';end if;
 perform public.hvb_apply_changes(p_actor,b.plan->'ops');
 update public.hvb_batches set state='done',plan=jsonb_set(plan,'{ops}','[]'::jsonb) where id=p_id;
 return jsonb_build_object('ok',true,'summary',b.plan->'summary');
end;$$;
create or replace function public.hvb_claim_call(p_actor text,p_prospect uuid,p_nonce uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare m public.hvb_memberships%rowtype; root_owner text; cid text; n integer;
begin
 select * into m from public.hvb_memberships where actor=p_actor;
 if found and not m.active then raise exception 'Access revoked';end if;root_owner:=coalesce(m.owner,p_actor);
 select client_id into cid from public.hvb_records where owner=root_owner and id=p_prospect and kind='prospect';
 if cid is null or (m.actor is not null and not(cid=any(m.client_ids))) then raise exception 'No access';end if;
 insert into public.hvb_call_leases(owner,prospect_id,actor,nonce,expires_at) values(root_owner,p_prospect,p_actor,p_nonce,now()+interval '5 minutes') on conflict(owner,prospect_id) do update set actor=excluded.actor,nonce=excluded.nonce,expires_at=excluded.expires_at where hvb_call_leases.expires_at<now();
 get diagnostics n=row_count;if n<>1 then raise exception 'Contact is already reserved by a caller';end if;
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function public.hvb_apply_changes(text,jsonb),public.hvb_execute_batch(text,uuid),public.hvb_claim_call(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.hvb_apply_changes(text,jsonb),public.hvb_execute_batch(text,uuid),public.hvb_claim_call(text,uuid,uuid) to service_role;
