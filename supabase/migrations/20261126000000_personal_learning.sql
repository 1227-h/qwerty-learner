create table public.personal_words (
  user_id uuid not null references auth.users on delete cascade,
  word_key text not null check (char_length(word_key) between 1 and 90),
  entry jsonb not null check (jsonb_typeof(entry) = 'object' and octet_length(entry::text) <= 16000),
  edited_at timestamptz not null,
  change_id uuid not null,
  primary key (user_id, word_key)
);

create table public.personal_attempts (
  user_id uuid not null references auth.users on delete cascade,
  id uuid not null,
  word_key text not null check (char_length(word_key) between 1 and 90),
  attempted_at timestamptz not null,
  correct boolean not null,
  primary key (user_id, id)
);

alter table public.personal_words enable row level security;
alter table public.personal_attempts enable row level security;

revoke all on public.personal_words, public.personal_attempts from anon, authenticated;
grant select, insert, update on public.personal_words to authenticated;
grant select, insert on public.personal_attempts to authenticated;

create policy "Read own words" on public.personal_words for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own words" on public.personal_words for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own words" on public.personal_words for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Read own attempts" on public.personal_attempts for select to authenticated using ((select auth.uid()) = user_id);
create policy "Record own attempts" on public.personal_attempts for insert to authenticated with check ((select auth.uid()) = user_id);

create function public.merge_personal_words(changes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null then raise exception 'Authentication required'; end if;
  if jsonb_typeof(changes) is distinct from 'array' then raise exception 'Expected an array'; end if;
  if jsonb_array_length(changes) > 100 then raise exception 'At most 100 changes per request'; end if;

  insert into public.personal_words as current_word (user_id, word_key, entry, edited_at, change_id)
  select distinct on (word_key) owner_id, word_key, entry, edited_at, change_id
  from pg_catalog.jsonb_to_recordset(changes) as payload(word_key text, entry jsonb, edited_at timestamptz, change_id uuid)
  order by word_key, edited_at desc, change_id desc
  on conflict (user_id, word_key) do update
  set entry = excluded.entry, edited_at = excluded.edited_at, change_id = excluded.change_id
  where (excluded.edited_at, excluded.change_id) > (current_word.edited_at, current_word.change_id);
end;
$$;

revoke all on function public.merge_personal_words(jsonb) from public, anon;
grant execute on function public.merge_personal_words(jsonb) to authenticated;
