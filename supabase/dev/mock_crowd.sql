-- ⚠️ ΜΟΝΟ για ΤΟΠΙΚΟ Supabase (τρέχει μετά το mock_seed.sql από το seed.sh). ΠΟΤΕ στο production.
-- «Πλήθος»: 80 επιπλέον δοκιμαστικοί λογαριασμοί (crowd01..crowd80@centimeet.test, κωδικός centimeet-test),
-- φιλίες με τους βασικούς λογαριασμούς και 20 ομάδες.
--   Μαρία:    φίλη με crowd01..76 · εκκρεμή αιτήματα από crowd77..80 · 12 ομάδες
--   Νίκος/Ελένη/Γιώργος/Κατερίνα: φίλοι με ένα μέρος του πλήθους · 8 ομάδες συνολικά
--   Κάθε 6ος (crowd06, 12, …) ΔΕΝ δέχεται «κατευθείαν» προσθήκη από φίλους· κάθε 5ος δέχεται και μέσω ομάδας
\set ON_ERROR_STOP 1
\set QUIET 1

do $$
declare
  male_first   text[] := array['Αλέξανδρος','Δημήτρης','Γιάννης','Κωνσταντίνος','Χρήστος','Παναγιώτης','Βασίλης','Θανάσης','Μιχάλης','Σπύρος',
                               'Άγγελος','Στέλιος','Λευτέρης','Μάνος','Πέτρος','Ηλίας','Αντώνης','Στράτος','Φώτης','Τάσος'];
  male_last    text[] := array['Παπαδάκης','Νικολάου','Οικονόμου','Μακρής','Βλάχος','Καραγιάννης','Αθανασίου','Σταματόπουλος','Ζαχαρίου','Πετρόπουλος',
                               'Αντωνίου','Μαυρίδης','Λαμπράκης','Χατζής','Ρήγας','Σαββίδης','Τσακίρης','Φραγκιαδάκης','Δούκας','Κυριακίδης'];
  female_first text[] := array['Σοφία','Αναστασία','Δέσποινα','Ιωάννα','Χριστίνα','Βασιλική','Αγγελική','Ευαγγελία','Δήμητρα','Θεοδώρα',
                               'Μυρτώ','Φωτεινή','Ναταλία','Ραφαέλα','Ζωή','Λυδία','Ειρήνη','Στέλλα','Άννα','Πηνελόπη'];
  female_last  text[] := array['Παπαδάκη','Νικολάου','Οικονόμου','Μακρή','Βλάχου','Καραγιάννη','Αθανασίου','Σταματοπούλου','Ζαχαρίου','Πετροπούλου',
                               'Αντωνίου','Μαυρίδου','Λαμπράκη','Χατζή','Ρήγα','Σαββίδου','Τσακίρη','Φραγκιαδάκη','Δούκα','Κυριακίδου'];
  modes        public.transport_mode[] := array['transit','car','walk']::public.transport_mode[];
  maria    uuid := 'dddddddd-0000-0000-0000-000000000001';
  nikos    uuid := 'dddddddd-0000-0000-0000-000000000002';
  eleni    uuid := 'dddddddd-0000-0000-0000-000000000003';
  giorgos  uuid := 'dddddddd-0000-0000-0000-000000000004';
  katerina uuid := 'dddddddd-0000-0000-0000-000000000005';
  u uuid; n text; i int; k int;
  g record; gid uuid;
begin
  -- ---------- Λογαριασμοί ----------
  for i in 1..80 loop
    u := ('dddddddd-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid;
    k := (i - 1) / 2 % 20 + 1;
    n := case when i % 2 = 1 then male_first[k] || ' ' || male_last[(k * 7 + i) % 20 + 1]
              else female_first[k] || ' ' || female_last[(k * 7 + i) % 20 + 1] end;
    perform dev.add_user(u, 'crowd' || lpad(i::text, 2, '0') || '@centimeet.test', n, modes[i % 3 + 1]);

    -- Μαρία: φίλη με τους 76 πρώτους, αιτήματα από τους 4 τελευταίους
    if i <= 76 then
      insert into public.friendships (requester_id, addressee_id, status, responded_at)
      values (case when i % 2 = 0 then maria else u end, case when i % 2 = 0 then u else maria end, 'accepted', now());
    else
      insert into public.friendships (requester_id, addressee_id, status) values (u, maria, 'pending');
    end if;
    if i % 2 = 0 then insert into public.friendships values (nikos, u, 'accepted', now(), now()); end if;
    if i % 3 = 0 or i % 5 = 0 then insert into public.friendships values (u, eleni, 'accepted', now(), now()); end if;
    if i % 4 in (1, 2) then insert into public.friendships values (giorgos, u, 'accepted', now(), now()); end if;
    if i % 3 = 1 and i <= 60 then insert into public.friendships values (u, katerina, 'accepted', now(), now()); end if;

    -- Προτιμήσεις «κατευθείαν» (οι υπόλοιποι μένουν με τις προεπιλογές)
    if i % 6 = 0 or i % 5 = 0 then
      insert into public.user_prefs (user_id, friends_direct_add, groups_direct_add) values (u, i % 6 <> 0, i % 5 = 0);
    end if;
  end loop;

  -- Μερικές φιλίες μέσα στο πλήθος (για κοινούς φίλους)
  for i in 1..79 loop
    insert into public.friendships values
      (('dddddddd-0000-0000-0001-' || lpad(i::text, 12, '0'))::uuid,
       ('dddddddd-0000-0000-0001-' || lpad((i + 1)::text, 12, '0'))::uuid, 'accepted', now(), now());
  end loop;

  -- ---------- 20 ομάδες: μέλη τυχαία (αλλά πάντα τα ίδια) από τους φίλους του ιδιοκτήτη ----------
  perform setseed(0.42);
  for g in
    select * from (values
      (maria, 'Σχολή', 12), (maria, 'Γυμναστήριο', 6), (maria, 'Βόλεϊ', 10), (maria, 'Γειτονιά', 5),
      (maria, 'Χορωδία', 19), (maria, 'Ποδήλατο', 4), (maria, 'Θεατρόφιλοι', 8), (maria, 'Παλιοί συμμαθητές', 15),
      (maria, 'Ορειβασία', 7), (maria, 'Επιτραπέζια', 5), (maria, 'Ταξίδι Νάξος', 9), (maria, 'Μεταπτυχιακό', 14),
      (nikos, 'Πόκερ', 6), (nikos, 'Αμάξια', 8), (nikos, 'Ψάρεμα', 3),
      (eleni, 'Γιόγκα', 7), (eleni, 'Βιβλιολέσχη', 10),
      (giorgos, 'Μπάσκετ', 11), (giorgos, 'Gaming', 6),
      (katerina, 'Μαμάδες', 9)
    ) as t(owner, name, size)
  loop
    insert into public.friend_groups (owner_id, name) values (g.owner, g.name) returning id into gid;
    insert into public.friend_group_members (group_id, user_id)
    select gid, f.id from (
      select case when requester_id = g.owner then addressee_id else requester_id end as id
      from public.friendships
      where status = 'accepted' and g.owner in (requester_id, addressee_id)
      order by 1
    ) f order by random() limit g.size;
  end loop;
end $$;

\echo 'Πλήθος έτοιμο ✅  (80 λογαριασμοί crowdNN@centimeet.test, 20 ομάδες)'
