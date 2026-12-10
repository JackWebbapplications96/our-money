-- Our Money: imported bank transactions (the Spending tab).
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.

create table public.transactions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fingerprint  text not null,           -- stops the same transaction being imported twice
  account      text,                    -- e.g. "Account ••3864"
  date         date not null,
  description  text not null,
  type         text,                    -- bank's code, e.g. DEB, DD, FPO, TFR
  amount       numeric(12,2) not null,  -- negative = money out, positive = money in
  balance      numeric(12,2),
  category     text,                    -- only set when you pick one for a single transaction
  ignored      boolean not null default false,  -- left out of the analysis (e.g. buying a car)
  source       text,                    -- file it came from
  created_at   timestamptz not null default now(),
  unique (user_id, fingerprint)
);

create index transactions_user_date on public.transactions (user_id, date);

-- Each signed-in person can only see and change their own transactions.
alter table public.transactions enable row level security;

create policy "own transactions" on public.transactions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.transactions to authenticated;
