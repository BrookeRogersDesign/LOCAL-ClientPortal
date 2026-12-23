-- LOCAL Digital Marketing Hub: run once in Supabase > SQL Editor. Safe to run again.
-- Only people listed in hub_members can read or change anything, even if someone else creates an account.

create table if not exists public.hub_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name    text not null
);
create table if not exists public.hub_docs (
  path       text primary key check (path ~ '^(items|months)/[A-Za-z0-9_-]{1,64}$'),
  data       jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default clock_timestamp()
);

create or replace function public.hub_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hub_members where user_id = (select auth.uid()));
$$;

alter table public.hub_members enable row level security;
alter table public.hub_docs    enable row level security;
revoke all on public.hub_members, public.hub_docs from public, anon, authenticated;
grant select on public.hub_members to authenticated;
grant select, insert, update, delete on public.hub_docs to authenticated;

drop policy if exists "members see members" on public.hub_members;
create policy "members see members" on public.hub_members for select to authenticated using (public.hub_ok());
drop policy if exists "members use docs" on public.hub_docs;
create policy "members use docs" on public.hub_docs for all to authenticated using (public.hub_ok()) with check (public.hub_ok());

-- Combines two people's changes to the same entry instead of overwriting one with the other.
create or replace function public.hub_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; r jsonb := coalesce(a, '{}');
begin
  for k, v in select * from jsonb_each(b) loop
    r := r || jsonb_build_object(k, case
      when jsonb_typeof(v) = 'object' and jsonb_typeof(r -> k) = 'object' then public.hub_merge(r -> k, v) else v end);
  end loop;
  return r;
end $$;

create or replace function public.hub_stamp() returns text
language sql stable set search_path = '' as $$
  select md5(coalesce(string_agg(path || updated_at::text, ',' order by path), '')) from public.hub_docs;
$$;

create or replace function public.hub_load() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if not public.hub_ok() then return jsonb_build_object('member', false); end if;
  return jsonb_build_object('member', true, 'stamp', public.hub_stamp(),
    'people', (select coalesce(jsonb_object_agg(user_id, name), '{}') from public.hub_members),
    'docs',   (select coalesce(jsonb_object_agg(path, data), '{}') from public.hub_docs));
end $$;

create or replace function public.hub_save(p_path text, p_data jsonb, p_new boolean) returns void
language plpgsql set search_path = '' as $$
begin
  if p_new then
    insert into public.hub_docs as d (path, data) values (p_path, p_data)
    on conflict (path) do update set data = public.hub_merge(d.data, excluded.data), updated_at = clock_timestamp();
  else
    update public.hub_docs set data = public.hub_merge(data, p_data), updated_at = clock_timestamp() where path = p_path;
    if not found then raise exception 'That item no longer exists' using errcode = 'P0002'; end if;
  end if;
end $$;

create or replace function public.hub_delete(p_path text) returns void
language sql set search_path = '' as $$ delete from public.hub_docs where path = p_path; $$;

-- Gives an existing login access to the hub. Only works here in the SQL Editor.
create or replace function public.hub_add(p_email text, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  select id into u from auth.users where lower(email) = lower(trim(p_email));
  if u is null then raise exception 'No login found for %. Add it under Authentication > Users first.', p_email; end if;
  insert into public.hub_members values (u, p_name) on conflict (user_id) do update set name = excluded.name;
  return p_name || ' can now use the hub';
end $$;

-- Changes someone's password. Only works here in the SQL Editor.
create or replace function public.hub_password(p_name text, p_password text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if length(p_password) < 10 then raise exception 'Use at least 10 characters'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf'))
  where id = (select user_id from public.hub_members where name = p_name);
  if not found then raise exception 'Nobody called % uses the hub', p_name; end if;
  return 'Password changed for ' || p_name;
end $$;

revoke all on function public.hub_ok(), public.hub_merge(jsonb, jsonb), public.hub_stamp(), public.hub_load(),
  public.hub_save(text, jsonb, boolean), public.hub_delete(text), public.hub_add(text, text),
  public.hub_password(text, text)
  from public, anon, authenticated;
grant execute on function public.hub_ok(), public.hub_merge(jsonb, jsonb), public.hub_stamp(), public.hub_load(),
  public.hub_save(text, jsonb, boolean), public.hub_delete(text) to authenticated;

-- Private image storage, 20 MB per image.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hub', 'hub', false, 20971520, array['image/*'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "members see hub images" on storage.objects;
create policy "members see hub images" on storage.objects for select to authenticated using (bucket_id = 'hub' and public.hub_ok());
drop policy if exists "members add hub images" on storage.objects;
create policy "members add hub images" on storage.objects for insert to authenticated with check (bucket_id = 'hub' and public.hub_ok());
