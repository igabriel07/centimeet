-- 🗺️ Μαγαζιά & parking από OpenStreetMap, αποθηκευμένα στη ΔΙΚΗ ΜΑΣ βάση (v1.0: χωρίς Google, €0).
-- Γεμίζει μία φορά τον μήνα από το scripts/import-osm-places.ts (GitHub Actions) για όλη την Ελλάδα.
-- Το API ψάχνει εδώ (places_near) αντί για Google Places / δημόσιο Overpass → γρήγορο, δωρεάν, χωρίς τρίτους.
-- Δεδομένα: © OpenStreetMap contributors (ODbL) — η εφαρμογή δείχνει την αναφορά.
create table if not exists public.osm_places (
  id          text primary key check (id ~ '^osm:(node|way|relation)/\d+$'),
  kind        text not null check (kind in ('venue', 'parking')),
  name        text,
  location    extensions.geography(point, 4326) not null,
  -- Μόνο οι ετικέτες που χρειαζόμαστε (amenity, shop, cuisine, ωράριο, τηλέφωνο, διεύθυνση, parking…)
  tags        jsonb not null default '{}'::jsonb,
  -- Ωράριο / website / τηλέφωνο → πιθανότατα ενεργό μαγαζί (προτιμάται, αφού δεν έχουμε βαθμολογίες)
  richness    smallint not null default 0,
  updated_at  timestamptz not null default now()
);
create index if not exists osm_places_location_idx on public.osm_places using gist (location);
create index if not exists osm_places_kind_idx on public.osm_places (kind);
create index if not exists osm_places_updated_idx on public.osm_places (updated_at);

-- Μόνο ο server (service role) διαβάζει/γράφει· οι χρήστες δεν έχουν άμεση πρόσβαση
alter table public.osm_places enable row level security;
revoke all on public.osm_places from public, anon, authenticated;
grant select, insert, update, delete on public.osm_places to service_role;

-- Όλα τα μέρη ενός είδους μέσα σε ακτίνα (μέτρα), τα πιο κοντινά πρώτα.
-- Το φιλτράρισμα ανά δραστηριότητα/κατηγορία (amenity=cafe, cuisine~pizza…) γίνεται στο API.
create or replace function public.places_near(p_lat double precision, p_lng double precision, p_radius_m integer, p_kind text default 'venue', p_limit integer default 1500)
returns table (id text, name text, lat double precision, lng double precision, tags jsonb, richness smallint, distance_m double precision)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name,
         extensions.st_y(p.location::extensions.geometry),
         extensions.st_x(p.location::extensions.geometry),
         p.tags, p.richness,
         extensions.st_distance(p.location, extensions.st_point(p_lng, p_lat)::extensions.geography)
  from public.osm_places p
  where p.kind = p_kind
    and p_lat between -90 and 90 and p_lng between -180 and 180
    and extensions.st_dwithin(p.location, extensions.st_point(p_lng, p_lat)::extensions.geography, least(greatest(p_radius_m, 50), 20000))
  order by 7
  limit least(greatest(p_limit, 1), 3000);
$$;

create or replace function public.place_by_id(p_id text)
returns table (id text, name text, lat double precision, lng double precision, tags jsonb, richness smallint)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, extensions.st_y(p.location::extensions.geometry), extensions.st_x(p.location::extensions.geometry), p.tags, p.richness
  from public.osm_places p where p.id = p_id;
$$;

-- Εισαγωγή σε παρτίδες από το script (service role): upsert + σήμανση ώρας
create or replace function public.upsert_osm_places(p_rows jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.osm_places (id, kind, name, location, tags, richness, updated_at)
  select r->>'id', r->>'kind', nullif(left(r->>'name', 200), ''),
         extensions.st_point((r->>'lng')::double precision, (r->>'lat')::double precision)::extensions.geography,
         coalesce(r->'tags', '{}'::jsonb), coalesce((r->>'richness')::smallint, 0), now()
  from jsonb_array_elements(p_rows) r
  on conflict (id) do update
    set kind = excluded.kind, name = excluded.name, location = excluded.location,
        tags = excluded.tags, richness = excluded.richness, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;

-- Μετά από επιτυχημένη εισαγωγή: σβήνει όσα δεν υπάρχουν πια στο OSM (δεν ενημερώθηκαν από το p_since)
create or replace function public.prune_osm_places(p_since timestamptz)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.osm_places where updated_at < p_since;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.places_near from public, anon, authenticated;
revoke all on function public.place_by_id from public, anon, authenticated;
revoke all on function public.upsert_osm_places from public, anon, authenticated;
revoke all on function public.prune_osm_places from public, anon, authenticated;
grant execute on function public.places_near to service_role;
grant execute on function public.place_by_id to service_role;
grant execute on function public.upsert_osm_places to service_role;
grant execute on function public.prune_osm_places to service_role;
