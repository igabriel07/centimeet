-- «Έξοδοι» → «Συναντήσεις»: τα κείμενα που φτιάχνει η βάση (μηνύματα συστήματος, ειδοποιήσεις).
-- + outing_history(): meet_day/meet_part, για το Ημερολόγιο (συναντήσεις «σήμερα/απόψε» χωρίς ώρα).

create or replace function public.invite_to_outing(p_outing uuid, p_invitees uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_status public.outing_status;
  n int;
begin
  select status into v_status from public.outings where id = p_outing and organizer_id = me;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_status not in ('collecting', 'suggesting') then
    raise exception 'outing closed' using errcode = '55000';
  end if;
  n := public._add_invitees(p_outing, me, p_invitees);
  if n > 0 then
    perform public._outing_system_message(
      p_outing,
      case when n = 1 then 'Προστέθηκε 1 άτομο στη συνάντηση.' else format('Προστέθηκαν %s άτομα στη συνάντηση.', n) end,
      jsonb_build_object('event', 'invited', 'count', n)
    );
  end if;
  return n;
end $$;

create or replace function public._push_on_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  conv record;
  o record;
  ev text := new.meta->>'event';
  recipients uuid[];
  title text;
  body text := new.body;
  pending int;
begin
  select id, kind, outing_id into conv from public.conversations where id = new.conversation_id;

  if new.kind = 'system' then
    -- Για αυτά υπάρχει ήδη ειδική ειδοποίηση (πρόσκληση) ή δεν χρειάζεται
    if ev is null or ev in ('outing_created', 'invited') then return new; end if;
    if conv.outing_id is null then return new; end if;
    select id, activity, organizer_id into o from public.outings where id = conv.outing_id;
    if ev in ('origin_declared', 'declined') then
      -- Μόνο ο διοργανωτής ενδιαφέρεται για την πρόοδο των δηλώσεων
      recipients := array[o.organizer_id];
      if ev = 'origin_declared' then
        select count(*) into pending from public.outing_participants
        where outing_id = o.id and rsvp <> 'declined' and declared_at is null;
        if pending = 0 then body := 'Όλοι δήλωσαν! Βρες το δίκαιο σημείο 🎯'; end if;
      end if;
    else
      select array_agg(m.user_id) into recipients
      from public.conversation_members m
      where m.conversation_id = conv.id and not m.muted;
    end if;
    -- Όχι σε αυτόν που έκανε την ενέργεια
    recipients := array_remove(recipients, nullif(new.meta->>'user_id', '')::uuid);
    title := 'Συνάντηση για ' || public._activity_label(o.activity);
  else
    select array_agg(m.user_id) into recipients
    from public.conversation_members m
    where m.conversation_id = conv.id and m.user_id <> new.sender_id and not m.muted;
    select display_name into title from public.profiles where id = new.sender_id;
  end if;

  if recipients is null or cardinality(recipients) = 0 then return new; end if;
  perform public._send_push(
    recipients,
    coalesce(title, 'CentiMeet'),
    body,
    jsonb_build_object('url', case when conv.outing_id is not null then '/outing/' || conv.outing_id else '/chat/' || conv.id end)
  );
  return new;
end $$;

create or replace function public.expire_unanswered_outings()
returns int language plpgsql security definer set search_path = '' as $$
declare
  o record;
  n int := 0;
begin
  for o in
    select ou.id, ou.activity
    from public.outings ou
    where ou.respond_by is not null
      and ou.respond_by <= now()
      and ou.status not in ('decided', 'cancelled', 'done')
      and exists (select 1 from public.outing_participants p where p.outing_id = ou.id and p.rsvp = 'invited')
    for update skip locked
  loop
    update public.outings set status = 'cancelled' where id = o.id;
    perform public._outing_system_message(
      o.id,
      'Η συνάντηση ακυρώθηκε: έληξε ο χρόνος και δεν απάντησαν όλοι.',
      jsonb_build_object('event', 'outing_expired')
    );
    perform public._send_push(
      array(select p.user_id from public.outing_participants p
            where p.outing_id = o.id and p.user_id is not null and p.rsvp <> 'declined'),
      'Ακυρώθηκε ⏳',
      format('Η συνάντηση για %s ακυρώθηκε: δεν απάντησαν όλοι εγκαίρως.', public._activity_label(o.activity)),
      jsonb_build_object('url', '/outing/' || o.id)
    );
    n := n + 1;
  end loop;
  return n;
end $$;

drop function if exists public.outing_history();

create function public.outing_history()
returns table (
  id           uuid,
  title        text,
  activity     public.activity_kind,
  category     text,
  city         public.city_id,
  meet_at      timestamptz,
  status       public.outing_status,
  venue_name   text,
  is_organizer boolean,
  created_at   timestamptz,
  meet_day     date,
  meet_part    text
)
language sql stable security definer set search_path = '' as $$
  select
    o.id, o.title, o.activity, o.category, o.city, o.meet_at, o.status,
    nullif(o.chosen_venue->>'name', ''),
    o.organizer_id = auth.uid(),
    o.created_at,
    o.meet_day,
    o.meet_part
  from public.outings o
  join public.outing_participants mp on mp.outing_id = o.id and mp.user_id = auth.uid()
  where mp.rsvp <> 'declined'
  order by coalesce(o.meet_at, o.meet_day::timestamptz, o.created_at) desc
  limit 300;
$$;

revoke all on function public.outing_history from public, anon;
grant execute on function public.outing_history to authenticated;
