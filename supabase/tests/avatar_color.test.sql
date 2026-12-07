-- Χρώμα εικόνας προφίλ: ο χρήστης αλλάζει μόνο το δικό του, μόνο έγκυρο hex
\set ON_ERROR_STOP 1
\set QUIET 1

\set A '00000000-0000-0000-0000-00000000f800'
\set B '00000000-0000-0000-0000-00000000f801'
insert into auth.users (id, email, raw_user_meta_data) values
  (:'A', 'ac0@example.com', '{"full_name":"Άλφα"}'),
  (:'B', 'ac1@example.com', '{"full_name":"Βήτα"}');

select test.login(:'A');
set role authenticated;
update public.profiles set avatar_color = '#8E44AD' where id = :'A';
select test.ok((select avatar_color from public.profiles where id = :'A') = '#8E44AD', 'αλλάζω το χρώμα μου');
select test.throws(format($$update public.profiles set avatar_color = 'red' where id = %L$$, :'A'), '23514', 'μόνο χρώμα hex');
update public.profiles set avatar_color = '#000000' where id = :'B';
reset role;
select test.ok((select avatar_color from public.profiles where id = :'B') is null, 'δεν αλλάζω το χρώμα άλλου');

\echo 'Χρώμα εικόνας προφίλ ✅'
