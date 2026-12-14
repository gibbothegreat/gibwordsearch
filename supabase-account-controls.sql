-- v3.4.2 migration for the EXISTING project. Does not delete any account when installed.
begin;
create or replace function public.gib_sync(changes jsonb)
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
  if not exists (select 1 from auth.users u where u.id=uid) then raise exception 'Account no longer exists'; end if;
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

-- No target user parameter: even a malicious caller can only delete their own authenticated account.
create or replace function public.gib_delete_account(confirmation text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  affected integer;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if confirmation is distinct from 'DELETE MY ACCOUNT' then raise exception 'Explicit confirmation required'; end if;
  -- Require a recent password authentication, not merely a refreshed access token.
  if not exists (
    select 1
    from pg_catalog.jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) as m(entry)
    where entry->>'method' = 'password'
      and (entry->>'timestamp')::numeric between extract(epoch from pg_catalog.now()) - 120
                                            and extract(epoch from pg_catalog.now()) + 5
  ) then raise exception 'Sign in with your password again before deleting your account'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,0));
  delete from auth.users where id=uid;
  get diagnostics affected = row_count;
  return affected=1;
end;
$$;
revoke all on function public.gib_delete_account(text) from public, anon;
grant execute on function public.gib_delete_account(text) to authenticated;
commit;
-- The existing foreign key cascades account deletion to gib_saves. Test on disposable accounts only.
