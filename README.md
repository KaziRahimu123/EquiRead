# EQUIREAD

**Accessible by Design — Turn websites, documents, and visual media into WCAG-compliant, easy-to-read experiences.**

EquiRead is an end-to-end digital accessibility platform built for individuals, educators, developers, and organizations. Combining deterministic accessibility engines (**Playwright**, **axe-core**, **Cheerio**, **Tesseract.js**, **pdf2json**, **mammoth**) with a hybrid AI pipeline (**IBM Granite** via watsonx.ai and **OpenAI**), EquiRead audits live webpages against **WCAG 2.1 / 2.2** standards, remediates **PDF/Word/HTML** documents into **PDF/UA & OOXML** compliant formats, generates accessible **alt-text & remediated visuals**, and provides an interactive **Easy-Read Universal Reader** with live side-by-side website synchronization and built-in **Text-to-Speech**.

[Watch the Demo Video](https://YOUR_DEMO_VIDEO_URL) · [Try the Live App](https://YOUR_LIVE_APP_URL) · [Judge's Quick Guide](./JUDGE.md)

---

## At a glance

| Section | Description |
| :--- | :--- |
| **What** | Four integrated accessibility workflows: **Website Accessibility Auditor** (WCAG 2.1 / 2.2 AA & AAA), **Accessible Document Remediation** (up to 25 MB PDF, DOCX, HTML), **Images & Alt Text** (up to 5 MB PNG, JPEG, WebP), and **Universal Easy-Read Mode** with live webpage sync & Text-to-Speech. |
| **Why it's different** | Most accessibility checkers only list raw errors without fixing anything, and most AI simplifiers summarize or drop content. EquiRead pairs deterministic standards verification (`axe-core`, `PDF/UA`, `OOXML`) with full-content, section-by-section remediation and in-browser editing before export. |
| **Who it's for** | People with cognitive, visual, or reading disabilities (including dyslexia and low vision), accessibility engineers, educators, and content teams building inclusive digital experiences. |
| **Interactive Side-by-Side Reader** | Loads full dynamic webpages (including Web Components and Shadow DOM) alongside **Plain Language**, **Easy Read**, **Very Easy Read**, and **Original** views. Clicking any element on the webpage or text pane highlights, scrolls, and reads it aloud. |
| **Hybrid AI Architecture** | Combines **IBM Granite** (via watsonx.ai) and **OpenAI** models with an embedded **WCAG 2.1 / 2.2, PDF/UA, and OOXML Knowledge Base** so every audit, document structure, and simplified section is grounded in accessibility standards. |
| **Built with** | **Next.js 16** · **React 19** · **IBM Carbon Design System** · **Tailwind CSS v4** · **Playwright & axe-core** · **Supabase (PostgreSQL + pgvector)** · **Auth0** · **TypeScript** |

---

## The problem

Millions of websites, PDFs, flyers, and charts remain inaccessible to people with visual, cognitive, or reading disabilities:
- Automated scanners flag cryptic DOM errors without showing teams how to fix them or tracking remediation across scans.
- Uploaded PDFs and Word documents frequently lack semantic headings, reading order, table headers (`<th scope="col">`), and PDF/UA structure tags.
- Complex images, transit maps, and charts trap critical information inside pixels with missing or vague alternative text.
- Dense webpages overwhelm neurodivergent or dyslexic readers, while existing AI tools silently summarize away important facts, numbers, deadlines, and links.

EquiRead solves these barriers in one unified platform.

---

## The solution

EquiRead provides four tightly integrated, standards-grounded tools backed by a persistent audit dashboard:

```text
User supplies a Website URL, Document (≤ 25 MB), Image (≤ 5 MB), or Photo
                                  │
                                  ▼
   Deterministic Extraction & Rendering (Playwright, axe-core, pdf2json, mammoth, OCR)
                                  │
                                  ▼
   Standards-Grounded AI Pipeline (IBM Granite + OpenAI + WCAG / PDF/UA Knowledge Base)
                                  │
                                  ▼
   Interactive Review & Editing (Side-by-Side Reader, Word-like Doc Editor, Alt-Text Studio)
                                  │
                                  ▼
     Accessible Output & History (PDF/UA, DOCX, HTML, PNG/JPEG EXIF, Dashboard Reports)
```

---

## Key Capabilities

- **Check Website (`/accessibility/website`)**: Runs multi-page **Playwright + axe-core** (with Cheerio fallback) audits against **WCAG 2.1 / 2.2** standards, flags element-level barriers, and saves full audit reports to the Dashboard.
- **Accessible Docs (`/accessibility/document`)**: Accepts PDF, DOCX, and HTML files up to **25 MB**, reconstructs coordinate-sorted headings, lists, and multi-column tables, and lets users edit in an in-browser **Word-like Document Editor** before exporting **PDF/UA**, **OOXML DOCX**, or **WCAG 2.2 HTML**.
- **Images & Alt Text (`/accessibility/image`)**: Accepts PNG, JPEG, and WebP images up to **5 MB**, runs OCR + contrast analysis + AI vision to generate short/long descriptions, structured data tables, and remediated **PNG/JPEG (with embedded EXIF/XMP metadata)** and **HTML** exports.
- **Easy-Read Mode (`/reader`)**:
  - Supports **Paste Text / URL**, **Upload Document** (PDF, DOCX, TXT, MD, HTML up to 25 MB), and **Take Photo / Upload Picture** (live webcam, phone camera, or upload up to 5 MB).
  - Provides **Plain Language**, **Easy Read**, **Very Easy Read**, and **Original Content** levels with manual **Generate** control.
  - Renders a **Side-by-Side Full Website View** (with Declarative Shadow DOM hydration, zoom `65%–100%`, horizontal/vertical scroll, and in-app link navigation) where clicking any element highlights it and reads it aloud via **Text-to-Speech**.
  - Includes customizable typography (Font Size, Line Height, Letter/Word Spacing), **OpenDyslexic** & **Atkinson Hyperlegible** fonts, **Warm Cream** & **High Contrast** themes, and **Focus Line** highlighting.
- **Dashboard (`/dashboard`)**: Authenticated audit history, barrier metrics, saved documents, and processed images backed by **Supabase PostgreSQL**.

---

## Technical Architecture

```mermaid
flowchart TD
    subgraph Client ["Client Layer (Next.js 16 App Router & React 19)"]
        UI["IBM Carbon Design System & Tailwind CSS v4"]
        Auth0Client["Auth0 Session & Cookie Auth"]
        ReaderUI["Easy-Read Split Workspace & Web Speech TTS"]
        DocEditor["In-Browser Word-like Document Editor"]
    end

    subgraph API ["Serverless API Layer (Node.js / Next.js 16)"]
        WebsiteAPI["/api/accessibility/website (Playwright + axe-core + Cheerio)"]
        DocAPI["/api/accessibility/document (pdf2json + mammoth + PDF/UA / OOXML Export)"]
        ImageAPI["/api/accessibility/image (Sharp + Tesseract.js + EXIF Metadata)"]
        ReaderAPI["/api/reader (Playwright Shadow DOM Snapshot + Section Simplifier)"]
        AuditsAPI["/api/audits/recent & /api/health"]
    end

    subgraph AI ["Hybrid AI & Knowledge Base Pipeline"]
        KB["WCAG 2.1/2.2, PDF/UA & OOXML Knowledge Base"]
        AIRouter["AI Router (IBM Granite via watsonx.ai & OpenAI)"]
    end

    subgraph Storage ["Persistence & Auth"]
        SupabaseDB[("Supabase PostgreSQL (IPv4 Admin Client)")]
        Auth0["Auth0 Session Authentication"]
    end

    UI --> Auth0Client
    ReaderUI --> ReaderAPI
    DocEditor --> DocAPI
    UI --> WebsiteAPI
    UI --> ImageAPI
    WebsiteAPI --> KB
    DocAPI --> KB
    ImageAPI --> KB
    ReaderAPI --> KB
    KB --> AIRouter
    WebsiteAPI --> SupabaseDB
    DocAPI --> SupabaseDB
    ImageAPI --> SupabaseDB
    AuditsAPI --> SupabaseDB
    Auth0Client --> Auth0
```

---

## Getting Started

### 1. Clone and install

```bash
git clone https://github.com/KaziRahimu123/EquiRead.git
cd EquiRead
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

| Variable | Where to find it |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Dashboard → Project Settings → API |
| `SUPABASE_SECRET_KEY` | Supabase Dashboard → Settings → API → `service_role` key |
| `AUTH0_CLIENT_SECRET` | Auth0 Dashboard → Applications → Settings → Client Secret |
| `AUTH0_SECRET` | Generate with `openssl rand -hex 32` |
| `OPENAI_API_KEY` / `WATSONX_*` | OpenAI / IBM watsonx.ai credentials for AI remediation |

### 3. Run the database migrations

Open the **Supabase SQL Editor** for your project and run the migrations in `supabase/migrations/` in order:

```text
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_knowledge_base.sql
supabase/migrations/003_wcag_criteria_seed.sql
supabase/migrations/004_audits_auth0_user.sql
```

This creates the `profiles`, `accessibility_audits`, `documents`, `embeddings`, and WCAG knowledge base tables, enables `pgvector`, and configures Row Level Security policies.

### 4. Configure Auth0

In your Auth0 Application settings, set:

| Field | Value |
| :--- | :--- |
| Allowed Callback URLs | `http://localhost:3000/auth/callback` |
| Allowed Logout URLs | `http://localhost:3000` |
| Allowed Web Origins | `http://localhost:3000` |

### 5. Start development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── accessibility/
│   │   │   ├── website/       # WCAG website auditor (Playwright + axe-core)
│   │   │   ├── document/      # PDF/DOCX/HTML remediation & PDF/UA/OOXML export
│   │   │   └── image/         # Image alt-text, OCR, contrast & metadata export
│   │   ├── reader/            # Easy-Read extraction, Shadow DOM snapshot & simplification
│   │   ├── audits/recent/     # Recent audit history endpoint
│   │   ├── health/            # Supabase connectivity check
│   │   └── admin/findings/    # Admin-only private findings endpoint
│   ├── accessibility/
│   │   ├── website/           # Website Accessibility Checker UI
│   │   ├── document/          # Accessible Docs UI
│   │   └── image/             # Images & Alt Text UI
│   ├── reader/                # Universal Accessible Reader (Easy-Read Mode)
│   ├── dashboard/             # Audit & remediation dashboard (auth required)
│   ├── settings/              # User profile & preferences (auth required)
│   └── about/                 # Platform overview
├── components/                # Shared Carbon UI, WordLikeDocumentEditor, DashboardView
├── lib/
│   ├── ai/                    # Hybrid AI router (IBM Granite & OpenAI)
│   ├── audits/                # Fast Supabase audit queries
│   ├── auth/                  # Auth0 session helpers
│   ├── image-remediation/     # OCR, contrast & image metadata helpers
│   ├── knowledge/             # WCAG 2.1/2.2 & PDF/UA knowledge base retrieval
│   └── supabase/              # Browser & IPv4 server admin clients
├── proxy.ts                   # Auth0 request middleware
└── types/                     # TypeScript & database definitions
supabase/
└── migrations/                # PostgreSQL, pgvector & WCAG seed migrations
```
