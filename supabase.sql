-- À coller une seule fois dans Supabase > SQL Editor, puis « Run »
create table public.animes (
  user_id  uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id       text    not null,
  version  bigint  not null,
  supprime boolean not null default false,
  donnees  jsonb,
  primary key (user_id, id)
);

-- Sécurité : chaque compte ne voit et ne modifie que ses propres lignes
alter table public.animes enable row level security;

create policy "mes titres" on public.animes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.animes from anon, authenticated;
grant select, insert, update on public.animes to authenticated;

-- Un appareil resté en retard n'écrase pas une version plus récente
create function public.garder_le_plus_recent() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.version < old.version then
    return null;
  end if;
  return new;
end;
$$;

create trigger animes_plus_recent before update on public.animes
  for each row execute function public.garder_le_plus_recent();
