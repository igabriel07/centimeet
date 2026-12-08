-- Tests: δραστηριότητες «Παιχνίδι» / «Άθληση»
\set ON_ERROR_STOP 1
\set QUIET 1

\set O '00000000-0000-0000-0000-0000000000ed'
\set P '00000000-0000-0000-0000-0000000000ee'
insert into auth.users (id, email, raw_user_meta_data) values
  (:'O', 'ps-o@example.com', '{"full_name":"Ορέστης"}'),
  (:'P', 'ps-p@example.com', '{"full_name":"Πηνελόπη"}');
insert into public.friendships (requester_id, addressee_id, status) values (:'O', :'P', 'accepted');

\set ME '{"lat":37.97,"lng":23.73,"mode":"walk"}'

select test.login(:'O');
set role authenticated;
select public.create_outing('play', 'athens', now() + interval '2 days', null, :'ME', array[:'P']::uuid[], '[]', 'escape_room,bowling') as play_id \gset
select public.create_outing('sport', 'athens', now() + interval '3 days', null, :'ME', array[:'P']::uuid[], '[]', 'football') as sport_id \gset
select test.ok((select activity = 'play' and category = 'escape_room,bowling' from public.outings where id = :'play_id'), 'έξοδος «Παιχνίδι» με κατηγορίες');
select test.ok((select activity = 'sport' from public.outings where id = :'sport_id'), 'έξοδος «Άθληση»');
reset role;

select test.ok(public._activity_label('play') = 'παιχνίδι' and public._activity_label('sport') = 'άθληση', 'κείμενο ειδοποίησης');

-- places_near με προ-φίλτρο: τα σπάνια (γήπεδα) δεν χάνονται πίσω από τα πολλά καφέ
set role service_role;
select public.upsert_osm_places('[
  {"id":"osm:node/9801","kind":"venue","name":"Καφέ 1","lat":38.5755,"lng":22.7348,"tags":{"amenity":"cafe"},"richness":0},
  {"id":"osm:node/9802","kind":"venue","name":"Καφέ 2","lat":38.5756,"lng":22.7349,"tags":{"amenity":"cafe"},"richness":0},
  {"id":"osm:way/9803","kind":"venue","name":"Γήπεδα 5x5","lat":38.5800,"lng":22.7400,"tags":{"leisure":"pitch","sport":"soccer"},"richness":0},
  {"id":"osm:node/9804","kind":"venue","name":"Σινεμά","lat":38.5760,"lng":22.7350,"tags":{"amenity":"cinema"},"richness":0}
]'::jsonb);
select test.ok((select array_agg(id) = array['osm:node/9801'] from public.places_near(38.5755, 22.7348, 2000, 'venue', 1)), 'χωρίς φίλτρο: το πιο κοντινό (καφέ)');
select test.ok((select array_agg(id) = array['osm:way/9803'] from public.places_near(38.5755, 22.7348, 2000, 'venue', 1, '[{"k":"sport"},{"k":"leisure"}]')), 'φίλτρο «υπάρχει κλειδί»: το γήπεδο');
select test.ok((select array_agg(id) = array['osm:node/9804'] from public.places_near(38.5755, 22.7348, 2000, 'venue', 5, '[{"k":"amenity","v":"cinema"}]')), 'φίλτρο κλειδί=τιμή: μόνο το σινεμά');
reset role;

\echo 'Παιχνίδι & Άθληση ✅'
