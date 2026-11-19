-- Tests: λίστα συνομιλιών με τελευταίο μήνυμα
\set ON_ERROR_STOP 1
\set QUIET 1

\set A '00000000-0000-0000-0000-0000000000d6'
\set B '00000000-0000-0000-0000-0000000000d7'
\set C '00000000-0000-0000-0000-0000000000d8'
insert into auth.users (id, email, raw_user_meta_data) values
  (:'A', 'cl-a@example.com', '{"full_name":"Άλκηστη"}'),
  (:'B', 'cl-b@example.com', '{"full_name":"Βάσος"}'),
  (:'C', 'cl-c@example.com', '{"full_name":"Γιάννα"}');
insert into public.friendships (requester_id, addressee_id, status) values (:'A', :'B', 'accepted'), (:'A', :'C', 'accepted');

select test.login(:'A');
set role authenticated;
select public.get_or_create_direct_conversation(:'B') as cab \gset
select public.get_or_create_direct_conversation(:'C') as cac \gset
reset role;

-- Παλιό μήνυμα στο Β, πιο πρόσφατο στο Γ (από τη Γιάννα → αδιάβαστο για την Άλκηστη)
update public.conversation_members set last_read_at = now() - interval '1 hour' where user_id = :'A';
insert into public.messages (conversation_id, sender_id, body, created_at) values
  (:'cab', :'A', 'Πάμε για καφέ;', now() - interval '10 minutes'),
  (:'cac', :'C', 'Είμαι καθ'' οδόν', now() - interval '1 minute');

select test.login(:'A');
set role authenticated;
select test.ok((select count(*) = 2 from public.my_conversations()), 'βλέπω τις 2 συνομιλίες μου');
select test.ok((select conversation_id = :'cac' from public.my_conversations() limit 1), 'πιο πρόσφατη πρώτη');
select test.ok((select last_body = 'Είμαι καθ'' οδόν' and last_sender_name = 'Γιάννα' and unread
                from public.my_conversations() where conversation_id = :'cac'), 'τελευταίο μήνυμα + αδιάβαστο');
select test.ok((select last_sender_id = :'A' and not unread
                from public.my_conversations() where conversation_id = :'cab'), 'δικό μου μήνυμα → όχι αδιάβαστο');
select test.ok((select members->0->>'name' = 'Βάσος' and jsonb_array_length(members) = 1
                from public.my_conversations() where conversation_id = :'cab'), 'μέλη χωρίς εμένα');
reset role;

-- Ομάδα (συνομιλία εξόδου): φέρνει δραστηριότητα + ημέρα
select test.login(:'A');
set role authenticated;
select (now() at time zone 'Europe/Athens')::date as today \gset
select public.create_outing('drinks', 'athens', null, null, '{"lat":37.97,"lng":23.73,"mode":"walk"}', array[:'B']::uuid[], '[]',
  null, null, null, false, false, :'today'::date, null, null, null, 'evening') as oid \gset
select test.ok((select kind = 'outing' and activity = 'drinks' and meet_day = :'today'::date and meet_part = 'evening'
                from public.my_conversations() where outing_id = :'oid'), 'ομάδα: στοιχεία εξόδου');
select test.ok((select activity is null from public.my_conversations() where conversation_id = :'cab'), 'ιδιωτική: χωρίς έξοδο');
reset role;

-- Ομαδική συνομιλία χωρίς έξοδο (μόνο με φίλους, τουλάχιστον 2)
select test.login(:'A');
set role authenticated;
select public.create_group_chat(array[:'B', :'C']::uuid[], '  Παρέα  ') as gid \gset
select test.ok((select kind = 'group' and title = 'Παρέα' and jsonb_array_length(members) = 2 and last_kind = 'system'
                from public.my_conversations() where conversation_id = :'gid'), 'νέα ομάδα: όνομα, μέλη, μήνυμα δημιουργίας');
select test.ok((select last_meta->>'event' = 'group_created' and last_meta->>'title' = 'Παρέα' and last_meta->>'user_id' = :'A'
                from public.my_conversations() where conversation_id = :'gid'), 'μήνυμα δημιουργίας: ποιος + όνομα (για «Δημιούργησες»)');
select test.throws(format($$select public.create_group_chat(array[%L]::uuid[])$$, :'B'), '22023', 'ομάδα με 1 φίλο → σφάλμα');
reset role;
select test.login(:'B');
set role authenticated;
select test.throws(format($$select public.create_group_chat(array[%L, %L]::uuid[])$$, :'A', :'C'), '42501', 'όχι με μη-φίλους');
insert into public.messages (conversation_id, sender_id, body) values (:'gid', :'B', 'Γεια σε όλους!');
select test.ok((select last_body = 'Γεια σε όλους!' from public.my_conversations() where conversation_id = :'gid'), 'μέλος γράφει στην ομάδα');
reset role;

-- ✏️ Επεξεργασία ομάδας: μόνο ο διαχειριστής (Άλκηστη)
\set D '00000000-0000-0000-0000-0000000000d9'
insert into auth.users (id, email, raw_user_meta_data) values (:'D', 'cl-d@example.com', '{"full_name":"Δανάη"}');
insert into public.friendships (requester_id, addressee_id, status) values (:'A', :'D', 'accepted');
select test.login(:'B');
set role authenticated;
select test.ok((select not is_admin from public.my_conversations() where conversation_id = :'gid'), 'μέλος: όχι διαχειριστής');
select test.throws(format($$select public.update_group_chat(%L, 'Χακ', array[%L, %L]::uuid[])$$, :'gid', :'A', :'C'), '42501', 'μέλος δεν αλλάζει την ομάδα');
reset role;
select test.login(:'A');
set role authenticated;
select test.ok((select is_admin from public.my_conversations() where conversation_id = :'gid'), 'δημιουργός = διαχειριστής');
-- Όνομα «Κολλητοί», βγαίνει ο Βάσος, μπαίνει η Δανάη
select public.update_group_chat(:'gid', 'Κολλητοί', array[:'C', :'D']::uuid[]);
select test.ok((select title = 'Κολλητοί'
                   and (select array_agg(x->>'name' order by x->>'name') from jsonb_array_elements(members) x) = array['Γιάννα', 'Δανάη']
                from public.my_conversations() where conversation_id = :'gid'), 'νέο όνομα + μέλη');
select test.ok((select count(*) = 3 from public.messages where conversation_id = :'gid' and meta->>'event' in ('group_renamed', 'members_added', 'members_removed')),
  'μηνύματα συστήματος για όνομα/προσθήκη/αφαίρεση');
select test.throws(format($$select public.update_group_chat(%L, null, array[%L]::uuid[])$$, :'gid', :'C'), '22023', 'λιγότερα από 2 μέλη → σφάλμα');
reset role;
select test.login(:'B');
set role authenticated;
select test.ok((select count(*) = 0 from public.my_conversations() where conversation_id = :'gid'), 'ο Βάσος δεν βλέπει πια την ομάδα');
reset role;
-- Επαναφορά για τον έλεγχο παρακάτω
select test.login(:'A');
set role authenticated;
select public.update_group_chat(:'gid', 'Κολλητοί', array[:'B', :'C', :'D']::uuid[]);
reset role;

select test.login(:'B');
set role authenticated;
select test.ok((select count(*) = 3 from public.my_conversations()), 'ο Βάσος βλέπει μόνο τις δικές του (ιδιωτική + έξοδος + ομάδα)');
reset role;

\echo 'Λίστα συνομιλιών ✅'
