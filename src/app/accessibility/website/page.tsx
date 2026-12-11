"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  TextInput,
  Button,
  Tile,
  InlineNotification,
  InlineLoading,
  Link,
  CodeSnippet,
  Accordion,
  AccordionItem,
} from "@carbon/react";
import {
  Search,
  CheckmarkFilled,
  Launch,
  Warning,
  InformationFilled,
  Edit,
  Location,
  Renew,
} from "@carbon/icons-react";
import { PageShell } from "@/components/page-shell";
import { Card } from "@/components/card";

// ── Types ─────────────────────────────────────────────────────────────────────

interface FindingCitation {
  criterionNumber: string;
  wcagVersion: string;
  conformanceLevel: string;
  officialSourceUrl: string;
  sectionAnchor: string;
  verified: boolean;
  verificationNote: string | null;
}

interface Finding {
  ruleId: string;
  title: string;
  statusLabel: string;
  plainEnglish: string;
  offendingHtml: string | null;
  suggestedFix: string | null;
  impact: "minor" | "moderate" | "serious" | "critical";
  citation: FindingCitation;
  selector: string | null;
  locationContext: string | null;
  lineNumber: number | null;
  elementSummary: string | null;
  sourceUrl?: string | null;
  visualPreviewUrl?: string | null;
}

interface ScannedPageSummary {
  url: string;
  isMainPage: boolean;
  findingCount: number;
  status: "passed" | "issues_found" | "error";
  error?: string;
}

interface ScanResult {
  url: string;
  level: string;
  wcagVersion: string;
  conformanceLevel: string;
  overallStatus: string;
  scanMethod: string;
  playwrightErrorMessage?: string | null;
  auditId: string | null;
  scannedPages?: ScannedPageSummary[];
  findings: Finding[];
}

interface PastCheck {
  id: string;
  target_url: string | null;
  audit_type: string;
  created_at: string;
  findings: {
    overallStatus?: string;
    scanMethod?: string;
    scannedPages?: ScannedPageSummary[];
    findings?: Finding[];
  } | null;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const checks = [
  "Text is easy to read against its background colors",
  "Everything works with just a keyboard (no mouse needed)",
  "Screen readers can navigate sections smoothly",
  "Every image has a helpful text description",
  "Buttons and form boxes clearly say what they do",
  "You can always see where your cursor or focus is on the page",
  "Headings and titles follow a clear, logical order",
];

const LEVEL_OPTIONS = [
  {
    id: "level-standard",
    value: "standard",
    title: "Standard Check (Recommended)",
    description: "Covers everyday usability and legal requirements",
    standardText: "WCAG 2.2 Level AA",
    href: "https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/",
  },
  {
    id: "level-strict",
    value: "strict",
    title: "Strict Check",
    description: "Highest level of readability, contrast, and extra support",
    standardText: "WCAG 2.2 Level AAA",
    href: "https://www.w3.org/WAI/standards-guidelines/wcag/",
  },
  {
    id: "level-basic",
    value: "basic",
    title: "Basic Check",
    description: "Essential checks for older websites",
    standardText: "WCAG 2.1 Level AA",
    href: "https://www.w3.org/WAI/standards-guidelines/wcag/new-in-21/",
  },
] as const;

const IMPACT_BADGE_CLASSES: Record<string, string> = {
  critical: "bg-[#ffd7d9] text-[#750e13] border border-[#ff8389]",
  serious: "bg-[#ffd7d9] text-[#750e13] border border-[#ff8389]",
  moderate: "bg-[#ffdbd0] text-[#5e1900] border border-[#ff9c7a]",
  minor: "bg-[#e8daff] text-[#491d8b] border border-[#be95ff]",
};

const LEVEL_LABEL: Record<string, string> = {
  standard: "WCAG 2.2 AA",
  strict: "WCAG 2.2 AAA",
  basic: "WCAG 2.1 AA",
};

function cleanPastedUrl(raw: string): string {
  const trimmed = raw.trim();
  const mdMatch = /^\[[^\]]*\]\((https?:\/\/[^)\s]+)\)$/i.exec(trimmed);
  return mdMatch ? mdMatch[1].trim() : trimmed;
}

function pastRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function fallbackElementLabel(finding: Finding): string | null {
  if (finding.elementSummary) return finding.elementSummary;
  if (!finding.offendingHtml) return null;
  const tagMatch = finding.offendingHtml.match(/^<([a-z0-9-]+)([^>]*)>/i);
  if (!tagMatch) return null;
  const tag = tagMatch[1].toLowerCase();
  const attrs = tagMatch[2] ?? "";
  const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
  if (srcMatch) {
    const file = srcMatch[1].split("/").pop() || srcMatch[1];
    return `${tag}[src="${file}"]`;
  }
  const hrefMatch = attrs.match(/\bhref=["']([^"']+)["']/i);
  if (hrefMatch) {
    return `${tag}[href="${hrefMatch[1].slice(0, 36)}"]`;
  }
  const idMatch = attrs.match(/\bid=["']([^"']+)["']/i);
  if (idMatch) return `${tag}#${idMatch[1]}`;
  return `<${tag}>`;
}

function formatPageDisplayName(pgUrl: string, isMain: boolean): string {
  if (isMain) return "Homepage";
  try {
    const u = new URL(pgUrl);
    const host = u.hostname.toLowerCase();
    if (/youtube\.com|youtu\.be/.test(host) && /embed|watch/i.test(u.pathname)) {
      return "YouTube Video";
    }
    if (/vimeo\.com/.test(host)) {
      return "Vimeo Video";
    }
    if (/google\.com/.test(host) && /maps/i.test(u.pathname)) {
      return "Google Map";
    }

    const segments = u.pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => s.replace(/\.(aspx?|html?|php|jsp)$/i, ""))
      .filter((s) => s && s.toLowerCase() !== "index" && s.toLowerCase() !== "default");

    if (segments[0]?.toLowerCase() === "embed") {
      return "Embedded Media";
    }

    if (segments.length === 0) return u.hostname.replace(/^www\./, "");

    const titleCase = (seg: string) =>
      seg
        .replace(/[-_]+/g, " ")
        .replace(/\b\w/g, (ch) => ch.toUpperCase());

    return segments.map(titleCase).join(" / ");
  } catch {
    return pgUrl;
  }
}

function buildSafeGuidanceHref(citation?: FindingCitation): string {
  const base =
    typeof citation?.officialSourceUrl === "string" &&
    /^https?:\/\//i.test(citation.officialSourceUrl.trim())
      ? citation.officialSourceUrl.trim()
      : "https://www.w3.org/WAI/WCAG22/quickref/";
  const anchor =
    typeof citation?.sectionAnchor === "string"
      ? citation.sectionAnchor.trim()
      : "";
  return `${base}${anchor}`;
}

function isLayoutListSection(finding: Finding): boolean {
  if (finding.ruleId !== "list") return false;
  const combined = `${finding.offendingHtml ?? ""} ${finding.selector ?? ""} ${finding.locationContext ?? ""}`.toLowerCase();
  return /slide|revslider|carousel|owl|hero|banner|slick|swiper|nav|menu|grid|card|gallery|row|tab/.test(combined);
}

function getSimpleTitle(finding: Finding): string {
  if (
    /clickable banner|icon link|icon button|uses list code improperly/i.test(
      finding.title
    )
  ) {
    return finding.title;
  }
  if (isLayoutListSection(finding)) {
    return "Slideshow or grouped section uses list code incorrectly";
  }
  const map: Record<string, string> = {
    "color-contrast": "Text is too hard to read against its background",
    "color-contrast-enhanced": "Text could be clearer against its background",
    "image-alt": "Picture is missing a short description",
    "input-image-alt": "Image button is missing a label",
    "link-name": "Link has no words explaining where it goes",
    "button-name": "Button has no label explaining what it does",
    label: "Form box is missing a name",
    "select-name": "Dropdown menu is missing a name",
    "frame-title": "Embedded video or box is missing a title",
    "target-size": "Button or link is too small to tap easily",
    "meta-viewport": "Page blocks zooming in on phones",
    "heading-order": "Section headings are out of order",
    "page-has-heading-one": "Page is missing a main title",
    "html-has-lang": "Page language is not set",
    "document-title": "Page is missing a browser tab title",
    "svg-img-alt": "Icon or graphic is missing a description",
    list: "List items are not grouped cleanly",
    "label-content-name-mismatch": "Hidden label doesn't match the visible text",
    "nested-interactive": "Two clickable items are stacked inside each other",
    bypass: "Missing a 'Skip to main content' shortcut",
    "landmark-one-main": "Page is missing a main content area",
    region: "Content is outside a named page section",
    "aria-hidden-focus": "Hidden item can still be selected by keyboard",
  };
  if (map[finding.ruleId]) return map[finding.ruleId];
  return finding.title
    .replace(/^Elements must meet (minimum|enhanced) color contrast ratio thresholds$/i, "Text is too hard to read against its background")
    .replace(/^Frames must have an accessible name$/i, "Embedded video or box is missing a title")
    .replace(/^Links must have discernible text$/i, "Link has no words explaining where it goes")
    .replace(/^Buttons must have discernible text$/i, "Button has no label explaining what it does")
    .replace(/^Images must have alternate text$/i, "Picture is missing a short description");
}

function getSimplePriority(impact: Finding["impact"]): {
  label: string;
  tier: "high" | "medium" | "low";
  className: string;
} {
  if (impact === "critical" || impact === "serious") {
    return {
      label: "High Priority",
      tier: "high",
      className: "bg-[#ffd7d9] text-[#750e13] border border-[#ff8389]",
    };
  }
  if (impact === "moderate") {
    return {
      label: "Medium Priority",
      tier: "medium",
      className: "bg-[#ffdbd0] text-[#5e1900] border border-[#ff9c7a]",
    };
  }
  return {
    label: "Low Priority",
    tier: "low",
    className: "bg-[#e8daff] text-[#491d8b] border border-[#be95ff]",
  };
}

function extractVisibleQuote(html: string | null): string | null {
  if (!html) return null;
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || !/[a-z0-9]/i.test(text)) return null;
  return text.length > 55 ? `${text.slice(0, 52)}...` : text;
}

function extractLinkDestination(html: string | null): string | null {
  if (!html) return null;
  const m = /\bhref=["']([^"']+)["']/i.exec(html);
  const href = m?.[1]?.trim() ?? "";
  if (!href || href === "#" || href.startsWith("javascript:")) return null;
  return href.length > 55 ? `${href.slice(0, 52)}...` : href;
}

function extractAriaLabel(html: string | null): string | null {
  if (!html) return null;
  const m = /\baria-label=["']([^"']+)["']/i.exec(html);
  const label = m?.[1]?.trim() ?? "";
  if (!label) return null;
  return label.length > 55 ? `${label.slice(0, 52)}...` : label;
}

function isBannerOrImageLink(finding: Finding): boolean {
  if (finding.ruleId !== "link-name") return false;
  return /<img\b|slide|hero|banner|card|overlay/i.test(
    `${finding.offendingHtml ?? ""} ${finding.selector ?? ""} ${finding.locationContext ?? ""}`
  );
}

function getSimpleWhere(finding: Finding): string {
  const quote = extractVisibleQuote(finding.offendingHtml);
  const linkDest = finding.ruleId === "link-name" ? extractLinkDestination(finding.offendingHtml) : null;
  let loc = (finding.locationContext || "").trim();

  // Strip old repeated "has this issue: ..." tails and raw Rendered DOM selectors
  loc = loc
    .replace(/,?\s*has this issue:.*$/i, "")
    .replace(/^Rendered DOM\s*\([^)]+\)\s*/i, "")
    .replace(/\(\.[a-z0-9_#.:>\s[\]"'=-]+\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (isLayoutListSection(finding)) {
    loc = loc.replace(/bulleted or numbered list/gi, "highlighted slideshow / grouped section");
  }

  if (linkDest && !loc.includes(linkDest.slice(0, 15))) {
    const label = isBannerOrImageLink(finding) ? "clickable banner/image link" : "link";
    loc = loc
      ? loc.replace(/—\s*look at the link\.?$/i, `— look at the ${label} going to "${linkDest}".`)
      : `Look at the ${label} going to "${linkDest}".`;
    if (!loc.includes(linkDest.slice(0, 15))) {
      loc = `${loc} (goes to "${linkDest}")`;
    }
  }

  if (!loc || loc === "Document root") {
    return quote
      ? `Look for the text "${quote}" on this page.`
      : "Look at the main settings or layout of this page.";
  }

  if (quote && !loc.includes(quote.slice(0, 15))) {
    return `${loc} (look for "${quote}")`;
  }
  return loc;
}

function getSimpleWhy(finding: Finding): string {
  if (
    /large clickable banner|is clickable|wraps it inside a <ul>|behind-the-scenes html/i.test(
      finding.plainEnglish
    )
  ) {
    return finding.plainEnglish;
  }
  if (isLayoutListSection(finding)) {
    return "Even though this looks like a banner, slideshow, or grouped section (not a bullet list), the website's behind-the-scenes code wraps it in a list tag with extra boxes inside. That causes screen readers to announce a confusing list.";
  }
  if (finding.ruleId === "link-name") {
    const dest = extractLinkDestination(finding.offendingHtml);
    const destText = dest ? ` (which goes to "${dest}")` : "";
    if (isBannerOrImageLink(finding)) {
      return `This entire banner or image${destText} is clickable like a link, but it has no readable text or screen-reader label explaining where clicking it will take the visitor.`;
    }
    return `This link${destText} has no visible words (for example, it might just be a small icon), so someone listening to the page won't know where clicking it takes them.`;
  }
  if (finding.ruleId === "label-content-name-mismatch") {
    const visible = extractVisibleQuote(finding.offendingHtml);
    const hidden = extractAriaLabel(finding.offendingHtml);
    if (visible && hidden) {
      return `On screen this says "${visible}", but its hidden voice/screen-reader label says "${hidden}". Because they don't match, someone using voice control (saying "Click ${visible}") won't be able to activate it, and screen-reader users hear conflicting words.`;
    }
    return `On screen this says ${visible ? `"${visible}"` : "one thing"}, while its hidden voice/screen-reader label says something different. Because they don't match, voice commands and screen readers get confused.`;
  }
  const map: Record<string, string> = {
    "color-contrast":
      "The words and the background behind them are too close in color. People with weaker eyesight—or anyone reading outside in bright light—will struggle to read it.",
    "color-contrast-enhanced":
      "The words blend in a bit with the background. Making the colors stronger makes reading much easier on the eyes.",
    "image-alt":
      "Blind visitors use a screen reader that reads the page out loud. Without a short description, they only hear 'image' and miss what the picture shows.",
    "link-name":
      "This link has no visible words (for example, it might just be a small icon), so someone listening to the page won't know where clicking it takes them.",
    "button-name":
      "This button has no clear name, so a screen reader just says 'button' without telling the person what will happen if they press it.",
    label:
      "This typing box has no label attached to it, so someone using a screen reader won't know what to type inside.",
    "select-name":
      "This dropdown menu has no label attached to it, so someone using a screen reader won't know what they are choosing.",
    "frame-title":
      "This embedded video or map box has no title, so a screen-reader user won't know what it is.",
    "target-size":
      "This button or link is tiny, making it frustrating to tap with a finger on a phone.",
    "meta-viewport":
      "The page stops people from pinching to zoom in on their phone, which locks out anyone who needs bigger text.",
    "heading-order":
      "The page skips heading sizes (like jumping from a huge title straight to a tiny sub-heading), which makes it harder to skim.",
    "nested-interactive":
      "Two clickable items are stacked inside each other (like a button inside a link), so keyboard and screen-reader users can't tell which one will activate.",
    "landmark-one-main":
      "This page doesn't mark where the main content begins, so keyboard and screen-reader users can't jump straight past the top menus.",
    region:
      "Some content sits outside a labeled page section (like header, main content, or footer), making it harder for screen readers to navigate.",
    bypass:
      "There is no 'Skip to main content' shortcut at the top, so keyboard users have to tab through every menu link on every page.",
    "aria-hidden-focus":
      "This item is hidden from screen readers, yet keyboard users can still tab onto it (or a link inside it) — creating an invisible or confusing stop on the page.",
  };
  if (map[finding.ruleId]) return map[finding.ruleId];
  return finding.plainEnglish
    .replace(/WCAG 2(\.\d)?\s*(AA|AAA)?/gi, "")
    .replace(/contrast ratio thresholds/gi, "readability levels")
    .replace(/\s+/g, " ")
    .trim();
}

function getSimpleFixSteps(finding: Finding): string {
  const raw = (finding.suggestedFix || "").trim();
  if (/^1\.\s+/m.test(raw) && !raw.includes("{")) {
    return raw;
  }
  const quote = extractVisibleQuote(finding.offendingHtml);
  const targetHint = quote ? `"${quote}"` : "this item";

  if (finding.ruleId === "color-contrast" || finding.ruleId === "color-contrast-enhanced") {
    // Strip raw CSS selector blocks and hex color codes like (#1683ad)
    const clean = raw
      .replace(/Option\s*\d+\s*[—-]\s*Update background color:\s*[^\n]+/gi, "")
      .replace(/[a-z0-9_#.:>\s[\]"'=-]+\{[^}]+\}/gi, "")
      .replace(/KB Remediation Guidance:[^\n]*/gi, "")
      .replace(/Current contrast is [^.\n]+\./gi, "")
      .replace(/\s*\(#[0-9a-f]{3,6}\)/gi, "")
      .replace(/\n{2,}/g, "\n")
      .trim();
    if (clean && !clean.includes("{")) {
      return `1. Open your website editor and click on ${targetHint}.\n2. Make the text darker (or the background lighter) so the words stand out clearly.\n${clean}`;
    }
    return `1. Open your website editor and find ${targetHint}.\n2. Make the text darker (like black or dark navy) OR make the background behind it lighter (like pure white) so the words pop out clearly.`;
  }

  if (finding.ruleId === "image-alt" || finding.ruleId === "input-image-alt") {
    return `1. Click this picture in your website editor.\n2. Find the "Alt Text" (or "Image Description") box.\n3. Type 1 short sentence describing what the picture shows.`;
  }

  if (finding.ruleId === "link-name") {
    const dest = extractLinkDestination(finding.offendingHtml);
    const destHint = dest ? ` (going to "${dest}")` : "";
    if (isBannerOrImageLink(finding)) {
      return `1. Click this clickable banner or image${destHint} in your website editor.\n2. Add a short Accessibility Label (or image Alt Text) describing where it takes the visitor (for example, "Learn more about this program").`;
    }
    return `1. Click this link${destHint} in your website editor.\n2. Add clear words explaining where the link goes (for example, "Visit Instagram" or "Apply Now").`;
  }

  if (finding.ruleId === "button-name") {
    return `1. Click this button in your website editor.\n2. Give it a short, clear name (like "Search", "Submit", or "Close Menu").`;
  }

  if (finding.ruleId === "frame-title") {
    return `1. Click this embedded video or box in your website editor.\n2. Add a short title describing what's inside (for example, "Campus Tour Video").`;
  }

  if (finding.ruleId === "label-content-name-mismatch") {
    const hidden = extractAriaLabel(finding.offendingHtml);
    const visibleGoal = quote ? `"${quote}"` : "the exact words shown on screen";
    const hiddenNote = hidden ? ` (currently "${hidden}")` : "";
    return `1. Find ${targetHint} in your website editor or HTML.\n2. Update its hidden label${hiddenNote} so it starts with ${visibleGoal} — or remove the extra hidden label so it uses the visible words directly.`;
  }

  if (finding.ruleId === "label" || finding.ruleId === "select-name") {
    return `1. Click this form box or dropdown in your website editor.\n2. Add a clear visible label (like "Email Address" or "Choose Major") and connect it to the field.`;
  }

  if (finding.ruleId === "target-size") {
    return `1. Click ${targetHint} in your website editor.\n2. Increase its padding or button size so it is at least 24×24px and easy to tap on a phone.`;
  }

  if (finding.ruleId === "heading-order") {
    return `1. Check your section headings from top to bottom.\n2. Use heading levels in order (Main Title -> Section Heading -> Sub-heading) without skipping levels.`;
  }

  if (finding.ruleId === "nested-interactive") {
    return `1. Find ${targetHint} in your website editor or HTML.\n2. Separate the two clickable items so one button or link is not placed inside another.`;
  }

  if (finding.ruleId === "aria-hidden-focus") {
    return `1. Find this card or image link in your website editor.\n2. Either make it visible to screen readers (remove aria-hidden="true"), OR if it is a duplicate link (like a photo above a text link), disable keyboard tabbing on the duplicate (tabindex="-1") so keyboard users aren't trapped on an invisible element.`;
  }

  if (finding.ruleId === "meta-viewport") {
    return `1. Open your page settings or HTML <head> template.\n2. Remove "user-scalable=no" and any "maximum-scale=1" limit so visitors can pinch-to-zoom on phones.`;
  }

  if (finding.ruleId === "landmark-one-main" || finding.ruleId === "region") {
    return `1. Open your page layout template.\n2. Wrap the primary body of the page inside a Main Content region (<main>) so screen readers can jump straight to it.`;
  }

  if (finding.ruleId === "bypass") {
    return `1. Open your site header template.\n2. Add a "Skip to main content" link as the first link at the top of the page.`;
  }

  if (finding.ruleId === "page-has-heading-one") {
    return `1. Open this page in your editor.\n2. Add one clear Main Title (Heading 1) at the top of the page content.`;
  }

  if (finding.ruleId === "document-title") {
    return `1. Open your page settings.\n2. Add a short, descriptive Page Title (shown in the browser tab).`;
  }

  if (finding.ruleId === "html-has-lang") {
    return `1. Open your site's base HTML template.\n2. Set the page language (for example, lang="en" for English).`;
  }

  if (isLayoutListSection(finding)) {
    return `1. Open this slideshow or grouped section in your website editor.\n2. Ask your developer to change its outer wrapper from a list (<ul>) to a regular section box (<div>), or keep only proper list items directly inside it.`;
  }

  if (finding.ruleId === "list" || finding.ruleId === "listitem") {
    return `1. Open this bulleted or numbered list in your website editor.\n2. Make sure every item inside it is a proper list item rather than loose text or extra boxes.`;
  }

  return raw
    .replace(/KB Remediation Guidance:\s*/gi, "")
    .replace(/[a-z0-9_#.:>\s[\]"'=-]+\{[^}]+\}/gi, "")
    .trim();
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function WebsiteAccessibilityPage() {
  const [url, setUrl] = useState("");
  const [level, setLevel] = useState<string>("standard");
  const [includeEmbeddedLinks, setIncludeEmbeddedLinks] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [expandedPages, setExpandedPages] = useState<Record<string, boolean>>({});
  const [editedFixes, setEditedFixes] = useState<Record<string, string>>({});
  const [editingFixNote, setEditingFixNote] = useState<Record<string, boolean>>({});
  const [showTechDetails, setShowTechDetails] = useState<Record<string, boolean>>({});
  const [scanStageIndex, setScanStageIndex] = useState<number>(0);
  const [zoomedSpotlight, setZoomedSpotlight] = useState<{ src: string; title: string } | null>(null);
  const [pastChecks, setPastChecks] = useState<PastCheck[]>([]);

  const scanStages = includeEmbeddedLinks
    ? [
        "Scanning the main page and loading its layout…",
        "Checking text contrast, images, buttons, and links…",
        "Scanning linked pages and embedded sections…",
        "Flagging accessibility issues and capturing visual spotlights…",
        "Writing plain-English steps and recommending fixes…",
        "Finalizing and organizing your results…",
      ]
    : [
        "Scanning the page and loading its layout…",
        "Checking text contrast, images, buttons, and links…",
        "Flagging accessibility issues and capturing visual spotlights…",
        "Writing plain-English steps and recommending fixes…",
        "Finalizing and organizing your results…",
      ];

  useEffect(() => {
    if (!loading) {
      setScanStageIndex(0);
      return;
    }
    setScanStageIndex(0);
    const id = window.setInterval(() => {
      setScanStageIndex((prev) =>
        prev < scanStages.length - 1 ? prev + 1 : prev
      );
    }, 2800);
    return () => window.clearInterval(id);
  }, [loading, scanStages.length]);
  const [pastLoading, setPastLoading] = useState(false);
  const [pastError, setPastError] = useState(false);
  const appliedQueryAuditRef = useRef(false);

  const restorePastCheck = useCallback(async (check: PastCheck) => {
    let fullCheck = check;
    try {
      const res = await fetch(
        `/api/audits/recent?id=${encodeURIComponent(check.id)}`
      );
      if (res.ok) {
        const data = (await res.json()) as { audit?: PastCheck };
        if (data.audit?.findings) {
          fullCheck = data.audit;
        }
      }
    } catch {
      // Fall back to lightweight check if full fetch fails
    }

    if (!fullCheck.findings) return;
    setUrl(fullCheck.target_url ?? "");
    setLevel(fullCheck.audit_type ?? "standard");
    setEditedFixes({});
    setError(null);
    setExpandedPages({});
    setResult({
      url: fullCheck.target_url ?? "",
      level: fullCheck.audit_type,
      wcagVersion: fullCheck.audit_type === "basic" ? "2.1" : "2.2",
      conformanceLevel: fullCheck.audit_type === "strict" ? "AAA" : "AA",
      overallStatus: fullCheck.findings.overallStatus ?? "",
      scanMethod: fullCheck.findings.scanMethod ?? "saved",
      playwrightErrorMessage: null,
      auditId: fullCheck.id,
      scannedPages: fullCheck.findings.scannedPages,
      findings: fullCheck.findings.findings ?? [],
    });
    document.getElementById("results-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const loadPastChecks = useCallback(async () => {
    setPastLoading(true);
    setPastError(false);

    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 12_000);
      try {
        const res = await fetch("/api/audits/recent", {
          signal: controller.signal,
          cache: "no-store",
        });
        window.clearTimeout(timer);
        if (!res.ok) {
          if (res.status === 401) {
            setPastLoading(false);
            return;
          }
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { audits: PastCheck[] };
        const audits = data.audits ?? [];
        setPastChecks(audits);
        setPastError(false);

        if (!appliedQueryAuditRef.current && typeof window !== "undefined") {
          const targetId = new URLSearchParams(window.location.search).get("auditId");
          if (targetId) {
            const match = audits.find((a) => a.id === targetId);
            if (match) {
              appliedQueryAuditRef.current = true;
              void restorePastCheck(match);
            }
          }
        }
        setPastLoading(false);
        return;
      } catch {
        window.clearTimeout(timer);
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        }
      }
    }

    setPastError(true);
    setPastLoading(false);
  }, [restorePastCheck]);

  useEffect(() => {
    void loadPastChecks();
  }, [loadPastChecks]);

  function handleStartOver() {
    setUrl("");
    setLevel("standard");
    setIncludeEmbeddedLinks(true);
    setResult(null);
    setExpandedPages({});
    setError(null);
    setEditedFixes({});
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/accessibility/website");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedUrl = cleanPastedUrl(url);
    if (!cleanedUrl) return;
    setUrl(cleanedUrl);

    setLoading(true);
    setError(null);
    setResult(null);
    setEditedFixes({});

    try {
      const res = await fetch("/api/accessibility/website", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: cleanedUrl, level, includeEmbeddedLinks }),
      });

      if (!res.ok) {
        const rawText = await res.text();
        let errMsg = `Server error ${res.status}`;
        try {
          const parsed = JSON.parse(rawText) as { error?: string };
          if (parsed.error) errMsg = parsed.error;
        } catch {
          if (rawText.trim()) errMsg = `Server error ${res.status}: ${rawText.slice(0, 140)}`;
        }
        throw new Error(errMsg);
      }

      const data = (await res.json()) as ScanResult;
      setExpandedPages({});
      setResult(data);
      void loadPastChecks();
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageShell
      title="Check a Website"
      description="Paste any web address below to see how easy it is for everyone to read, navigate, and use — plus clear steps to fix any issues."
      badge="Website Check"
      badgeVariant="blue"
    >
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Test a Webpage">
            <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
              <TextInput
                id="audit-url"
                type="text"
                labelText="Website Address (URL)"
                placeholder="https://example.com"
                helperText="Paste the link to the page you want us to check."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData("text");
                  const cleaned = cleanPastedUrl(pasted);
                  if (cleaned && cleaned !== pasted.trim()) {
                    e.preventDefault();
                    setUrl(cleaned);
                  }
                }}
                required
                disabled={loading}
              />

              <fieldset className="flex flex-col gap-3">
                <legend className="text-xs font-normal text-[#525252] mb-1">
                  How thorough should the check be?
                </legend>
                {LEVEL_OPTIONS.map((opt) => {
                  const isSelected = level === opt.value;
                  return (
                    <div key={opt.id} className="flex flex-col">
                      <label
                        htmlFor={opt.id}
                        className="flex items-start gap-2.5 cursor-pointer text-sm text-[#161616]"
                      >
                        <input
                          id={opt.id}
                          type="radio"
                          name="check-level"
                          value={opt.value}
                          checked={isSelected}
                          disabled={loading}
                          onChange={() => setLevel(opt.value)}
                          className="mt-1 h-4 w-4 accent-[#0f62fe] cursor-pointer"
                        />
                        <span>
                          <span className="font-medium">{opt.title}</span> —{" "}
                          {opt.description}
                        </span>
                      </label>
                      <p className="ml-6 mt-0.5 text-xs text-[#525252]">
                        Standard:{" "}
                        <Link
                          href={opt.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          renderIcon={Launch}
                          inline
                        >
                          {opt.standardText}
                        </Link>
                      </p>
                    </div>
                  );
                })}
              </fieldset>

              <label
                htmlFor="include-embedded-links"
                className="flex items-start gap-2.5 cursor-pointer text-sm text-[#161616]"
              >
                <input
                  id="include-embedded-links"
                  type="checkbox"
                  checked={includeEmbeddedLinks}
                  disabled={loading}
                  onChange={(e) => setIncludeEmbeddedLinks(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#0f62fe] cursor-pointer"
                />
                <span>
                  <span className="font-medium">
                    Also check embedded same-site links
                  </span>{" "}
                  — Scans embedded iframes, linked pages, and links embedded
                  inside them (up to 32 same-site pages) against the selected
                  WCAG standard.
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="submit"
                  kind="primary"
                  size="lg"
                  renderIcon={Search}
                  disabled={loading || !url.trim()}
                >
                  {loading ? "Scanning…" : "Check Website"}
                </Button>
                {(url || result || error) && (
                  <Button
                    type="button"
                    kind="ghost"
                    size="lg"
                    renderIcon={Renew}
                    disabled={loading}
                    onClick={handleStartOver}
                  >
                    Start Over
                  </Button>
                )}
              </div>
            </form>
          </Card>

          {/* Results panel */}
          <Tile id="results-panel" className="min-w-0 border border-[#e0e0e0] bg-[#ffffff]">
            <h2 className="text-base font-semibold text-[#161616]">Your Results</h2>

            {/* Idle state */}
            {!loading && !error && !result && (
              <div className="mt-3">
                <InlineNotification
                  kind="info"
                  title="Ready when you are:"
                  subtitle="Paste a website link above and click Check Website to see what works well and what needs fixing."
                  lowContrast
                  hideCloseButton
                />
              </div>
            )}

            {/* Loading state */}
            {loading && (
              <div className="mt-4 flex flex-col gap-2">
                <InlineLoading
                  description={
                    scanStages[Math.min(scanStageIndex, scanStages.length - 1)]
                  }
                />
                <p className="text-xs text-[#525252] pl-7">
                  Step {Math.min(scanStageIndex + 1, scanStages.length)} of{" "}
                  {scanStages.length}
                </p>
              </div>
            )}

            {/* Error state */}
            {!loading && error && (
              <div className="mt-3">
                <InlineNotification
                  kind="error"
                  title="Scan failed:"
                  subtitle={error}
                  lowContrast
                  hideCloseButton
                />
              </div>
            )}

            {/* Success state */}
            {!loading && result && (
              <div className="mt-4 flex flex-col gap-5">
                {/* Overall status banner */}
                <InlineNotification
                  kind={result.findings.length === 0 ? "success" : "warning"}
                  title={
                    result.findings.length === 0
                      ? "All Clear:"
                      : `Found ${result.findings.length} ${result.findings.length === 1 ? "thing" : "things"} to fix:`
                  }
                  subtitle={
                    result.findings.length === 0
                      ? "Great news! We didn't find any automatic accessibility problems on this site."
                      : "Click any page below to see simple, step-by-step instructions on what to fix and where to find it."
                  }
                  lowContrast
                  hideCloseButton
                />

                {/* Meta info */}
                <div className="flex flex-wrap gap-2 text-xs text-[#525252]">
                  <span>
                    Website checked:{" "}
                    <span className="font-medium text-[#161616]">
                      {result.url}
                    </span>
                  </span>
                  <span>·</span>
                  <span>
                    Standard:{" "}
                    <span className="font-medium text-[#161616]">
                      WCAG {result.wcagVersion} Level {result.conformanceLevel}
                    </span>
                  </span>
                </div>

                {result.playwrightErrorMessage && (
                  <InlineNotification
                    kind="warning"
                    title="Headless browser fallback reason:"
                    subtitle={result.playwrightErrorMessage}
                    lowContrast
                    hideCloseButton
                  />
                )}

                {/* Issues Organized by Webpage (Collapsible Dropdowns) */}
                {(() => {
                  // Group all findings by page URL, preserving scannedPages order
                  const groupedMap = new Map<string, Finding[]>();
                  if (result.scannedPages && result.scannedPages.length > 0) {
                    for (const pg of result.scannedPages) {
                      groupedMap.set(pg.url, []);
                    }
                  } else {
                    groupedMap.set(result.url, []);
                  }

                  for (const f of result.findings) {
                    const pgUrl = f.sourceUrl || result.url;
                    const arr = groupedMap.get(pgUrl) ?? [];
                    arr.push(f);
                    groupedMap.set(pgUrl, arr);
                  }

                  const pageEntries = Array.from(groupedMap.entries());
                  if (result.findings.length === 0 && pageEntries.length <= 1) {
                    return (
                      <p className="text-sm text-[#525252]">
                        No automated accessibility issues were detected on this page.
                        Manual verification is still recommended for a complete assessment.
                      </p>
                    );
                  }

                  const togglePage = (pgUrl: string) => {
                    setExpandedPages((prev) => ({
                      ...prev,
                      [pgUrl]: !prev[pgUrl],
                    }));
                  };

                  return (
                    <div className="flex flex-col gap-2">
                      <p className="text-xs font-semibold text-[#525252]">
                        Webpages Checked ({pageEntries.length}) — Click any webpage to view its issues &amp; fixes:
                      </p>

                      {pageEntries.map(([pgUrl, pageFindings]) => {
                        const isExpanded = Boolean(expandedPages[pgUrl]);
                        const isMain = pgUrl === result.url;
                        const summaryMeta = result.scannedPages?.find(
                          (p) => p.url === pgUrl
                        );
                        const hasError = summaryMeta?.status === "error";

                        return (
                          <div
                            key={pgUrl}
                            className="border border-[#e0e0e0] bg-[#ffffff] rounded"
                          >
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => togglePage(pgUrl)}
                              className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-xs transition cursor-pointer ${
                                isExpanded
                                  ? "bg-[#edf5ff] border-b border-[#d0e2ff]"
                                  : "bg-[#f4f4f4] hover:bg-[#e8eef7]"
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-[#525252]">
                                  {isExpanded ? "▾" : "▸"}
                                </span>
                                <span
                                  className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${
                                    isMain
                                      ? "bg-[#0f62fe] text-white"
                                      : "bg-[#e0e0e0] text-[#161616]"
                                  }`}
                                >
                                  {formatPageDisplayName(pgUrl, isMain)}
                                </span>
                                <span className="truncate text-[#6f6f6f]">
                                  {pgUrl}
                                </span>
                              </div>
                              <span
                                className={`shrink-0 rounded px-2 py-0.5 font-semibold ${
                                  hasError
                                    ? "bg-[#ffd7d9] text-[#750e13]"
                                    : pageFindings.length === 0
                                      ? "bg-[#defbe6] text-[#0e6027]"
                                      : "bg-[#d0e2ff] text-[#0043ce]"
                                }`}
                              >
                                {hasError
                                  ? "Could not scan"
                                  : pageFindings.length === 0
                                    ? "Passed (0 issues)"
                                    : `${pageFindings.length} issue${pageFindings.length !== 1 ? "s" : ""}`}
                              </span>
                            </button>

                            {isExpanded && (
                              <div className="p-3 bg-[#ffffff]">
                                {pageFindings.length === 0 ? (
                                  <p className="text-xs text-[#525252] py-2 px-1">
                                    {hasError
                                      ? summaryMeta?.error || "This page could not be scanned."
                                      : isMain
                                        ? "No automated accessibility issues were detected on this page."
                                        : "This page was scanned and passed with 0 page-specific issues. (Any shared header, navigation menu, or footer issues are listed once under the first page where they appear.)"}
                                  </p>
                                ) : (
                                  <Accordion>
                                    {pageFindings.map((finding, idx) => {
                      const itemKey = `${pgUrl}-${finding.ruleId}-${idx}`;
                      const simpleTitle = getSimpleTitle(finding);
                      const simplePriority = getSimplePriority(finding.impact);
                      const simpleWhere = getSimpleWhere(finding);
                      const simpleWhy = getSimpleWhy(finding);
                      const simpleFix =
                        editedFixes[`${finding.ruleId}-${idx}`] ??
                        getSimpleFixSteps(finding);
                      const citation = finding.citation;
                      const guidanceHref = buildSafeGuidanceHref(citation);
                      const isTechOpen = Boolean(showTechDetails[itemKey]);
                      const isEditingNote = Boolean(editingFixNote[itemKey]);

                      return (
                        <AccordionItem
                          key={itemKey}
                          title={
                            <span className="flex items-center justify-between gap-3 flex-wrap pr-2">
                              <span className="flex items-center gap-2 min-w-0 flex-wrap">
                                <Warning size={16} className="shrink-0 text-[#da1e28]" />
                                <span className="font-semibold text-[#161616]">
                                  {simpleTitle}
                                </span>
                                <span className="text-xs text-[#525252]">
                                  — {simpleWhere}
                                </span>
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${simplePriority.className}`}
                                >
                                  {simplePriority.label}
                                </span>
                              </span>
                            </span>
                          }
                        >
                          <div className="flex min-w-0 max-w-full flex-col gap-3 pb-2">
                            {/* Visual Spotlight on the Live Website */}
                            {finding.visualPreviewUrl && (
                              <div className="rounded border border-[#ff8389] bg-[#fff1f1] p-3">
                                <p className="text-xs font-semibold uppercase tracking-wide text-[#a2191f] mb-2">
                                  See It on Your Website (Red Box Shows the Problem)
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomedSpotlight({
                                      src: finding.visualPreviewUrl!,
                                      title: `${simpleTitle} — ${simpleWhere}`,
                                    })
                                  }
                                  className="cursor-zoom-in overflow-hidden rounded border border-[#e0e0e0] bg-white shadow-sm hover:opacity-95 transition inline-block"
                                  title="Click to enlarge screenshot"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={finding.visualPreviewUrl}
                                    alt={`Screenshot showing where "${simpleTitle}" occurs on the page`}
                                    className="h-auto w-auto max-h-[260px] max-w-full object-contain bg-white"
                                  />
                                  <span className="block border-t border-[#e0e0e0] bg-[#f8f9fb] py-1 text-[11px] font-medium text-[#0f62fe]">
                                    Click image to zoom in
                                  </span>
                                </button>
                              </div>
                            )}

                            {/* 1. What's Wrong */}
                            <div className="rounded border border-[#e0e0e0] bg-white p-3">
                              <p className="text-xs font-semibold uppercase tracking-wide text-[#525252] mb-1">
                                1. What&apos;s Wrong
                              </p>
                              <p className="text-sm leading-relaxed text-[#161616]">
                                {simpleWhy}
                              </p>
                            </div>

                            {/* 2. Where to Find It */}
                            <div className="rounded border border-[#e0e0e0] bg-[#f8f9fb] p-3">
                              <p className="text-xs font-semibold uppercase tracking-wide text-[#0043ce] mb-1 flex items-center gap-1.5">
                                <Location size={14} className="shrink-0" />
                                2. Where to Find It
                              </p>
                              <p className="text-sm leading-relaxed text-[#161616]">
                                {simpleWhere}
                              </p>
                            </div>

                            {/* 3. How to Fix It */}
                            <div className="rounded border border-[#a7f0ba] bg-[#defbe6]/45 p-3">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <p className="text-xs font-semibold uppercase tracking-wide text-[#0e6027]">
                                  3. How to Fix It
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingFixNote((prev) => ({
                                      ...prev,
                                      [itemKey]: !prev[itemKey],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0f62fe] hover:underline cursor-pointer"
                                >
                                  <Edit size={12} />
                                  {isEditingNote ? "Done editing" : "Edit note"}
                                </button>
                              </div>
                              {isEditingNote ? (
                                <textarea
                                  className="w-full rounded border border-[#c6c6c6] bg-white p-2.5 text-sm text-[#161616] focus:outline-none focus:ring-2 focus:ring-[#0f62fe]"
                                  rows={3}
                                  value={simpleFix}
                                  onChange={(e) =>
                                    setEditedFixes((prev) => ({
                                      ...prev,
                                      [`${finding.ruleId}-${idx}`]: e.target.value,
                                    }))
                                  }
                                  aria-label={`Editable fix for ${simpleTitle}`}
                                />
                              ) : (
                                <p className="text-sm leading-relaxed text-[#161616] whitespace-pre-line">
                                  {simpleFix}
                                </p>
                              )}
                            </div>

                            {/* Optional Developer Details Row */}
                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setShowTechDetails((prev) => ({
                                    ...prev,
                                    [itemKey]: !prev[itemKey],
                                  }))
                                }
                                className="text-xs font-medium text-[#525252] hover:text-[#161616] underline cursor-pointer"
                              >
                                {isTechOpen
                                  ? "Hide developer details"
                                  : "Show developer details (HTML & WCAG rule)"}
                              </button>
                            </div>

                            {/* Optional Developer Details (collapsed by default) */}
                            {isTechOpen && (
                              <div className="mt-1 rounded border border-[#e0e0e0] bg-[#f4f4f4] p-3 flex flex-col gap-3 text-xs">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-[#161616]">
                                    Page URL:
                                  </span>
                                  <span className="text-[#525252] break-all">
                                    {finding.sourceUrl || result.url}
                                  </span>
                                </div>
                                {finding.selector && (
                                  <div className="flex items-center gap-2 min-w-0 max-w-full overflow-x-auto">
                                    <span className="shrink-0 font-semibold text-[#161616]">
                                      CSS Selector:
                                    </span>
                                    <CodeSnippet type="inline" feedback="Copied">
                                      {finding.selector}
                                    </CodeSnippet>
                                  </div>
                                )}
                                {finding.offendingHtml && (
                                  <div>
                                    <p className="font-semibold text-[#161616] mb-1">
                                      Affected HTML:
                                    </p>
                                    <CodeSnippet type="multi" feedback="Copied">
                                      {finding.offendingHtml}
                                    </CodeSnippet>
                                  </div>
                                )}
                                {finding.suggestedFix && (
                                  <div>
                                    <p className="font-semibold text-[#161616] mb-1">
                                      Developer Fix Details (Exact Colors / Code):
                                    </p>
                                    <pre className="whitespace-pre-wrap rounded border border-[#d0d7de] bg-white p-2.5 font-mono text-[11px] text-[#161616]">
                                      {finding.suggestedFix}
                                    </pre>
                                  </div>
                                )}
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[#525252]">
                                    <InformationFilled size={13} className="inline mr-1 text-[#0f62fe]" />
                                    WCAG {citation?.wcagVersion ?? result.wcagVersion} — Criterion{" "}
                                    {citation?.criterionNumber || finding.ruleId} (Level{" "}
                                    {citation?.conformanceLevel || result.conformanceLevel})
                                  </span>
                                  <Link
                                    href={guidanceHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    renderIcon={Launch}
                                    inline
                                  >
                                    Official W3C Guide
                                  </Link>
                                </div>
                              </div>
                            )}
                          </div>
                        </AccordionItem>
                                      );
                                    })}
                                  </Accordion>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </Tile>
        </div>

        <aside className="flex flex-col gap-6">
          <Card title="What We Look For">
            <ul className="mt-2 flex flex-col gap-2.5">
              {checks.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 text-sm text-[#525252]"
                >
                  <CheckmarkFilled
                    size={16}
                    className="mt-0.5 shrink-0 text-[#0f62fe]"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="Past Checks">
            {pastLoading ? (
              <p className="text-sm text-[#525252]">Loading…</p>
            ) : pastError ? (
              <div className="flex items-center justify-between gap-2 text-sm text-[#525252]">
                <span>Could not load past checks.</span>
                <button
                  type="button"
                  onClick={() => void loadPastChecks()}
                  className="text-xs font-medium text-[#0f62fe] underline cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : pastChecks.length === 0 ? (
              <p className="text-sm text-[#525252]">
                Websites you check will show up here so you can revisit them anytime.
              </p>
            ) : (
              <div
                className="max-h-[340px] overflow-y-auto pr-1"
                role="region"
                aria-label="Scrollable list of past checks"
              >
                <ul className="flex flex-col divide-y divide-[#e0e0e0]">
                  {pastChecks.map((check) => {
                    const hasCount = Array.isArray(check.findings?.findings);
                    const count = check.findings?.findings?.length ?? 0;
                    const isActive = result?.auditId === check.id;
                    return (
                      <li key={check.id} className="py-2.5 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => restorePastCheck(check)}
                          className={[
                            "w-full rounded px-2 py-1 text-left transition-colors cursor-pointer",
                            isActive
                              ? "bg-[#d0e2ff]"
                              : "hover:bg-[#f4f4f4]",
                          ].join(" ")}
                          aria-label={`Reload scan for ${check.target_url ?? "unknown URL"}`}
                          aria-pressed={isActive}
                        >
                          <p
                            className="truncate text-xs font-medium text-[#161616]"
                            title={check.target_url ?? ""}
                          >
                            {check.target_url ?? "Unknown URL"}
                          </p>
                          <div className="mt-0.5 flex items-center justify-between gap-1">
                            <span className="text-xs text-[#525252]">
                              {LEVEL_LABEL[check.audit_type] ?? check.audit_type}
                              {" · "}
                              {pastRelativeTime(check.created_at)}
                            </span>
                            {!hasCount ? (
                              <span className="inline-flex items-center rounded bg-[#edf5ff] px-1.5 py-0.5 text-xs font-medium text-[#0043ce]">
                                Open
                              </span>
                            ) : count === 0 ? (
                              <span className="inline-flex items-center rounded bg-[#defbe6] px-1.5 py-0.5 text-xs font-medium text-[#0e6027]">
                                OK
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded bg-[#ffd7d9] px-1.5 py-0.5 text-xs font-medium text-[#750e13]">
                                {count}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </Card>

          <Card title="About Results">
            <p className="text-sm text-[#525252]">
              This is an automatic scan that catches common accessibility issues.
              It can&apos;t catch everything a person would notice, so it&apos;s
              still a good idea to double-check important pages by hand.
            </p>
          </Card>
        </aside>
      </div>

      {zoomedSpotlight && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomedSpotlight.title}
          onClick={() => setZoomedSpotlight(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-white border border-[#e0e0e0] shadow-xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#e0e0e0] bg-[#f4f4f4] px-4 py-3">
              <p className="text-xs font-semibold text-[#161616] truncate">
                {zoomedSpotlight.title}
              </p>
              <button
                type="button"
                onClick={() => setZoomedSpotlight(null)}
                className="border border-[#161616] bg-[#161616] text-white px-3 py-1 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="p-4 bg-[#eef1f5] flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomedSpotlight.src}
                alt={zoomedSpotlight.title}
                className="max-h-[75vh] w-auto max-w-full rounded border border-[#e0e0e0] bg-white shadow"
              />
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}