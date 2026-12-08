-- Νέες δραστηριότητες «Παιχνίδι» (play: escape room, bowling, μπιλιάρδο…) και «Άθληση» (sport: γήπεδα).
-- Ξεχωριστό αρχείο: μια νέα τιμή enum δεν μπορεί να χρησιμοποιηθεί στην ίδια συναλλαγή που προστέθηκε.
alter type public.activity_kind add value if not exists 'play';
alter type public.activity_kind add value if not exists 'sport';
