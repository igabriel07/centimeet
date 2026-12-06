-- Χωρίς όριο ατόμων στις συναντήσεις (πριν: 20) ούτε στα μέλη ομάδας (πριν: 19).
-- Οι προσκεκλημένοι πρέπει πάντα να είναι φίλοι, άρα το πλήθος περιορίζεται από τις φιλίες.

-- Προσθήκη προσκεκλημένων: ίδια με πριν, χωρίς τον έλεγχο «max 20»
create or replace function public._add_invitees(
  p_outing     uuid,
  p_organizer  uuid,
  p_invitees   uuid[],
  p_direct     boolean default false,
  -- Όσοι καλούνται ΜΟΝΟ μέσω ομάδας (όχι και μεμονωμένα ως φίλοι)
  p_via_groups uuid[] default '{}'
)
returns int language plpgsql security definer set search_path = '' as $$
declare
  u uuid;
  n int := 0;
  added int;
  v_rsvp public.rsvp_status;
  v_ok boolean;
begin
  for u in select distinct x from unnest(coalesce(p_invitees, '{}'::uuid[])) as x loop
    continue when u = p_organizer;
    if not public.are_friends(p_organizer, u) or public.is_blocked(p_organizer, u) then
      raise exception 'can only invite friends' using errcode = '42501';
    end if;
    v_rsvp := 'invited';
    if p_direct then
      select case when u = any (coalesce(p_via_groups, '{}'::uuid[]))
                  then coalesce(pr.groups_direct_add, false)
                  else coalesce(pr.friends_direct_add, true) end
        into v_ok
      from (select 1) one left join public.user_prefs pr on pr.user_id = u;
      if v_ok then v_rsvp := 'going'; end if;
    end if;
    insert into public.outing_participants (outing_id, user_id, rsvp)
    values (p_outing, u, v_rsvp)
    on conflict (outing_id, user_id) do nothing;
    get diagnostics added = row_count;
    n := n + added;
  end loop;

  return n;
end $$;

revoke all on function public._add_invitees from public, anon, authenticated;

-- Έλεγχος μελών ομάδας: όνομα 1–40, όλα φίλοι μου χωρίς αποκλεισμό (χωρίς όριο πλήθους)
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
  foreach u in array v_members loop
    if not public.are_friends(p_owner, u) or public.is_blocked(p_owner, u) then
      raise exception 'can only add friends' using errcode = '42501';
    end if;
  end loop;
  return v_members;
end $$;
