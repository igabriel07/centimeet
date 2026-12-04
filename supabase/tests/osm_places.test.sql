-- Tests: πίνακας μαγαζιών OpenStreetMap (μόνο ο server τον χρησιμοποιεί)
\set ON_ERROR_STOP 1
\set QUIET 1

\set U '00000000-0000-0000-0000-0000000000da'
insert into auth.users (id, email, raw_user_meta_data) values (:'U', 'osm-u@example.com', '{"full_name":"Ούρανος"}');

set role service_role;
select test.ok((select public.upsert_osm_places('[
  {"id":"osm:node/1","kind":"venue","name":"Καφέ Σύνταγμα","lat":37.9755,"lng":23.7348,"tags":{"amenity":"cafe","name":"Καφέ Σύνταγμα"},"richness":1},
  {"id":"osm:node/2","kind":"venue","name":"Μακρινό","lat":38.2,"lng":23.9,"tags":{"amenity":"cafe"},"richness":0},
  {"id":"osm:way/3","kind":"parking","name":null,"lat":37.976,"lng":23.735,"tags":{"amenity":"parking"},"richness":0}
]'::jsonb) = 3), 'εισαγωγή 3 μερών');
select test.ok((select count(*) = 1 and min(name) = 'Καφέ Σύνταγμα' from public.places_near(37.9755, 23.7348, 1000, 'venue')), 'places_near: μόνο τα κοντινά του είδους');
select test.ok((select count(*) = 1 from public.places_near(37.9755, 23.7348, 1000, 'parking')), 'places_near: parking');
select test.ok((select name = 'Καφέ Σύνταγμα' from public.place_by_id('osm:node/1')), 'place_by_id');
-- Ενημέρωση (ίδιο id) αντί για διπλότυπο
select public.upsert_osm_places('[{"id":"osm:node/1","kind":"venue","name":"Καφέ Σύνταγμα 2","lat":37.9755,"lng":23.7348,"tags":{"amenity":"cafe"},"richness":2}]'::jsonb);
select test.ok((select count(*) = 3 from public.osm_places), 'upsert: χωρίς διπλότυπα');
-- Σβήσιμο όσων δεν ενημερώθηκαν (εδώ: όλα εκτός από το node/1 που ξαναγράφτηκε τώρα)
update public.osm_places set updated_at = now() - interval '1 day' where id <> 'osm:node/1';
select test.ok((select public.prune_osm_places(now() - interval '1 hour') = 2), 'prune: σβήνει τα παλιά');
select test.throws($$select public.upsert_osm_places('[{"id":"bad","kind":"venue","name":"x","lat":1,"lng":1}]'::jsonb)$$, '23514', 'λάθος μορφή id → σφάλμα');
reset role;

select test.login(:'U');
set role authenticated;
select test.throws($$select * from public.osm_places$$, '42501', 'χρήστης: όχι άμεση ανάγνωση του πίνακα');
select test.throws($$select * from public.places_near(37.9755, 23.7348, 1000)$$, '42501', 'χρήστης: όχι places_near');
select test.throws($$select public.upsert_osm_places('[]'::jsonb)$$, '42501', 'χρήστης: όχι εισαγωγή');
reset role;

set role anon;
select test.throws($$select * from public.places_near(37.9755, 23.7348, 1000)$$, '42501', 'anon: όχι places_near');
reset role;

\echo 'Μαγαζιά OSM ✅'
