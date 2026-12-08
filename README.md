![EquiRead Banner](./public/equiread-banner.png)

# EQUIREAD

**Accessible by Design — Make websites, documents, and visual media more accessible, understandable, and inclusive.**

EquiRead is an end-to-end digital accessibility platform for individuals, educators, developers, and organizations. It combines deterministic accessibility testing, standards-grounded generative AI, human-in-the-loop remediation, and personalized reading experiences to make digital information easier to access and understand.

Built for the **IBM AI Builders Challenge North America 2026 — AI for Good**, using **IBM Bob** throughout development, **IBM Granite through watsonx.ai** for supported text-inference tasks, and **GPT** for complementary text and multimodal processing.

[Try EquiRead](https://equiread.vercel.app) · [Judge's Quick Guide](./JUDGE.md)

<!-- Add the narrated demo video link here when published. -->

---

## At a Glance

| Section | Description |
| :--- | :--- |
| **Challenge** | AI for Good — Digital accessibility and equitable access to information |
| **Core Workflows** | Website Accessibility Auditor, Accessible Document Remediation, Images & Alt Text, and Universal Easy-Read Reader |
| **Target Users** | Individuals with reading, cognitive, or visual accessibility needs; educators; accessibility practitioners; and content teams |
| **Development** | IBM Bob — Plan Mode, Agent Mode, and Execute capabilities |
| **Runtime AI** | IBM Granite via watsonx.ai, GPT text inference, and GPT Image 2.5 Sunburst |
| **Accessibility Standards** | WCAG 2.1 / 2.2, PDF/UA, and OOXML |
| **Human Oversight** | Review and edit generated documents, alternative text, and remediation outputs |
| **Interactive Reader** | Synchronized side-by-side website visualization, reading-level transformations, and Text-to-Speech |
| **Deployment** | Next.js on Vercel, Auth0 authentication, and Supabase PostgreSQL |

---

## The Problem

Digital resources are essential to education, employment, healthcare, public services, and everyday decision-making. However, many websites, documents, charts, and other digital resources remain difficult to access for individuals with visual, cognitive, or reading disabilities.

- **Inaccessible Websites:** Automated accessibility scanners frequently identify technical violations without providing sufficiently actionable remediation guidance.
- **Inaccessible Documents:** PDFs and Word documents often lack semantic headings, logical reading order, accessible table structures, and appropriate document organization.
- **Inaccessible Visual Information:** Charts, diagrams, maps, and infographics may communicate essential information exclusively through visual presentation.
- **Cognitive Accessibility Barriers:** Complex vocabulary, dense paragraphs, and complicated website layouts can prevent individuals from independently understanding digital information.
- **Information Loss Through AI Summarization:** Generic AI tools may omit essential dates, figures, names, instructions, links, and contextual information when summarizing content.
- **Fragmented Accessibility Workflows:** Users frequently require separate applications for accessibility auditing, document remediation, image descriptions, and accessible reading.

Accessibility is not simply about identifying technical violations. It is also about enabling individuals to independently access, understand, and interact with digital information.

EquiRead addresses these barriers through a unified accessibility platform.

---

## The Solution

EquiRead combines deterministic accessibility testing, standards-grounded AI processing, interactive remediation, and personalized reading experiences within a single application.

| Workflow | Input | Output |
| :--- | :--- | :--- |
| [Website Accessibility Auditor](https://equiread.vercel.app/accessibility/website) | Public website URL | Element-level findings, severity, and remediation guidance |
| [Accessible Document Remediation](https://equiread.vercel.app/accessibility/document) | PDF, DOCX, HTML | Editable document structure and PDF, DOCX, or HTML exports |
| [Images & Alt Text](https://equiread.vercel.app/accessibility/image) | PNG, JPEG, WebP | Alternative text, descriptions, structured data, and remediated visuals |
| [Universal Easy-Read Reader](https://equiread.vercel.app/reader) | Website, text, document, or photo | Personalized reading levels, synchronized website visualization, and Text-to-Speech |

The platform also includes an authenticated [Accessibility Dashboard](https://equiread.vercel.app/dashboard) for reviewing saved accessibility audits and previously processed content.

### Complete EquiRead Workflow

```mermaid
flowchart TD
    A[Website URL, Document, Image, Text, or Photo]
    A --> B[Input Validation and Classification]
    B --> C[Deterministic Content Extraction]
    C --> D[Accessibility Analysis]
    C --> E[Standards Knowledge Base]
    E --> F[Hybrid AI Processing]
    F --> G[IBM Granite via watsonx.ai]
    F --> H[GPT Text and Multimodal Processing]
    H --> I[GPT Image 2.5 Sunburst]
    D --> J[Accessibility Findings and Remediation]
    G --> J
    H --> J
    I --> J
    J --> K[Interactive Human Review and Editing]
    K --> L[Accessible Outputs and Personalized Reading]
    L --> M[Dashboard, Audit History, and Export]
```

Processing stages depend on the selected workflow. Not every operation requires generative AI.

---

## Key Capabilities

### 1. Website Accessibility Auditor

**Route:** `/accessibility/website`

EquiRead performs automated accessibility evaluations of public websites using Playwright, axe-core, and Cheerio.

#### Core Capabilities

- Multi-page website accessibility auditing.
- Selected WCAG 2.1 and WCAG 2.2 accessibility checks.
- A, AA, and AAA scan configurations.
- Dynamic webpage rendering using Playwright.
- Deterministic accessibility violation detection using axe-core.
- Static HTML analysis using Cheerio when browser rendering is unavailable.
- Element-level accessibility barrier identification.
- Severity-based accessibility findings.
- Human-readable location context.
- Actionable remediation recommendations.
- Semantic structure and alternative-text analysis.
- Bounded same-site linked-page scanning.
- Persistent accessibility audit reports.
- Historical audit information through the Dashboard.

Rather than presenting accessibility violations exclusively as technical errors, EquiRead provides contextual explanations to help users understand the identified barriers and potential remediation approaches.

Automated findings do not constitute complete manual accessibility evaluation or formal WCAG certification.

---

### 2. Accessible Document Remediation

**Route:** `/accessibility/document`

EquiRead transforms uploaded documents into structured, editable, accessibility-oriented digital content.

#### Supported Input Formats

| Format | Application-Level File Limit |
| :--- | :--- |
| PDF | 25 MB |
| DOCX | 25 MB |
| HTML | 25 MB |

Actual accepted upload sizes depend on deployment request-body and storage limits.

#### Document Processing Capabilities

- PDF content extraction using pdf2json and related PDF-processing libraries.
- Word document extraction using mammoth.
- Coordinate-based document reconstruction.
- Logical reading order reconstruction.
- Semantic heading hierarchy.
- Structured paragraphs and lists.
- Multi-column table reconstruction.
- Accessible table structure generation.
- Figure and chart interpretation.
- Standards-informed document remediation.
- AI-assisted structural analysis.
- Human-editable document content.
- Structural accessibility checks before export.

#### Built-in Word-like Document Editor

EquiRead provides an interactive, in-browser document editing environment that allows users to review, refine, and restructure generated content before exporting it.

Users retain control over the final document rather than being restricted to a static AI-generated output.

#### Supported Export Formats

| Export Format | Accessibility Objective |
| :--- | :--- |
| **PDF** | Tagged document structure targeting PDF/UA requirements |
| **DOCX** | Semantic headings, paragraphs, lists, and tables using OOXML structures |
| **HTML** | Semantic web content targeting applicable WCAG 2.2 requirements |

Exported documents require independent validation before formal accessibility conformance can be claimed.

---

### 3. Images & Alt Text

**Route:** `/accessibility/image`

EquiRead analyzes visual content and generates accessible alternatives using OCR, deterministic image analysis, multimodal AI, and generative image remediation.

#### Supported Input Formats

| Format | Application-Level File Limit |
| :--- | :--- |
| PNG | 5 MB |
| JPEG / JPG | 5 MB |
| WebP | 5 MB |

Actual accepted upload sizes depend on deployment infrastructure limits.

#### Image Accessibility Capabilities

- Optical Character Recognition using Tesseract.js.
- Deterministic image processing using Sharp.
- Color and contrast analysis.
- AI-powered visual content interpretation.
- Short alternative-text generation.
- Detailed image descriptions.
- Extraction of embedded textual information.
- Structured data tables for applicable charts and graphs.
- Context-aware descriptions of complex visual content.
- Identification of uncertainties requiring human verification.
- Supplementary visual remediation using GPT Image 2.5 Sunburst.
- Manual review and editing of generated descriptions.
- Image exports with supported EXIF/XMP metadata.
- Accessible HTML exports.

#### Visual Remediation

EquiRead supports the generation of alternative visual representations intended to improve the accessibility of charts, diagrams, educational illustrations, flyers, and other visual resources.

Visual remediation considers factors such as:

- Color contrast.
- Information communicated through color alone.
- Readability of visual labels.
- Visual hierarchy.
- Chart and diagram interpretation.
- Preservation of essential information.

AI-generated visuals and extracted chart values should be checked against the original source before publication.

Embedded EXIF/XMP metadata does not automatically guarantee that alternative text will be exposed by assistive technologies. Accessible HTML representations provide an additional delivery mechanism.

---

### 4. Universal Easy-Read Mode

**Route:** `/reader`

The Universal Easy-Read Reader provides a personalized accessibility environment designed to help individuals independently consume and understand digital information.

#### Supported Input Methods

| Input Method | Supported Content |
| :--- | :--- |
| **Paste Text** | Raw text, articles, instructions, and other written content |
| **Website URL** | Publicly accessible webpages and supported dynamic website content |
| **Upload Document** | PDF, DOCX, TXT, Markdown, and HTML |
| **Take Photo** | Images captured using a webcam or mobile device camera |
| **Upload Picture** | Supported image formats |

#### Reading Complexity Levels

| Reading Level | Description |
| :--- | :--- |
| **Original** | Presents extracted source content without AI simplification |
| **Plain Language** | Reduces unnecessary linguistic complexity |
| **Easy Read** | Uses simpler vocabulary, shorter sentences, and clearer organization |
| **Very Easy Read** | Provides additional linguistic simplification for individuals requiring greater cognitive accessibility support |

EquiRead processes content section by section with the objective of preserving essential:

- Facts and contextual meaning.
- Names and organizations.
- Dates and deadlines.
- Numbers and statistics.
- Instructions and requirements.
- Headings and sections.
- Lists and tables.
- Hyperlinks and references.

The Universal Reader is designed for content-preserving transformation rather than short summarization. Content preservation remains a design objective requiring empirical validation.

#### Interactive Side-by-Side Website Reader

EquiRead displays a captured representation of the original website alongside an accessible reading representation.

- Rendered webpage visualization.
- Dynamic webpage content extraction.
- Supported Web Components and Shadow DOM extraction.
- Declarative Shadow DOM hydration.
- Synchronized webpage and reading content.
- Element-level highlighting.
- Click-to-read functionality.
- Automatic scrolling to corresponding content.
- In-app website link navigation.
- Horizontal and vertical scrolling.
- Website zoom controls from 65% to 100%.
- Integrated Text-to-Speech.

Users can select supported content directly from the original webpage or accessible reading pane and have the corresponding content read aloud.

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
- Multiple reading complexity levels.

The Universal Reader is designed to adapt content presentation to the user rather than requiring the user to adapt to an inaccessible interface.

Website rendering and synchronization depend on the source website's structure and browser compatibility. Scanned PDFs without extractable text may require an alternative OCR workflow.

---

### 5. Accessibility Dashboard

**Route:** `/dashboard`

The authenticated Accessibility Dashboard provides a centralized workspace for previously processed accessibility content.

- Website accessibility audit history.
- Accessibility barrier metrics.
- Previously generated audit reports.
- Saved document information.
- Processed image information.
- Authenticated access using Auth0.
- Persistent data storage through Supabase PostgreSQL.
- User account and preference management.

---

## Built with IBM Bob

IBM Bob was used throughout EquiRead's software development lifecycle, combining architectural planning, agentic implementation, and command execution.

Rather than using IBM Bob exclusively for isolated code generation, EquiRead's development workflow incorporated planning, implementation, execution, debugging, and iterative refinement.

### IBM Bob Development Workflow

```mermaid
flowchart TD
    A[Project Requirements]
    A --> B[IBM Bob Plan Mode]
    B --> C[Architecture and Implementation Planning]
    C --> D[IBM Bob Agent Mode]
    D --> E[Repository-Aware Code Implementation]
    E --> F[IBM Bob Execute Capabilities]
    F --> G[Review Execution Results]
    G --> H{Further Refinement Needed?}
    H -->|Yes| B
    H -->|No| I[Application Prototype]
```

### 1. Plan Mode — Architecture and Engineering Planning

IBM Bob Plan Mode was used to plan development activities before implementation.

The planning workflow included:

- Breaking complex accessibility requirements into manageable engineering tasks.
- Designing application architecture.
- Planning frontend and backend integration.
- Designing hybrid AI processing workflows.
- Considering interactions between accessibility engines and AI models.
- Planning document reconstruction and export workflows.
- Designing database structures and knowledge-base integration.
- Identifying implementation dependencies.
- Planning iterative improvements across application components.

Plan Mode helped organize implementation activities before changes were introduced into the codebase.

### 2. Agent Mode — Implementation and Iterative Development

IBM Bob Agent Mode was used for repository-aware implementation and iterative software engineering.

Development activities included:

- Implementing and modifying application files.
- Integrating frontend interfaces and backend APIs.
- Developing accessibility-processing workflows.
- Integrating IBM Granite and watsonx.ai.
- Implementing hybrid AI routing.
- Integrating deterministic accessibility engines.
- Developing document remediation and editing capabilities.
- Implementing image accessibility workflows.
- Developing Universal Reader functionality.
- Integrating Auth0 and Supabase.
- Debugging application components.
- Refining existing implementation logic.

Agent Mode supported development across interconnected application components rather than treating individual files as isolated coding tasks.

### 3. Execute — Command-Based Development

IBM Bob's Execute capabilities were used as part of the development workflow to run development commands and act on implementation results.

This connected architectural planning and code modification with practical execution in the development environment.

Execution activities supported the iterative development process by allowing implementation results to inform subsequent refinements.

### IBM Bob Contributions Across EquiRead

| Development Area | IBM Bob Contribution |
| :--- | :--- |
| **System Architecture** | Application planning and organization of interconnected processing layers |
| **Hybrid AI Infrastructure** | Integration of IBM Granite, watsonx.ai, and complementary GPT processing |
| **Website Accessibility** | Integration of Playwright, axe-core, and Cheerio |
| **Document Remediation** | Document extraction, structural reconstruction, editing, and export workflows |
| **Image Accessibility** | OCR, visual analysis, alternative text, and image remediation integration |
| **Universal Reader** | Content transformation, website synchronization, and Text-to-Speech integration |
| **Frontend Development** | Accessibility-oriented interfaces and IBM Carbon Design System integration |
| **Backend Development** | API implementation and application processing logic |
| **Database Integration** | Supabase PostgreSQL and accessibility knowledge-base integration |
| **Authentication** | Auth0 integration and authenticated application workflows |
| **Debugging and Refinement** | Iterative identification and resolution of implementation issues |

IBM Bob serves as an AI-assisted software development environment. It is distinct from the AI models that process user requests within the running EquiRead application.

**IBM Resources:**

- [IBM Bob](https://bob.ibm.com/)
- [IBM watsonx.ai](https://www.ibm.com/products/watsonx-ai)
- [IBM Granite](https://www.ibm.com/granite)
- [IBM Carbon Design System](https://carbondesignsystem.com/)

---

## Hybrid AI and Standards-Grounded Processing

EquiRead combines deterministic accessibility engines with a configurable hybrid AI architecture rather than relying on a single model for every operation.

### AI and Processing Responsibilities

| Component | Responsibility |
| :--- | :--- |
| **IBM Bob** | Software development, architectural planning, implementation, and execution |
| **IBM Granite via watsonx.ai** | Default inference provider for eligible text-processing requests |
| **GPT Text Inference** | Selected document analysis, structural quality assurance, and text fallback operations |
| **GPT Multimodal Inference** | Image interpretation, chart analysis, and selected visual verification tasks |
| **GPT Image 2.5 Sunburst** | Supplementary visual generation and accessibility-oriented image remediation |
| **Playwright and axe-core** | Deterministic rendered webpage accessibility analysis |
| **Cheerio** | Static HTML extraction and structural analysis |
| **Accessibility Knowledge Base** | Verified accessibility criteria, rule mappings, and relevant standards context |
| **Human Review** | Review, verification, editing, and refinement of generated outputs |

### Hybrid AI Router

The centralized [AI Router](./src/lib/ai/router.ts) manages supported AI inference requests.

The default IBM Granite model configured in the source code is:

```text
ibm/granite-4-h-small
```

IBM Granite is used through the watsonx.ai REST API for eligible text-processing requests.

The router supports:

- Configurable model selection.
- Estimated input-token thresholds.
- Estimated total-token thresholds.
- Configurable monthly watsonx.ai token budgets.
- Provider-specific request timeouts.
- GPT fallback when configured conditions are encountered.
- Explicit task-specific provider selection.
- Multimodal request routing.
- AI token usage logging.
- Provider and model identification.
- Fallback reason logging.

Selected document quality-assurance stages and multimodal operations use GPT directly through the hybrid inference layer.

Production model selection depends on the deployed environment configuration.

### AI Routing Workflow

```mermaid
flowchart TD
    A[AI Processing Request]
    A --> B{Task Requirements}
    B -->|Eligible Text Request| C[Token and Budget Evaluation]
    B -->|Multimodal Input| D[GPT Multimodal Processing]
    B -->|Explicit GPT Task| E[GPT Text Processing]
    C --> F{Within Configured Limits?}
    F -->|Yes| G[IBM Granite via watsonx.ai]
    F -->|No| E
    G --> H{Successful Response?}
    H -->|Yes| I[AI Output]
    H -->|No and Fallback Enabled| E
    D --> I
    E --> I
    I --> J[Provider and Token Usage Logging]
    J --> K[Application-Level Validation]
    K --> L[User-Facing Output]
```

The architecture is designed to balance task requirements, inference availability, processing cost, and output quality.

Actual production provider-usage distribution has not yet been published.

---

## Accessibility Standards Knowledge Base

EquiRead incorporates an accessibility knowledge layer to support standards-informed analysis and content remediation.

The knowledge layer includes:

- Verified WCAG criterion records.
- Accessibility rule mappings.
- Official source URLs.
- Criterion identifiers.
- Conformance levels.
- Plain-language accessibility explanations.
- Regulatory source records.
- PostgreSQL full-text retrieval.
- Standards-based context for supported AI operations.

The database schema also includes pgvector infrastructure for embedding-based retrieval capabilities.

The presence of vector database infrastructure does not imply that every current workflow uses active vector retrieval.

### Supported Standards and References

| Standard | Application |
| :--- | :--- |
| **WCAG 2.1** | Website accessibility analysis and applicable accessibility criteria |
| **WCAG 2.2** | Updated web accessibility criteria and accessibility-oriented HTML outputs |
| **PDF/UA — ISO 14289** | Tagged PDF structures, logical reading order, headings, and tables |
| **OOXML — ISO/IEC 29500** | Semantic Word document structures, headings, lists, and tables |

### Official References

- [W3C Web Content Accessibility Guidelines 2.1](https://www.w3.org/TR/WCAG21/)
- [W3C Web Content Accessibility Guidelines 2.2](https://www.w3.org/TR/WCAG22/)
- [W3C Web Accessibility Initiative](https://www.w3.org/WAI/)
- [W3C Understanding WCAG 2.2](https://www.w3.org/WAI/WCAG22/Understanding/)
- [PDF Association](https://pdfa.org/)

The knowledge base provides standards context where integrated into application workflows. Independent evaluation remains necessary to establish complete accessibility conformance.

---

## Technical Architecture

```mermaid
flowchart TD
    U[User] --> UI[Next.js and React Application]

    subgraph Client["Client Layer"]
        UI
        CARBON[IBM Carbon Design System]
        READER[Universal Reader Interface]
        EDITOR[Word-like Document Editor]
        TTS[Web Speech API]
    end

    UI --> CARBON
    UI --> READER
    UI --> EDITOR
    READER --> TTS

    subgraph API["Application API Layer"]
        W[Website Auditor API]
        D[Document Remediation API]
        I[Image Accessibility API]
        R[Universal Reader API]
        DASH[Dashboard and Audit APIs]
    end

    UI --> W
    UI --> D
    UI --> I
    UI --> R
    UI --> DASH

    subgraph Processing["Deterministic Processing Layer"]
        WA[Playwright, axe-core, Cheerio]
        DA[pdf2json, mammoth, PDF Processing]
        IA[Tesseract.js and Sharp]
        RA[Webpage and Document Extraction]
    end

    W --> WA
    D --> DA
    I --> IA
    R --> RA

    subgraph AI["AI and Knowledge Layer"]
        KB[Accessibility Knowledge Base]
        ROUTER[Hybrid AI Router]
        GRANITE[IBM Granite via watsonx.ai]
        GPT[GPT Text and Multimodal Inference]
        IMG[GPT Image 2.5 Sunburst]
    end

    WA --> KB
    DA --> KB
    IA --> KB
    RA --> KB

    DA --> ROUTER
    IA --> ROUTER
    RA --> ROUTER

    KB -. Relevant Context .-> ROUTER

    ROUTER --> GRANITE
    ROUTER --> GPT
    IA --> IMG

    subgraph Review["Human Review Layer"]
        HR[Interactive Review and Editing]
        OUT[Accessible Outputs]
    end

    DA --> HR
    IA --> HR
    ROUTER --> HR
    HR --> OUT

    subgraph Storage["Authentication and Persistence"]
        AUTH[Auth0]
        DB[(Supabase PostgreSQL)]
    end

    UI --> AUTH
    WA --> DB
    HR --> DB
    DASH --> DB
    KB --> DB
    ROUTER -->|Usage Logs| DB
```

The architecture represents the application's principal processing layers. Individual requests follow different paths depending on the selected feature and input.

### Architecture Breakdown

#### Application Layer

Next.js 16, React 19, and TypeScript provide the full-stack application architecture.

IBM Carbon Design System and Tailwind CSS support consistent, accessibility-oriented interfaces.

#### Deterministic Processing Layer

Specialized processing libraries handle webpage rendering, accessibility testing, document extraction, OCR, image analysis, and structural reconstruction.

#### AI Inference Layer

IBM Granite through watsonx.ai and GPT provide complementary inference capabilities through configurable provider routing.

#### Standards Knowledge Layer

Verified accessibility criteria, rule mappings, and relevant regulatory context provide standards-informed processing where integrated.

#### Human Review Layer

Interactive editing interfaces allow users to review and refine generated documents, descriptions, and accessibility-oriented outputs.

#### Authentication and Persistence Layer

Auth0 manages user authentication, while Supabase PostgreSQL supports persistent application records, accessibility knowledge, and AI usage logs.

---

## What Makes EquiRead Different

### Deterministic Accessibility Testing Combined with Generative AI

EquiRead separates automatically detectable accessibility violations from AI-assisted interpretation and remediation.

This reduces dependence on purely generative accessibility assessments.

### Detection to Remediation

Rather than limiting users to accessibility violation reports, EquiRead provides remediation guidance, editable document structures, alternative text, and supplementary accessible visual representations.

### Content-Preserving Simplification

EquiRead is designed to simplify information without intentionally replacing the original source with a short summary.

Section-by-section transformation aims to preserve essential facts, figures, links, deadlines, and contextual meaning.

### Interactive Website Synchronization

The Universal Reader connects the original webpage representation with an accessible reading pane.

Users can select supported content, synchronize highlighted elements, navigate corresponding sections, and activate Text-to-Speech.

### Human-in-the-Loop Editing

Generated outputs are not treated as unquestionable final results.

Users can review, edit, and refine document structures, alternative text, and accessible outputs before use.

### Unified Accessibility Ecosystem

Website auditing, document remediation, visual accessibility, and personalized reading are integrated into a single application rather than distributed across separate tools.

---

## AI for Good — Real-World Impact

EquiRead addresses equitable access to digital information.

### Target Communities

- Individuals with dyslexia and other reading difficulties.
- Individuals with cognitive accessibility needs.
- Individuals with low vision and other visual accessibility needs.
- Students accessing educational materials.
- Educators preparing digital resources.
- Accessibility engineers and practitioners.
- Organizations publishing public-facing digital information.

### Example Use Cases

| User | Use Case |
| :--- | :--- |
| **Student** | Convert a complex educational webpage into an easier-to-read experience |
| **Educator** | Restructure a document into semantic headings, lists, and accessible tables |
| **Individual with Dyslexia** | Customize typography, reading complexity, spacing, and Text-to-Speech |
| **Content Publisher** | Identify accessibility barriers and review remediation recommendations |
| **Individual Accessing Visual Information** | Obtain descriptions and structured data from charts and diagrams |
| **Accessibility Practitioner** | Review accessibility findings and manually refine generated outputs |

### Intended Outcomes

- Improved independent access to digital information.
- Reduced friction in accessibility remediation.
- Improved readability and comprehension.
- More understandable visual information.
- Greater user control over content presentation.
- Improved accessibility awareness among content publishers.

These are intended benefits rather than measured user-study outcomes.

EquiRead does not claim independently established user-impact statistics or formal accessibility certification without supporting evaluation.

---

## Responsible AI and Accessibility

EquiRead combines deterministic accessibility processing, standards-informed AI, and human oversight.

### Responsible AI Principles

| Principle | Implementation Approach |
| :--- | :--- |
| **Human Oversight** | Users can review and modify generated accessibility outputs |
| **Deterministic Verification** | Specialized accessibility engines identify automatically detectable violations |
| **Standards Grounding** | Relevant accessibility knowledge provides context for supported operations |
| **Content Preservation** | Section-based transformations aim to retain essential information |
| **User Autonomy** | Personalized reading controls allow users to adapt their experience |
| **Transparency** | Automated accessibility findings and AI outputs have acknowledged limitations |
| **Controlled Access** | Auth0 and Supabase support authenticated application workflows |
| **Provider Traceability** | AI usage logging records provider, model, request type, and token consumption where applicable |

### Human Review

AI-generated outputs may contain inaccuracies, omissions, or unsupported interpretations.

Users should review important information, particularly:

- Numerical values.
- Dates and deadlines.
- Chart data.
- Legal or regulatory information.
- Alternative-text descriptions.
- Document reading order.
- Accessibility remediation recommendations.

### Accessibility Conformance Disclaimer

EquiRead is designed to assist accessibility analysis and remediation.

Automated website accessibility scans, AI-generated descriptions, and accessibility-oriented document exports do not independently establish formal WCAG or PDF/UA conformance.

Comprehensive manual evaluation and independent validation remain necessary where formal accessibility conformance is required.

---

## Evaluation and Validation

EquiRead incorporates deterministic accessibility checks, verified standards records, editable outputs, and selected content-preservation safeguards.

Further evaluation is required to establish reliability across representative real-world inputs.

| Workflow | Evaluation Metrics |
| :--- | :--- |
| **Website Auditor** | Violation detection precision, recall, and rendered versus static scan coverage |
| **Document Remediation** | Reading order accuracy, heading structure, table reconstruction, and source information preservation |
| **PDF Export** | Independent PDF/UA structural validation |
| **Image Accessibility** | OCR accuracy, chart data fidelity, alternative-text relevance, and contrast improvement |
| **Universal Reader** | Readability improvement, numerical accuracy, factual preservation, and link retention |
| **Website Synchronization** | Element-matching accuracy and interaction reliability |
| **AI Infrastructure** | Provider usage, fallback frequency, processing latency, and inference cost |
| **Application Accessibility** | Keyboard navigation, screen-reader interoperability, contrast, focus order, and zoom/reflow behavior |

### Current Validation Status

The repository includes application-level accessibility checks and processing safeguards.

A comprehensive published benchmark dataset, automated testing suite, independent conformance evaluation, and user-study results are additional validation work.

No unsupported benchmark accuracy percentages are claimed.

---

## Technology Stack

| Category | Technology | Purpose |
| :--- | :--- | :--- |
| **AI Development** | IBM Bob | Planning, agentic implementation, execution, and iterative development |
| **Frontend Framework** | Next.js 16 | Full-stack application framework |
| **UI Framework** | React 19 | Interactive application interfaces |
| **Design System** | IBM Carbon Design System | Accessibility-oriented application components |
| **Styling** | Tailwind CSS v4 | Responsive interface styling |
| **Programming Language** | TypeScript | Type-safe application development |
| **AI Models** | IBM Granite | Eligible text inference through watsonx.ai |
| **AI Infrastructure** | IBM watsonx.ai | IBM model hosting and inference |
| **AI Models** | GPT | Complementary text and multimodal processing |
| **Image Generation** | GPT Image 2.5 Sunburst | Supplementary visual remediation |
| **Browser Automation** | Playwright | Dynamic webpage rendering |
| **Accessibility Testing** | axe-core | Deterministic automated accessibility testing |
| **HTML Processing** | Cheerio | HTML extraction and analysis |
| **PDF Processing** | pdf2json, pdf-parse | PDF content extraction |
| **PDF Generation** | pdf-lib | Structured PDF creation |
| **Word Processing** | mammoth, docx | DOCX extraction and generation |
| **OCR** | Tesseract.js | Text extraction from visual media |
| **Image Processing** | Sharp | Image analysis and manipulation |
| **Speech** | Web Speech API | Interactive Text-to-Speech |
| **Database** | Supabase PostgreSQL | Application data and persistent records |
| **Vector Infrastructure** | pgvector | Embedding-based database infrastructure |
| **Authentication** | Auth0 | Authentication and session management |
| **Deployment** | Vercel | Web application hosting |

---

## Getting Started

### Prerequisites

- Node.js version supported by the installed Next.js and dependency versions.
- npm.
- Supabase account.
- Auth0 account.
- IBM Cloud and watsonx.ai credentials.
- GPT API credentials.
- Playwright-compatible browser environment.

### 1. Clone the Repository

```bash
git clone https://github.com/KaziRahimu123/EquiRead.git
cd EquiRead
```

### 2. Install Dependencies

```bash
npm ci
```

Install the Playwright Chromium browser:

```bash
npx playwright install chromium
```

Linux environments may require additional Playwright system dependencies.

```bash
npx playwright install --with-deps chromium
```

### 3. Configure Environment Variables

Copy the environment template:

```bash
cp .env.example .env.local
```

Configure the Supabase and Auth0 variables included in the existing environment template.

Add the AI configuration variables where required.

#### Supabase Configuration

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
```

#### Auth0 Configuration

```dotenv
AUTH0_DOMAIN=
AUTH0_CLIENT_ID=
AUTH0_CLIENT_SECRET=
AUTH0_SECRET=
APP_BASE_URL=http://localhost:3000
```

Generate an Auth0 session encryption secret:

```bash
openssl rand -hex 32
```

#### IBM watsonx.ai Configuration

```dotenv
WATSONX_API_KEY=
WATSONX_PROJECT_ID=
WATSONX_URL=https://us-south.ml.cloud.ibm.com
WATSONX_MODEL_ID=ibm/granite-4-h-small
WATSONX_API_VERSION=2023-05-29
```

#### Optional IBM Granite Routing Configuration

```dotenv
WATSONX_TEMPERATURE=0
WATSONX_MAX_INPUT_TOKENS=3500
WATSONX_MAX_TOTAL_TOKENS=5000
WATSONX_MAX_TOKENS=1500
WATSONX_MONTHLY_TOKEN_LIMIT=300000
WATSONX_FALLBACK_ENABLED=true
```

#### GPT Configuration

```dotenv
OPENAI_API_KEY=
OPENAI_MODEL=
OPENAI_IMAGE_MODEL=gpt-image-2.5-sunburst
OPENAI_IMAGE_QUALITY=medium
OPENAI_REASONING_EFFORT=low
```

Use valid model identifiers available to your configured provider accounts.

#### Optional Browserbase Configuration

```dotenv
BROWSERBASE_API_KEY=
BROWSERBASE_PROJECT_ID=
```

Browserbase credentials support applicable knowledge-ingestion operations.

Keep all private credentials server-side. Never commit `.env.local`, API keys, service credentials, or application secrets to the repository.

### 4. Configure Supabase

Open the Supabase SQL Editor and run the migrations in the following order:

```text
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_knowledge_base.sql
supabase/migrations/003_wcag_criteria_seed.sql
supabase/migrations/004_audits_auth0_user.sql
```

These migrations configure application records, accessibility knowledge tables, AI usage logs, database policies, and supporting vector database infrastructure.

The repository also includes an optional knowledge-ingestion script:

```text
scripts/ingest-knowledge.ts
```

Review its data sources and credential requirements before running it.

### 5. Configure Auth0

Create or configure a Regular Web Application in Auth0.

For local development, configure:

| Setting | Value |
| :--- | :--- |
| Allowed Callback URLs | `http://localhost:3000/auth/callback` |
| Allowed Logout URLs | `http://localhost:3000` |
| Allowed Web Origins | `http://localhost:3000` |

For production deployment, configure the corresponding production application URLs.

### 6. Start the Application

```bash
npm run dev
```

Open:

[http://localhost:3000](http://localhost:3000)

### 7. Build and Validate

Run the available lint checks:

```bash
npm run lint
```

Create a production build:

```bash
npm run build
```

Start the production server:

```bash
npm start
```

---

## Deployment

EquiRead is deployed using Vercel.

**Live Application:** [https://equiread.vercel.app](https://equiread.vercel.app)

Production deployment requires:

- Configured Supabase database and migrations.
- Configured Auth0 application and production callback URLs.
- IBM watsonx.ai credentials.
- GPT API credentials.
- Supported server-side browser-processing configuration.
- Appropriate request-body, execution-time, and storage limits.

The maximum accepted upload size and processing duration depend on the deployment infrastructure.

---

## Project Structure

```text
EquiRead/
├── public/
│   ├── equiread-banner.png
│   └── Application assets
│
├── scripts/
│   └── ingest-knowledge.ts
│
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── accessibility/
│   │   │   │   ├── website/
│   │   │   │   ├── document/
│   │   │   │   └── image/
│   │   │   ├── reader/
│   │   │   ├── audits/
│   │   │   │   └── recent/
│   │   │   ├── admin/
│   │   │   │   └── findings/
│   │   │   └── health/
│   │   │
│   │   ├── accessibility/
│   │   │   ├── website/
│   │   │   ├── document/
│   │   │   └── image/
│   │   │
│   │   ├── reader/
│   │   ├── dashboard/
│   │   ├── settings/
│   │   ├── about/
│   │   └── auth/
│   │
│   ├── components/
│   │   ├── WordLikeDocumentEditor.tsx
│   │   └── Shared application components
│   │
│   ├── lib/
│   │   ├── ai/
│   │   │   └── router.ts
│   │   ├── audits/
│   │   ├── auth/
│   │   ├── image-remediation/
│   │   ├── knowledge/
│   │   │   ├── citations.ts
│   │   │   ├── retrieval.ts
│   │   │   └── document-compliance.ts
│   │   └── supabase/
│   │
│   ├── types/
│   └── proxy.ts
│
├── supabase/
│   └── migrations/
│       ├── 001_initial_schema.sql
│       ├── 002_knowledge_base.sql
│       ├── 003_wcag_criteria_seed.sql
│       └── 004_audits_auth0_user.sql
│
├── .env.example
├── .gitignore
├── AGENTS.md
├── JUDGE.md
├── package.json
├── package-lock.json
├── next.config.ts
├── tsconfig.json
└── README.md
```

---

## Known Limitations

- Automated accessibility testing cannot evaluate every WCAG success criterion.
- AI-generated content requires human verification for factual accuracy and completeness.
- Complex document layouts may require manual refinement.
- Generated chart descriptions and extracted values require comparison with the original source.
- PDF/UA conformance requires independent validation.
- Website rendering and synchronization depend on source website compatibility.
- OCR performance depends on source image quality.
- Text-to-Speech voices and capabilities depend on browser and operating system support.
- Large uploads and long-running operations are subject to deployment infrastructure limits.
- Comprehensive automated testing and published performance benchmarks remain additional validation work.

---

## Future Improvements

- Expanded automated accessibility testing coverage.
- Independent PDF/UA export validation.
- Comprehensive source-content preservation verification.
- Improved structured chart data validation.
- Expanded accessibility knowledge retrieval.
- More detailed AI provider observability.
- Improved processing scalability for large documents.
- Additional screen-reader compatibility testing.
- Expanded multilingual accessibility support.
- Improved mobile accessibility experiences.
- User-centered accessibility evaluation.

---

## Judge's Quick Guide

For a guided walkthrough of EquiRead's primary workflows, visit:

[Judge's Quick Guide](./JUDGE.md)

### Live Application

[Launch EquiRead](https://equiread.vercel.app)

---

## Acknowledgments

EquiRead was developed for the **IBM AI Builders Challenge North America 2026**, with the objective of demonstrating how AI-assisted engineering, deterministic accessibility processing, and human-centered design can support more equitable access to digital information.

The project incorporates technologies and standards from IBM, the World Wide Web Consortium, and the open-source software ecosystem.

Special acknowledgment to:

- IBM Bob
- IBM Granite
- IBM watsonx.ai
- IBM Carbon Design System
- W3C Web Accessibility Initiative
- Playwright
- axe-core
- Supabase
- Auth0
- Next.js
- Vercel

---

## License

A project license has not yet been specified.

Public repository visibility does not itself grant permission to reuse or redistribute the source code.

---

**EQUIREAD — Accessible by Design.**

*Making digital information more accessible, understandable, and inclusive.*
