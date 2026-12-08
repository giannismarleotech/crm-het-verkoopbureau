-- Phone jobs remain owner-scoped in the existing RLS-protected records table.
alter table public.hvb_records drop constraint hvb_records_kind_check;
alter table public.hvb_records add constraint hvb_records_kind_check check (kind in ('client','campaign','prospect','list','followup','call','script','time','employee','settings','report','task','goal','revenue','quote','invoice','iphone-request'));
create unique index hvb_iphone_pending_prospect_unique on public.hvb_records(owner,(data->>'prospectId')) where kind='iphone-request' and data->>'state' in ('pending','started');
create unique index hvb_iphone_event_unique on public.hvb_records(owner,(data->>'deviceId'),(data->>'eventId')) where kind='call' and data->>'source'='iphone';
