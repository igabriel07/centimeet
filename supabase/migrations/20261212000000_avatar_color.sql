-- Χρώμα εικόνας προφίλ (όταν δεν υπάρχει φωτογραφία): το διαλέγει ο χρήστης από το Προφίλ.
-- null = αυτόματο χρώμα από το id (όπως πριν). Το βλέπουν όλοι (όπως όνομα/username).
alter table public.profiles
  add column if not exists avatar_color text check (avatar_color is null or avatar_color ~ '^#[0-9A-Fa-f]{6}$');

grant update (avatar_color) on public.profiles to authenticated;
