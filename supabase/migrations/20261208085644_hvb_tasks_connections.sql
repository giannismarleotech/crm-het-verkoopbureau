alter table public.hvb_records drop constraint hvb_records_kind_check;
alter table public.hvb_records add constraint hvb_records_kind_check check (kind in ('client','campaign','prospect','list','followup','call','script','time','employee','settings','report','task'));
create table public.hvb_connections (owner text not null,provider text not null check(provider in ('gmail','openai')),label text not null default '',secret text not null,updated_at timestamptz not null default now(),primary key(owner,provider));
alter table public.hvb_connections enable row level security;
revoke all on public.hvb_connections from public,anon,authenticated;
grant select,insert,update,delete on public.hvb_connections to service_role;
create or replace function public.hvb_apply_changes(p_owner text,p_ops jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare op jsonb; r jsonb; affected integer; k text; cid text; current_kind text; current_client text;
begin
 if p_owner is null or length(p_owner)=0 or length(p_owner)>250 then raise exception 'Invalid owner'; end if;
 if jsonb_typeof(p_ops)<>'array' or jsonb_array_length(p_ops)>2200 then raise exception 'Invalid batch';end if;
 for op in select value from jsonb_array_elements(p_ops) loop
  r:=op->'row';k:=r->>'kind';cid:=coalesce(r->>'clientId','');
  if op->>'type' in ('insert','update') then
   if k not in ('client','employee','settings') and not (k='task' and cid='') and not exists(select 1 from public.hvb_records where owner=p_owner and id::text=cid and kind='client') then raise exception 'Invalid client';end if;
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
