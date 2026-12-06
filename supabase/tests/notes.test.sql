-- «Για όσους έρχονται»: οδηγίες που βλέπουν μόνο ο διοργανωτής και όσοι είπαν «Έρχομαι»
\set ON_ERROR_STOP 1
\set QUIET 1

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000fb00', 'nt-o@example.com', '{"full_name":"Ντίνα"}'),
  ('00000000-0000-0000-0000-00000000fb01', 'nt-g@example.com', '{"full_name":"Γιάννης"}'),
  ('00000000-0000-0000-0000-00000000fb02', 'nt-i@example.com', '{"full_name":"Ίρις"}'),
  ('00000000-0000-0000-0000-00000000fb03', 'nt-x@example.com', '{"full_name":"Ξένος"}');
\set O '00000000-0000-0000-0000-00000000fb00'
\set G '00000000-0000-0000-0000-00000000fb01'
\set I '00000000-0000-0000-0000-00000000fb02'
\set X '00000000-0000-0000-0000-00000000fb03'
insert into public.friendships (requester_id, addressee_id, status) values (:'O', :'G', 'accepted'), (:'O', :'I', 'accepted');

select test.login(:'O');
set role authenticated;
select public.create_outing('coffee', 'athens', p_invitees => array[:'G', :'I']::uuid[], p_no_place => true) as o \gset
insert into public.outing_notes (outing_id, body) values (:'o', 'Β΄ όροφος, κουδούνι «Παπαδάκη»');
select test.ok((select count(*) = 1 from public.outing_notes where outing_id = :'o'), 'ο διοργανωτής βλέπει τις οδηγίες');
reset role;

-- Ο G λέει «Έρχομαι» → τις βλέπει· η I (δεν απάντησε) όχι, αλλά ξέρει ότι υπάρχουν
select test.login(:'G');
set role authenticated;
select public.set_rsvp(:'o', 'going');
select test.ok((select body from public.outing_notes where outing_id = :'o') like 'Β΄ όροφος%', 'όποιος έρχεται βλέπει τις οδηγίες');
select test.throws(format($$insert into public.outing_notes (outing_id, body) values (%L, 'x') on conflict (outing_id) do update set body = 'x'$$, :'o'),
  '42501', 'μόνο ο διοργανωτής αλλάζει τις οδηγίες');
reset role;

select test.login(:'I');
set role authenticated;
select test.ok((select count(*) = 0 from public.outing_notes where outing_id = :'o'), 'όποιος δεν έχει πει «Έρχομαι» δεν τις βλέπει');
select test.ok(public.outing_has_note(:'o'), '…αλλά ξέρει ότι υπάρχουν');
select public.set_rsvp(:'o', 'declined');
select test.ok((select count(*) = 0 from public.outing_notes where outing_id = :'o'), 'όποιος είπε «όχι» δεν τις βλέπει');
reset role;

select test.login(:'X');
set role authenticated;
select test.ok(not public.outing_has_note(:'o'), 'άσχετος: ούτε ότι υπάρχουν');
reset role;

\echo 'Οδηγίες για όσους έρχονται ✅'
