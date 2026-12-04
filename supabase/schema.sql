-- NoizLab starter schema. Enable RLS; keep service role keys server-side.
create extension if not exists pgcrypto;
create table if not exists public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text, created_at timestamptz not null default now()
);
create table if not exists public.strategies(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 name text not null, description text, config jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.backtests(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 strategy_id uuid references public.strategies(id) on delete set null,
 symbol text not null, resolution text not null, data_source text not null,
 config jsonb not null, metrics jsonb not null default '{}'::jsonb,
 status text not null default 'completed' check(status in ('queued','running','completed','failed')),
 created_at timestamptz not null default now()
);
create table if not exists public.trade_journal(
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 symbol text not null, side text not null check(side in ('long','short')),
 entry_time timestamptz, exit_time timestamptz, entry_price numeric, exit_price numeric,
 quantity numeric, pnl numeric, notes text, tags text[] not null default '{}',
 created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.strategies enable row level security;
alter table public.backtests enable row level security;
alter table public.trade_journal enable row level security;
create policy "profile owner" on public.profiles for all using(id=auth.uid()) with check(id=auth.uid());
create policy "strategy owner" on public.strategies for all using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy "backtest owner" on public.backtests for all using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy "journal owner" on public.trade_journal for all using(user_id=auth.uid()) with check(user_id=auth.uid());
