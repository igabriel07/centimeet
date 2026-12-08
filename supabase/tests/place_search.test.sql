-- Tests: αναζήτηση μαγαζιών & περιοχών (τόνοι, κεφαλαία, greeklish)
\set ON_ERROR_STOP 1
\set QUIET 1

\set U '00000000-0000-0000-0000-0000000000f7'
insert into auth.users (id, email, raw_user_meta_data) values (:'U', 'ps-u@example.com', '{"full_name":"Πέτρος"}');

select test.ok(public._search_key('Χατζής') = public._search_key('chatzis') and public._search_key('chatzis') = public._search_key('hatzis'), 'κλειδί: Χατζής = chatzis = hatzis');
select test.ok(public._search_key('Παγκράτι') = public._search_key('pagkrati') and public._search_key('ΠΑΓΚΡΑΤΙ') = public._search_key('pagrati'), 'κλειδί: Παγκράτι = pagkrati = ΠΑΓΚΡΑΤΙ');
select test.ok(public._search_key('Κουκάκι') = public._search_key('koukaki'), 'κλειδί: Κουκάκι = koukaki');
select test.ok(public._search_key('Μπαϊρακτάρης') = public._search_key('bairaktaris'), 'κλειδί: Μπαϊρακτάρης = bairaktaris');

set role service_role;
select public.upsert_osm_places('[
  {"id":"osm:node/9701","kind":"area","name":"Κουκάκι","lat":37.9645,"lng":23.7262,"tags":{"place":"neighbourhood","name":"Κουκάκι","name:en":"Koukaki"},"richness":0},
  {"id":"osm:node/9702","kind":"venue","name":"Χατζής","lat":37.9760,"lng":23.7350,"tags":{"amenity":"cafe","name":"Χατζής"},"richness":1},
  {"id":"osm:node/9703","kind":"venue","name":"Ikura","lat":37.9700,"lng":23.7300,"tags":{"amenity":"restaurant","name":"Ikura"},"richness":0},
  {"id":"osm:node/9704","kind":"venue","name":"Χατζής","lat":40.6300,"lng":22.9500,"tags":{"amenity":"cafe","name":"Χατζής"},"richness":0},
  {"id":"osm:node/9705","kind":"parking","name":"Parking Χατζής","lat":37.9761,"lng":23.7351,"tags":{"amenity":"parking"},"richness":0}
]'::jsonb);
select test.ok((select array_agg(id order by score desc) = array['osm:node/9701'] from public.search_osm_places('koukaki', 37.9755, 23.7348)), 'greeklish → περιοχή');
select test.ok((select array_agg(id) = array['osm:node/9702'] from public.search_osm_places('xatzis', 37.9755, 23.7348)), 'greeklish x=χ · όχι parking · όχι Θεσσαλονίκη');
select test.ok((select array_agg(id) = array['osm:node/9704'] from public.search_osm_places('ΧΑΤΖΗΣ', 40.63, 22.95)), 'Θεσσαλονίκη: το κοντινό');
select test.ok((select count(*) = 1 from public.search_osm_places('ikur', 37.9755, 23.7348)), 'αρχή ονόματος');
select test.ok((select count(*) = 0 from public.search_osm_places('k', 37.9755, 23.7348)), 'πολύ μικρό ερώτημα → τίποτα');
select test.ok((select count(*) = 0 from public.search_osm_places('ikura', null, null)), 'χωρίς σημείο → τίποτα');
reset role;

select test.login(:'U');
set role authenticated;
select test.throws($$select * from public.search_osm_places('ikura', 37.9755, 23.7348)$$, '42501', 'χρήστης: όχι search_osm_places');
reset role;

\echo 'Αναζήτηση μερών ✅'
