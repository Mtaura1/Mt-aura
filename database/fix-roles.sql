-- ============================================================================
--  MT AURA — ROLE FIX
--  Fixes: "role access not working / all dashboards showing the same /
--         cannot view the Super Admin dashboard"
--
--  CAUSE: the demo accounts in YOUR database ended up with role = 'customer'
--  (the seed's role-alignment step never took effect in your project), so the
--  app correctly routed everyone to the storefront / customer dashboard and
--  locked /super-admin.
--
--  RUN: Supabase Dashboard → SQL Editor → paste this WHOLE file → Run.
--  It is idempotent — safe to run as many times as you want.
-- ============================================================================

begin;

-- ── 1 · Make sure the role catalogue exists (idempotent) ────────────────────
insert into public.roles (name, label, description, is_system) values
  ('customer',    'Customer',      'Shops the marketplace, tracks orders and opens support tickets.', true),
  ('admin',       'Administrator', 'Manages assigned products, orders, returns and support chats.', true),
  ('super_admin', 'Super Admin',   'Full platform control. Roles and permissions are locked to this role.', true)
on conflict (name) do nothing;

-- ── 2 · Align the demo accounts ─────────────────────────────────────────────
--    In the SQL Editor you run as `postgres`, which the MT-AURA PROTECTED
--    trigger explicitly allows to change roles (backend-only operation).
update public.profiles p
set role = case p.email
      when 'superadmin@mtaura.com' then 'super_admin'
      when 'admin@mtaura.com'      then 'admin'
      when 'customer@mtaura.com'   then 'customer'
      else p.role end,
    role_id = (
      select r.id from public.roles r
      where r.name = case p.email
        when 'superadmin@mtaura.com' then 'super_admin'
        when 'admin@mtaura.com'      then 'admin'
        when 'customer@mtaura.com'   then 'customer'
        else p.role end
    ),
    status = 'active'
where p.email in ('superadmin@mtaura.com', 'admin@mtaura.com', 'customer@mtaura.com');

-- ── 3 · Self-heal: create missing profile rows for demo auth users ─────────
--    (only if a profile row is absent — handle_new_user normally does this)
insert into public.profiles (id, email, full_name, phone, role, role_id, status)
select u.id,
       u.email,
       coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
       coalesce(u.raw_user_meta_data->>'phone', ''),
       case u.email
         when 'superadmin@mtaura.com' then 'super_admin'
         when 'admin@mtaura.com'      then 'admin'
         else 'customer' end,
       (select r.id from public.roles r
        where r.name = case u.email
          when 'superadmin@mtaura.com' then 'super_admin'
          when 'admin@mtaura.com'      then 'admin'
          else 'customer' end),
       'active'
from auth.users u
where u.email in ('superadmin@mtaura.com', 'admin@mtaura.com', 'customer@mtaura.com')
  and not exists (select 1 from public.profiles p where p.id = u.id);

-- ── 4 · Seed the demo admin's page grants (idempotent) ──────────────────────
insert into public.admin_permissions (admin_id, permission)
select p.id, k.permission
from public.profiles p,
     (values
       ('products.view'), ('products.create'), ('products.edit'), ('products.delete'),
       ('inventory.manage'), ('orders.view'), ('orders.update'),
       ('returns.handle'), ('customers.view'), ('support.handle'),
       ('reports.view'), ('reviews.moderate')
     ) as k(permission)
where p.email = 'admin@mtaura.com' and p.role = 'admin'
on conflict (admin_id, permission) do nothing;

-- ── 5 · HARD VERIFICATION — this script FAILS LOUDLY if anything is wrong ──
do $verify$
declare
  v_bad  int;
  v_sus  int;
  v_rec  record;
begin
  select count(*) into v_bad
  from public.profiles
  where (email = 'superadmin@mtaura.com' and (role is distinct from 'super_admin' or status is distinct from 'active' or role_id is null))
     or (email = 'admin@mtaura.com'      and (role is distinct from 'admin'      or status is distinct from 'active' or role_id is null))
     or (email = 'customer@mtaura.com'   and (role is distinct from 'customer'   or status is distinct from 'active'));

  if v_bad > 0 then
    raise exception 'ROLE FIX FAILED: % demo profile(s) still wrong. If you saw "MT-AURA PROTECTED" above, run this file in the Supabase SQL Editor (Dashboard → SQL Editor), not the Table Editor or an external client.', v_bad;
  end if;

  select count(*) into v_sus from public.profiles where role = 'super_admin' and status = 'active';
  if v_sus = 0 then
    raise exception 'ROLE FIX FAILED: no active super_admin profile exists.';
  end if;

  raise notice 'ROLE FIX OK — demo accounts are now aligned:';
  for v_rec in
    select email, role, status from public.profiles
    where email in ('superadmin@mtaura.com', 'admin@mtaura.com', 'customer@mtaura.com')
    order by email
  loop
    raise notice '   %  ->  role=%  (%)', v_rec.email, v_rec.role, v_rec.status;
  end loop;
  raise notice 'Now: log out of the app and log back in with each account to get the fresh role.';
end
$verify$;

commit;
