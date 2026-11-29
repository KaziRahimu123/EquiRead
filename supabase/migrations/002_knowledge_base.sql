-- EquiRead — Regulatory Knowledge Base Schema
-- Run via: supabase db push

-- ── Extensions ────────────────────────────────────────────────────────────────
create extension if not exists "pgcrypto";

-- ── Enums ─────────────────────────────────────────────────────────────────────
create type wcag_version as enum ('2.1', '2.2');
create type conformance_level as enum ('A', 'AA', 'AAA');
create type content_type as enum (
  'wcag_criterion', 'wcag_technique', 'regulatory_requirement',
  'understanding', 'aria', 'general_guidance'
);
create type jurisdiction as enum ('international', 'us_federal', 'us_nyc', 'eu');
create type ingestion_status as enum ('pending', 'success', 'failed', 'skipped');

-- ── Regulatory Sources ─────────────────────────────────────────────────────────
create table if not exists regulatory_sources (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  base_url      text not null unique,
  jurisdiction  jurisdiction not null default 'international',
  content_type  content_type not null,
  verified      boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- ── Regulatory Documents ───────────────────────────────────────────────────────
create table if not exists regulatory_documents (
  id              uuid primary key default gen_random_uuid(),
  source_id       uuid not null references regulatory_sources(id) on delete cascade,
  url             text not null,
  title           text not null,
  raw_html        text,
  plain_text      text,
  sha256_checksum text not null,
  verified        boolean not null default false,
  fetched_at      timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (url, sha256_checksum)
);

create index if not exists regulatory_documents_source_idx
  on regulatory_documents (source_id);

create index if not exists regulatory_documents_fts_idx
  on regulatory_documents using gin (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(plain_text, '')));

-- ── WCAG Criteria ──────────────────────────────────────────────────────────────
create table if not exists wcag_criteria (
  id                   uuid primary key default gen_random_uuid(),
  criterion_number     text not null,                -- e.g. "1.1.1"
  wcag_version         wcag_version not null,
  conformance_level    conformance_level not null,
  title                text not null,
  original_text        text not null,
  plain_language       text not null,
  official_source_url  text not null,
  section_anchor       text not null,                -- e.g. "#non-text-content"
  document_id          uuid references regulatory_documents(id),
  verified             boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (criterion_number, wcag_version)
);

create index if not exists wcag_criteria_version_level_idx
  on wcag_criteria (wcag_version, conformance_level);

create index if not exists wcag_criteria_fts_idx
  on wcag_criteria using gin (
    to_tsvector('english',
      coalesce(criterion_number, '') || ' ' ||
      coalesce(title, '') || ' ' ||
      coalesce(original_text, '') || ' ' ||
      coalesce(plain_language, '')
    )
  );

-- ── WCAG Techniques ────────────────────────────────────────────────────────────
create table if not exists wcag_techniques (
  id                   uuid primary key default gen_random_uuid(),
  technique_id         text not null unique,          -- e.g. "G1", "H30", "ARIA1"
  title                text not null,
  technique_type       text not null,                 -- "general", "html", "aria", etc.
  description          text not null,
  official_source_url  text not null,
  section_anchor       text,
  document_id          uuid references regulatory_documents(id),
  verified             boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists wcag_techniques_fts_idx
  on wcag_techniques using gin (
    to_tsvector('english',
      coalesce(technique_id, '') || ' ' ||
      coalesce(title, '') || ' ' ||
      coalesce(description, '')
    )
  );

-- ── Regulatory Requirements ────────────────────────────────────────────────────
-- Distinguishes legal obligations from WCAG technical criteria
create table if not exists regulatory_requirements (
  id                  uuid primary key default gen_random_uuid(),
  short_name          text not null,                  -- e.g. "ADA Title II Web Rule"
  full_name           text not null,
  jurisdiction        jurisdiction not null,
  effective_date      date,
  official_source_url text not null,
  summary             text not null,
  plain_language      text not null,
  wcag_reference      wcag_version,                   -- which WCAG version it mandates
  conformance_level   conformance_level,              -- which level it mandates
  document_id         uuid references regulatory_documents(id),
  verified            boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists regulatory_requirements_jurisdiction_idx
  on regulatory_requirements (jurisdiction);

create index if not exists regulatory_requirements_fts_idx
  on regulatory_requirements using gin (
    to_tsvector('english',
      coalesce(short_name, '') || ' ' ||
      coalesce(summary, '') || ' ' ||
      coalesce(plain_language, '')
    )
  );

-- ── Knowledge Chunks ───────────────────────────────────────────────────────────
create table if not exists knowledge_chunks (
  id              uuid primary key default gen_random_uuid(),
  document_id     uuid not null references regulatory_documents(id) on delete cascade,
  content_type    content_type not null,
  chunk_index     int not null default 0,
  content         text not null,
  section_anchor  text,
  sha256_checksum text not null,
  verified        boolean not null default false,
  created_at      timestamptz not null default now(),
  unique (document_id, sha256_checksum)
);

create index if not exists knowledge_chunks_doc_idx
  on knowledge_chunks (document_id, content_type);

create index if not exists knowledge_chunks_fts_idx
  on knowledge_chunks using gin (to_tsvector('english', content));

-- ── Accessibility Rule Mappings ────────────────────────────────────────────────
-- Maps axe-core rule IDs → WCAG criteria + techniques
create table if not exists accessibility_rule_mappings (
  id               uuid primary key default gen_random_uuid(),
  axe_rule_id      text not null unique,
  wcag_criterion   text,                              -- criterion_number FK (soft)
  wcag_version     wcag_version,
  technique_ids    text[] not null default '{}',
  plain_english    text not null,
  remediation_hint text not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists rule_mappings_criterion_idx
  on accessibility_rule_mappings (wcag_criterion, wcag_version);

-- ── Knowledge Ingestion Logs ───────────────────────────────────────────────────
create table if not exists knowledge_ingestion_logs (
  id             uuid primary key default gen_random_uuid(),
  source_id      uuid references regulatory_sources(id),
  url            text not null,
  status         ingestion_status not null default 'pending',
  documents_upserted int not null default 0,
  chunks_upserted    int not null default 0,
  error_message  text,
  started_at     timestamptz not null default now(),
  completed_at   timestamptz
);

-- ── AI Token Usage Logs ────────────────────────────────────────────────────────
create table if not exists ai_token_usage_logs (
  id              uuid primary key default gen_random_uuid(),
  provider        text not null,                      -- 'watsonx' | 'openai'
  model_id        text not null,
  input_tokens    int not null default 0,
  output_tokens   int not null default 0,
  total_tokens    int not null default 0,
  request_type    text not null,                      -- 'scan' | 'explain' | 'remediate'
  audit_id        uuid references accessibility_audits(id),
  fallback_reason text,
  created_at      timestamptz not null default now()
);

create index if not exists token_usage_provider_idx
  on ai_token_usage_logs (provider, created_at);

-- Monthly token aggregate view
create or replace view monthly_token_usage as
  select
    provider,
    model_id,
    date_trunc('month', created_at) as month,
    sum(total_tokens) as total_tokens_used
  from ai_token_usage_logs
  group by provider, model_id, date_trunc('month', created_at);

-- ── Row Level Security ────────────────────────────────────────────────────────
alter table regulatory_sources          enable row level security;
alter table regulatory_documents        enable row level security;
alter table wcag_criteria               enable row level security;
alter table wcag_techniques             enable row level security;
alter table regulatory_requirements     enable row level security;
alter table knowledge_chunks            enable row level security;
alter table accessibility_rule_mappings enable row level security;
alter table knowledge_ingestion_logs    enable row level security;
alter table ai_token_usage_logs         enable row level security;

-- Public read for verified knowledge records
create policy "regulatory_sources_public_read"
  on regulatory_sources for select
  using (verified = true);

create policy "regulatory_documents_public_read"
  on regulatory_documents for select
  using (verified = true);

create policy "wcag_criteria_public_read"
  on wcag_criteria for select
  using (verified = true);

create policy "wcag_techniques_public_read"
  on wcag_techniques for select
  using (verified = true);

create policy "regulatory_requirements_public_read"
  on regulatory_requirements for select
  using (verified = true);

create policy "knowledge_chunks_public_read"
  on knowledge_chunks for select
  using (verified = true);

create policy "rule_mappings_public_read"
  on accessibility_rule_mappings for select
  using (true);

-- Service role (used by ingest script and API routes) can do everything
-- Supabase service role bypasses RLS by default when auth.role() = 'service_role'
-- These policies allow authenticated users to read ingestion logs and their own token logs
create policy "ingestion_logs_service_read"
  on knowledge_ingestion_logs for select
  using (auth.role() = 'service_role');

create policy "token_usage_logs_service_all"
  on ai_token_usage_logs for all
  using (auth.role() = 'service_role');

-- ── Seed: Verified Source Registry ───────────────────────────────────────────
insert into regulatory_sources (name, base_url, jurisdiction, content_type, verified) values
  ('WCAG 2.1',               'https://www.w3.org/TR/WCAG21/',                      'international', 'wcag_criterion',         true),
  ('WCAG 2.2',               'https://www.w3.org/TR/WCAG22/',                      'international', 'wcag_criterion',         true),
  ('Understanding WCAG 2.2', 'https://www.w3.org/WAI/WCAG22/Understanding/',       'international', 'understanding',          true),
  ('WCAG 2.2 Techniques',    'https://www.w3.org/WAI/WCAG22/Techniques/',          'international', 'wcag_technique',         true),
  ('WAI-ARIA 1.2',           'https://www.w3.org/TR/wai-aria-1.2/',                'international', 'aria',                   true),
  ('DOJ ADA Title II Web Rule','https://www.ada.gov/title-ii-web-rule/',            'us_federal',    'regulatory_requirement',  true),
  ('Section 508 Standards',  'https://www.access-board.gov/ict/',                  'us_federal',    'regulatory_requirement',  true),
  ('NYC Digital Accessibility','https://www.nyc.gov/site/mopd/about/digital-accessibility.page','us_nyc','regulatory_requirement',true),
  ('WCAG2ICT',               'https://www.w3.org/TR/wcag2ict-22/',                 'international', 'general_guidance',        true)
on conflict (base_url) do nothing;

-- ── Seed: Core axe-core Rule Mappings ────────────────────────────────────────
insert into accessibility_rule_mappings (axe_rule_id, wcag_criterion, wcag_version, technique_ids, plain_english, remediation_hint) values
  ('image-alt',           '1.1.1', '2.2', '{"H37","G94"}',    'Every image must have a text description.',                   'Add a descriptive alt attribute to the <img> element.'),
  ('color-contrast',      '1.4.3', '2.2', '{"G18","G145"}',   'Text must have enough contrast against its background.',      'Increase color contrast ratio to at least 4.5:1 for normal text.'),
  ('color-contrast-enhanced','1.4.6','2.2','{"G17"}',          'Enhanced contrast required for AAA compliance.',              'Increase color contrast ratio to at least 7:1 for normal text.'),
  ('keyboard',            '2.1.1', '2.2', '{"G202","SCR20"}', 'All functionality must be accessible by keyboard alone.',     'Ensure interactive elements are reachable and operable via Tab/Enter/Space.'),
  ('focus-visible',       '2.4.7', '2.2', '{"G149","C15"}',   'Keyboard focus must be visually visible.',                   'Add a visible :focus style — do not use outline:none without a replacement.'),
  ('focus-not-obscured',  '2.4.11','2.2', '{}',               'Focused elements must not be fully hidden by sticky content.','Ensure sticky headers/footers do not fully cover focused elements.'),
  ('label',               '1.3.1', '2.2', '{"H44","H71"}',    'Form inputs must have visible labels.',                      'Add a <label for="..."> element associated to each input.'),
  ('aria-required-attr',  '4.1.2', '2.2', '{"ARIA5"}',        'ARIA elements must have all required attributes.',            'Add missing required ARIA attributes as listed in the WAI-ARIA spec.'),
  ('aria-valid-attr',     '4.1.2', '2.2', '{"ARIA4"}',        'ARIA attributes must have valid values.',                    'Correct the invalid ARIA attribute value per the WAI-ARIA spec.'),
  ('aria-roles',          '4.1.2', '2.2', '{"ARIA4"}',        'ARIA roles must be valid WAI-ARIA roles.',                   'Use only roles defined in the WAI-ARIA specification.'),
  ('document-title',      '2.4.2', '2.2', '{"G88","H25"}',    'Every page must have a descriptive title.',                  'Add a meaningful <title> element inside <head>.'),
  ('html-has-lang',       '3.1.1', '2.2', '{"H57"}',          'The page language must be declared.',                        'Add a lang attribute to the <html> element, e.g. lang="en".'),
  ('html-lang-valid',     '3.1.1', '2.2', '{"H57"}',          'The declared page language must be a valid language code.',  'Use a valid BCP 47 language tag in the lang attribute.'),
  ('link-name',           '2.4.4', '2.2', '{"G91","H30"}',    'Links must have descriptive text.',                          'Add descriptive link text or an aria-label to ambiguous links.'),
  ('button-name',         '4.1.2', '2.2', '{"G135","H91"}',   'Buttons must have accessible names.',                       'Add visible text, an aria-label, or an aria-labelledby to the button.'),
  ('frame-title',         '2.4.1', '2.2', '{"H64"}',          'Frames and iframes must have titles.',                       'Add a descriptive title attribute to <frame> and <iframe> elements.'),
  ('list',                '1.3.1', '2.2', '{"H48"}',          'Lists must use proper list markup.',                         'Use <ul>/<ol> for lists rather than simulating them with <div> or <p>.'),
  ('listitem',            '1.3.1', '2.2', '{"H48"}',          'List items must be inside a list element.',                  'Ensure <li> elements are direct children of <ul> or <ol>.'),
  ('heading-order',       '1.3.1', '2.2', '{"G141"}',         'Headings must follow a logical order.',                      'Do not skip heading levels — go h1→h2→h3 sequentially.'),
  ('region',              '1.3.6', '2.2', '{"ARIA11"}',       'Page content should be contained within landmark regions.',  'Wrap main content in <main>, navigation in <nav>, etc.')
on conflict (axe_rule_id) do nothing;
