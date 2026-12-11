# ⚖️ EquiRead — 90-Second Judge's Guide

Welcome! Follow these 5 quick steps to test **EquiRead** on the live app in under 90 seconds.

---

### Step 1: Open the Live Application
Visit **[YOUR_LIVE_APP_URL](https://equiread.vercel.app/)** and sign in via Auth0 (or watch the **[Demo Video](https://www.youtube.com/watch?v=41Q9-m-ichw)**).

### Step 2: Run a Website Accessibility Audit (`/accessibility/website`)
Enter any live webpage URL (for example, `https://www.citytech.cuny.edu/` or `https://www.ibm.com/us-en`) and run a **WCAG 2.1 / 2.2** audit powered by **Playwright + axe-core**. Inspect element-level barriers, contrast ratios, and remediation guidance.

### Step 3: Remediate a Document (`/accessibility/document`)
Upload a PDF, DOCX, or HTML file (up to **25 MB**). Edit headings, lists, and multi-column tables in the built-in **Word-like Document Editor**, then export **PDF/UA**, **OOXML DOCX**, or **WCAG 2.2 HTML**.

### Step 4: Generate Accessible Images & Alt Text (`/accessibility/image`)
Upload a PNG, JPEG, or WebP image (up to **5 MB**) to run OCR + contrast checks + AI vision and generate descriptive alt text, structured data tables, and remediated **PNG/JPEG (with embedded EXIF/XMP metadata)** or **HTML** exports.

### Step 5: Test Easy-Read Mode & Live Website Sync (`/reader`)
Paste a URL (e.g., `https://www.citytech.cuny.edu/` or `https://www.ibm.com/us-en`), upload a document (up to **25 MB**), or take/upload a photo (up to **5 MB**):
- Switch between **Plain Language**, **Easy Read**, **Very Easy Read**, and **Original Content** in **Reading Settings** and click **Generate**.
- Use the **Side-by-Side Full Website View** (with Zoom `65%–100%` and scroll) — click any element on the website or Easy-Read pane to highlight, sync, and hear it read aloud via **Text-to-Speech**.
- Open `/dashboard` to review all saved website audits, documents, and processed images.
