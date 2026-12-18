-- Link — delete ALL data (keeps the schema).
-- Supabase dashboard → SQL Editor → Run. This cannot be undone.
truncate table
  public.reservations,
  public.parts,
  public.contact_messages,
  public.newsletter_subscribers,
  public.site_events
restart identity cascade;

-- To also remove every auth user (your real accounts), do it from:
-- Supabase dashboard → Authentication → Users → select → delete.
