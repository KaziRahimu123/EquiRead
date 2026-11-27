# EquiRead

**Accessible by Design** — AI-powered accessibility auditing, document remediation, image alt text generation and a universal accessible reader.

## Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 15 (App Router) |
| Language | TypeScript |
| Styling | Tailwind CSS 4 |
| Auth | Auth0 Next.js SDK v4 |
| Database | Supabase (PostgreSQL + pgvector) |
| Deployment | Vercel |

## Getting Started

### 1. Clone and install

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in the missing secrets:

```bash
cp .env.example .env.local
```

Open `.env.local` and set:

| Variable | Where to find it |
|----------|-----------------|
| `SUPABASE_SECRET_KEY` | Supabase Dashboard → Settings → API → `service_role` key |
| `AUTH0_CLIENT_SECRET` | Auth0 Dashboard → Applications → your app → Settings → Client Secret |
| `AUTH0_SECRET` | Generate with `openssl rand -hex 32` |

### 3. Run the database migration

Open the **Supabase SQL Editor** for your project and run:

```
supabase/migrations/001_initial_schema.sql
```

This creates the `profiles`, `accessibility_audits`, `documents` and `embeddings` tables, enables pgvector, and configures Row Level Security policies.

### 4. Configure Auth0

In your Auth0 Application settings, set:

| Field | Value |
|-------|-------|
| Allowed Callback URLs | `http://localhost:3000/auth/callback` |
| Allowed Logout URLs | `http://localhost:3000` |
| Allowed Web Origins | `http://localhost:3000` |

### 5. Start development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Project Structure

```
src/
├── app/
│   ├── api/
│   │   ├── health/           # Supabase connectivity check
│   │   └── admin/findings/   # Admin-only private findings endpoint
│   ├── auth/[auth0]/         # Auth0 SDK route handler
│   ├── accessibility/
│   │   ├── website/          # WCAG website auditor
│   │   ├── document/         # Document remediation
│   │   └── image/            # Image alt text generator
│   ├── dashboard/            # User dashboard (auth required)
│   ├── reader/               # Universal accessible reader
│   ├── about/
│   ├── settings/             # User profile & preferences (auth required)
│   └── layout.tsx
├── components/
│   ├── nav.tsx
│   ├── page-shell.tsx
│   └── card.tsx
├── lib/
│   ├── auth0.ts              # Auth0 client
│   ├── auth/
│   │   └── authorization.ts  # Role-based helpers
│   └── supabase/
│       ├── client.ts         # Browser client (publishable key)
│       └── server.ts         # Server admin client (secret key)
├── middleware.ts              # Auth0 session middleware
└── types/
    └── database.ts           # Supabase type definitions
supabase/
└── migrations/
    └── 001_initial_schema.sql
```

## Roles

| Role | Access |
|------|--------|
| `individual` | Public pages, own documents, own audits, accessible content |
| `administrator` | All individual access + private audit findings, all users' data, remediation tools |

## Verify Supabase Connectivity

```
GET /api/health
```

Returns `{ "status": "ok", "supabase": "connected" }` when the database connection is healthy.
