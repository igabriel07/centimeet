-- 🔁 Επαναλαμβανόμενες συναντήσεις («κάθε Τρίτη στις 21:00», «κάθε μέρα», …)
-- Κάθε φορά υπάρχει ΜΟΝΟ η επόμενη συνάντηση της σειράς. Μόλις περάσει η ώρα της, ο server φτιάχνει
-- την επόμενη (ίδια παρέα, ίδιο μέρος/τρόπος, ίδια ώρα) και οι καλεσμένοι ειδοποιούνται όπως πάντα.
--   rule: daily · weekly (days = μέρες ISO 1=Δευ … 7=Κυρ) · biweekly · monthly

create table public.outing_series (
  id           uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.profiles(id) on delete cascade,
  rule         text not null check (rule in ('daily', 'weekly', 'biweekly', 'monthly')),
  days         smallint[] not null default '{}',
  -- «Βάλε τους κατευθείαν» και ποιοι καλούνται μόνο μέσω ομάδας (για τις επόμενες φορές)
  direct_add   boolean not null default false,
  via_groups   uuid[] not null default '{}',
  active       boolean not null default true,
  last_error   text,
  created_at   timestamptz not null default now()
);
create index on public.outing_series (organizer_id);
alter table public.outing_series enable row level security;
-- Καμία απευθείας πρόσβαση: μόνο μέσω RPC
revoke all on public.outing_series from anon, authenticated;

alter table public.outings
  add column series_id uuid references public.outing_series(id) on delete set null,
  -- Για εμφάνιση («🔁 Κάθε Τρίτη»): {rule, days} · null = δεν επαναλαμβάνεται
  add column repeat jsonb;
create index on public.outings (series_id);

-- ---------------------------------------------------------------------
-- Επόμενη φορά (τοπική ώρα Αθήνας, ώστε να μένει ίδια και μετά την αλλαγή ώρας)
-- ---------------------------------------------------------------------
create or replace function public._next_occurrence(p_base timestamp, p_rule text, p_days smallint[])
returns timestamp language plpgsql immutable set search_path = '' as $$
declare
  d int;
begin
  if p_rule = 'daily' then return p_base + interval '1 day'; end if;
  if p_rule = 'biweekly' then return p_base + interval '14 days'; end if;
  if p_rule = 'monthly' then return p_base + interval '1 month'; end if;
  -- weekly: η πρώτη επόμενη μέρα που ανήκει στις επιλεγμένες (χωρίς μέρες = ίδια μέρα κάθε εβδομάδα)
  if coalesce(cardinality(p_days), 0) = 0 then return p_base + interval '7 days'; end if;
  for d in 1..7 loop
    if extract(isodow from p_base + make_interval(days => d))::int = any (p_days) then
      return p_base + make_interval(days => d);
    end if;
  end loop;
  return p_base + interval '7 days';
end $$;
revoke all on function public._next_occurrence from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- RPC: ο διοργανωτής κάνει μια (νέα) συνάντηση επαναλαμβανόμενη
-- ---------------------------------------------------------------------
create or replace function public.set_outing_repeat(
  p_outing     uuid,
  p_rule       text,
  p_days       smallint[] default '{}',
  p_direct_add boolean default false,
  p_via_groups uuid[] default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  o public.outings;
  v_days smallint[];
  v_series uuid;
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into o from public.outings where id = p_outing;
  if not found or o.organizer_id <> me then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_rule not in ('daily', 'weekly', 'biweekly', 'monthly') then
    raise exception 'invalid repeat rule' using errcode = '22023';
  end if;
  -- Χρειάζεται μέρα ή ώρα για να ξέρουμε πότε είναι η επόμενη
  if o.meet_at is null and o.meet_day is null then
    raise exception 'repeat needs a date' using errcode = '22023';
  end if;
  if o.series_id is not null then raise exception 'already repeating' using errcode = '22023'; end if;
  if o.status = 'cancelled' then raise exception 'outing cancelled' using errcode = '22023'; end if;

  select coalesce(array_agg(distinct x order by x), '{}') into v_days
    from unnest(coalesce(p_days, '{}'::smallint[])) x;
  if exists (select 1 from unnest(v_days) x where x not between 1 and 7) then
    raise exception 'invalid repeat days' using errcode = '22023';
  end if;
  if p_rule <> 'weekly' then v_days := '{}'; end if;

  insert into public.outing_series (organizer_id, rule, days, direct_add, via_groups)
  values (me, p_rule, v_days, coalesce(p_direct_add, false), coalesce(p_via_groups, '{}'))
  returning id into v_series;
  update public.outings
     set series_id = v_series, repeat = jsonb_build_object('rule', p_rule, 'days', to_jsonb(v_days))
   where id = p_outing;
  return v_series;
end $$;
revoke all on function public.set_outing_repeat from public, anon;
grant execute on function public.set_outing_repeat to authenticated;

-- RPC: «Σταμάτα την επανάληψη» — η τρέχουσα συνάντηση μένει, απλώς δεν θα φτιαχτεί επόμενη
create or replace function public.stop_outing_repeat(p_outing uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  v_series uuid;
begin
  if me is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select series_id into v_series from public.outings where id = p_outing and organizer_id = me;
  if v_series is null then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.outing_series set active = false where id = v_series and organizer_id = me;
  update public.outings set repeat = null where series_id = v_series;
end $$;
revoke all on function public.stop_outing_repeat from public, anon;
grant execute on function public.stop_outing_repeat to authenticated;

-- ---------------------------------------------------------------------
-- Δημιουργία της επόμενης φοράς (pg_cron)
-- ---------------------------------------------------------------------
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
  -- Η προηγούμενη δεν δείχνει πια «🔁» (η σειρά συνεχίζει στη νέα)
  update public.outings set repeat = null where id = o.id;
  return v_new;
end $$;
revoke all on function public._spawn_next_occurrence from public, anon, authenticated;

create or replace function public.spawn_repeating_outings()
returns int language plpgsql security definer set search_path = '' as $$
declare
  s record;
  n int := 0;
begin
  for s in select id from public.outing_series where active loop
    begin
      if public._spawn_next_occurrence(s.id) is not null then n := n + 1; end if;
    exception when others then
      -- Μια σειρά που αποτυγχάνει δεν σταματά τις άλλες· σταματά η ίδια (ο διοργανωτής μπορεί να ξαναφτιάξει)
      update public.outing_series set active = false, last_error = left(sqlerrm, 300) where id = s.id;
      update public.outings set repeat = null where series_id = s.id;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.spawn_repeating_outings from public, anon, authenticated;

-- Κάθε 5 λεπτά (pg_cron· υπάρχει στο Supabase — όχι στο απλό image των tests)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('spawn-repeating-outings', '*/5 * * * *', 'select public.spawn_repeating_outings()');
  end if;
end $$;
