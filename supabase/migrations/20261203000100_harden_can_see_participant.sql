-- 🔒 v1.0: όπως τα υπόλοιπα βοηθητικά (are_friends, is_blocked, is_outing_member…), το can_see_participant
-- απαντά μόνο για τον ίδιο τον χρήστη που ρωτά — όχι για τρίτους με τυχαία ids.
create or replace function public.can_see_participant(o uuid, p_user uuid, u uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (auth.uid() is null or auth.uid() = u)
     and exists (
       select 1 from public.outings x
       where x.id = o
         and (not x.hide_participants or x.organizer_id = u or p_user = u or p_user = x.organizer_id)
     );
$$;
