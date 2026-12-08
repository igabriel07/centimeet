-- ✅ «Βάλε τους κατευθείαν» + προτιμήσεις χρήστη (user_prefs)
\set ON_ERROR_STOP 1
\set QUIET 1

-- O διοργανωτής · F1 φίλος (προεπιλογές) · F2 φίλος που δεν θέλει κατευθείαν · G1 φίλος που καλείται μέσω ομάδας (προεπιλογές)
-- G2 φίλος μέσω ομάδας που επιτρέπει και τις ομάδες
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000fd00', 'org@example.com', '{"full_name":"Όλγα"}'),
  ('00000000-0000-0000-0000-00000000fd01', 'f1@example.com',  '{"full_name":"Φίλος 1"}'),
  ('00000000-0000-0000-0000-00000000fd02', 'f2@example.com',  '{"full_name":"Φίλος 2"}'),
  ('00000000-0000-0000-0000-00000000fd03', 'g1@example.com',  '{"full_name":"Ομάδα 1"}'),
  ('00000000-0000-0000-0000-00000000fd04', 'g2@example.com',  '{"full_name":"Ομάδα 2"}');

\set O  '00000000-0000-0000-0000-00000000fd00'
\set F1 '00000000-0000-0000-0000-00000000fd01'
\set F2 '00000000-0000-0000-0000-00000000fd02'
\set G1 '00000000-0000-0000-0000-00000000fd03'
\set G2 '00000000-0000-0000-0000-00000000fd04'

insert into public.friendships (requester_id, addressee_id, status) values
  (:'O', :'F1', 'accepted'), (:'O', :'F2', 'accepted'), (:'O', :'G1', 'accepted'), (:'O', :'G2', 'accepted');

-- ---------- Προτιμήσεις: ο καθένας μόνο τις δικές του ----------
select test.login(:'F2');
set role authenticated;
insert into public.user_prefs (user_id, friends_direct_add) values (:'F2', false);
select test.throws(
  format($$insert into public.user_prefs (user_id) values (%L)$$, :'F1'),
  '42501', 'δεν γράφεις προτιμήσεις άλλου');
reset role;

select test.login(:'G2');
set role authenticated;
insert into public.user_prefs (user_id, groups_direct_add) values (:'G2', true);
reset role;

select test.login(:'O');
set role authenticated;
select test.ok((select count(*) = 0 from public.user_prefs), 'δεν βλέπεις τις προτιμήσεις των άλλων');

-- ---------- Δίκαιο σημείο: όχι «κατευθείαν» ----------
select test.throws(
  format($$select public.create_outing('coffee', 'athens', p_invitees => array[%L]::uuid[], p_direct_add => true)$$, :'F1'),
  '22023', 'κατευθείαν μόνο με «Διαλέγω εγώ» / «Χωρίς μέρος»');

-- ---------- Χωρίς μέρος + κατευθείαν ----------
select public.create_outing('coffee', 'athens',
  p_invitees => array[:'F1', :'F2', :'G1', :'G2']::uuid[],
  p_no_place => true,
  p_direct_add => true,
  p_via_groups => array[:'G1', :'G2']::uuid[],
  p_respond_by => now() + interval '1 day') as o \gset

select test.ok((select rsvp = 'going' from public.outing_participants where outing_id = :'o' and user_id = :'F1'),
  'φίλος με προεπιλογές → μπαίνει κατευθείαν');
select test.ok((select rsvp = 'invited' from public.outing_participants where outing_id = :'o' and user_id = :'F2'),
  'φίλος που δεν το επιτρέπει → πρόσκληση');
select test.ok((select rsvp = 'invited' from public.outing_participants where outing_id = :'o' and user_id = :'G1'),
  'μέσω ομάδας, προεπιλογή → πρόσκληση');
select test.ok((select rsvp = 'going' from public.outing_participants where outing_id = :'o' and user_id = :'G2'),
  'μέσω ομάδας, το επιτρέπει → κατευθείαν');
select test.ok((select respond_by is not null from public.outings where id = :'o'),
  'κάποιοι περιμένουν απάντηση → το χρονόμετρο μένει');

-- Όλοι κατευθείαν → χωρίς χρονόμετρο
select public.create_outing('coffee', 'athens',
  p_invitees => array[:'F1']::uuid[],
  p_venue => '{"name":"Καφέ","location":{"lat":37.97,"lng":23.73}}'::jsonb,
  p_direct_add => true,
  p_respond_by => now() + interval '1 day') as o2 \gset
select test.ok((select rsvp = 'going' from public.outing_participants where outing_id = :'o2' and user_id = :'F1'),
  '«Διαλέγω εγώ» + κατευθείαν');
select test.ok((select respond_by is null from public.outings where id = :'o2'),
  'κανείς δεν χρωστά απάντηση → χωρίς χρονόμετρο');

-- Χωρίς «κατευθείαν»: όπως πριν, όλοι πρόσκληση
select public.create_outing('coffee', 'athens', p_invitees => array[:'F1']::uuid[], p_no_place => true) as o3 \gset
select test.ok((select rsvp = 'invited' from public.outing_participants where outing_id = :'o3' and user_id = :'F1'),
  'κανονική πρόσκληση όταν δεν ζητήθηκε');
reset role;

-- Ο F1 μπορεί να αποχωρήσει
select test.login(:'F1');
set role authenticated;
select public.set_rsvp(:'o2', 'declined');
select test.ok((select rsvp = 'declined' from public.outing_participants where outing_id = :'o2' and user_id = :'F1'),
  'όποιος μπήκε κατευθείαν μπορεί να πει «Δεν έρχομαι»');
reset role;

\echo 'Κατευθείαν προσθήκη & προτιμήσεις ✅'
