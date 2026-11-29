-- EquiRead — Auth0 user column on accessibility_audits
-- Auth0 subjects (e.g. "auth0|..." or "google-oauth2|...") are plain text
-- and cannot map directly to auth.uid() (which is a UUID).  Rather than
-- requiring a profiles row to exist before saving a scan, we store the
-- auth0_sub directly on the audit row and keep created_by nullable so
-- existing rows without a matching profile are not orphaned.
-- Run via: supabase db push

-- ── 1. Add auth0_sub column ───────────────────────────────────────────────────
alter table public.accessibility_audits
  add column if not exists auth0_sub text;

-- ── 2. Make created_by nullable (FK to profiles stays, just not required) ─────
alter table public.accessibility_audits
  alter column created_by drop not null;

-- ── 3. Performance index ───────────────────────────────────────────────────────
create index if not exists audits_auth0_sub_created_at_idx
  on public.accessibility_audits (auth0_sub, created_at desc);

-- ── 4. Drop the old RLS policies that join through profiles ───────────────────
drop policy if exists "audits_owner_all"   on public.accessibility_audits;
drop policy if exists "audits_public_read" on public.accessibility_audits;

-- ── 5. New RLS policies ───────────────────────────────────────────────────────

-- Service role (used by API routes with the secret key) can do everything.
-- Supabase admin client bypasses RLS automatically, but we add this for
-- explicitness and so the anon key cannot write audits.
create policy "audits_service_all"
  on public.accessibility_audits for all
  using  (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- Authenticated users can read their own audits by auth0_sub.
create policy "audits_owner_read"
  on public.accessibility_audits for select
  using (auth0_sub = auth.jwt() ->> 'sub');

-- Public (non-private) audits are readable by anyone.
create policy "audits_public_read"
  on public.accessibility_audits for select
  using (is_private = false);
