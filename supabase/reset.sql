-- Link — full reset: drops every Link table, then recreate by running
-- supabase/migrations/20261218000000_init.sql right after this.
-- Supabase dashboard → SQL Editor → Run. This cannot be undone.
drop table if exists public.reservations       cascade;
drop table if exists public.parts              cascade;
drop table if exists public.contact_messages   cascade;
drop table if exists public.newsletter_subscribers cascade;
drop table if exists public.site_events        cascade;
