-- 🔎 Αναζήτηση μαγαζιών & περιοχών στη ΔΙΚΗ ΜΑΣ βάση (osm_places), αντί για το αργό/αναξιόπιστο δημόσιο Photon.
-- Καταλαβαίνει τόνους, κεφαλαία και greeklish: «Παγκράτι» = «παγκρατι» = «pagkrati» = «pagrati».
-- Το Photon μένει μόνο για διευθύνσεις (οδός + αριθμός).
create extension if not exists pg_trgm with schema extensions;

-- Κοινό «κλειδί» για όνομα & ερώτημα: ελληνικά → λατινικά με απλοποιημένη προφορά,
-- ώστε η ελληνική γραφή και τα greeklish να καταλήγουν στο ίδιο (π.χ. «Χατζής» / «chatzis» → «hatzis»).
create or replace function public._search_key(p text)
returns text language sql immutable parallel safe set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(
    -- 3. λατινικά δίψηφα/παραλλαγές (ισχύουν και για τα greeklish του χρήστη)
    replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
    translate(
      -- 2. ελληνικά → λατινικά (πρώτα τα δίψηφα που αλλάζουν ήχο)
      translate(
        replace(replace(replace(replace(replace(replace(replace(replace(replace(
          -- 1. πεζά, χωρίς τόνους/διαλυτικά, τελικό ς → σ
          translate(lower(coalesce(p, '')), 'άέήίόύώϊϋΐΰςáàâäãéèêëíìîïóòôöõúùûüçñ', 'αεηιουωιυιυσaaaaaeeeeiiiiooooouuuucn'),
        'ου', 'u'), 'αυ', 'av'), 'ευ', 'ev'), 'θ', 'th'), 'ψ', 'ps'), 'ξ', 'x'), 'χ', 'h'), 'γγ', 'g'), 'γκ', 'g'),
        'αβγδεζηικλμνοπρστυφω', 'avgdeziiklmnoprstifo'),
      'ywcq', 'iokk'),
    'ks', 'x'), 'ch', 'h'), 'kh', 'h'), 'ph', 'f'), 'ou', 'u'), 'ai', 'e'), 'ei', 'i'), 'oi', 'i'), 'mp', 'b'), 'nt', 'd'), 'gk', 'g'), 'gg', 'g'), 'ng', 'g'), 'ii', 'i'),
    -- 4. διπλά γράμματα → ένα («Κολλέγιο» = «kolegio»), ό,τι δεν είναι γράμμα/αριθμός → κενό
    '([a-z])\1+', '\1', 'g'), '[^a-z0-9]+', ' ', 'g'));
$$;

-- Περιοχές (γειτονιές, δήμοι, πόλεις, χωριά) από το OSM: place=suburb/neighbourhood/…
alter table public.osm_places drop constraint if exists osm_places_kind_check;
alter table public.osm_places add constraint osm_places_kind_check check (kind in ('venue', 'parking', 'area'));

-- Ελληνικό + διεθνές + αγγλικό όνομα, ώστε να βρίσκεται με όποιο γράψεις
alter table public.osm_places add column if not exists search_key text
  generated always as (public._search_key(coalesce(name, '') || ' ' || coalesce(nullif(tags ->> 'name', name), '') || ' ' || coalesce(nullif(tags ->> 'name:en', name), ''))) stored;
create index if not exists osm_places_search_idx on public.osm_places using gin (search_key extensions.gin_trgm_ops) where kind <> 'parking';

-- Μαγαζιά & περιοχές που ταιριάζουν με το κείμενο, κοντά στο σημείο (π.χ. κέντρο πόλης).
-- Κατάταξη: αρχή ονόματος > αρχή λέξης > ομοιότητα, μετά απόσταση· οι πόλεις/γειτονιές προηγούνται ελαφρώς.
create or replace function public.search_osm_places(p_q text, p_lat double precision, p_lng double precision, p_radius_m integer default 60000, p_limit integer default 8)
returns table (id text, kind text, name text, lat double precision, lng double precision, tags jsonb, distance_m double precision, score real)
language plpgsql stable security definer set search_path = '' as $$
declare
  q  text := public._search_key(left(p_q, 80));
  q2 text := replace(q, 'x', 'h');  -- greeklish «x» είναι συχνά χ («xatzis»)
  center extensions.geography;
begin
  if length(q) < 2 or p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    return;
  end if;
  center := extensions.st_point(p_lng, p_lat)::extensions.geography;
  return query
  with hits as (
    select p.*, extensions.st_distance(p.location, center) as dist,
           greatest(extensions.word_similarity(q, p.search_key), extensions.word_similarity(q2, p.search_key)) as sim
    from public.osm_places p
    where p.kind in ('venue', 'area')
      and (p.search_key like '%' || q || '%' or p.search_key like '%' || q2 || '%'
           or (length(q) >= 4 and (q operator(extensions.<%) p.search_key or q2 operator(extensions.<%) p.search_key)))
      and extensions.st_dwithin(p.location, center, least(greatest(p_radius_m, 1000), 300000))
  )
  select h.id, h.kind, h.name,
         extensions.st_y(h.location::extensions.geometry), extensions.st_x(h.location::extensions.geometry),
         h.tags, h.dist,
         (h.sim
          + case when h.search_key like q || '%' or h.search_key like q2 || '%' then 0.6
                 when h.search_key like '% ' || q || '%' or h.search_key like '% ' || q2 || '%' then 0.4
                 when h.search_key like '%' || q || '%' or h.search_key like '%' || q2 || '%' then 0.2
                 else 0 end
          + case h.tags ->> 'place' when 'city' then 0.3 when 'town' then 0.25 when 'suburb' then 0.25
                 when 'neighbourhood' then 0.2 when 'quarter' then 0.2 when 'village' then 0.1 else 0 end
          + h.richness * 0.03
          - least(h.dist / greatest(p_radius_m, 1000), 1) * 0.5)::real as score
  from hits h
  order by 8 desc, h.dist
  limit least(greatest(p_limit, 1), 30);
end $$;

revoke all on function public.search_osm_places from public, anon, authenticated;
grant execute on function public.search_osm_places to service_role;
