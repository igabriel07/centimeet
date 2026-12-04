-- 💬 Λίστα συνομιλιών τύπου Messenger: για κάθε συνομιλία μου τα μέλη (εκτός από μένα),
-- το τελευταίο μήνυμα (κείμενο, αποστολέας, ώρα) και αν έχει αδιάβαστα.
-- Ομάδες (συνομιλίες εξόδων): και ο τίτλος της εξόδου (δραστηριότητα, ώρα), ώστε να ξεχωρίζουν.
-- Ταξινόμηση: πιο πρόσφατη δραστηριότητα πρώτα.
-- + Ομαδικές συνομιλίες χωρίς έξοδο (kind 'group', με προαιρετικό όνομα) — μόνο με φίλους.
--   Διαχειριστής = όποιος τη δημιούργησε: αλλάζει όνομα και μέλη (update_group_chat).

-- ---------- Ομαδική συνομιλία (group chat) ----------
alter table public.conversations drop constraint if exists conversations_kind_check;
alter table public.conversations add constraint conversations_kind_check check (kind in ('direct', 'outing', 'group'));
alter table public.conversations add column if not exists title text;
alter table public.conversations add column if not exists created_by uuid references public.profiles(id) on delete set null;
alter table public.conversations drop constraint if exists conversations_title_check;
alter table public.conversations add constraint conversations_title_check
  check (title is null or (kind = 'group' and char_length(title) between 1 and 60));

create or replace function public.create_group_chat(p_members uuid[], p_title text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_members uuid[];
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  u uuid;
  conv uuid;
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_members from unnest(coalesce(p_members, '{}')) x where x is not null and x <> me;
  -- Ομάδα = εγώ + τουλάχιστον 2 φίλοι (με 1 φίλο είναι ιδιωτική συνομιλία)
  if cardinality(v_members) < 2 or cardinality(v_members) > 49 then
    raise exception 'group needs 2-49 friends' using errcode = '22023';
  end if;
  if v_title is not null and char_length(v_title) > 60 then
    raise exception 'invalid title' using errcode = '22023';
  end if;
  foreach u in array v_members loop
    if not public.are_friends(me, u) or public.is_blocked(me, u) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end loop;

  insert into public.conversations (kind, title, created_by) values ('group', v_title, me) returning id into conv;
  insert into public.conversation_members (conversation_id, user_id)
    select conv, x from unnest(array_prepend(me, v_members)) x;
  insert into public.messages (conversation_id, sender_id, kind, body, meta, created_at)
  values (conv, null, 'system',
          format('%s δημιούργησε την ομάδα%s', (select display_name from public.profiles where id = me),
                 case when v_title is not null then format(' «%s»', v_title) else '' end),
          jsonb_strip_nulls(jsonb_build_object('event', 'group_created', 'user_id', me, 'title', v_title)), clock_timestamp());
  return conv;
end $$;
revoke all on function public.create_group_chat from public, anon;
grant execute on function public.create_group_chat to authenticated;

-- ✏️ Ο διαχειριστής αλλάζει όνομα και μέλη. p_members = ΟΛΑ τα μέλη εκτός από τον ίδιο (η νέα λίστα).
-- Νέα μέλη: μόνο φίλοι χωρίς αποκλεισμό· όσοι ήταν ήδη μέσα μένουν ακόμη κι αν δεν είναι πια φίλοι.
create or replace function public.update_group_chat(p_conversation uuid, p_title text, p_members uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  cv record;
  v_title text := nullif(trim(coalesce(p_title, '')), '');
  v_members uuid[];
  v_added uuid[];
  v_removed uuid[];
  u uuid;
  my_name text;
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select id, kind, title, created_by into cv from public.conversations where id = p_conversation for update;
  if not found or cv.kind <> 'group' then raise exception 'not found' using errcode = 'P0002'; end if;
  if cv.created_by is distinct from me then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_title is not null and char_length(v_title) > 60 then raise exception 'invalid title' using errcode = '22023'; end if;

  select coalesce(array_agg(distinct x), '{}') into v_members from unnest(coalesce(p_members, '{}')) x where x is not null and x <> me;
  if cardinality(v_members) < 2 or cardinality(v_members) > 49 then
    raise exception 'group needs 2-49 friends' using errcode = '22023';
  end if;
  select coalesce(array_agg(x), '{}') into v_added from unnest(v_members) x
    where not exists (select 1 from public.conversation_members m where m.conversation_id = cv.id and m.user_id = x);
  select coalesce(array_agg(m.user_id), '{}') into v_removed from public.conversation_members m
    where m.conversation_id = cv.id and m.user_id <> me and not (m.user_id = any (v_members));
  foreach u in array v_added loop
    if not public.are_friends(me, u) or public.is_blocked(me, u) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end loop;

  select display_name into my_name from public.profiles where id = me;

  if v_title is distinct from cv.title then
    update public.conversations set title = v_title where id = cv.id;
    insert into public.messages (conversation_id, sender_id, kind, body, meta, created_at)
    values (cv.id, null, 'system',
            case when v_title is null then format('%s αφαίρεσε το όνομα της ομάδας', my_name)
                 else format('%s άλλαξε το όνομα σε «%s»', my_name, v_title) end,
            jsonb_strip_nulls(jsonb_build_object('event', 'group_renamed', 'user_id', me, 'title', v_title)), clock_timestamp());
  end if;

  if cardinality(v_removed) > 0 then
    delete from public.conversation_members where conversation_id = cv.id and user_id = any (v_removed);
    insert into public.messages (conversation_id, sender_id, kind, body, meta, created_at)
    select cv.id, null, 'system', format('%s αφαίρεσε: %s', my_name, string_agg(p.display_name, ', ' order by p.display_name)),
           jsonb_build_object('event', 'members_removed', 'user_id', me, 'names', string_agg(p.display_name, ', ' order by p.display_name)), clock_timestamp()
    from public.profiles p where p.id = any (v_removed);
  end if;

  if cardinality(v_added) > 0 then
    insert into public.conversation_members (conversation_id, user_id) select cv.id, x from unnest(v_added) x;
    insert into public.messages (conversation_id, sender_id, kind, body, meta, created_at)
    select cv.id, null, 'system', format('%s πρόσθεσε: %s', my_name, string_agg(p.display_name, ', ' order by p.display_name)),
           jsonb_build_object('event', 'members_added', 'user_id', me, 'names', string_agg(p.display_name, ', ' order by p.display_name)), clock_timestamp()
    from public.profiles p where p.id = any (v_added);
  end if;
end $$;
revoke all on function public.update_group_chat from public, anon;
grant execute on function public.update_group_chat to authenticated;

-- ---------- Λίστα συνομιλιών ----------
drop function if exists public.my_conversations();
create function public.my_conversations()
returns table (
  conversation_id  uuid,
  kind             text,
  outing_id        uuid,
  members          jsonb,
  last_body        text,
  last_kind        text,
  last_meta        jsonb,
  last_sender_id   uuid,
  last_sender_name text,
  last_at          timestamptz,
  unread           boolean,
  title            text,
  is_admin         boolean,
  outing_title     text,
  activity         public.activity_kind,
  category         text,
  meet_at          timestamptz,
  meet_day         date,
  meet_part        text
)
language sql stable security definer set search_path = '' as $$
  select
    c.id,
    c.kind,
    c.outing_id,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', m.user_id, 'name', p.display_name, 'avatarUrl', p.avatar_url)
                       order by p.display_name, m.user_id)
      from public.conversation_members m
      join public.profiles p on p.id = m.user_id
      where m.conversation_id = c.id and m.user_id <> auth.uid()
    ), '[]'::jsonb),
    -- Μόνο τα πρώτα 200 χαρακτήρες· η εφαρμογή κόβει με «…»
    left(lm.body, 200),
    lm.kind,
    lm.meta,
    lm.sender_id,
    sp.display_name,
    lm.created_at,
    lm.created_at is not null and lm.sender_id is distinct from auth.uid() and lm.created_at > me.last_read_at,
    c.title,
    c.kind = 'group' and c.created_by = auth.uid(),
    o.title,
    o.activity,
    o.category,
    o.meet_at,
    o.meet_day,
    o.meet_part::text
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  left join lateral (
    select x.body, x.kind, x.meta, x.sender_id, x.created_at
    from public.messages x
    where x.conversation_id = c.id
    order by x.created_at desc, x.id desc
    limit 1
  ) lm on true
  left join public.profiles sp on sp.id = lm.sender_id
  left join public.outings o on o.id = c.outing_id
  where me.user_id = auth.uid()
  order by coalesce(lm.created_at, c.created_at) desc, c.id;
$$;
revoke all on function public.my_conversations from public, anon;
grant execute on function public.my_conversations to authenticated;
