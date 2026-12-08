-- places_near: προαιρετικό προ-φίλτρο ετικετών μέσα στη βάση.
-- Χωρίς αυτό, στο κέντρο της Αθήνας τα 1.500 πιο κοντινά μέρη είναι όλα καφέ/εστιατόρια και τα σπάνια
-- (γήπεδα, escape rooms, σινεμά) κόβονταν πριν φτάσουν στο API.
-- p_any: λίστα [{"k":"amenity","v":"cafe"}, {"k":"sport"}, …] — ταιριάζει αν ισχύει ΕΝΑ από αυτά
-- (με "v": ακριβής τιμή · χωρίς "v": αρκεί να υπάρχει το κλειδί). Το ακριβές φιλτράρισμα γίνεται στο API.
drop function if exists public.places_near(double precision, double precision, integer, text, integer);

create or replace function public.places_near(
  p_lat double precision, p_lng double precision, p_radius_m integer,
  p_kind text default 'venue', p_limit integer default 1500, p_any jsonb default null
)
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
    and (p_any is null or jsonb_typeof(p_any) <> 'array' or exists (
      select 1 from jsonb_array_elements(p_any) f
      where case when f ? 'v' then p.tags ->> (f ->> 'k') = f ->> 'v' else p.tags ? (f ->> 'k') end
    ))
  order by 7
  limit least(greatest(p_limit, 1), 3000);
$$;

revoke all on function public.places_near from public, anon, authenticated;
grant execute on function public.places_near to service_role;
