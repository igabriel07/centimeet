-- Tests: ομάδες φίλων (δημιουργία/επεξεργασία/διαγραφή) + έξοδος μόνος σου και πρόσκληση μετά
\set ON_ERROR_STOP 1
\set QUIET 1

\set A '00000000-0000-0000-0000-0000000000db'
\set B '00000000-0000-0000-0000-0000000000dc'
\set C '00000000-0000-0000-0000-0000000000dd'
\set X '00000000-0000-0000-0000-0000000000de'
insert into auth.users (id, email, raw_user_meta_data) values
  (:'A', 'fg-a@example.com', '{"full_name":"Αρετή"}'),
  (:'B', 'fg-b@example.com', '{"full_name":"Βύρων"}'),
  (:'C', 'fg-c@example.com', '{"full_name":"Γεωργία"}'),
  (:'X', 'fg-x@example.com', '{"full_name":"Ξένος"}');
insert into public.friendships (requester_id, addressee_id, status) values (:'A', :'B', 'accepted'), (:'A', :'C', 'accepted');

select test.login(:'A');
set role authenticated;
select public.create_friend_group('Παρέα σχολής', array[:'B', :'C']::uuid[]) as g \gset
select test.ok((select jsonb_array_length(members) = 2 and members->0 ? 'avatar_url' from public.my_groups() where id = :'g'), 'νέα ομάδα με 2 μέλη (και avatar)');
select test.throws(format($$select public.create_friend_group('Λάθος', array[%L]::uuid[])$$, :'X'), '42501', 'μόνο φίλοι στην ομάδα');
select test.throws($$select public.create_friend_group('   ')$$, '22023', 'κενό όνομα → σφάλμα');
select public.update_friend_group(:'g', 'Σχολή', array[:'B']::uuid[]);
select test.ok((select name = 'Σχολή' and jsonb_array_length(members) = 1 from public.my_groups() where id = :'g'), 'μετονομασία + αφαίρεση μέλους');
reset role;

-- Άλλος χρήστης δεν αγγίζει την ομάδα μου
select test.login(:'B');
set role authenticated;
select test.throws(format($$select public.update_friend_group(%L, 'Χακ', '{}')$$, :'g'), '42501', 'ξένη ομάδα: όχι επεξεργασία');
select test.throws(format($$select public.delete_friend_group(%L)$$, :'g'), '42501', 'ξένη ομάδα: όχι διαγραφή');
select test.ok((select count(*) = 0 from public.my_groups()), 'δεν βλέπω ξένες ομάδες');
reset role;

select test.login(:'A');
set role authenticated;
select public.delete_friend_group(:'g');
select test.ok((select count(*) = 0 from public.my_groups()), 'διαγραφή ομάδας');

-- Έξοδος μόνος μου (διαλέγω εγώ το μέρος) → πρόσκληση φίλων μετά
select public.create_outing('coffee', 'athens', p_venue => '{"name":"Καφέ","location":{"lat":37.97,"lng":23.73}}'::jsonb) as o \gset
select test.ok((select count(*) = 1 from public.outing_participants where outing_id = :'o'), 'έξοδος μόνο με εμένα');
select test.ok((select public.invite_to_outing(:'o', array[:'B', :'C']::uuid[]) = 2), 'πρόσκληση 2 φίλων μετά τη δημιουργία');
select test.ok((select count(*) = 3 from public.outing_participants where outing_id = :'o'), 'τώρα 3 συμμετέχοντες');
reset role;

\echo 'Ομάδες φίλων & έξοδος μόνος ✅'
