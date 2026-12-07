-- Στατιστικά προφίλ: μόνο τα δικά μου, χωρίς ακυρωμένες, «με ποιον βγαίνω πιο συχνά»
\set ON_ERROR_STOP 1
\set QUIET 1

\set ME '00000000-0000-0000-0000-00000000f900'
\set EL '00000000-0000-0000-0000-00000000f901'
\set NI '00000000-0000-0000-0000-00000000f902'
insert into auth.users (id, email, raw_user_meta_data) values
  (:'ME', 'ps0@example.com', '{"full_name":"Εγώ"}'),
  (:'EL', 'ps1@example.com', '{"full_name":"Ελένη"}'),
  (:'NI', 'ps2@example.com', '{"full_name":"Νίκος"}');
insert into public.friendships (requester_id, addressee_id, status) values
  (:'ME', :'EL', 'accepted'), (:'ME', :'NI', 'accepted');

-- Οργανώνω 2 φαγητά (με την Ελένη) + 1 καφέ που ακυρώνεται
select test.login(:'ME');
set role authenticated;
select public.create_outing('food', 'athens', p_invitees => array[:'EL']::uuid[], p_no_place => true) as f1 \gset
select public.create_outing('food', 'athens', p_invitees => array[:'EL', :'NI']::uuid[], p_no_place => true) as f2 \gset
select public.create_outing('coffee', 'athens', p_invitees => array[:'NI']::uuid[], p_no_place => true) as c1 \gset
reset role;
update public.outings set status = 'cancelled' where id = :'c1';
update public.outing_participants set rsvp = 'going' where outing_id in (:'f1', :'f2') and user_id = :'EL';

-- Η Ελένη οργανώνει ποτό: εγώ «Έρχομαι»· ο Νίκος οργανώνει σινεμά όπου δεν απάντησα
select test.login(:'EL');
set role authenticated;
select public.create_outing('drinks', 'athens', p_invitees => array[:'ME']::uuid[], p_no_place => true) as d1 \gset
reset role;
select test.login(:'NI');
set role authenticated;
select public.create_outing('show', 'athens', p_invitees => array[:'ME']::uuid[], p_no_place => true) as s1 \gset
reset role;
update public.outing_participants set rsvp = 'going' where outing_id = :'d1' and user_id = :'ME';

select test.login(:'ME');
set role authenticated;
select * from public.my_profile_stats() \gset st_
select test.ok(:st_created_count = 2, 'οργάνωσα 2 (η ακυρωμένη δεν μετράει)');
select test.ok(:st_joined_count = 1, 'πήγα σε 1 συνάντηση άλλου (όχι σε όσες δεν απάντησα)');
select test.ok(:st_total_count = 3, 'σύνολο 3');
select test.ok(:st_friends_count = 2, '2 φίλοι');
select test.ok(:'st_top_activity' = 'food', 'αγαπημένη δραστηριότητα: φαγητό');
select test.ok(:'st_top_friend_name' = 'Ελένη' and :st_top_friend_count = 3, 'βγαίνω πιο συχνά με την Ελένη (3 φορές)');
select test.ok(:'st_member_since' is not null, 'μέλος από');
reset role;

-- Ο anon δεν βλέπει τίποτα
set role anon;
select test.throws($$select * from public.my_profile_stats()$$, '42501', 'ο anon δεν καλεί my_profile_stats');
reset role;

\echo 'Στατιστικά προφίλ ✅'
