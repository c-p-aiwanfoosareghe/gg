-- HARBORLINE LOGISTICS: run this entire file in Supabase SQL Editor.
-- Public users can only read shipment data through the exact-code RPC functions.
-- Never put a Supabase service_role key in browser code.

create extension if not exists pgcrypto;

create table if not exists public.shipments (
  id uuid primary key default gen_random_uuid(),
  tracking_code text unique not null,
  sender_name text not null,
  recipient_name text not null,
  origin text not null,
  destination text not null,
  current_location text not null,
  latitude double precision,
  longitude double precision,
  package_summary text not null,
  current_status text not null check (current_status in (
    'Order Placed', 'Picked Up', 'In Transit', 'Out for Delivery', 'Delivered'
  )),
  estimated_delivery date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipments_latitude_range check (latitude is null or latitude between -90 and 90),
  constraint shipments_longitude_range check (longitude is null or longitude between -180 and 180)
);

create table if not exists public.shipment_events (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  status text not null check (status in (
    'Order Placed', 'Picked Up', 'In Transit', 'Out for Delivery', 'Delivered'
  )),
  location text not null,
  latitude double precision,
  longitude double precision,
  note text,
  occurred_at timestamptz not null default now(),
  constraint event_latitude_range check (latitude is null or latitude between -90 and 90),
  constraint event_longitude_range check (longitude is null or longitude between -180 and 180)
);

create table if not exists public.feedback_submissions (
  id uuid primary key default gen_random_uuid(),
  tracking_code text,
  customer_name text not null,
  email text,
  rating integer check (rating between 1 and 5),
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists shipment_events_shipment_time_idx
  on public.shipment_events (shipment_id, occurred_at desc);
create index if not exists shipments_tracking_code_idx
  on public.shipments (tracking_code);

-- Admin flag is read from protected Supabase Auth app_metadata, not user-editable user_metadata.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- Returns at most the single row with the exact unique tracking code.
create or replace function public.get_shipment_by_tracking_code(p_tracking_code text)
returns setof public.shipments
language sql
stable
security definer
set search_path = ''
as $$
  select s.*
  from public.shipments as s
  where s.tracking_code = btrim(p_tracking_code)
  limit 1;
$$;

-- Events are exposed only when joined to the shipment matching the exact supplied code.
create or replace function public.get_shipment_events_by_tracking_code(p_tracking_code text)
returns setof public.shipment_events
language sql
stable
security definer
set search_path = ''
as $$
  select e.*
  from public.shipment_events as e
  join public.shipments as s on s.id = e.shipment_id
  where s.tracking_code = btrim(p_tracking_code)
  order by e.occurred_at desc;
$$;

-- Keep function execution narrowly scoped.
revoke all on function public.is_admin() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.get_shipment_by_tracking_code(text) from public;
revoke all on function public.get_shipment_events_by_tracking_code(text) from public;
grant execute on function public.get_shipment_by_tracking_code(text) to anon, authenticated;
grant execute on function public.get_shipment_events_by_tracking_code(text) to anon, authenticated;

-- Enable RLS.
alter table public.shipments enable row level security;
alter table public.shipment_events enable row level security;
alter table public.feedback_submissions enable row level security;

-- Remove any broad table privileges, then grant only required operations.
revoke all on table public.shipments from anon, authenticated;
revoke all on table public.shipment_events from anon, authenticated;
revoke all on table public.feedback_submissions from anon, authenticated;

grant select, insert, update, delete on table public.shipments to authenticated;
grant select, insert, update, delete on table public.shipment_events to authenticated;
grant insert on table public.feedback_submissions to anon, authenticated;
grant select, delete on table public.feedback_submissions to authenticated;

drop policy if exists shipments_admin_all on public.shipments;
create policy shipments_admin_all
on public.shipments for all to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists shipment_events_admin_all on public.shipment_events;
create policy shipment_events_admin_all
on public.shipment_events for all to authenticated
using (public.is_admin())
with check (public.is_admin());

drop policy if exists feedback_public_insert on public.feedback_submissions;
create policy feedback_public_insert
on public.feedback_submissions for insert to anon, authenticated
with check (
  length(trim(customer_name)) between 1 and 120
  and length(trim(message)) between 1 and 5000
  and (email is null or length(email) <= 254)
  and (tracking_code is null or length(tracking_code) <= 80)
);

drop policy if exists feedback_admin_select on public.feedback_submissions;
create policy feedback_admin_select
on public.feedback_submissions for select to authenticated
using (public.is_admin());

drop policy if exists feedback_admin_delete on public.feedback_submissions;
create policy feedback_admin_delete
on public.feedback_submissions for delete to authenticated
using (public.is_admin());

-- Automatically maintain updated_at whenever an admin updates a shipment.
create or replace function public.touch_shipment_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists touch_shipment_updated_at_trigger on public.shipments;
create trigger touch_shipment_updated_at_trigger
before update on public.shipments
for each row execute function public.touch_shipment_updated_at();

-- Example shipment and map checkpoint. Coordinates are for Lokoja, Nigeria.
insert into public.shipments (
  tracking_code, sender_name, recipient_name, origin, destination,
  current_location, latitude, longitude, package_summary,
  current_status, estimated_delivery
)
values (
  'SHP-84920', 'Harborline Dispatch', 'Amina Yusuf',
  'Lagos, Nigeria', 'Abuja, Nigeria',
  'Lokoja, Nigeria', 7.8023, 6.7333,
  'Personal effects · 1 carton', 'In Transit', current_date + 2
)
on conflict (tracking_code) do nothing;

insert into public.shipment_events (
  shipment_id, status, location, latitude, longitude, note
)
select
  s.id, 'In Transit', 'Lokoja, Nigeria', 7.8023, 6.7333,
  'Shipment is moving through central Nigeria.'
from public.shipments s
where s.tracking_code = 'SHP-84920'
and not exists (
  select 1 from public.shipment_events e
  where e.shipment_id = s.id
);

-- ADMIN SETUP (do this only after creating your admin user in Supabase Auth):
-- Replace the email with your own admin email, then run this statement separately.
-- UPDATE auth.users
-- SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
-- WHERE email = 'YOUR_ADMIN_EMAIL';
--
-- Sign out and sign in again after assigning the role so the JWT is refreshed.
