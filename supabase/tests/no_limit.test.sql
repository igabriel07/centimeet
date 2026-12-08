-- Χωρίς όριο ατόμων: συνάντηση με 30 φίλους και ομάδα με 30 μέλη
\set ON_ERROR_STOP 1
\set QUIET 1

insert into auth.users (id, email, raw_user_meta_data)
select ('00000000-0000-0000-0000-0000000fe0' || lpad(to_hex(i), 2, '0'))::uuid, 'nl' || i || '@example.com',
       jsonb_build_object('full_name', 'Άτομο ' || i)
from generate_series(0, 30) i;

\set O '00000000-0000-0000-0000-0000000fe000'
insert into public.friendships (requester_id, addressee_id, status)
select :'O', ('00000000-0000-0000-0000-0000000fe0' || lpad(to_hex(i), 2, '0'))::uuid, 'accepted' from generate_series(1, 30) i;

select test.login(:'O');
set role authenticated;
select array_agg(('00000000-0000-0000-0000-0000000fe0' || lpad(to_hex(i), 2, '0'))::uuid) as everyone from generate_series(1, 30) i \gset

select public.create_outing('coffee', 'athens', p_invitees => :'everyone'::uuid[], p_no_place => true) as o \gset
select test.ok((select count(*) = 31 from public.outing_participants where outing_id = :'o'), 'συνάντηση με 31 άτομα (πριν: έως 20)');

select public.create_friend_group('Μεγάλη παρέα', :'everyone'::uuid[]) as g \gset
reset role;
select test.ok((select count(*) = 30 from public.friend_group_members where group_id = :'g'), 'ομάδα με 30 μέλη (πριν: έως 19)');

\echo 'Χωρίς όριο ατόμων ✅'
