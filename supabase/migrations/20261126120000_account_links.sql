-- Email and Google accounts linked to a wallet (access flows, S2 and S3).
-- user_id is the Supabase Auth user. Pronto stores no email and no password here. One wallet per
-- user and one user per wallet; the API only inserts, it never moves or deletes a link.
-- No foreign key to auth.users: deleting an identity must not silently free its wallet.
create table public.account_links (
  user_id    uuid not null,
  wallet     text not null,
  created_at timestamptz not null default now(),
  constraint account_links_pkey primary key (user_id),
  constraint account_links_wallet_key unique (wallet),
  constraint account_links_wallet_format check (wallet ~ '^G[A-Z2-7]{55}$')
);

-- Row level security enabled, NO policies: the Data API cannot read or write the links.
alter table public.account_links enable row level security;

-- ---------------------------------------------------------------------------
-- Lock down public: anon and authenticated get nothing, now or by default.
-- Keep this block LAST in every migration that adds objects to public.
-- ---------------------------------------------------------------------------

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

-- Supabase also installs default privileges for supabase_admin; clean them when we are allowed to.
do $$
begin
  alter default privileges for role supabase_admin in schema public revoke all on tables from anon, authenticated;
  alter default privileges for role supabase_admin in schema public revoke all on sequences from anon, authenticated;
  alter default privileges for role supabase_admin in schema public revoke all on functions from anon, authenticated;
exception when insufficient_privilege then
  raise notice 'skipped supabase_admin default privileges (insufficient privilege)';
end;
$$;

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;
revoke execute on all functions in schema public from public;
