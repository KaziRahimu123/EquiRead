"use client";

import { useState } from "react";
import { Tag, Link } from "@carbon/react";
import { Launch } from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

type StandardCategoryKey = "websites" | "documents" | "images" | "html";

interface StandardBankItem {
  code: string;
  title: string;
  badgeType: "blue" | "green" | "purple";
  plainMeaning: string;
  howEquiReadHelps: string;
  url: string;
}

const STANDARDS_BANK: Record<
  StandardCategoryKey,
  { label: string; summary: string; items: StandardBankItem[] }
> = {
  websites: {
    label: "Websites",
    summary:
      "Standards EquiRead uses when scanning live webpages and embedded links.",
    items: [
      {
        code: "WCAG 2.2 Level AA",
        title: "Everyday Usability & Legal Standard (Recommended)",
        badgeType: "blue",
        plainMeaning:
          "Ensures text is easy to read against its background (4.5:1+ contrast), every button and link works with a keyboard, and screen readers can navigate cleanly.",
        howEquiReadHelps:
          "Used in Check Website (Standard Check) to detect contrast, missing labels, keyboard traps, and heading order issues with plain-English fixes.",
        url: "https://www.w3.org/TR/WCAG22/",
      },
      {
        code: "WCAG 2.2 Level AAA",
        title: "Strict Readability & Enhanced Contrast",
        badgeType: "purple",
        plainMeaning:
          "The highest bar for visual clarity—requires 7:1+ text contrast, extra spacing, and clearer language for people with low vision or cognitive disabilities.",
        howEquiReadHelps:
          "Used in Check Website (Strict Check) and Easy-Read / Image Contrast remediation.",
        url: "https://www.w3.org/WAI/WCAG22/quickref/",
      },
      {
        code: "WCAG 2.1 Level AA",
        title: "Essential Baseline for Legacy Websites",
        badgeType: "green",
        plainMeaning:
          "Covers core accessibility rules (alt text, keyboard access, forms, and color contrast) widely referenced by ADA Title II and Section 508.",
        howEquiReadHelps:
          "Available in Check Website (Basic Check) for auditing older institutional sites.",
        url: "https://www.w3.org/TR/WCAG21/",
      },
    ],
  },
  documents: {
    label: "Documents (PDF & Word)",
    summary:
      "Standards applied when remediating uploaded PDFs, Word files, and syllabi.",
    items: [
      {
        code: "PDF/UA (ISO 14289-1)",
        title: "Universal Accessibility for PDFs",
        badgeType: "blue",
        plainMeaning:
          "Requires PDFs to carry an invisible structural tag tree (/StructTreeRoot), top-to-bottom reading order, document title, and language so screen readers don't read pages out of order.",
        howEquiReadHelps:
          "EquiRead builds a tagged PDF/UA export with embedded reading order, language metadata (en-US), and clean heading tags.",
        url: "https://pdfa.org/resource/iso-14289-pdfua/",
      },
      {
        code: "WCAG 2.2 AA (Docs)",
        title: "Semantic Headings, Lists & Tables",
        badgeType: "green",
        plainMeaning:
          "Requires logical H1 → H2 → H3 headings, real bulleted lists, and labeled table column headers so assistive tech can jump between sections.",
        howEquiReadHelps:
          "Accessible Docs preserves heading hierarchy, table headers, and brackets/parentheses while verifying every chunk.",
        url: "https://www.w3.org/TR/WCAG22/",
      },
      {
        code: "Word OOXML Semantics",
        title: "Structured Editable Word Documents (.docx)",
        badgeType: "purple",
        plainMeaning:
          "Uses native Word styles (Title, Heading 1–3, Table Header Rows) instead of fake bold/large text so documents stay accessible when edited later.",
        howEquiReadHelps:
          "Download DOCX exports native OOXML heading styles, lists, and accessible table headers.",
        url: "https://support.microsoft.com/en-us/office/make-your-word-documents-accessible-to-people-with-disabilities-d9bf3683-87ac-47ea-b91a-78dcacb3c66d",
      },
    ],
  },
  images: {
    label: "Images & Visuals",
    summary:
      "Standards applied to flyers, charts, diagrams, and educational graphics.",
    items: [
      {
        code: "WCAG 1.1.1",
        title: "Non-text Content (Alt Text & Descriptions)",
        badgeType: "blue",
        plainMeaning:
          "Every meaningful image needs a short summary for screen readers (under 125 characters) plus a full description for complex charts or flyers.",
        howEquiReadHelps:
          "Generates editable short summaries and full plain-language descriptions for every uploaded PNG or JPEG.",
        url: "https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html",
      },
      {
        code: "WCAG 1.4.5",
        title: "Images of Text (Selectable & Editable Text)",
        badgeType: "green",
        plainMeaning:
          "Dates, names, phone numbers, and tables trapped inside image pixels cannot be searched, resized, or read by screen readers without a real text equivalent.",
        howEquiReadHelps:
          "Extracts all visible text and key-value tables into editable fields and semantic HTML alongside the image.",
        url: "https://www.w3.org/WAI/WCAG22/Understanding/images-of-text.html",
      },
      {
        code: "WCAG 1.4.3 & 1.4.11",
        title: "Visual & Non-Text Color Contrast",
        badgeType: "purple",
        plainMeaning:
          "Text inside visuals must have 4.5:1+ contrast, and chart bars, icons, and badges need 3:1+ contrast—without relying on color alone to convey meaning.",
        howEquiReadHelps:
          "Generates a high-contrast After visual and runs an automated visual contrast verification check.",
        url: "https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html",
      },
    ],
  },
  html: {
    label: "HTML & Web Pages",
    summary:
      "Standards built into EquiRead's exported HTML packages and embed code.",
    items: [
      {
        code: "WAI-ARIA 1.2",
        title: "Landmarks & Screen-Reader Regions",
        badgeType: "blue",
        plainMeaning:
          "Uses semantic landmarks (<main>, <section>, <figure>, <figcaption>) and ARIA labels so screen-reader users can jump straight to content.",
        howEquiReadHelps:
          "Every exported HTML file wraps content in <main>, labeled <section> blocks, and accessible <figure> captions.",
        url: "https://www.w3.org/TR/wai-aria-1.2/",
      },
      {
        code: "WCAG 1.3.1 & 1.4.10",
        title: "Semantic Tables & Mobile Reflow",
        badgeType: "green",
        plainMeaning:
          "Tables must use <caption> and <th scope=\"col\"> headers, and pages must reflow cleanly on 320px mobile screens without awkward clipping.",
        howEquiReadHelps:
          "Exported HTML includes table captions, column scopes, and keyboard-scrollable responsive table containers.",
        url: "https://www.w3.org/WAI/WCAG22/Understanding/reflow.html",
      },
      {
        code: "WCAG 3.1.1 & 2.4.2",
        title: "Page Language & Descriptive Title",
        badgeType: "purple",
        plainMeaning:
          "Declares the page language (<html lang=\"en\">) so screen readers use the right voice pronunciation, and sets a clear <title> for browser tabs.",
        howEquiReadHelps:
          "All exported HTML pages and documents automatically include language and title metadata.",
        url: "https://www.w3.org/WAI/WCAG22/Understanding/language-of-page.html",
      },
    ],
  },
};

const stack = [
  "IBM Bob",
  "IBM Carbon Design System",
  "Next.js 16",
  "TypeScript",
  "Tailwind CSS",
  "Supabase",
  "pgvector",
  "Auth0",
  "Vercel",
];

export default function AboutPage() {
  const [selectedStandardCategory, setSelectedStandardCategory] =
    useState<StandardCategoryKey>("websites");
  const activeBank = STANDARDS_BANK[selectedStandardCategory];

  return (
    <PageShell
      title="About EquiRead"
      description="EquiRead was built to close the digital accessibility gap — making every piece of digital content readable, navigable and understandable for everyone."
      badge="Platform"
      badgeVariant="blue"
    >
      <div className="flex flex-col gap-6">
        <Card title="Our Mission">
          <p className="text-sm leading-relaxed text-[#525252]">
            Approximately 1.3 billion people worldwide live with some form of
            disability. Despite accessibility legislation like the{" "}
            <Link
              href="https://www.ada.gov/topics/intro-to-ada/"
              target="_blank"
              rel="noopener noreferrer"
              inline
            >
              ADA
            </Link>
            ,{" "}
            <Link
              href="https://www.section508.gov/"
              target="_blank"
              rel="noopener noreferrer"
              inline
            >
              Section 508
            </Link>{" "}
            and the{" "}
            <Link
              href="https://employment-social-affairs.ec.europa.eu/policies-and-activities/social-protection-social-inclusion/persons-disabilities/union-equality-strategy-rights-persons-disabilities-2021-2030/european-accessibility-act_en"
              target="_blank"
              rel="noopener noreferrer"
              inline
            >
              European Accessibility Act
            </Link>
            , the majority of digital content still fails basic accessibility
            standards.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-[#525252]">
            EquiRead provides individuals and organisations with the tools to
            check, improve and deliver accessible content — without specialist
            accessibility expertise.
          </p>
        </Card>

        <div className="grid gap-6 md:grid-cols-2">
          <Card title="Accessibility First">
            <p className="text-sm leading-relaxed text-[#525252]">
              Every feature is designed with accessibility as a core
              requirement, not an afterthought.
            </p>
          </Card>

          <Card title="Privacy by Default">
            <p className="text-sm leading-relaxed text-[#525252]">
              Your documents and check results are private. Only you — and
              administrators you authorise — can see them.
            </p>
          </Card>

          <Card title="Open Standards">
            <p className="text-sm leading-relaxed text-[#525252]">
              We follow{" "}
              <Link
                href="https://www.w3.org/TR/WCAG22/"
                target="_blank"
                rel="noopener noreferrer"
                renderIcon={Launch}
                inline
              >
                WCAG 2.2
              </Link>
              ,{" "}
              <Link
                href="https://pdfa.org/resource/iso-14289-pdfua/"
                target="_blank"
                rel="noopener noreferrer"
                renderIcon={Launch}
                inline
              >
                PDF/UA (ISO 14289)
              </Link>
              , and{" "}
              <Link
                href="https://www.w3.org/TR/wai-aria/"
                target="_blank"
                rel="noopener noreferrer"
                renderIcon={Launch}
                inline
              >
                WAI-ARIA
              </Link>{" "}
              so our output works reliably with any screen reader or assistive
              technology.
            </p>
          </Card>

          <Card title="AI-Powered Accuracy">
            <p className="text-sm leading-relaxed text-[#525252]">
              We use large language models grounded in accessibility standards
              to generate context-aware improvements and descriptions.
            </p>
          </Card>
        </div>
      </div>

      <div className="mt-6">
        <Card
          title="Accessibility Standards Bank"
          description="Select a content type below to see the 3 core accessibility standards EquiRead follows in plain, easy-to-present language."
        >
          <div
            role="tablist"
            aria-label="Accessibility Standards by Content Type"
            className="flex flex-wrap gap-2 border-b border-[#e0e0e0] pb-3"
          >
            {(Object.keys(STANDARDS_BANK) as StandardCategoryKey[]).map((key) => {
              const isSelected = key === selectedStandardCategory;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedStandardCategory(key)}
                  className={`px-4 py-2 text-xs font-semibold border transition cursor-pointer ${
                    isSelected
                      ? "border-[#0f62fe] bg-[#0f62fe] text-white"
                      : "border-[#c6c6c6] bg-[#f4f4f4] text-[#161616] hover:bg-[#e8eef7]"
                  }`}
                >
                  {STANDARDS_BANK[key].label}
                </button>
              );
            })}
          </div>

          <p className="mt-4 text-xs text-[#525252]">{activeBank.summary}</p>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            {activeBank.items.map((item) => (
              <div
                key={item.code}
                className="border border-[#e0e0e0] bg-[#f8f9fb] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex flex-col gap-2">
                  <div>
                    <Tag type={item.badgeType} size="sm">
                      {item.code}
                    </Tag>
                  </div>
                  <h3 className="text-sm font-semibold text-[#161616]">
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-[#393939]">
                    <strong>What it means:</strong> {item.plainMeaning}
                  </p>
                  <p className="text-xs leading-relaxed text-[#525252]">
                    <strong>In EquiRead:</strong> {item.howEquiReadHelps}
                  </p>
                </div>
                <div className="pt-2 border-t border-[#e0e0e0]">
                  <Link
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    renderIcon={Launch}
                    inline
                  >
                    Official Standard
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="mt-6">
        <Card title="Technology Stack">
          <div className="flex flex-wrap gap-2">
            {stack.map((tech) => (
              <Tag key={tech} type="cool-gray" size="md">
                {tech}
              </Tag>
            ))}
          </div>
        </Card>
      </div>
    </PageShell>
  );
}