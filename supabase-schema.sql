-- Run in a NEW Supabase project. Only authenticated users may sync their own saves.
begin;
create table public.gib_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (key ~ '^gibwordsearch[.]v1[.]([0-9]|[1-9][0-9]|[1-2][0-9]{2}|3[0-5][0-9]|36[0-4])[.](normal|challenge)([.]best)?$' or key in ('gibwordsearch.settings','gibwordsearch.dailyDone')),
  value jsonb not null check (octet_length(value::text) <= 32768),
  rev integer not null default 1 check (rev > 0),
  primary key (user_id,key)
);
alter table public.gib_saves enable row level security;
revoke all on public.gib_saves from public, anon, authenticated;
-- The function is the only client entry point. SECURITY DEFINER uses explicit auth.uid()
-- scoping, a fixed search path, an account lock and a revision check on every write.
create function public.gib_sync(changes jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  item jsonb;
  k text;
  v jsonb;
  expected integer;
  affected integer;
  rejected jsonb := '[]'::jsonb;
  records jsonb;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if changes is null or jsonb_typeof(changes) <> 'array' then raise exception 'Expected an array'; end if;
  if jsonb_array_length(changes) > 1462 or octet_length(changes::text) > 4000000 then raise exception 'Payload too large'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,0));
  for item in select value from pg_catalog.jsonb_array_elements(changes) loop
    k := item->>'key'; v := item->'value'; expected := (item->>'rev')::integer;
    if k is null or v is null or expected is null or expected < 0 then raise exception 'Invalid save'; end if;
    if expected = 0 then
      insert into public.gib_saves(user_id,key,value,rev) values(uid,k,v,1) on conflict (user_id,key) do nothing;
    else
      update public.gib_saves set value=v, rev=rev+1 where user_id=uid and key=k and rev=expected;
    end if;
    get diagnostics affected = row_count;
    if affected = 0 then rejected := rejected || jsonb_build_array(k); end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('key',s.key,'value',s.value,'rev',s.rev)), '[]'::jsonb) into records
    from public.gib_saves s where s.user_id=uid;
  return jsonb_build_object('rows',records,'rejected',rejected);
end;
$$;
revoke all on function public.gib_sync(jsonb) from public, anon;
grant execute on function public.gib_sync(jsonb) to authenticated;
commit;
