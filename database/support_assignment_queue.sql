-- ═══════════════════════════════════════════════════════════════════════════════
-- MT AURA — SUPPORT CHAT ASSIGNMENT QUEUE
-- Chat tickets land in a shared queue, then an admin assigns each ticket to
-- one specific staff member. From that moment ONLY that staff member (plus
-- super admins and the customer themself) can see and work on the ticket —
-- "not all of the admins can see it".
--
-- What this adds:
--   1. support_tickets.assigned_at / assigned_by  — who took the ticket, when
--   2. New visibility rules (RLS):
--        · unassigned tickets  → visible to every staff member (the queue)
--        · assigned tickets    → visible only to the assignee + super admins
--        · customers always see their own tickets
--   3. assign_support_ticket(ticket, assignee) — staff-only RPC that assigns /
--      claims / unassigns a chat, flips open → in progress and notifies the
--      assigned agent in-app instantly.
--
-- Run this whole file in: Supabase Dashboard → SQL Editor → New query → Run
-- (idempotent — safe to run more than once)
-- ═══════════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────────
-- 1 · Assignment bookkeeping columns
-- ───────────────────────────────────────────────────────────────────────────────
alter table public.support_tickets
  add column if not exists assigned_at timestamptz;
alter table public.support_tickets
  add column if not exists assigned_by uuid references public.profiles(id) on delete set null;

create index if not exists support_tickets_assigned_to_idx
  on public.support_tickets (assigned_to);
create index if not exists support_tickets_queue_idx
  on public.support_tickets (status, assigned_to, created_at desc);

-- ───────────────────────────────────────────────────────────────────────────────
-- 2 · Visibility — the queue model
--     staff sees: unassigned tickets + tickets assigned to them
--     super admin sees everything · customers see their own tickets
-- ───────────────────────────────────────────────────────────────────────────────
drop policy if exists tickets_select on public.support_tickets;
create policy tickets_select on public.support_tickets
  for select using (
    auth.uid() = user_id
    or public.is_super_admin()
    or (
      public.is_staff()
      and (assigned_to is null or assigned_to = auth.uid())
    )
  );

drop policy if exists tickets_insert_self on public.support_tickets;
create policy tickets_insert_self on public.support_tickets
  for insert with check (auth.uid() = user_id);

drop policy if exists tickets_update on public.support_tickets;
create policy tickets_update on public.support_tickets
  for update using (
    auth.uid() = user_id
    or public.is_super_admin()
    or (
      public.is_staff()
      and (assigned_to is null or assigned_to = auth.uid())
    )
  )
  with check (
    auth.uid() = user_id
    or public.is_super_admin()
    or (
      public.is_staff()
      and (assigned_to is null or assigned_to = auth.uid())
    )
  );

drop policy if exists tickets_delete_super on public.support_tickets;
create policy tickets_delete_super on public.support_tickets
  for delete using (public.is_super_admin());

-- Messages follow exactly the same visibility as their ticket
drop policy if exists ticket_messages_select on public.support_messages;
create policy ticket_messages_select on public.support_messages
  for select using (
    public.is_super_admin()
    or exists (
      select 1 from public.support_tickets t
      where t.id = support_messages.ticket_id
        and (
          t.user_id = auth.uid()
          or (public.is_staff() and (t.assigned_to is null or t.assigned_to = auth.uid()))
        )
    )
  );

drop policy if exists ticket_messages_insert on public.support_messages;
create policy ticket_messages_insert on public.support_messages
  for insert with check (
    auth.uid() = sender_id
    and (
      public.is_super_admin()
      or exists (
        select 1 from public.support_tickets t
        where t.id = support_messages.ticket_id
          and (
            t.user_id = auth.uid()
            or (public.is_staff() and (t.assigned_to is null or t.assigned_to = auth.uid()))
          )
      )
    )
  );

drop policy if exists ticket_messages_update_staff on public.support_messages;
create policy ticket_messages_update_staff on public.support_messages
  for update using (
    public.is_super_admin()
    or auth.uid() = sender_id
    or (
      public.is_staff()
      and exists (
        select 1 from public.support_tickets t
        where t.id = support_messages.ticket_id
          and (t.assigned_to is null or t.assigned_to = auth.uid())
      )
    )
  );

drop policy if exists ticket_messages_delete_staff on public.support_messages;
create policy ticket_messages_delete_staff on public.support_messages
  for delete using (
    public.is_super_admin()
    or auth.uid() = sender_id
    or (
      public.is_staff()
      and exists (
        select 1 from public.support_tickets t
        where t.id = support_messages.ticket_id
          and (t.assigned_to is null or t.assigned_to = auth.uid())
      )
    )
  );

-- ───────────────────────────────────────────────────────────────────────────────
-- 3 · assign_support_ticket — the queue dispatcher
--     · any staff member can CLAIM (assign) an unassigned ticket
--     · handing an assigned ticket to someone else, or unassigning, needs the
--       current assignee or a super admin
--     · assigns → status in_progress · unassigns → back to open
--     · notifies the new assignee in-app immediately
-- ───────────────────────────────────────────────────────────────────────────────
create or replace function public.assign_support_ticket(
  p_ticket_id uuid,
  p_assignee  uuid default null
)
returns public.support_tickets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ticket   public.support_tickets%rowtype;
  v_agent    public.profiles%rowtype;
  v_assigner public.profiles%rowtype;
begin
  select * into v_ticket from public.support_tickets where id = p_ticket_id;
  if v_ticket.id is null then
    raise exception 'Ticket not found.';
  end if;

  select * into v_assigner from public.profiles where id = auth.uid();
  if v_assigner.id is null or v_assigner.role not in ('admin', 'super_admin') or v_assigner.status <> 'active' then
    raise exception 'Only active staff can manage the chat queue.';
  end if;

  -- Unassigning (p_assignee is null)
  if p_assignee is null then
    if v_ticket.assigned_to is null then
      return v_ticket;
    end if;
    if not (public.is_super_admin() or v_ticket.assigned_to = auth.uid()) then
      raise exception 'Only the assigned agent or a super admin can release this chat.';
    end if;

    update public.support_tickets
       set assigned_to = null, assigned_at = null, assigned_by = null,
           status = case when status = 'in_progress' then 'open' else status end,
           updated_at = now()
     where id = p_ticket_id
     returning * into v_ticket;
    return v_ticket;
  end if;

  -- Assigning / reassigning to a staff member
  select * into v_agent from public.profiles where id = p_assignee;
  if v_agent.id is null or v_agent.role not in ('admin', 'super_admin') or v_agent.status <> 'active' then
    raise exception 'The chosen agent is not an active staff member.';
  end if;

  if v_ticket.assigned_to is not null
     and v_ticket.assigned_to <> p_assignee
     and not (public.is_super_admin() or v_ticket.assigned_to = auth.uid()) then
    raise exception 'This chat is already assigned. Only the current agent or a super admin can hand it over.';
  end if;

  if v_ticket.assigned_to = p_assignee then
    return v_ticket; -- nothing to change
  end if;

  update public.support_tickets
     set assigned_to = p_assignee,
         assigned_at = now(),
         assigned_by = auth.uid(),
         status      = case when status = 'open' then 'in_progress' else status end,
         updated_at  = now()
   where id = p_ticket_id
   returning * into v_ticket;

  insert into public.notifications (user_id, title, message, type, link)
  values (
    p_assignee,
    'New chat assigned to you',
    v_assigner.full_name || ' assigned you the conversation "' || v_ticket.subject
      || '". It is waiting in your inbox now.',
    'support',
    '/admin/support'
  );

  return v_ticket;
end;
$$;

grant execute on function public.assign_support_ticket(uuid, uuid) to authenticated;

-- ───────────────────────────────────────────────────────────────────────────────
-- 4 · Staff profiles readable by authenticated users
--     Customers should see the agent's NAME on their conversation ("Served by
--     Maya"). Only staff rows are exposed — customer profiles stay private.
-- ───────────────────────────────────────────────────────────────────────────────
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (
    auth.uid() = id
    or public.is_staff()
    or role in ('admin', 'super_admin')
  );

-- Done. Schema cache refreshes automatically.
