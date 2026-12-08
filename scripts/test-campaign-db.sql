begin;
do $$
declare root text:='pilot-test:'||gen_random_uuid(); caller text:='pilot-test:'||gen_random_uuid(); other text:='pilot-test:'||gen_random_uuid(); c uuid:=gen_random_uuid(); foreign_c uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); private_id uuid:=gen_random_uuid(); bid uuid; nonce uuid:=gen_random_uuid(); result jsonb; blocked boolean; v integer;
begin
 insert into public.hvb_records(id,owner,kind,client_id,data,version) values(c,root,'client','','{"name":"Isolated test"}',1),(foreign_c,root,'client','','{"name":"Other test"}',1),(p,root,'prospect',c::text,'{"company":"Fixture","contactId":"test-1"}',1);
 insert into public.hvb_memberships(actor,owner,client_ids) values(caller,root,array[c::text]),(other,root,array[c::text]);
 perform public.hvb_apply_changes(caller,jsonb_build_array(jsonb_build_object('type','insert','row',jsonb_build_object('id',private_id,'kind','settings','clientId','','data','{"integration":"mcp-oauth"}'::jsonb))));
 assert exists(select 1 from public.hvb_records where owner=caller and id=private_id),'OAuth must stay actor private';
 blocked:=false;begin perform public.hvb_apply_changes(caller,jsonb_build_array(jsonb_build_object('type','insert','row',jsonb_build_object('id',gen_random_uuid(),'kind','prospect','clientId',foreign_c,'data','{"company":"Forbidden"}'::jsonb))));exception when others then blocked:=true;end;assert blocked,'Cross-customer insert must fail';
 perform public.hvb_claim_call(caller,p,nonce);blocked:=false;begin perform public.hvb_claim_call(other,p,gen_random_uuid());exception when others then blocked:=true;end;assert blocked,'Concurrent caller must be rejected';
 insert into public.hvb_batches(actor,owner,fingerprint,plan) values(caller,root,gen_random_uuid()::text,jsonb_build_object('summary','{"test":true}'::jsonb,'ops',jsonb_build_array(jsonb_build_object('type','update','version',1,'row',jsonb_build_object('id',p,'kind','prospect','clientId',c,'data','{"company":"Updated","contactId":"test-1"}'::jsonb))))) returning id into bid;
 perform public.hvb_execute_batch(caller,bid);result:=public.hvb_execute_batch(caller,bid);assert result->>'duplicate'='true','Replay must be a no-op';select version into v from public.hvb_records where owner=root and id=p;assert v=2,'Replay must not update twice';
 blocked:=false;begin perform public.hvb_execute_batch(other,bid);exception when others then blocked:=true;end;assert blocked,'Batch actor binding';
 blocked:=false;begin perform public.hvb_apply_changes(caller,jsonb_build_array(jsonb_build_object('type','update','version',2,'row',jsonb_build_object('id',p,'kind','prospect','clientId',c,'data','{"company":"Must roll back"}'::jsonb)),jsonb_build_object('type','update','version',0,'row',jsonb_build_object('id',p,'kind','prospect','clientId',c,'data','{"company":"Conflict"}'::jsonb))));exception when others then blocked:=true;end;assert blocked;assert (select data->>'company' from public.hvb_records where owner=root and id=p)='Updated','Full batch must roll back';
 update public.hvb_memberships set active=false where actor=caller;blocked:=false;begin perform public.hvb_claim_call(caller,p,gen_random_uuid());exception when others then blocked:=true;end;assert blocked,'Revocation must be immediate';
 assert not has_function_privilege('authenticated','public.hvb_apply_changes(text,jsonb)','execute'),'No direct public writes';assert not has_table_privilege('anon','public.hvb_call_leases','select'),'No public lease access';
end $$;
rollback;
select 'PASS: isolated SQL fixtures rolled back; memberships, private OAuth, exclusive leases, atomic rollback, batch replay, revocation and privileges' as result;
