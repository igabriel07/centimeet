-- «Θέαμα»: το Σινεμά και το Θέατρο γίνονται ομάδες κατηγοριών του (cinema → indoor/summer,
-- theater → stage/standup/open_air/kids). Οι τιμές cinema/theater μένουν στο enum (όπως dessert/brunch)
-- αλλά δεν χρησιμοποιούνται πια: οι υπάρχουσες έξοδοι μεταφέρονται και νέες απαγορεύονται.
-- Επίσης: η κατηγορία μπορεί πλέον να είναι λίστα (πολλαπλή επιλογή), π.χ. 'pizza,sushi',
-- και η κατηγορία «Μπύρα» (beer) καταργείται.

update public.outings set activity = 'show', category = coalesce(category, 'cinema') where activity = 'cinema';
update public.outings set activity = 'show', category = coalesce(category, 'theater') where activity = 'theater';
update public.outings set category = 'bar' where category = 'beer';

alter table public.outings drop constraint if exists outings_no_legacy_activity;
alter table public.outings
  add constraint outings_no_legacy_activity check (activity not in ('dessert', 'brunch', 'cinema', 'theater'));

-- Έως 10 κατηγορίες χωρισμένες με κόμμα
alter table public.outings drop constraint if exists outings_category_check;
alter table public.outings
  add constraint outings_category_check check (category is null or category ~ '^[a-z_]{1,32}(,[a-z_]{1,32}){0,9}$');

-- ---------- Κείμενο δραστηριότητας για ειδοποιήσεις ----------
create or replace function public._activity_label(a public.activity_kind)
returns text language sql immutable set search_path = '' as $$
  select case a
    when 'spot' then 'συνάντηση'
    when 'coffee' then 'καφέ' when 'food' then 'φαγητό' when 'drinks' then 'ποτό'
    when 'show' then 'θέαμα'
    -- παλιές τιμές (δεν δημιουργούνται πια)
    when 'cinema' then 'σινεμά' when 'theater' then 'θέατρο'
    when 'dessert' then 'φαγητό' when 'brunch' then 'φαγητό'
  end;
$$;
revoke all on function public._activity_label from public, anon, authenticated;
