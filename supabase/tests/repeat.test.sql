-- 🔁 Επαναλαμβανόμενες συναντήσεις
\set ON_ERROR_STOP 1
\set QUIET 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000fc00', 'rep-o@example.com', '{"full_name":"Ρένα"}'),
  ('00000000-0000-0000-0000-00000000fc01', 'rep-a@example.com', '{"full_name":"Άρης"}'),
  ('00000000-0000-0000-0000-00000000fc02', 'rep-b@example.com', '{"full_name":"Βίκυ"}'),
  ('00000000-0000-0000-0000-00000000fc03', 'rep-x@example.com', '{"full_name":"Ξένος"}');
\set O '00000000-0000-0000-0000-00000000fc00'
\set A '00000000-0000-0000-0000-00000000fc01'
\set B '00000000-0000-0000-0000-00000000fc02'
\set X '00000000-0000-0000-0000-00000000fc03'
insert into public.friendships (requester_id, addressee_id, status) values (:'O', :'A', 'accepted'), (:'O', :'B', 'accepted');

-- Επόμενη φορά: κάθε Τρίτη & Πέμπτη (Τρ 8/12/2026 → Πε 10/12 → Τρ 15/12)
select test.ok(public._next_occurrence('2026-12-08 21:00', 'weekly', '{2,4}') = '2026-12-10 21:00', 'εβδομαδιαία: Τρίτη → Πέμπτη');
select test.ok(public._next_occurrence('2026-12-10 21:00', 'weekly', '{2,4}') = '2026-12-15 21:00', 'εβδομαδιαία: Πέμπτη → Τρίτη');
select test.ok(public._next_occurrence('2026-12-08 21:00', 'daily', '{}') = '2026-12-09 21:00', 'κάθε μέρα');
select test.ok(public._next_occurrence('2026-01-31 10:00', 'monthly', '{}') = '2026-02-28 10:00', 'κάθε μήνα (τέλος μήνα)');
-- Η τοπική ώρα μένει ίδια και μετά την αλλαγή ώρας (25/10/2026)
select test.ok(
  (public._next_occurrence(('2026-10-20 21:00+03'::timestamptz at time zone 'Europe/Athens'), 'weekly', '{}') at time zone 'Europe/Athens')
    = '2026-10-27 21:00+02'::timestamptz, 'ίδια ώρα και μετά την αλλαγή ώρας');

select test.login(:'O');
set role authenticated;
select public.create_outing('coffee', 'athens', now() + interval '2 days', p_invitees => array[:'A', :'B']::uuid[],
  p_venue => '{"name":"Καφέ","location":{"lat":37.97,"lng":23.73}}'::jsonb,
  p_respond_by => now() + interval '1 day') as o1 \gset
select test.throws(format($$select public.set_outing_repeat(%L, 'yearly')$$, :'o1'), '22023', 'άγνωστος κανόνας');
select test.throws(format($$select public.set_outing_repeat(%L, 'weekly', '{8}')$$, :'o1'), '22023', 'μέρα εκτός 1–7');
select public.set_outing_repeat(:'o1', 'weekly') as s1 \gset
select test.ok((select repeat->>'rule' = 'weekly' from public.outings where id = :'o1'), 'η συνάντηση δείχνει «🔁»');
select test.throws(format($$select public.set_outing_repeat(%L, 'daily')$$, :'o1'), '22023', 'δεν γίνεται δεύτερη φορά');
-- Χωρίς μέρα/ώρα: δεν γίνεται επανάληψη
select public.create_outing('coffee', 'athens', p_no_place => true) as o0 \gset
select test.throws(format($$select public.set_outing_repeat(%L, 'daily')$$, :'o0'), '22023', 'χρειάζεται μέρα ή ώρα');
reset role;

-- Μόνο ο διοργανωτής
select test.login(:'A');
set role authenticated;
select test.throws(format($$select public.set_outing_repeat(%L, 'daily')$$, :'o0'), '42501', 'άλλος δεν το κάνει επαναλαμβανόμενο');
select test.throws(format($$select public.stop_outing_repeat(%L)$$, :'o1'), '42501', 'άλλος δεν σταματά την επανάληψη');
select public.set_rsvp(:'o1', 'declined');
reset role;

-- Δεν έχει περάσει ακόμα → τίποτα
select test.ok(public.spawn_repeating_outings() = 0, 'πριν περάσει η ώρα: καμία νέα');

-- «Πέρασε» η ώρα (μετακινούμε τη συνάντηση 7 μέρες πίσω)
update public.outings set meet_at = meet_at - interval '7 days', respond_by = respond_by - interval '7 days' where id = :'o1';
select test.ok(public.spawn_repeating_outings() = 1, 'μετά: φτιάχτηκε η επόμενη');
select id as o2 from public.outings where series_id = :'s1' and id <> :'o1' \gset
select test.ok((select abs(extract(epoch from (o2.meet_at - o1.meet_at)) - 7 * 86400) < 2 * 3600
                from public.outings o1, public.outings o2 where o1.id = :'o1' and o2.id = :'o2'), 'μία εβδομάδα μετά, ίδια ώρα');
select test.ok((select place_mode = 'fixed' and chosen_venue->>'name' = 'Καφέ' and repeat->>'rule' = 'weekly' from public.outings where id = :'o2'),
  'ίδιο μέρος και «🔁»');
select test.ok((select repeat is null from public.outings where id = :'o1'), 'η παλιά δεν δείχνει πια «🔁»');
select test.ok((select count(*) = 2 from public.outing_participants where outing_id = :'o2' and rsvp = 'invited'),
  'ξανά πρόσκληση και σε όσους είπαν «όχι»');
select test.ok((select respond_by is not null and respond_by < meet_at from public.outings where id = :'o2'), 'ίδιο χρονόμετρο');
-- (να μην τις ακυρώσει το χρονόμετρο σε άλλα tests της ίδιας βάσης)
update public.outings set respond_by = null where series_id = :'s1';
select test.ok(public.spawn_repeating_outings() = 0, 'μόνο μία μελλοντική κάθε φορά');

-- Κάποιος δεν είναι πια φίλος → απλώς δεν καλείται
delete from public.friendships where addressee_id = :'B' and requester_id = :'O';
update public.outings set meet_at = now() - interval '1 hour', respond_by = null where id = :'o2';
select test.ok(public.spawn_repeating_outings() = 1, 'συνεχίζει');
select test.ok((select count(*) = 1 from public.outing_participants p join public.outings o on o.id = p.outing_id
                where o.series_id = :'s1' and o.meet_at > now() and p.user_id = :'A'), 'ο φίλος καλείται');
select test.ok((select count(*) = 0 from public.outing_participants p join public.outings o on o.id = p.outing_id
                where o.series_id = :'s1' and o.meet_at > now() and p.user_id = :'B'), 'όποιος δεν είναι φίλος, όχι');

-- Σταμάτημα
select id as o3 from public.outings where series_id = :'s1' and meet_at > now() \gset
select test.login(:'O');
set role authenticated;
select public.stop_outing_repeat(:'o3');
select test.ok((select repeat is null from public.outings where id = :'o3'), 'μετά το σταμάτημα: χωρίς «🔁»');
reset role;
update public.outings set meet_at = now() - interval '1 hour' where id = :'o3';
select test.ok(public.spawn_repeating_outings() = 0, 'σταματημένη σειρά: καμία νέα');

-- Μόνο μέρα («κάθε μέρα», χωρίς ώρα)
select test.login(:'O');
set role authenticated;
select public.create_outing('drinks', 'athens', p_invitees => array[:'A']::uuid[], p_no_place => true,
  p_meet_day => (now() at time zone 'Europe/Athens')::date, p_meet_part => 'evening') as d1 \gset
select public.set_outing_repeat(:'d1', 'daily') as s2 \gset
select test.throws($$select * from public.outing_series$$, '42501', 'ο πίνακας σειρών δεν διαβάζεται απευθείας');
reset role;
update public.outings set meet_day = meet_day - 1 where id = :'d1';
select test.ok(public.spawn_repeating_outings() = 1, 'μόνο μέρα: φτιάχτηκε η επόμενη');
select test.ok((select meet_day = (now() at time zone 'Europe/Athens')::date and meet_part = 'evening' and meet_at is null
                from public.outings where series_id = :'s2' and id <> :'d1'), 'σήμερα το βράδυ, χωρίς ώρα');

\echo 'Επαναλαμβανόμενες συναντήσεις ✅'
