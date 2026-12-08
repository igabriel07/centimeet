-- «Παιχνίδι» / «Άθληση» στις ειδοποιήσεις, και κατάργηση της κατηγορίας stand-up
-- (δεν υπάρχουν μόνιμοι χώροι: οι υπάρχουσες έξοδοι γίνονται «Θεατρική σκηνή»).

update public.outings o
set category = (
  select string_agg(distinct case when c = 'standup' then 'stage' else c end, ',')
  from unnest(string_to_array(o.category, ',')) c
)
where o.category ~ '(^|,)standup(,|$)';

create or replace function public._activity_label(a public.activity_kind)
returns text language sql immutable set search_path = '' as $$
  select case a
    when 'spot' then 'συνάντηση'
    when 'coffee' then 'καφέ' when 'food' then 'φαγητό' when 'drinks' then 'ποτό'
    when 'show' then 'θέαμα'
    when 'play' then 'παιχνίδι' when 'sport' then 'άθληση'
    -- παλιές τιμές (δεν δημιουργούνται πια)
    when 'cinema' then 'σινεμά' when 'theater' then 'θέατρο'
    when 'dessert' then 'φαγητό' when 'brunch' then 'φαγητό'
  end;
$$;
revoke all on function public._activity_label from public, anon, authenticated;
