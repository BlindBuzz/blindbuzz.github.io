-- Espace de stockage PRIVÉ de la banque Buzzik (projet Road2Fit).
-- Aucune règle d'accès (policy) n'est créée : ni les visiteurs ni les comptes Road2Fit ne peuvent lire ou écrire ce bucket.
-- Seule la fonction buzzik-bank (clé de service) y accède, après vérification du code.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('buzzik', 'buzzik', false, 5242880, array['audio/mpeg', 'image/jpeg', 'application/json'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
