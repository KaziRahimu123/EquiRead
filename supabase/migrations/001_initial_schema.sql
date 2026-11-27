-- EquiRead — Initial Database Schema
-- Run this in the Supabase SQL editor or via supabase db push.

-- ── Extensions ────────────────────────────────────────────────────────────────
create extension if not exists "uuid-ossp";
create extension if not exists "vector";

-- ── Enums ─────────────────────────────────────────────────────────────────────
create type user_role as enum ('individual', 'administrator');

-- ── Profiles ──────────────────────────────────────────────────────────────────
create table if not exists profiles (
  id          uuid primary key default uuid_generate_v4(),
  auth0_sub   text unique not null,
  email       text,
  full_name   text,
  role        user_role not null default 'individual',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── Accessibility Audits ───────────────────────────────────────────────────────
create table if not exists accessibility_audits (
  id          uuid primary key default uuid_generate_v4(),
  created_by  uuid not null references profiles(id) on delete cascade,
  target_url  text,
  audit_type  text not null,            -- 'website' | 'document' | 'image'
  findings    jsonb not null default '{}',
  is_private  boolean not null default false,
  created_at  timestamptz not null default now()
);

-- ── Documents ─────────────────────────────────────────────────────────────────
create table if not exists documents (
  id            uuid primary key default uuid_generate_v4(),
  created_by    uuid not null references profiles(id) on delete cascade,
  file_name     text not null,
  storage_path  text not null,          -- path inside 'documents' storage bucket
  remediated    boolean not null default false,
  metadata      jsonb not null default '{}',
  created_at    timestamptz not null default now()
);

-- ── Embeddings (pgvector) ──────────────────────────────────────────────────────
create table if not exists embeddings (
  id           uuid primary key default uuid_generate_v4(),
  document_id  uuid not null references documents(id) on delete cascade,
  content      text not null,
  embedding    vector(1536),
  created_at   timestamptz not null default now()
);

-- IVFFlat index for fast approximate nearest-neighbour search
create index if not exists embeddings_embedding_idx
  on embeddings using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);

-- ── Row Level Security ────────────────────────────────────────────────────────
alter table profiles             enable row level security;
alter table accessibility_audits enable row level security;
alter table documents            enable row level security;
alter table embeddings           enable row level security;

-- profiles: users can read/update their own row; admins can read all
create policy "profiles_own_read"
  on profiles for select
  using (auth.uid()::text = auth0_sub);

create policy "profiles_own_update"
  on profiles for update
  using (auth.uid()::text = auth0_sub);

-- accessibility_audits: owners see their own; admins see all; public sees non-private
create policy "audits_owner_all"
  on accessibility_audits for all
  using (
    created_by = (select id from profiles where auth0_sub = auth.uid()::text)
  );

create policy "audits_public_read"
  on accessibility_audits for select
  using (is_private = false);

-- documents: owners see their own; admins see all
create policy "documents_owner_all"
  on documents for all
  using (
    created_by = (select id from profiles where auth0_sub = auth.uid()::text)
  );

-- embeddings: inherit from documents ownership
create policy "embeddings_via_document"
  on embeddings for select
  using (
    document_id in (
      select id from documents
      where created_by = (select id from profiles where auth0_sub = auth.uid()::text)
    )
  );

-- ── Semantic Search Function ──────────────────────────────────────────────────
create or replace function match_documents(
  query_embedding vector(1536),
  match_threshold float,
  match_count     int
)
returns table (
  id          uuid,
  document_id uuid,
  content     text,
  similarity  float
)
language sql stable
as $$
  select
    id,
    document_id,
    content,
    1 - (embedding <=> query_embedding) as similarity
  from embeddings
  where 1 - (embedding <=> query_embedding) > match_threshold
  order by similarity desc
  limit match_count;
$$;

-- ── Storage Buckets ───────────────────────────────────────────────────────────
-- Create these in the Supabase Storage dashboard or via supabase CLI:
--   supabase storage create documents --public false
--   supabase storage create images    --public false
--
-- Storage bucket policies (run in SQL editor after bucket creation):
-- insert into storage.buckets (id, name, public) values ('documents', 'documents', false);
-- insert into storage.buckets (id, name, public) values ('images', 'images', false);
