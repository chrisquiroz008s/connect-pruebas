-- Connect: esquema de base de datos.
-- Pégalo completo en Supabase › SQL Editor › New query › Run.

create extension if not exists pgcrypto;

create table if not exists public.academies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid unique references auth.users(id) on delete set null,   -- antiguo, ya no se usa
  name text not null,
  slug text not null unique,
  description text,
  contact_email text,
  active boolean not null default true,   -- false = desactivada por Connect
  platform_fee_percent numeric(5,2) not null default 3 check (platform_fee_percent between 0 and 30), -- comisión de Connect sobre el precio del plan
  stripe_account_id text unique,
  charges_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  name text not null,
  description text,
  amount integer not null check (amount > 0),          -- centavos MXN
  interval text not null check (interval in ('week','month')),
  stripe_product_id text,
  stripe_price_id text,
  stripe_fee_price_id text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  plan_id uuid references public.plans(id) on delete set null,
  student_name text not null,
  email text not null,
  phone text,
  stripe_customer_id text,
  stripe_subscription_id text not null unique,
  status text not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  amount integer,                                      -- centavos que paga este cliente por su plan
  application_fee_percent numeric(5,2),                -- % de la factura que se lleva Connect (como en Stripe)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Cuentas de Connect: administradores y academias entran con usuario y contraseña.
-- Connect da de alta la academia con su usuario; la academia crea su contraseña al entrar.
create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9._-]{2,39}$'),
  password_hash text,                      -- null = todavía no crea su contraseña
  password_set_at timestamptz,
  activation_code text,                    -- 6 dígitos para crear la contraseña la primera vez
  activation_attempts integer not null default 0,
  role text not null check (role in ('admin','academy')),
  academy_id uuid unique references public.academies(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((role = 'academy') = (academy_id is not null))
);

create index if not exists subscriptions_academy_idx on public.subscriptions(academy_id);
create index if not exists subscriptions_email_idx on public.subscriptions(lower(email));
create index if not exists plans_academy_idx on public.plans(academy_id);

-- La app solo lee y escribe desde el servidor con la service role key.
-- Con RLS activado y sin políticas, nadie puede leer estas tablas desde el navegador.
alter table public.academies enable row level security;
alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.accounts enable row level security;

-- Si tu base ya existía antes de las cuentas de Connect, corre también esto:
alter table public.academies alter column owner_id drop not null;
alter table public.academies add column if not exists contact_email text;
alter table public.academies add column if not exists active boolean not null default true;
alter table public.accounts add column if not exists activation_code text;
alter table public.accounts add column if not exists activation_attempts integer not null default 0;
alter table public.subscriptions add column if not exists amount integer;
alter table public.academies add column if not exists platform_fee_percent numeric(5,2) not null default 3 check (platform_fee_percent between 0 and 30);
alter table public.subscriptions add column if not exists application_fee_percent numeric(5,2);
