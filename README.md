<!--
![EquiRead Banner](./public/equiread-banner.png)
-->

# EQUIREAD

**Accessible by Design — Make websites, documents, and visual media more accessible, understandable, and inclusive.**

EquiRead is an end-to-end digital accessibility platform built for individuals, educators, developers, and organizations. Combining deterministic accessibility engines (**Playwright**, **axe-core**, **Cheerio**, **Tesseract.js**, **pdf2json**, **mammoth**) with a hybrid AI pipeline (**IBM Granite** via watsonx.ai and **OpenAI**), EquiRead audits live webpages against **WCAG 2.1 / 2.2** standards, remediates **PDF/Word/HTML** documents into accessible formats targeting **PDF/UA & OOXML** requirements, generates accessible **alt-text & remediated visuals**, and provides an interactive **Easy-Read Universal Reader** with live side-by-side website synchronization and built-in **Text-to-Speech**.

Built for the IBM AI Builders Challenge North America.

[Watch the Demo Video](https://YOUR_DEMO_VIDEO_URL) · [Try the Live App](https://equiread.vercel.app) · [Judge's Quick Guide](./JUDGE.md)

---

## At a glance

| Section | Description |
| :--- | :--- |
| **What** | Four integrated accessibility workflows: **Website Accessibility Auditor** (WCAG 2.1 / 2.2 AA & AAA), **Accessible Document Remediation** (up to 25 MB PDF, DOCX, HTML), **Images & Alt Text** (up to 5 MB PNG, JPEG, WebP), and **Universal Easy-Read Mode** with live webpage sync & Text-to-Speech. |
| **Why it's different** | Most accessibility checkers only list raw errors without fixing anything, and most AI simplifiers summarize or drop content. EquiRead pairs deterministic accessibility testing with full-content, section-by-section remediation and in-browser editing before export. |
| **Who it's for** | People with cognitive, visual, or reading disabilities (including dyslexia and low vision), accessibility engineers, educators, and content teams building inclusive digital experiences. |
| **Interactive Side-by-Side Reader** | Loads full dynamic webpages (including Web Components and Shadow DOM) alongside **Plain Language**, **Easy Read**, **Very Easy Read**, and **Original** views. Clicking elements on the webpage or text pane highlights, scrolls, and reads the corresponding content aloud. |
| **Hybrid AI Architecture** | Combines **IBM Granite** (via watsonx.ai) and **OpenAI** models with an embedded **WCAG 2.1 / 2.2, PDF/UA, and OOXML Knowledge Base** to ground accessibility findings, document structures, and content transformations in established standards. |
| **Human-in-the-Loop Remediation** | Users retain editing control over generated document content, alternative text, and accessible outputs before export. |
| **Content Preservation** | Section-by-section simplification is designed to retain essential facts, figures, deadlines, links, and contextual meaning rather than replacing original sources with short summaries. |
| **Personalized Accessibility** | Adjustable typography, dyslexia-friendly fonts, high-contrast themes, focus highlighting, multiple reading complexity levels, and interactive Text-to-Speech. |
| **Built with** | **IBM Granite (watsonx.ai)** · **OpenAI** · **Next.js 16** · **React 19** · **IBM Carbon Design System** · **Tailwind CSS v4** · **Playwright & axe-core** · **Supabase (PostgreSQL + pgvector)** · **Auth0** · **TypeScript** |

---

## The problem

Digital information is essential for education, employment, healthcare, public services, and everyday decision-making. However, millions of websites, PDFs, flyers, charts, and other digital resources remain inaccessible to people with visual, cognitive, or reading disabilities.

- **Inaccessible Websites:** Automated accessibility scanners frequently flag cryptic DOM errors without providing sufficiently actionable remediation guidance.
- **Inaccessible Documents:** PDFs and Word documents often lack semantic headings, logical reading order, accessible table headers, and appropriate document structure.
- **Inaccessible Visual Information:** Complex images, transit maps, infographics, and charts trap essential information inside pixels, frequently accompanied by missing or inadequate alternative text.
- **Cognitive Accessibility Barriers:** Dense webpages and complicated documents can overwhelm individuals with dyslexia, cognitive disabilities, or other reading difficulties.
- **Information Loss Through AI Summarization:** Conventional AI tools frequently summarize content rather than making it accessible, potentially removing essential facts, numerical information, deadlines, instructions, and links.
- **Fragmented Accessibility Workflows:** Users often need separate tools for website auditing, document remediation, image descriptions, and accessible reading.

Accessibility is not simply about identifying technical violations. It is also about ensuring that people can independently access, understand, and interact with digital information.

EquiRead addresses these barriers through one unified platform.

---

## The solution

EquiRead is an end-to-end digital accessibility platform that combines deterministic accessibility testing, standards-grounded generative AI, interactive remediation, and personalized reading experiences.

By integrating IBM Granite through watsonx.ai with OpenAI and specialized accessibility engines, EquiRead transforms websites, documents, images, and text into more accessible digital experiences.

The platform provides four tightly integrated accessibility workflows backed by a persistent dashboard, allowing users to identify accessibility barriers, review recommendations, generate accessible alternatives, manually refine AI-generated outputs, and consume digital information through a customizable reading environment.

### The Complete EquiRead Workflow

```text
User supplies a Website URL, Document, Image, Text, or Photo
                              │
                              ▼
              Input Validation & Classification
                              │
                              ▼
         Deterministic Content Extraction & Rendering
   (Playwright, axe-core, Cheerio, pdf2json, mammoth, OCR)
                              │
                              ▼
              Accessibility Standards Knowledge Base
              (WCAG 2.1 / 2.2, PDF/UA, OOXML)
                              │
                              ▼
                  Hybrid AI Processing Pipeline
                  (IBM Granite + OpenAI)
                              │
                              ▼
        Accessibility Analysis & Content Remediation
                              │
                              ▼
              Interactive Human Review & Editing
     (Website Reader, Document Editor, Alt-Text Studio)
                              │
                              ▼
             Accessible Outputs & Personalized Reading
                              │
                              ▼
              Dashboard, Audit History & Export
```

---

## Key Capabilities

### 1. Website Accessibility Auditor

**Route:** `/accessibility/website`

EquiRead performs automated accessibility evaluations of live websites using Playwright, axe-core, and Cheerio.

- Multi-page website accessibility auditing.
- WCAG 2.1 and WCAG 2.2 accessibility testing.
- Rendered webpage analysis using Playwright.
- Deterministic accessibility violation detection through axe-core.
- Static HTML extraction and analysis through Cheerio.
- Element-level accessibility barrier identification.
- Severity-based accessibility findings.
- Standards-grounded explanations and remediation recommendations.
- Identification of semantic structure and alternative text issues.
- Persistent accessibility audit reports.
- Historical audit information through the Dashboard.

Rather than presenting accessibility violations exclusively as technical errors, EquiRead provides contextual explanations to help users understand the identified barriers and potential remediation approaches.

---

### 2. Accessible Document Remediation

**Route:** `/accessibility/document`

EquiRead transforms uploaded documents into structured, editable, accessibility-oriented digital content.

#### Supported Input Formats

| Format | Maximum File Size |
| :--- | :--- |
| PDF | 25 MB |
| DOCX | 25 MB |
| HTML | 25 MB |

#### Document Processing Capabilities

- PDF content extraction using pdf2json.
- Word document extraction using mammoth.
- Coordinate-based document reconstruction.
- Logical reading order reconstruction.
- Semantic heading hierarchy.
- Structured paragraphs and lists.
- Multi-column table reconstruction.
- Accessible table structure generation.
- Standards-grounded document remediation.
- AI-assisted content organization.
- Manual document editing before export.

#### Built-in Word-like Document Editor

EquiRead provides an in-browser document editing environment that allows users to review and refine reconstructed content before exporting it.

Users retain control over the final document rather than being restricted to a static AI-generated output.

#### Supported Export Formats

| Export Format | Accessibility Objective |
| :--- | :--- |
| **PDF** | Structured PDF output targeting PDF/UA accessibility requirements. |
| **DOCX** | Semantic Word documents using OOXML document structures. |
| **HTML** | Accessible web content targeting WCAG 2.2 requirements. |

---

### 3. Images & Alt Text

**Route:** `/accessibility/image`

EquiRead analyzes visual content and generates accessible alternatives using OCR, deterministic image analysis, and AI-powered visual interpretation.

#### Supported Input Formats

| Format | Maximum File Size |
| :--- | :--- |
| PNG | 5 MB |
| JPEG / JPG | 5 MB |
| WebP | 5 MB |

#### Image Accessibility Capabilities

- Optical Character Recognition through Tesseract.js.
- Deterministic image processing through Sharp.
- Color and contrast analysis.
- AI-powered visual content interpretation.
- Short alternative text generation.
- Detailed image descriptions.
- Extraction of embedded textual information.
- Structured data tables for applicable charts and graphs.
- Context-aware descriptions of complex visual content.
- Accessible visual remediation.
- Manual review and editing of generated descriptions.
- Image exports with supported EXIF/XMP metadata.
- Accessible HTML exports.

EquiRead is designed to make information contained in charts, graphs, diagrams, educational illustrations, flyers, and other visual media available beyond their original visual presentation.

---

### 4. Universal Easy-Read Mode

**Route:** `/reader`

The Universal Easy-Read Reader provides a personalized accessibility environment designed to help individuals independently consume and understand digital information.

#### Supported Input Methods

| Input Method | Supported Content |
| :--- | :--- |
| **Paste Text** | Raw text, articles, instructions, and other written content. |
| **Website URL** | Publicly accessible webpages and dynamic website content. |
| **Upload Document** | PDF, DOCX, TXT, Markdown, and HTML files up to 25 MB. |
| **Take Photo** | Images captured using a webcam or mobile device camera. |
| **Upload Picture** | Supported image files up to 5 MB. |

#### Reading Complexity Levels

| Reading Level | Description |
| :--- | :--- |
| **Original** | Displays the original extracted content without simplification. |
| **Plain Language** | Rewrites complex terminology and sentence structures into more understandable language. |
| **Easy Read** | Provides more accessible vocabulary, shorter sentences, and clearer content organization. |
| **Very Easy Read** | Provides a more simplified reading experience for users requiring additional cognitive accessibility support. |

Content transformations are designed to preserve essential facts, numbers, dates, deadlines, instructions, links, and contextual meaning.

#### Interactive Side-by-Side Website Reader

EquiRead renders the original website alongside an accessible reading representation.

- Full rendered webpage visualization.
- Dynamic webpage content extraction.
- Web Component and Shadow DOM support.
- Declarative Shadow DOM hydration.
- Synchronized webpage and reading content.
- Element-level highlighting.
- Click-to-read functionality.
- Automatic scrolling to corresponding content.
- In-app website link navigation.
- Horizontal and vertical scrolling.
- Website zoom controls from 65% to 100%.
- Integrated Text-to-Speech.

Users can select content directly from the original webpage or the accessible reading pane and have the corresponding content read aloud.

#### Personalized Reading Controls

- Adjustable font size.
- Adjustable line height.
- Adjustable letter spacing.
- Adjustable word spacing.
- OpenDyslexic font support.
- Atkinson Hyperlegible font support.
- Warm Cream reading theme.
- High Contrast reading theme.
- Focus Line highlighting.
- Text-to-Speech playback.
- Customizable reading preferences.

The Universal Reader is designed to adapt the content presentation to the user rather than requiring the user to adapt to an inaccessible interface.

---

### 5. Accessibility Dashboard

**Route:** `/dashboard`

The authenticated Dashboard provides a centralized workspace for previously processed accessibility content.

- Website accessibility audit history.
- Accessibility barrier metrics.
- Previously generated audit reports.
- Saved document information.
- Processed image information.
- Authenticated access through Auth0.
- Persistent data storage through Supabase PostgreSQL.

---

## What makes it different

Unlike conventional accessibility scanners that primarily identify violations, or AI-powered reading tools that generate static summaries, EquiRead introduces a unified accessibility ecosystem built around six complementary capabilities.

- **Deterministic Accessibility Testing + Generative AI:** EquiRead combines Playwright and axe-core with IBM Granite and OpenAI, separating automated standards-based violation detection from AI-assisted interpretation and remediation. This reduces reliance on unsupported AI-generated accessibility findings.

- **From Detection to Remediation:** Traditional accessibility scanners identify problems but frequently leave users responsible for implementing solutions. EquiRead extends the workflow beyond detection by generating actionable recommendations, accessible document structures, alternative text, and remediated visual content.

- **Content-Preserving Simplification:** Instead of reducing lengthy content into short summaries, EquiRead performs section-by-section transformations across Plain Language, Easy Read, and Very Easy Read levels, designed to preserve essential information, numerical values, deadlines, links, and contextual meaning.

- **Interactive Website Synchronization:** EquiRead renders full webpages alongside accessible reading content. Users can interact with individual webpage elements, synchronize highlighted content between the original and accessible views, and activate Text-to-Speech for selected elements.

- **Human-in-the-Loop Editing:** AI-generated document structures, image descriptions, and remediation outputs can be reviewed and refined before export. Built-in editing interfaces give users control over the final accessible content rather than treating AI-generated outputs as definitive.

- **Standards-Grounded Accessibility Ecosystem:** Website auditing, document remediation, image accessibility, and personalized reading are integrated into a single platform grounded in WCAG 2.1 / 2.2, PDF/UA, and OOXML accessibility principles.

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

### Architecture Breakdown

- **Application & Session Layer:** Built on Next.js 16 (App Router), React 19, and TypeScript, with IBM Carbon Design System and Tailwind CSS v4 providing a consistent application interface. Authentication and session management are handled through Auth0.

- **Deterministic Website Accessibility Engine:** The `/api/accessibility/website` endpoint uses Playwright to render dynamic webpages and axe-core to identify automatically detectable accessibility violations against WCAG 2.1 and WCAG 2.2 criteria. Cheerio provides a fallback for static HTML extraction and analysis.

- **Document Extraction & Remediation Pipeline:** The `/api/accessibility/document` endpoint processes PDF, DOCX, and HTML documents using pdf2json and mammoth. Extracted content is reconstructed into semantic headings, paragraphs, lists, tables, and logical reading sequences. Users can refine reconstructed content through the built-in Word-like Document Editor before exporting accessible document formats.

- **Image Accessibility & Vision Pipeline:** The `/api/accessibility/image` endpoint combines Tesseract.js OCR, Sharp-based image processing, contrast analysis, and AI-powered visual understanding to generate short alternative text, detailed image descriptions, structured data tables, and accessible visual representations. Supported image exports can include embedded EXIF/XMP accessibility metadata.

- **Hybrid AI Inference Layer:** IBM Granite through watsonx.ai and OpenAI provide complementary AI capabilities for accessibility interpretation, document reconstruction, contextual image descriptions, and content simplification. The hybrid architecture combines generative reasoning with deterministic extraction and verification.

- **Standards-Grounded Knowledge Base:** The platform incorporates WCAG 2.1 / 2.2, PDF/UA, and OOXML accessibility knowledge to contextualize AI-generated recommendations. Supabase PostgreSQL and pgvector support the storage and retrieval of accessibility-related knowledge.

- **Universal Reader & Website Synchronization:** The `/api/reader` endpoint extracts webpage content, captures rendered website structure, and supports Shadow DOM content. The reader provides synchronized interaction between original webpages and accessible text, multiple reading complexity levels, adjustable visual settings, and Web Speech API-powered Text-to-Speech.

- **Human Review & Editing Layer:** Document and image remediation interfaces allow users to review and modify generated content before export, supporting human oversight throughout the accessibility remediation process.

- **Database & Persistence Layer:** Supabase PostgreSQL stores accessibility audit history, document records, processed image information, user profiles, and accessibility knowledge. Authentication and Row-Level Security policies support controlled access to user-specific information.

---

## Technology Stack

| Category | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend Framework** | Next.js 16 | Full-stack application framework and App Router. |
| **UI Framework** | React 19 | Interactive application interfaces. |
| **Design System** | IBM Carbon Design System | Consistent accessibility-oriented interface components. |
| **Styling** | Tailwind CSS v4 | Responsive application styling. |
| **Programming Language** | TypeScript | Type-safe application development. |
| **AI Models** | IBM Granite | Standards-grounded AI reasoning and content processing through watsonx.ai. |
| **AI Models** | OpenAI | AI-assisted remediation, visual interpretation, and content transformations. |
| **Browser Automation** | Playwright | Dynamic webpage rendering and accessibility analysis. |
| **Accessibility Testing** | axe-core | Deterministic automated accessibility testing. |
| **HTML Processing** | Cheerio | HTML parsing and content extraction. |
| **PDF Processing** | pdf2json | PDF content extraction and reconstruction. |
| **Word Processing** | mammoth | DOCX content extraction. |
| **OCR** | Tesseract.js | Text extraction from visual content. |
| **Image Processing** | Sharp | Image analysis and visual processing. |
| **Speech** | Web Speech API | Interactive Text-to-Speech functionality. |
| **Database** | Supabase PostgreSQL | User data, audit history, and content persistence. |
| **Vector Database** | pgvector | Accessibility knowledge storage and retrieval. |
| **Authentication** | Auth0 | User authentication and session management. |
| **Deployment** | Vercel | Web application hosting and deployment. |

---

## How IBM Bob Was Used

IBM Bob supported the development of EquiRead as an AI-assisted engineering tool across the application development lifecycle.

- **Hybrid AI Pipeline Architecture:** Supported the design and integration of IBM Granite through watsonx.ai and OpenAI alongside deterministic accessibility processing and standards-grounded knowledge retrieval.

- **Accessibility Engine Development:** Assisted with the integration of Playwright, axe-core, and Cheerio for rendered webpage analysis, accessibility violation detection, and contextual remediation recommendations.

- **Document Remediation Engineering:** Supported document extraction, semantic content reconstruction, heading hierarchy generation, table organization, and the development of accessible document export workflows.

- **Image Accessibility Engineering:** Assisted with OCR integration, image contrast analysis, AI-generated alternative text, detailed image descriptions, structured data extraction, and visual remediation workflows.

- **Interactive Universal Reader:** Supported the development of synchronized side-by-side website rendering, interactive element selection, automatic highlighting, reading-level transformations, and Text-to-Speech functionality.

- **Human-in-the-Loop Editing:** Assisted with the implementation of in-browser editing experiences that allow users to review, modify, and refine AI-generated accessibility outputs before export.

- **Backend & Database Integration:** Supported Next.js API development, Supabase PostgreSQL integration, Auth0 authentication, accessibility knowledge retrieval, and persistent audit history.

- **Application Debugging & Refinement:** Assisted with identifying integration issues, refining processing workflows, improving interface consistency, and resolving technical implementation challenges throughout development.

---

## Accessibility Standards & Responsible AI

EquiRead combines established accessibility standards, deterministic processing, generative AI, and human oversight to support responsible digital accessibility remediation.

### Accessibility Standards

| Standard | Application within EquiRead |
| :--- | :--- |
| **WCAG 2.1** | Website accessibility evaluation, semantic structure, alternative text, contrast, and interaction accessibility. |
| **WCAG 2.2** | Updated website accessibility requirements and accessibility-oriented HTML outputs. |
| **PDF/UA** | Accessible PDF document structures, semantic tagging, logical reading order, headings, and tables. |
| **OOXML** | Structured Word documents with semantic headings, paragraphs, lists, and accessible table representations. |

### Responsible AI Principles

- **Human Oversight:** AI-generated accessibility outputs are intended to support human judgment rather than replace it.
- **Deterministic Verification:** Automatically testable accessibility violations are identified through dedicated accessibility engines rather than relying exclusively on generative AI.
- **Standards Grounding:** AI-generated explanations and remediation recommendations are contextualized using established accessibility standards.
- **Content Preservation:** Reading-level transformations are designed to preserve essential information and contextual meaning.
- **User Autonomy:** Users retain control over editable generated outputs and their personalized reading experience.
- **Privacy & Controlled Access:** Authenticated user information and accessibility records are managed through Auth0 and Supabase.
- **Transparent Limitations:** Automated testing cannot evaluate every accessibility requirement, and AI-generated content may require additional human verification.

EquiRead is designed to assist accessibility remediation. Automated accessibility scans, AI-generated descriptions, and accessible-format exports do not independently establish formal WCAG or PDF/UA conformance. Comprehensive manual evaluation remains necessary where formal conformance is required.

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
| `SUPABASE_SECRET_KEY` | Supabase Dashboard → Settings → API → Server-side service credentials |
| `AUTH0_CLIENT_SECRET` | Auth0 Dashboard → Applications → Settings → Client Secret |
| `AUTH0_SECRET` | Generate with `openssl rand -hex 32` |
| `OPENAI_API_KEY` | OpenAI Platform → API Keys |
| `WATSONX_*` | IBM watsonx.ai credentials for AI processing and remediation |

Keep private API keys and service credentials on the server. Never commit `.env.local` or private credentials to the repository.

### 3. Run the database migrations

Open the **Supabase SQL Editor** for your project and run the migrations in `supabase/migrations/` in order:

```text
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_knowledge_base.sql
supabase/migrations/003_wcag_criteria_seed.sql
supabase/migrations/004_audits_auth0_user.sql
```

These migrations create the `profiles`, `accessibility_audits`, `documents`, `embeddings`, and WCAG knowledge base tables, enable `pgvector`, and configure Row-Level Security policies.

### 4. Configure Auth0

In your Auth0 Application settings, configure the following local development values:

| Field | Value |
| :--- | :--- |
| Allowed Callback URLs | `http://localhost:3000/auth/callback` |
| Allowed Logout URLs | `http://localhost:3000` |
| Allowed Web Origins | `http://localhost:3000` |

For production deployment, configure the corresponding production application URLs in Auth0.

### 5. Start development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Project Structure

```text
EquiRead/
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── accessibility/
│   │   │   │   ├── website/       # WCAG website auditor
│   │   │   │   ├── document/      # Document remediation & export
│   │   │   │   └── image/         # Image accessibility & OCR
│   │   │   ├── reader/            # Universal Reader processing
│   │   │   ├── audits/recent/     # Recent audit history
│   │   │   ├── health/            # Supabase connectivity check
│   │   │   └── admin/findings/    # Private accessibility findings
│   │   ├── accessibility/
│   │   │   ├── website/           # Website Accessibility Checker UI
│   │   │   ├── document/          # Accessible Docs UI
│   │   │   └── image/             # Images & Alt Text UI
│   │   ├── reader/                # Universal Easy-Read Reader
│   │   ├── dashboard/             # Authenticated dashboard
│   │   ├── settings/              # User profile & preferences
│   │   └── about/                 # Platform overview
│   ├── components/                # Shared UI & interactive editors
│   ├── lib/
│   │   ├── ai/                    # Hybrid AI router
│   │   ├── audits/                # Supabase audit queries
│   │   ├── auth/                  # Auth0 session helpers
│   │   ├── image-remediation/     # OCR, contrast & image processing
│   │   ├── knowledge/             # Accessibility knowledge retrieval
│   │   └── supabase/              # Supabase database clients
│   ├── proxy.ts                   # Auth0 request middleware
│   └── types/                     # TypeScript & database definitions
├── supabase/
│   └── migrations/                # Database & knowledge base migrations
├── public/                        # Static application assets
├── .env.example                   # Environment variable template
├── package.json                   # Dependencies & application scripts
├── JUDGE.md                       # Judge's Quick Guide
└── README.md                      # Project documentation
```

---

## Develop

```bash
# 1. Clone the repository and navigate to the workspace
git clone https://github.com/KaziRahimu123/EquiRead.git
cd EquiRead

# 2. Configure local environment variables
cp .env.example .env.local

# 3. Install dependencies
npm install

# 4. Start the local Next.js development server
npm run dev
```

Configure Auth0, Supabase, IBM watsonx.ai, and OpenAI credentials and apply the database migrations described in [Getting Started](#getting-started) before using the application.

---

## License

The project license has not yet been specified.

<!-- Update this section after adding the selected LICENSE file. -->
