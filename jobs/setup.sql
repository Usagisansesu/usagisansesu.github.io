-- Run once in the SQL editor of a new Supabase project.
begin;
create table public.jobs_notebooks (
    owner_id uuid primary key references auth.users(id) on delete cascade,
    version uuid not null,
    notebook jsonb not null check (
        jsonb_typeof(notebook) = 'object'
        and notebook ?& array['manual','done','stars','hidden']
        and jsonb_typeof(notebook->'manual') = 'array'
        and jsonb_typeof(notebook->'done') = 'object'
        and jsonb_typeof(notebook->'stars') = 'array'
        and jsonb_typeof(notebook->'hidden') = 'array'
        and octet_length(notebook::text) <= 1048576
    )
);
alter table public.jobs_notebooks enable row level security;
revoke all on public.jobs_notebooks from public, anon, authenticated;
grant select, insert on public.jobs_notebooks to authenticated;
grant update (notebook, version) on public.jobs_notebooks to authenticated;
create policy "Read my notebook" on public.jobs_notebooks for select
    to authenticated using ((select auth.uid()) = owner_id);
create policy "Create my notebook" on public.jobs_notebooks for insert
    to authenticated with check ((select auth.uid()) = owner_id);
create policy "Edit my notebook" on public.jobs_notebooks for update
    to authenticated using ((select auth.uid()) = owner_id)
    with check ((select auth.uid()) = owner_id);
commit;
