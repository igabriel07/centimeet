-- ✎ Μεγαλύτερη περιγραφή (500 → 2000) και «Για όσους έρχονται»: πρακτικές οδηγίες (πώς θα έρθεις,
-- όροφος, κουδούνι…) που βλέπουν ΜΟΝΟ ο διοργανωτής και όσοι είπαν «Έρχομαι».

alter table public.outings drop constraint if exists outings_description_len;
alter table public.outings add constraint outings_description_len check (description is null or char_length(description) <= 2000);

-- ---------------------------------------------------------------------
-- Οδηγίες για όσους έρχονται (ξεχωριστός πίνακας: οι καλεσμένοι που δεν έχουν απαντήσει δεν τις βλέπουν)
-- ---------------------------------------------------------------------
create table public.outing_notes (
  outing_id  uuid primary key references public.outings(id) on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 1000),
  updated_at timestamptz not null default now()
);
alter table public.outing_notes enable row level security;

-- Βλέπουν: ο διοργανωτής και όσοι έρχονται
create policy outing_notes_select on public.outing_notes for select to authenticated using (
  exists (select 1 from public.outings o where o.id = outing_id and o.organizer_id = (select auth.uid()))
  or exists (select 1 from public.outing_participants p
             where p.outing_id = outing_notes.outing_id and p.user_id = (select auth.uid()) and p.rsvp = 'going')
);
-- Γράφει/αλλάζει/σβήνει: μόνο ο διοργανωτής
create policy outing_notes_insert on public.outing_notes for insert to authenticated with check (
  exists (select 1 from public.outings o where o.id = outing_id and o.organizer_id = (select auth.uid()))
);
create policy outing_notes_update on public.outing_notes for update to authenticated
  using (exists (select 1 from public.outings o where o.id = outing_id and o.organizer_id = (select auth.uid())))
  with check (exists (select 1 from public.outings o where o.id = outing_id and o.organizer_id = (select auth.uid())));
create policy outing_notes_delete on public.outing_notes for delete to authenticated using (
  exists (select 1 from public.outings o where o.id = outing_id and o.organizer_id = (select auth.uid()))
);
revoke all on public.outing_notes from anon;
grant select, insert, update, delete on public.outing_notes to authenticated;

-- Ο καλεσμένος ξέρει ΟΤΙ υπάρχουν οδηγίες (χωρίς να τις βλέπει) → «θα τις δεις μόλις πεις Έρχομαι»
create or replace function public.outing_has_note(p_outing uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.outing_notes n where n.outing_id = p_outing)
     and exists (select 1 from public.outing_participants p where p.outing_id = p_outing and p.user_id = auth.uid());
$$;
revoke all on function public.outing_has_note from public, anon;
grant execute on function public.outing_has_note to authenticated;

-- ---------------------------------------------------------------------
-- create_outing: ίδια με πριν, περιγραφή έως 2000
-- ---------------------------------------------------------------------
create or replace function public.create_outing(
  p_activity          public.activity_kind,
  p_city              public.city_id,
  p_meet_at           timestamptz default null,
  p_title             text default null,
  p_me                jsonb default null,
  p_invitees          uuid[] default '{}',
  p_guests            jsonb default '[]',
  p_category          text default null,
  p_respond_by        timestamptz default null,
  p_venue             jsonb default null,
  p_hide_participants boolean default false,
  p_no_place          boolean default false,
  p_meet_day          date default null,
  p_description       text default null,
  p_duration_minutes  int default null,
  p_ends_at           timestamptz default null,
  p_meet_part         text default null,
  p_direct_add        boolean default false,
  p_via_groups        uuid[] default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_outing uuid;
  v_part uuid;
  g jsonb;
  v_fixed boolean := p_venue is not null;
  -- «Χωρίς μέρος»: απλώς συνάντηση — ούτε μαγαζί ούτε αφετηρίες
  v_none boolean := coalesce(p_no_place, false) and p_venue is null;
  v_venue jsonb;
  v_lat double precision;
  v_lng double precision;
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- «Κατευθείαν» μόνο όταν δεν χρειάζονται αφετηρίες (στο δίκαιο σημείο ο καθένας δηλώνει από πού ξεκινά)
  if coalesce(p_direct_add, false) and not (v_fixed or v_none) then
    raise exception 'direct add needs a fixed place or no place' using errcode = '22023';
  end if;
  if p_title is not null and char_length(p_title) > 80 then
    raise exception 'title too long' using errcode = '22023';
  end if;
  if p_description is not null and char_length(p_description) > 2000 then
    raise exception 'description too long' using errcode = '22023';
  end if;
  -- 🌙 «Απόψε»: μόνο μαζί με μέρα (χωρίς συγκεκριμένη ώρα)
  if p_meet_part is not null and (p_meet_part <> 'evening' or p_meet_day is null) then
    raise exception 'invalid meet_part' using errcode = '22023';
  end if;
  -- ⏱ Διάρκεια: ώρες/μέρες (λεπτά) Ή ακριβής λήξη — όχι και τα δύο
  if p_duration_minutes is not null and p_ends_at is not null then
    raise exception 'duration with ends_at' using errcode = '22023';
  end if;
  if p_duration_minutes is not null and p_duration_minutes not between 15 and 259200 then
    raise exception 'duration out of range' using errcode = '22023';
  end if;
  if p_ends_at is not null then
    if p_ends_at <= now() or p_ends_at > now() + interval '186 days' then
      raise exception 'ends_at out of range' using errcode = '22023';
    end if;
    if p_meet_at is not null and p_ends_at <= p_meet_at then
      raise exception 'ends_at before meet_at' using errcode = '22023';
    end if;
    if p_meet_day is not null and (p_ends_at at time zone 'Europe/Athens')::date < p_meet_day then
      raise exception 'ends_at before meet_day' using errcode = '22023';
    end if;
  end if;
  if p_category is not null and p_activity = 'spot' then
    raise exception 'spot has no categories' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_guests, '[]'::jsonb)) <> 'array' then
    raise exception 'guests must be an array' using errcode = '22023';
  end if;
  -- «Σήμερα» (χωρίς ώρα): μόνο μέρα, όχι μαζί με συγκεκριμένη ώρα
  if p_meet_day is not null then
    if p_meet_at is not null then
      raise exception 'meet_day with meet_at' using errcode = '22023';
    end if;
    if p_meet_day < (now() at time zone 'Europe/Athens')::date
       or p_meet_day > (now() at time zone 'Europe/Athens')::date + 89 then
      raise exception 'meet_day out of range' using errcode = '22023';
    end if;
  end if;
  if p_respond_by is not null then
    -- Χρονόμετρο έως 6 μήνες (λεπτά · ώρες · μέρες · εβδομάδες · μήνες)
    if p_respond_by <= now() or p_respond_by > now() + interval '186 days' then
      raise exception 'respond_by out of range' using errcode = '22023';
    end if;
    if p_meet_at is not null and p_respond_by > p_meet_at then
      raise exception 'respond_by after meet_at' using errcode = '22023';
    end if;
  end if;

  if v_fixed then
    begin
      v_lat := (p_venue->'location'->>'lat')::double precision;
      v_lng := (p_venue->'location'->>'lng')::double precision;
    exception when others then
      raise exception 'invalid venue location' using errcode = '22023';
    end;
    if v_lat is null or v_lng is null or v_lat not between -90 and 90 or v_lng not between -180 and 180 then
      raise exception 'invalid venue location' using errcode = '22023';
    end if;
    if char_length(coalesce(trim(p_venue->>'name'), '')) not between 1 and 200 then
      raise exception 'invalid venue name' using errcode = '22023';
    end if;
    v_venue := jsonb_strip_nulls(jsonb_build_object(
      'id', left(p_venue->>'id', 300),
      'name', trim(p_venue->>'name'),
      'address', left(p_venue->>'address', 300),
      'location', jsonb_build_object('lat', v_lat, 'lng', v_lng),
      'rating', case when jsonb_typeof(p_venue->'rating') = 'number' then p_venue->'rating' end,
      'ratingCount', case when jsonb_typeof(p_venue->'ratingCount') = 'number' then p_venue->'ratingCount' end
    ));
  end if;

  insert into public.outings (organizer_id, title, description, duration_minutes, ends_at, activity, category, city, meet_at, meet_day, meet_part, respond_by, place_mode, chosen_venue, hide_participants)
  values (me, nullif(trim(p_title), ''), nullif(trim(p_description), ''), p_duration_minutes, p_ends_at, p_activity, nullif(p_category, ''), p_city, p_meet_at, p_meet_day, p_meet_part,
          case when coalesce(cardinality(p_invitees), 0) > 0 then p_respond_by end,
          case when v_fixed then 'fixed' when v_none then 'none' else 'fair' end,
          v_venue,
          coalesce(p_hide_participants, false))
  returning id into v_outing;

  insert into public.outing_participants (outing_id, user_id, rsvp)
  values (v_outing, me, 'going')
  returning id into v_part;
  if p_me is not null and not v_fixed and not v_none then
    perform public._set_origin(v_part, v_outing, p_me);
  end if;

  for g in select value from jsonb_array_elements(coalesce(p_guests, '[]'::jsonb)) loop
    if char_length(coalesce(trim(g->>'name'), '')) = 0 then
      raise exception 'guest name required' using errcode = '22023';
    end if;
    insert into public.outing_participants (outing_id, guest_name, rsvp)
    values (v_outing, trim(g->>'name'), 'going')
    returning id into v_part;
    if not v_fixed and not v_none then
      perform public._set_origin(v_part, v_outing, g);
    end if;
  end loop;

  perform public._add_invitees(v_outing, me, p_invitees, coalesce(p_direct_add, false), p_via_groups);

  -- Κανείς δεν περιμένει απάντηση (όλοι μπήκαν κατευθείαν) → χωρίς χρονόμετρο
  if not exists (select 1 from public.outing_participants where outing_id = v_outing and rsvp = 'invited') then
    update public.outings set respond_by = null where id = v_outing and respond_by is not null;
  end if;

  perform public._outing_system_message(
    v_outing,
    case when v_fixed
      then format('Νέα συνάντηση στο «%s»! Πες αν έρχεσαι.', v_venue->>'name')
      when v_none then 'Νέα συνάντηση! Πες αν έρχεσαι.'
      else 'Νέα συνάντηση! Δήλωσε από πού ξεκινάς και με τι μέσο.' end,
    jsonb_build_object('event', 'outing_created')
  );
  return v_outing;
end $$;

-- 🔁 Η επόμενη φορά μιας σειράς κρατά και τις οδηγίες
create or replace function public._spawn_next_occurrence(p_series uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  s public.outing_series;
  o public.outings;
  v_today date := (now() at time zone 'Europe/Athens')::date;
  v_base timestamp;
  v_next timestamp;
  v_meet_at timestamptz;
  v_meet_day date;
  v_respond timestamptz;
  v_ends timestamptz;
  v_me jsonb;
  v_guests jsonb;
  v_invitees uuid[];
  v_new uuid;
begin
  select * into s from public.outing_series where id = p_series and active;
  if not found then return null; end if;
  -- Η πιο πρόσφατη φορά (μόνο του ίδιου διοργανωτή)
  select * into o from public.outings
   where series_id = s.id and organizer_id = s.organizer_id
   order by coalesce(meet_at, (meet_day::timestamp) at time zone 'Europe/Athens') desc, created_at desc
   limit 1;
  if not found then return null; end if;
  -- Ακόμα δεν πέρασε → τίποτα
  if (o.meet_at is not null and o.meet_at > now()) or (o.meet_day is not null and o.meet_day >= v_today) then
    return null;
  end if;

  v_base := coalesce(o.meet_at at time zone 'Europe/Athens', o.meet_day::timestamp);
  v_next := public._next_occurrence(v_base, s.rule, s.days);
  -- Αν ο server έλειπε για καιρό: πήγαινε στην πρώτη μελλοντική
  while (o.meet_at is not null and (v_next at time zone 'Europe/Athens') <= now())
     or (o.meet_day is not null and v_next::date < v_today) loop
    v_next := public._next_occurrence(v_next, s.rule, s.days);
  end loop;
  if o.meet_at is not null then
    v_meet_at := v_next at time zone 'Europe/Athens';
  else
    v_meet_day := v_next::date;
  end if;

  -- Ίδιο χρονόμετρο απάντησης (π.χ. «2 ώρες πριν») και ίδια λήξη, μετατοπισμένα
  if o.respond_by is not null then
    v_respond := o.respond_by + ((coalesce(v_meet_at, (v_meet_day::timestamp) at time zone 'Europe/Athens'))
                                 - coalesce(o.meet_at, (o.meet_day::timestamp) at time zone 'Europe/Athens'));
    if v_respond <= now() then v_respond := null; end if;
  end if;
  if o.ends_at is not null then
    v_ends := o.ends_at + ((coalesce(v_meet_at, (v_meet_day::timestamp) at time zone 'Europe/Athens'))
                           - coalesce(o.meet_at, (o.meet_day::timestamp) at time zone 'Europe/Athens'));
  end if;

  -- Ως ο διοργανωτής: ίδιοι έλεγχοι (φιλίες) και ειδοποιήσεις με μια κανονική δημιουργία
  perform set_config('request.jwt.claim.sub', s.organizer_id::text, true),
          set_config('request.jwt.claims', json_build_object('sub', s.organizer_id, 'role', 'authenticated')::text, true);

  -- Ίδια παρέα: όσοι είναι ακόμα φίλοι (και όσοι είχαν πει «όχι» την προηγούμενη φορά)
  select coalesce(array_agg(p.user_id), '{}') into v_invitees
    from public.outing_participants p
   where p.outing_id = o.id and p.user_id is not null and p.user_id <> s.organizer_id
     and public.are_friends(s.organizer_id, p.user_id) and not public.is_blocked(s.organizer_id, p.user_id);

  -- Δίκαιο σημείο: ίδια αφετηρία για τον διοργανωτή και τους επισκέπτες του
  if o.place_mode = 'fair' then
    select jsonb_build_object('lat', extensions.st_y(og.origin::extensions.geometry), 'lng', extensions.st_x(og.origin::extensions.geometry),
                              'label', og.label, 'mode', p.mode)
      into v_me
      from public.outing_participants p join public.outing_origins og on og.participant_id = p.id
     where p.outing_id = o.id and p.user_id = s.organizer_id and p.mode is not null;
  end if;
  select coalesce(jsonb_agg(case when o.place_mode = 'fair' and og.participant_id is not null and p.mode is not null
                                 then jsonb_build_object('name', p.guest_name,
                                                         'lat', extensions.st_y(og.origin::extensions.geometry),
                                                         'lng', extensions.st_x(og.origin::extensions.geometry),
                                                         'label', og.label, 'mode', p.mode)
                                 else jsonb_build_object('name', p.guest_name) end), '[]')
    into v_guests
    from public.outing_participants p left join public.outing_origins og on og.participant_id = p.id
   where p.outing_id = o.id and p.user_id is null and p.guest_name is not null;
  -- Στο δίκαιο σημείο κάθε επισκέπτης χρειάζεται αφετηρία· όσοι δεν έχουν, παραλείπονται
  if o.place_mode = 'fair' then
    select coalesce(jsonb_agg(g), '[]') into v_guests from jsonb_array_elements(v_guests) g where g ? 'lat';
  end if;

  v_new := public.create_outing(
    p_activity          => o.activity,
    p_city              => o.city,
    p_meet_at           => v_meet_at,
    p_title             => o.title,
    p_me                => v_me,
    p_invitees          => v_invitees,
    p_guests            => v_guests,
    p_category          => o.category,
    p_respond_by        => v_respond,
    p_venue             => case when o.place_mode = 'fixed' then o.chosen_venue end,
    p_hide_participants => o.hide_participants,
    p_no_place          => o.place_mode = 'none',
    p_meet_day          => v_meet_day,
    p_description       => o.description,
    p_duration_minutes  => o.duration_minutes,
    p_ends_at           => v_ends,
    p_meet_part         => o.meet_part,
    p_direct_add        => s.direct_add and o.place_mode in ('fixed', 'none'),
    p_via_groups        => s.via_groups
  );
  perform set_config('request.jwt.claim.sub', '', true),
          set_config('request.jwt.claims', '', true);
  update public.outings
     set series_id = s.id, repeat = jsonb_build_object('rule', s.rule, 'days', to_jsonb(s.days))
   where id = v_new;
  insert into public.outing_notes (outing_id, body)
  select v_new, n.body from public.outing_notes n where n.outing_id = o.id;
  -- Η προηγούμενη δεν δείχνει πια «🔁» (η σειρά συνεχίζει στη νέα)
  update public.outings set repeat = null where id = o.id;
  return v_new;
end $$;
