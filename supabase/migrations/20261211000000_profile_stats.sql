-- Στατιστικά στο Προφίλ: μόνο για τον ίδιο τον χρήστη (auth.uid()).
--  created_count  = συναντήσεις που οργάνωσε (όχι ακυρωμένες)
--  joined_count   = συναντήσεις άλλων όπου δήλωσε «Έρχομαι»
--  total_count    = σύνολο
--  friends_count  = φίλοι
--  top_activity   = η δραστηριότητα που κάνει πιο συχνά
--  top_friend     = με ποιον βγαίνει πιο συχνά (όνομα) και πόσες φορές
--  member_since   = πότε έφτιαξε λογαριασμό
create or replace function public.my_profile_stats()
returns table (
  created_count int,
  joined_count int,
  total_count int,
  friends_count int,
  top_activity public.activity_kind,
  top_friend_name text,
  top_friend_count int,
  member_since timestamptz
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select o.id, o.activity, (o.organizer_id = auth.uid()) as organized
    from public.outings o
    where o.status <> 'cancelled'
      and (
        o.organizer_id = auth.uid()
        or exists (select 1 from public.outing_participants p where p.outing_id = o.id and p.user_id = auth.uid() and p.rsvp = 'going')
      )
  ),
  -- Όσοι ήρθαν μαζί μου (δήλωσαν «Έρχομαι» ή ήταν οργανωτές), εκτός από μένα
  companions as (
    select x.user_id, count(*)::int as n
    from (
      select p.outing_id, p.user_id from public.outing_participants p join mine m on m.id = p.outing_id where p.rsvp = 'going' and p.user_id is not null
      union
      select o.id, o.organizer_id from public.outings o join mine m on m.id = o.id
    ) x
    where x.user_id <> auth.uid()
    group by x.user_id
  ),
  top as (
    select c.user_id, c.n from companions c
    join public.profiles pr on pr.id = c.user_id
    order by c.n desc, pr.display_name
    limit 1
  )
  select
    (select count(*) from mine where organized)::int,
    (select count(*) from mine where not organized)::int,
    (select count(*) from mine)::int,
    (select count(*) from public.friendships f where f.status = 'accepted' and auth.uid() in (f.requester_id, f.addressee_id))::int,
    (select m.activity from mine m group by m.activity order by count(*) desc, m.activity limit 1),
    (select pr.display_name from top t join public.profiles pr on pr.id = t.user_id),
    (select t.n from top t),
    (select pr.created_at from public.profiles pr where pr.id = auth.uid())
  where auth.uid() is not null;
$$;
revoke all on function public.my_profile_stats() from public, anon;
grant execute on function public.my_profile_stats() to authenticated;
