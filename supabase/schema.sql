-- Reference copy of the schema. The app applies it automatically on first connection.

create table if not exists trips (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  origin text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  currency text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  status text not null default 'active' check (status in ('active', 'closed')),
  is_demo boolean not null default false,
  budget bigint,
  closed_at timestamptz,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  name text not null,
  role text not null default 'member' check (role in ('admin', 'member')),
  token text not null unique,
  color text not null,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  upi_id text, -- optional UPI ID (name@bank) for "Pay via UPI"
  created_at timestamptz not null default now()
);
create index if not exists members_trip_idx on members(trip_id);
alter table members add column if not exists upi_id text; -- for databases created before UPI support

create table if not exists stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  name text not null,
  position integer not null,
  arrive_at text,
  depart_at text,
  notes text not null default '',
  mode_to_next text,
  lat double precision,
  lng double precision,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
create index if not exists stops_trip_idx on stops(trip_id, position);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  title text not null,
  amount bigint not null check (amount > 0),
  category text not null,
  spent_on date not null,
  paid_by uuid not null references members(id),
  split_type text not null check (split_type in ('equal', 'exact')),
  participants jsonb not null,
  kind text not null default 'expense' check (kind in ('expense', 'settlement')),
  is_planned boolean not null default false,
  notes text not null default '',
  created_by uuid references members(id) on delete set null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists expenses_trip_idx on expenses(trip_id, spent_on);
-- Original currency, amount and the exchange rate used, for expenses entered in another currency.
alter table expenses add column if not exists fx jsonb;

create table if not exists activity (
  id bigserial primary key,
  trip_id uuid not null references trips(id) on delete cascade,
  member_id uuid references members(id) on delete set null,
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists activity_trip_idx on activity(trip_id, id desc);
