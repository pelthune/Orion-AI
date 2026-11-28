-- Le Système · base de données de la synchro (à coller une seule fois dans Supabase › SQL Editor › Run)
-- Chaque joueur ne peut lire et écrire que ses propres données (Row Level Security).

create table if not exists public.etats (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  doc        text        not null,
  data       jsonb       not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, doc)
);

-- Verrous contre le remplissage de la base par un faux compte :
-- seulement les 4 documents utilisés par l'app, et 500 Ko maximum chacun (soit 2 Mo par joueur au plus).
alter table public.etats drop constraint if exists etats_doc_autorise;
alter table public.etats add constraint etats_doc_autorise
  check (doc in ('systeme-core', 'systeme-journal', 'systeme-muscu', 'systeme-jarvis'));
alter table public.etats drop constraint if exists etats_taille_max;
alter table public.etats add constraint etats_taille_max
  check (octet_length(data::text) <= 500000);

alter table public.etats enable row level security;

-- Les joueurs connectés peuvent utiliser la table (les règles ci-dessous limitent chacun à ses propres lignes).
grant select, insert, update on public.etats to authenticated;

drop policy if exists "lire ses donnees" on public.etats;
drop policy if exists "creer ses donnees" on public.etats;
drop policy if exists "modifier ses donnees" on public.etats;

create policy "lire ses donnees"     on public.etats for select using (auth.uid() = user_id);
create policy "creer ses donnees"    on public.etats for insert with check (auth.uid() = user_id);
create policy "modifier ses donnees" on public.etats for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Écrit un document : remplace tout (p_merge = false) ou fusionne les champs (p_merge = true).
create or replace function public.ecrire_etat(p_doc text, p_data jsonb, p_merge boolean)
returns timestamptz
language plpgsql
security invoker
set search_path = public
as $$
declare
  t timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'non connecté';
  end if;
  insert into public.etats (user_id, doc, data, updated_at)
  values (auth.uid(), p_doc, p_data, t)
  on conflict (user_id, doc) do update
    set data = case when p_merge then public.etats.data || excluded.data else excluded.data end,
        updated_at = t;
  return t;
end;
$$;

-- Seuls les joueurs connectés peuvent appeler la fonction (pas les visiteurs anonymes).
revoke execute on function public.ecrire_etat(text, jsonb, boolean) from public, anon;
grant execute on function public.ecrire_etat(text, jsonb, boolean) to authenticated;
-- Personne ne peut supprimer de lignes depuis l'app (la suppression du compte efface tout, via « on delete cascade »).
revoke delete, truncate on public.etats from anon, authenticated;
-- Les visiteurs non connectés n'ont aucun droit sur la table (Supabase leur en donne par défaut).
revoke all on public.etats from anon;

-- « Supprimer mon compte » dans l'app : un joueur connecté supprime uniquement SON compte.
-- Ses données partent avec (on delete cascade).
create or replace function public.supprimer_mon_compte()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'non connecté';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke execute on function public.supprimer_mon_compte() from public, anon;
grant execute on function public.supprimer_mon_compte() to authenticated;
