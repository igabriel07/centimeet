-- 👪 Ομάδες φίλων από τη σελίδα «Φίλοι»: δημιουργία, μετονομασία/αλλαγή μελών, διαγραφή.
-- Η ομάδα παραμένει ιδιωτική λίστα του κατόχου (τα μέλη δεν το βλέπουν). Μέλη = μόνο φίλοι χωρίς αποκλεισμό.

-- Η φωτογραφία προφίλ των μελών (για τα avatars στη λίστα)
create or replace function public.my_groups()
returns table (id uuid, name text, members jsonb)
language sql stable security definer set search_path = '' as $$
  select
    g.id,
    g.name,
    coalesce(
      (select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'avatar_url', p.avatar_url)
                        order by p.display_name)
         from public.friend_group_members m
         join public.profiles p on p.id = m.user_id
        where m.group_id = g.id
          and public.are_friends(auth.uid(), m.user_id)
          and not public.is_blocked(auth.uid(), m.user_id)),
      '[]'::jsonb)
  from public.friend_groups g
  where g.owner_id = auth.uid()
  order by g.name;
$$;

-- Κοινός έλεγχος: όνομα 1–40, έως 19 μέλη, όλα φίλοι μου χωρίς αποκλεισμό
create or replace function public._check_group_members(p_owner uuid, p_name text, p_members uuid[])
returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare
  v_members uuid[];
  u uuid;
begin
  if char_length(coalesce(trim(p_name), '')) not between 1 and 40 then
    raise exception 'invalid group name' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct x), '{}') into v_members
    from unnest(coalesce(p_members, '{}'::uuid[])) as x where x <> p_owner;
  if cardinality(v_members) > 19 then
    raise exception 'too many members (max 19)' using errcode = '22023';
  end if;
  foreach u in array v_members loop
    if not public.are_friends(p_owner, u) or public.is_blocked(p_owner, u) then
      raise exception 'can only add friends' using errcode = '42501';
    end if;
  end loop;
  return v_members;
end $$;

create or replace function public.create_friend_group(p_name text, p_members uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_members uuid[];
  v_group uuid;
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  v_members := public._check_group_members(me, p_name, p_members);
  if (select count(*) from public.friend_groups where owner_id = me) >= 50 then
    raise exception 'too many groups (max 50)' using errcode = '22023';
  end if;
  insert into public.friend_groups (owner_id, name) values (me, trim(p_name)) returning id into v_group;
  insert into public.friend_group_members (group_id, user_id) select v_group, unnest(v_members);
  return v_group;
end $$;

create or replace function public.update_friend_group(p_group uuid, p_name text, p_members uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_members uuid[];
begin
  if not exists (select 1 from public.friend_groups where id = p_group and owner_id = me) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  v_members := public._check_group_members(me, p_name, p_members);
  update public.friend_groups set name = trim(p_name) where id = p_group;
  delete from public.friend_group_members where group_id = p_group and not (user_id = any (v_members));
  insert into public.friend_group_members (group_id, user_id)
    select p_group, unnest(v_members) on conflict do nothing;
end $$;

create or replace function public.delete_friend_group(p_group uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.friend_groups where id = p_group and owner_id = auth.uid();
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;

revoke all on function public._check_group_members from public, anon, authenticated;
revoke all on function public.my_groups from public, anon;
revoke all on function public.create_friend_group from public, anon;
revoke all on function public.update_friend_group from public, anon;
revoke all on function public.delete_friend_group from public, anon;
grant execute on function public.my_groups to authenticated;
grant execute on function public.create_friend_group to authenticated;
grant execute on function public.update_friend_group to authenticated;
grant execute on function public.delete_friend_group to authenticated;
