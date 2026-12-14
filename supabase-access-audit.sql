-- Read-only audit. Every value should be true.
select
  not pg_catalog.has_table_privilege('anon','public.gib_saves','SELECT') as anon_no_read,
  not pg_catalog.has_table_privilege('authenticated','public.gib_saves','SELECT') as authenticated_no_direct_read,
  not pg_catalog.has_table_privilege('authenticated','public.gib_saves','INSERT') as authenticated_no_direct_insert,
  not pg_catalog.has_table_privilege('authenticated','public.gib_saves','UPDATE') as authenticated_no_direct_update,
  not pg_catalog.has_table_privilege('authenticated','public.gib_saves','DELETE') as authenticated_no_direct_delete,
  not pg_catalog.has_function_privilege('anon','public.gib_sync(jsonb)','EXECUTE') as anon_no_sync,
  not pg_catalog.has_function_privilege('anon','public.gib_delete_account(text)','EXECUTE') as anon_no_delete,
  pg_catalog.has_function_privilege('authenticated','public.gib_sync(jsonb)','EXECUTE') as account_sync_allowed,
  pg_catalog.has_function_privilege('authenticated','public.gib_delete_account(text)','EXECUTE') as account_self_delete_allowed,
  (select c.relrowsecurity from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='gib_saves') as rls_enabled;
