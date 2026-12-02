-- InvestHub · Carteira do usuário
-- Cada linha pertence a um usuário (auth.users). As políticas de RLS garantem
-- que cada pessoa só lê e altera os próprios dados, mesmo com a chave pública
-- do projeto no navegador. Rode este arquivo no SQL Editor do Supabase.

create table if not exists public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null,
  user_id uuid not null default auth.uid(),
  symbol text not null check (symbol ~ '^[A-Z0-9^][A-Z0-9.=^-]{0,19}$'),
  ticker text not null check (char_length(ticker) between 1 and 20),
  name text not null check (char_length(name) <= 200),
  asset_class text not null check (asset_class in ('acao', 'fii', 'etf', 'bdr', 'us_stock', 'us_etf', 'cripto')),
  side text not null check (side in ('buy', 'sell')),
  trade_date date not null,
  quantity numeric not null check (quantity > 0),
  price numeric not null check (price >= 0),
  fees numeric not null default 0 check (fees >= 0),
  currency text not null check (currency in ('BRL', 'USD')),
  fx_rate numeric not null default 1 check (fx_rate > 0),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  -- A carteira precisa ser do mesmo usuário.
  foreign key (portfolio_id, user_id) references public.portfolios (id, user_id) on delete cascade
);

create table if not exists public.fixed_income (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null,
  user_id uuid not null default auth.uid(),
  name text not null check (char_length(name) between 1 and 120),
  kind text not null check (kind in ('tesouro', 'cdb', 'lci', 'lca', 'lc', 'debenture', 'cri', 'cra', 'poupanca', 'outro')),
  indexer text not null check (indexer in ('cdi', 'selic', 'pre', 'ipca')),
  rate numeric not null check (rate >= 0 and rate <= 1000),
  start_date date not null,
  maturity_date date check (maturity_date is null or maturity_date >= start_date),
  amount numeric not null check (amount > 0),
  redeemed_at date check (redeemed_at is null or redeemed_at >= start_date),
  redeemed_amount numeric check (redeemed_amount is null or redeemed_amount >= 0),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  foreign key (portfolio_id, user_id) references public.portfolios (id, user_id) on delete cascade
);

create table if not exists public.incomes (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null,
  user_id uuid not null default auth.uid(),
  ticker text not null check (char_length(ticker) between 1 and 40),
  kind text not null check (kind in ('dividendo', 'jcp', 'rendimento', 'juros', 'outro')),
  pay_date date not null,
  amount numeric not null check (amount > 0),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  foreign key (portfolio_id, user_id) references public.portfolios (id, user_id) on delete cascade
);

create table if not exists public.targets (
  portfolio_id uuid not null,
  user_id uuid not null default auth.uid(),
  key text not null check (key in ('acao', 'fii', 'etf', 'bdr', 'us_stock', 'us_etf', 'cripto', 'renda_fixa')),
  target_pct numeric not null check (target_pct >= 0 and target_pct <= 100),
  primary key (portfolio_id, key),
  foreign key (portfolio_id, user_id) references public.portfolios (id, user_id) on delete cascade
);

create index if not exists portfolios_user_idx on public.portfolios (user_id);
create index if not exists trades_portfolio_idx on public.trades (portfolio_id, user_id);
create index if not exists fixed_income_portfolio_idx on public.fixed_income (portfolio_id, user_id);
create index if not exists incomes_portfolio_idx on public.incomes (portfolio_id, user_id);
create index if not exists targets_user_idx on public.targets (user_id);

-- Row Level Security: só o dono acessa.
do $$
declare t text;
begin
  foreach t in array array['portfolios', 'trades', 'fixed_income', 'incomes', 'targets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "dono" on public.%I', t);
    execute format(
      'create policy "dono" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end $$;
