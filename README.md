![EquiRead Banner](./public/equiread-banner.png)

# EQUIREAD

**Accessible by Design — Making digital information accessible, understandable, and inclusive.**

EquiRead is an AI-powered digital accessibility platform that transforms websites, documents, and visual media into more accessible experiences through deterministic accessibility testing, standards-grounded AI, human-in-the-loop remediation, and personalized reading.

[Live Application](https://equiread.vercel.app)

Demo: https://www.youtube.com/watch?v=41Q9-m-ichw
---

## The Problem

Digital information remains inaccessible to many individuals with visual, cognitive, and reading disabilities.

- Websites contain accessibility barriers.
- Documents lack proper semantic structure and reading order.
- Charts, diagrams, and images lack meaningful accessible alternatives.
- Complex language creates barriers to comprehension.
- Existing accessibility tools often identify problems without providing actionable solutions.

EquiRead bridges the gap between accessibility detection, remediation, and independent access to information.

---

## Core Features

| Feature | Capabilities |
|---|---|
| [Website Accessibility Auditor](https://equiread.vercel.app/accessibility/website) | Multi-page WCAG auditing, element-level findings, severity classification, and remediation recommendations. |
| [Accessible Documents](https://equiread.vercel.app/accessibility/document) | Document reconstruction, semantic headings, logical reading order, accessible tables, interactive editing, and PDF/DOCX/HTML exports. |
| [Images & Alt Text](https://equiread.vercel.app/accessibility/image) | Context-aware alternative text, image descriptions, OCR, chart interpretation, contrast analysis, and visual remediation. |
| [Universal Easy-Read Reader](https://equiread.vercel.app/reader) | Personalized reading levels, synchronized website navigation, click-to-read, Text-to-Speech, and photo-based content extraction. |
| [Accessibility Dashboard](https://equiread.vercel.app/dashboard) | Centralized accessibility reports, historical audits, processed content, and user preferences. |

### Universal Reader

The Universal Reader is designed to preserve essential source information while adapting its presentation to individual accessibility needs.

- Original, Plain Language, Easy Read, and Very Easy Read modes.
- Synchronized website visualization and accessible reading pane.
- Interactive element selection and Text-to-Speech.
- Website, text, document, image, and camera inputs.
- Adjustable typography, spacing, and reading themes.
- OpenDyslexic and Atkinson Hyperlegible fonts.
- Focus-line highlighting and high-contrast reading.

---

## Product Showcase

### Web Application

<p align="center">
  <img src="./public/Equiread_Website_Pic_1.webp" alt="EquiRead web application screenshot 1" width="100%">
</p>

<p align="center">
  <img src="./public/Equiread_Website_Pic_2.webp" alt="EquiRead web application screenshot 2" width="100%">
</p>

<p align="center">
  <img src="./public/Equiread_Website_Pic_3.webp" alt="EquiRead web application screenshot 3" width="100%">
</p>

**[Launch EquiRead Web](https://equiread.vercel.app)**

### Mobile Application

EquiRead extends its accessibility experience to mobile devices through an Ionic and Capacitor application, developed and tested for iOS using Xcode.

The mobile application brings personalized reading, camera-based content capture, Text-to-Speech, and accessibility-oriented workflows into a mobile-first experience.

<p align="center">
  <img src="./public/Equiread_Mobile_App_Pic_1.webp" alt="EquiRead mobile application screenshot 1" width="31%">
  <img src="./public/Equiread_Mobile_App_Pic_2.webp" alt="EquiRead mobile application screenshot 2" width="31%">
  <img src="./public/Equiread_Mobile_App_Pic_3.webp" alt="EquiRead mobile application screenshot 3" width="31%">
</p>

---

## Built with IBM Bob

IBM Bob was used throughout EquiRead's software development lifecycle, from architectural planning to implementation, execution, debugging, and refinement across the web and mobile applications.

| IBM Bob Capability | Contribution |
|---|---|
| **Plan Mode** | System architecture, accessibility workflows, API design, AI integration, and implementation planning. |
| **Agent Mode** | Repository-aware development, frontend and backend integration, debugging, and iterative implementation. |
| **Execute Capabilities** | Development commands, implementation validation, build workflows, and execution-driven refinement. |

```mermaid
flowchart LR
    A[Requirements] --> B[Bob Plan Mode]
    B --> C[Bob Agent Mode]
    C --> D[Bob Execute]
    D --> E[Review and Testing]
    E --> F[Web and Mobile Applications]
    E -->|Refinement| B
```

IBM Bob supported the engineering of:

- Hybrid AI inference and accessibility processing.
- Website auditing and document remediation.
- Image accessibility and Universal Reader functionality.
- Auth0 authentication and Supabase integration.
- Cross-platform mobile development and Xcode integration.

IBM Bob serves as the AI-assisted development environment, while IBM Granite and complementary GPT models power runtime intelligence.

---

## Hybrid AI Architecture

EquiRead combines specialized accessibility engines with a configurable hybrid AI infrastructure.

| Technology | Responsibility |
|---|---|
| **IBM Bob** | AI-assisted software engineering and development. |
| **IBM Granite / watsonx.ai** | Primary inference provider for eligible text-processing tasks. |
| **GPT** | Complementary text inference, document analysis, multimodal interpretation, and fallback processing. |
| **GPT Image 2.5 Sunburst** | Supplementary accessibility-oriented visual remediation. |
| **Playwright / axe-core** | Deterministic website accessibility testing. |
| **Accessibility Knowledge Base** | Standards-informed analysis and remediation context. |

### IBM Granite Integration

The default Granite model configured in the application is:

`ibm/granite-4-h-small`

The centralized [AI Router](./src/lib/ai/router.ts) supports:

- Task-specific model routing.
- Configurable token and budget thresholds.
- Provider fallback and request timeouts.
- Multimodal request handling.
- Provider, model, and token usage logging.

Production model selection depends on the deployed environment configuration.

---

## System Architecture

```mermaid
flowchart TD
    A[Web Application] --> C[Application APIs]
    B[iOS Mobile Application] --> C

    C --> D[Deterministic Processing]
    C --> E[Hybrid AI Router]

    D --> F[Website Accessibility]
    D --> G[Document Processing]
    D --> H[OCR and Image Analysis]

    E --> I[IBM Granite via watsonx.ai]
    E --> J[GPT Text and Multimodal]
    J --> K[GPT Image 2.5 Sunburst]

    L[Accessibility Knowledge Base] -.-> D
    L -.-> E

    F --> M[Accessibility Findings]
    G --> M
    H --> M
    I --> M
    J --> M
    K --> M

    M --> N[Human Review and Editing]
    N --> O[Accessible Outputs]

    C --> P[Auth0]
    C --> Q[(Supabase PostgreSQL)]
```

Individual workflows follow different processing paths depending on input type and task requirements.

---

## Accessibility Standards

EquiRead incorporates verified accessibility criteria, rule mappings, official source references, and standards-informed processing.

| Standard | Application |
|---|---|
| [WCAG 2.1](https://www.w3.org/TR/WCAG21/) | Website accessibility evaluation. |
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | Updated accessibility criteria and semantic web content. |
| PDF/UA — ISO 14289 | Tagged PDF structure and logical reading order. |
| OOXML — ISO/IEC 29500 | Semantic Word document structures. |

The knowledge base uses PostgreSQL retrieval to provide relevant accessibility context, with pgvector infrastructure supporting future retrieval expansion.

Automated accessibility findings and generated outputs require independent validation before formal conformance can be claimed.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| AI Development | IBM Bob |
| AI Infrastructure | IBM watsonx.ai, IBM Granite, GPT |
| Web Application | Next.js 16, React 19, TypeScript |
| Mobile Application | Ionic, Capacitor, Vite, TypeScript, Xcode |
| UI and Design | IBM Carbon Design System, Tailwind CSS |
| Accessibility Testing | Playwright, axe-core, Cheerio |
| Document Processing | pdf2json, pdf-parse, pdf-lib, mammoth, docx |
| Image Processing | Tesseract.js, Sharp, GPT Image 2.5 Sunburst |
| Speech | Text-to-Speech, Web Speech API |
| Database | Supabase PostgreSQL, pgvector |
| Authentication | Auth0 |
| Web Deployment | Vercel |

---

## What Makes EquiRead Different

- **Detection to Remediation:** Goes beyond identifying accessibility barriers by providing actionable recommendations and editable outputs.
- **Deterministic and Generative AI:** Combines rule-based verification with AI-assisted interpretation.
- **Content-Preserving Simplification:** Designed to retain essential facts, figures, instructions, deadlines, and hyperlinks rather than merely summarizing information.
- **Interactive Website Synchronization:** Connects original webpage content with personalized accessible reading.
- **Human-in-the-Loop:** Allows users to review, modify, and validate generated outputs.
- **Cross-Platform Accessibility:** Extends accessibility-oriented workflows across web and mobile experiences.

---

## AI for Good — Social Impact

EquiRead supports equitable access to educational, professional, and public digital information.

| Target Community | Intended Benefit |
|---|---|
| Individuals with dyslexia | Personalized typography and reading complexity. |
| Individuals with visual accessibility needs | Alternative text, image descriptions, and Text-to-Speech. |
| Individuals with cognitive accessibility needs | Simplified and structured digital information. |
| Students and educators | More accessible educational resources. |
| Developers and organizations | Actionable accessibility findings and remediation tools. |

EquiRead aims to enable individuals to independently access information while helping content creators identify and reduce accessibility barriers.

---

## Responsible AI

EquiRead follows six core principles:

- Human review and control over AI-generated outputs.
- Deterministic verification where technically applicable.
- Standards-informed accessibility recommendations.
- Preservation of essential source information.
- Transparency regarding AI limitations and uncertainty.
- User autonomy through personalized accessibility settings.

AI-generated content may contain inaccuracies. Formal WCAG and PDF/UA conformance requires independent evaluation.




<p align="center">
  <strong>EQUIREAD — Accessible by Design.</strong>
</p>

<p align="center">
  Making digital information accessible, understandable, and inclusive.
</p>
