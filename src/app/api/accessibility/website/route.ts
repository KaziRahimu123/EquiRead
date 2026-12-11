/**
 * POST /api/accessibility/website
 *
 * Standards-Compliant WCAG 2.2 AA / AAA Website Accessibility Scanner:
 *  - Primary engine: Headless Chromium (Playwright) + Deque `axe-core`
 *  - Secondary browser path: Fetch HTML + render in Chromium via `setContent` + `axe-core`
 *  - Last-resort fallback: Deep Cheerio static DOM audit if browser execution fails.
 */

import https from "node:https";
import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import type { AxeResults } from "axe-core";
import { auth0 } from "@/lib/auth0";
import { launchChromiumBrowser } from "@/lib/browser/launch-chromium";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

type ScanLevel = "basic" | "standard" | "strict";

export interface FindingCitation {
  criterionNumber: string;
  wcagVersion: string;
  conformanceLevel: string;
  officialSourceUrl: string;
  sectionAnchor: string;
  verified: boolean;
  verificationNote: string | null;
}

export interface WebsiteFinding {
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

const VALID_LEVELS: ScanLevel[] = ["basic", "standard", "strict"];

const AXE_TAGS_BY_LEVEL: Record<ScanLevel, string[]> = {
  basic: ["wcag2a", "wcag21a", "wcag2aa"],
  standard: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  strict: [
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
    "wcag22aa",
    "wcag2aaa",
    "best-practice",
  ],
};

function getStatusText(res: { statusText?: unknown } | null | undefined): string {
  if (!res) return "";
  if (typeof res.statusText === "function") {
    return globalThis.String((res.statusText as () => unknown)() ?? "");
  }
  return globalThis.String(res.statusText ?? "");
}

function normalizeUrl(raw: string): string {
  let trimmed = raw.trim();
  const mdMatch = /^\[[^\]]*\]\((https?:\/\/[^)\s]+)\)$/i.exec(trimmed);
  if (mdMatch) {
    trimmed = mdMatch[1].trim();
  }
  if (!trimmed) throw new Error("Please enter a valid webpage URL.");
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const parsed = new URL(withProtocol);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only HTTP and HTTPS URLs are supported.");
  }
  return parsed.toString();
}

function getWcagMetaForLevel(level: ScanLevel): {
  wcagVersion: string;
  conformanceLevel: string;
} {
  if (level === "basic") {
    return { wcagVersion: "2.1", conformanceLevel: "AA" };
  }
  if (level === "strict") {
    return { wcagVersion: "2.2", conformanceLevel: "AAA" };
  }
  return { wcagVersion: "2.2", conformanceLevel: "AA" };
}

function extractCriterionNumber(tags: string[]): string {
  for (const tag of tags) {
    const m = /^wcag(\d)(\d)(\d+)$/i.exec(tag);
    if (m) {
      return `${m[1]}.${m[2]}.${m[3]}`;
    }
  }
  return "1.4.3";
}

function deriveConformanceLevel(
  tags: string[],
  fallbackLevel: ScanLevel
): { wcagVersion: string; conformanceLevel: string } {
  if (tags.some((t) => /aaa$/i.test(t))) {
    return { wcagVersion: "2.2", conformanceLevel: "AAA" };
  }
  if (tags.some((t) => /22aa$/i.test(t))) {
    return { wcagVersion: "2.2", conformanceLevel: "AA" };
  }
  if (tags.some((t) => /aa$/i.test(t))) {
    return { wcagVersion: "2.1", conformanceLevel: "AA" };
  }
  if (tags.some((t) => /a$/i.test(t))) {
    return { wcagVersion: "2.1", conformanceLevel: "A" };
  }
  return getWcagMetaForLevel(fallbackLevel);
}

function buildCitation(
  ruleTitle: string,
  scanLevel: ScanLevel,
  tags: string[] = [],
  helpUrl?: string
): FindingCitation {
  const criterionNumber = extractCriterionNumber(tags);
  const { wcagVersion, conformanceLevel } = deriveConformanceLevel(
    tags,
    scanLevel
  );
  const officialSourceUrl =
    typeof helpUrl === "string" && /^https?:\/\//i.test(helpUrl.trim())
      ? helpUrl.trim()
      : "https://www.w3.org/WAI/WCAG22/quickref/";

  return {
    criterionNumber,
    wcagVersion,
    conformanceLevel,
    officialSourceUrl,
    sectionAnchor: "",
    verified: Boolean(helpUrl),
    verificationNote: helpUrl
      ? `Deque axe-core rule reference: ${ruleTitle}`
      : "Static DOM heuristic rule mapped to official W3C WCAG 2.2 reference.",
  };
}

// ── Color Contrast Solver & Actionable Fix Builder ───────────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function relLuminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(
  c1: [number, number, number],
  c2: [number, number, number]
): number {
  const l1 = relLuminance(c1);
  const l2 = relLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function adjustColorForTargetContrast(
  colorRgb: [number, number, number],
  anchorRgb: [number, number, number],
  targetRatio: number
): { hex: string; ratio: number } | null {
  const anchorLum = relLuminance(anchorRgb);
  const shouldDarken = anchorLum > 0.25;
  for (let step = 1; step <= 100; step++) {
    const t = step / 100;
    const candidate: [number, number, number] = shouldDarken
      ? [colorRgb[0] * (1 - t), colorRgb[1] * (1 - t), colorRgb[2] * (1 - t)]
      : [
          colorRgb[0] + (255 - colorRgb[0]) * t,
          colorRgb[1] + (255 - colorRgb[1]) * t,
          colorRgb[2] + (255 - colorRgb[2]) * t,
        ];
    const ratio = contrastRatio(candidate, anchorRgb);
    if (ratio >= targetRatio) {
      return { hex: rgbToHex(candidate), ratio: Number(ratio.toFixed(2)) };
    }
  }
  return null;
}

function getHumanRuleTitle(ruleId: string, fallbackTitle: string): string {
  const titles: Record<string, string> = {
    "color-contrast": "Text is too hard to read against its background",
    "color-contrast-enhanced": "Text needs stronger contrast for easier reading",
    "image-alt": "Image is missing a text description",
    "link-name": "Link has no readable text",
    "button-name": "Button has no readable label",
    label: "Form box is missing a label",
    "select-name": "Dropdown menu is missing a label",
    "frame-title": "Embedded video or box is missing a title",
    "target-size": "Clickable button or dot is too small to tap",
    "meta-viewport": "Page blocks zooming in on phones",
    "heading-order": "Heading levels are out of order",
    "page-has-heading-one": "Page is missing a main title (Heading 1)",
    "html-has-lang": "Page language is not set",
    "document-title": "Page is missing a browser tab title",
    "svg-img-alt": "Icon or graphic is missing a description",
    list: "List items are not grouped properly",
    "label-content-name-mismatch": "Button's hidden label doesn't match its visible text",
    "nested-interactive": "Clickable items are placed inside each other",
    "aria-required-children": "Interactive widget is missing required parts",
    bypass: "Missing 'Skip to main content' link",
  };
  return titles[ruleId] ?? fallbackTitle;
}

function getPlainEnglishProblem(ruleId: string, fallbackDesc: string): string {
  const map: Record<string, string> = {
    "color-contrast":
      "The text color and background color are too close in brightness, making the words hard to read for people with low vision or on bright screens.",
    "color-contrast-enhanced":
      "The text color and background color could be clearer. Stronger contrast helps readers with low vision read comfortably.",
    "image-alt":
      "This image has no description, so people using screen readers cannot know what the picture shows.",
    "link-name":
      "This link has no words (for example, it is just an icon), so a screen reader cannot tell users where the link goes.",
    "button-name":
      "This button has no readable name, so a screen reader only says 'button' without explaining what it does.",
    label:
      "This form box has no label attached to it, so screen-reader users won't know what to type.",
    "frame-title":
      "This embedded video or box has no title, so screen-reader users don't know what is inside it.",
    "target-size":
      "This clickable button or dot is very small and close to other items, making it hard to tap on a phone.",
    "meta-viewport":
      "This page prevents visitors from pinching to zoom in on phones or tablets, which makes small text hard to read.",
    "heading-order":
      "A heading level was skipped (for example, jumping from a big section title straight to a tiny sub-heading), which confuses screen-reader navigation.",
    "svg-img-alt":
      "This icon or graphic has no text description for screen readers.",
    list:
      "A bulleted or numbered list has extra items inside it that aren't list items, which confuses screen readers.",
    "label-content-name-mismatch":
      "The hidden screen-reader label for this button or link doesn't match the words shown on screen.",
    "nested-interactive":
      "A clickable button or link is placed inside another clickable item, so keyboard and screen-reader users may trigger the wrong action.",
  };
  return map[ruleId] ?? fallbackDesc;
}

function describeColorName(hex: string): string {
  const clean = hex.trim().toLowerCase();
  if (clean === "#ffffff" || clean === "#fff") return `white (${clean})`;
  if (clean === "#000000" || clean === "#000") return `black (${clean})`;
  const rgb = hexToRgb(clean);
  if (!rgb) return clean;
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (max + min) / 2 / 255;

  if (max - min < 18) {
    if (lum > 0.85) return `very light gray (${clean})`;
    if (lum > 0.6) return `light gray (${clean})`;
    if (lum > 0.35) return `medium gray (${clean})`;
    return `dark gray (${clean})`;
  }

  let hueName = "colored";
  if (r >= g && r >= b) {
    hueName = g > b + 35 ? (g > r * 0.75 ? "yellow-orange" : "orange") : b > g + 35 ? "pink-magenta" : "red";
  } else if (g >= r && g >= b) {
    hueName = b > r + 30 ? "teal" : r > b + 30 ? "yellow-green" : "green";
  } else {
    hueName = g > r + 35 ? "blue-teal" : r > g + 35 ? "purple" : "blue";
  }

  const shade = lum > 0.72 ? "light " : lum < 0.32 ? "dark " : "";
  return `${shade}${hueName} (${clean})`;
}

function buildActionableFix(
  ruleId: string,
  title: string,
  failureSummary: string,
  selector: string,
  _offendingHtml: string | null,
  helpUrl: string
): string {
  const cleanSel = selector || ".target-element";

  if (ruleId === "color-contrast" || ruleId === "color-contrast-enhanced") {
    const fgMatch = /foreground color:\s*(#[0-9a-f]{3,6})/i.exec(failureSummary);
    const bgMatch = /background color:\s*(#[0-9a-f]{3,6})/i.exec(failureSummary);
    const ratioMatch = /contrast of\s*([\d.]+)/i.exec(failureSummary);
    const expMatch = /Expected contrast ratio of\s*([\d.]+):1/i.exec(failureSummary);

    const fgHex = fgMatch?.[1] ?? "";
    const bgHex = bgMatch?.[1] ?? "";
    const currentRatio = ratioMatch?.[1] ?? "low";
    const targetRatio = Number(expMatch?.[1] ?? "4.5");

    const fgRgb = fgHex ? hexToRgb(fgHex) : null;
    const bgRgb = bgHex ? hexToRgb(bgHex) : null;

    if (fgRgb && bgRgb) {
      const fgName = describeColorName(fgHex);
      const bgName = describeColorName(bgHex);
      const fixedFg = adjustColorForTargetContrast(fgRgb, bgRgb, targetRatio);
      const fixedBg = adjustColorForTargetContrast(bgRgb, fgRgb, targetRatio);

      const parts = [
        `The ${fgName} text is too hard to read against the ${bgName} background.`,
      ];

      if (fixedFg) {
        parts.push(
          `Easy fix: Change the text color to ${describeColorName(fixedFg.hex)} so the words stand out clearly.`
        );
      }
      if (fixedBg) {
        parts.push(
          `Or: Change the background color behind it to ${describeColorName(fixedBg.hex)}.`
        );
      }

      return parts.join("\n\n");
    }
  }

  if (ruleId === "image-alt" || ruleId === "input-image-alt" || ruleId === "area-alt") {
    return `Open this image in your website editor and write a short, plain description in the "Alt Text" box (for example, "Students walking on campus"). If it is only a decorative graphic, mark it as decorative.`;
  }

  if (ruleId === "link-name") {
    return `Add clear words inside this link explaining where it goes (for example, "Visit Instagram" or "Read more"), or fill in its Accessibility Label in your page editor.`;
  }

  if (ruleId === "button-name") {
    return `Add a short, clear label to this button (for example, "Search" or "Close menu") so screen-reader users know what clicking it will do.`;
  }

  if (ruleId === "label" || ruleId === "select-name") {
    return `Add a visible label next to this box or dropdown (for example, "Email Address" or "Choose Major") so everyone knows what to enter.`;
  }

  if (ruleId === "heading-order") {
    return `Put your headings in order without skipping levels (Heading 1, then Heading 2, then Heading 3). If you only want smaller or larger text, change the font size instead of picking a different heading level.`;
  }

  if (ruleId === "page-has-heading-one") {
    return `Add one main title (Heading 1) at the top of the page describing what the page is about.`;
  }

  if (ruleId === "html-has-lang" || ruleId === "html-lang-valid") {
    return `Set the page's primary language (such as English) in your website settings.`;
  }

  if (ruleId === "document-title") {
    return `Give this webpage a clear Page Title in your website editor so it shows up properly in browser tabs and screen readers.`;
  }

  if (ruleId === "frame-title") {
    return `Add a short title to this embedded video or widget in your embed settings (for example, "Campus Tour Video") so screen-reader users know what it is.`;
  }

  if (ruleId === "landmark-one-main" || ruleId === "region") {
    return `Make sure the main part of your page is inside a Main Content area and your menus are inside a Navigation area in your page template.`;
  }

  if (ruleId === "bypass") {
    return `Add a "Skip to main content" link at the very top of the page so keyboard users can jump straight past the navigation menu.`;
  }

  if (ruleId === "target-size") {
    return `Make this clickable button or slider dot a little larger (at least 24×24 pixels, or add more space around it) so it is easy to tap on a phone.`;
  }

  if (ruleId === "svg-img-alt") {
    return `Add a short text description to this icon or graphic, or mark it as decorative so screen readers skip over it.`;
  }

  if (ruleId === "meta-viewport") {
    return `Turn off zoom-blocking in your mobile/viewport theme settings so visitors on phones can pinch to zoom in on text.`;
  }

  if (ruleId === "label-content-name-mismatch") {
    return `Update the hidden Accessibility Label for this link or button so it starts with the exact same words shown on the screen.`;
  }

  if (ruleId === "list") {
    return `Make sure everything inside this bulleted or numbered list is a proper list item rather than loose text or boxes.`;
  }

  if (ruleId === "nested-interactive") {
    return `Separate these two clickable items so one button or link is not sitting inside another clickable button or link.`;
  }

  return failureSummary
    ? `${failureSummary}`
    : `${title}`;
}

function describeElementPlain(htmlSnippet: string, selector: string): string {
  const snippet = htmlSnippet.trim();
  const tagMatch = /^<([a-z0-9-]+)([^>]*)>/i.exec(snippet);
  const tag = (tagMatch?.[1] ?? "").toLowerCase();
  const attrs = tagMatch?.[2] ?? "";
  const innerText = snippet
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 55);

  if (tag === "img") {
    const alt = /\balt=["']([^"']+)["']/i.exec(attrs)?.[1]?.trim();
    const src = /\bsrc=["']([^"']+)["']/i.exec(attrs)?.[1]?.split("/").pop();
    if (alt) return `image ("${alt.slice(0, 45)}")`;
    if (src) return `image (${src})`;
    return "image";
  }
  if (tag === "a") {
    if (innerText) return `link ("${innerText}")`;
    const href = /\bhref=["']([^"']+)["']/i.exec(attrs)?.[1] ?? "";
    const hasImgOrBanner = /<img\b|slide|hero|banner|card|overlay/i.test(
      `${htmlSnippet} ${selector}`
    );
    const kind = hasImgOrBanner ? "clickable banner/image link" : "link";
    if (href && href !== "#" && !href.startsWith("javascript:")) {
      return `${kind} going to "${href.slice(0, 60)}"`;
    }
    return kind;
  }
  if (tag === "button") {
    if (innerText) return `button ("${innerText}")`;
    const combined = `${attrs} ${selector}`.toLowerCase();
    if (/prev|left/.test(combined)) return "Previous slide button";
    if (/next|right/.test(combined)) return "Next slide button";
    if (/close|dismiss/.test(combined)) return "Close button";
    if (/search/.test(combined)) return "Search button";
    if (/menu|nav|toggle|hamburger/.test(combined)) return "Menu button";
    return "button";
  }
  if (tag === "iframe") {
    const src = /\bsrc=["']([^"']+)["']/i.exec(attrs)?.[1] ?? "";
    if (/youtube|vimeo/i.test(src)) return "embedded video";
    return "embedded frame";
  }
  if (tag === "svg") return "icon or graphic";
  if (tag === "meta") return "mobile zoom setting";
  if (tag === "ul" || tag === "ol") {
    const combined = `${attrs} ${selector}`.toLowerCase();
    if (/slide|carousel|owl|hero|banner|slick|swiper/.test(combined)) {
      return "slideshow / banner section";
    }
    if (/nav|menu|breadcrumb/.test(combined)) {
      return "navigation menu group";
    }
    if (/grid|card|gallery|row|tab/.test(combined)) {
      return "grouped card section";
    }
    return "bulleted or numbered list";
  }
  if (tag === "p") return innerText ? `paragraph ("${innerText}")` : "paragraph";
  if (/^h[1-6]$/.test(tag)) return `heading${innerText ? ` ("${innerText}")` : ""}`;
  if (tag === "input" || tag === "select" || tag === "textarea") {
    return `form box`;
  }
  if (innerText) return `text ("${innerText}")`;
  return `section block`;
}

function formatPageLabel(pageUrl: string, isMainPage: boolean): string {
  if (isMainPage) return "the Homepage";
  try {
    const u = new URL(pageUrl);
    const path = u.pathname === "/" ? "/" : u.pathname.replace(/\/$/, "");
    return `the "${path}" page`;
  } catch {
    return pageUrl;
  }
}

interface NodeLiveContext {
  region: string;
  heading: string;
  visibleText: string;
  href: string;
  width: number;
  height: number;
  pageBand: string;
  iconHint: string;
}

type NodeContextMap = Record<string, NodeLiveContext>;

function formatHumanLocation(opts: {
  pageUrl: string;
  isMainPage: boolean;
  ctx?: NodeLiveContext;
  htmlSnippet: string;
  selector: string;
  issueTitle: string;
}): string {
  const pagePart = formatPageLabel(opts.pageUrl, opts.isMainPage);
  const ctx = opts.ctx;
  const bandPart = ctx?.pageBand ? ` (${ctx.pageBand})` : "";
  const regionPart = ctx?.region ? ` in the ${ctx.region}` : "";
  const headingPart = ctx?.heading
    ? ` under "${ctx.heading.slice(0, 45)}"`
    : "";

  const isBigBanner = (ctx?.width ?? 0) >= 260 && (ctx?.height ?? 0) >= 120;
  let elemPart = describeElementPlain(opts.htmlSnippet, opts.selector);

  if (ctx) {
    if (opts.htmlSnippet.trim().toLowerCase().startsWith("<a")) {
      const destPart =
        ctx.href && ctx.href !== "#" && !ctx.href.startsWith("javascript:")
          ? ` that goes to "${ctx.href.slice(0, 60)}"`
          : "";
      if (isBigBanner) {
        elemPart = `large clickable banner${ctx.visibleText ? ` ("${ctx.visibleText.slice(0, 50)}")` : ""}${destPart}`;
      } else if (ctx.iconHint) {
        elemPart = `${ctx.iconHint} link${destPart}`;
      } else if (ctx.visibleText) {
        elemPart = `link ("${ctx.visibleText.slice(0, 50)}")${destPart}`;
      } else if (destPart) {
        elemPart = `link${destPart}`;
      }
    } else if (opts.htmlSnippet.trim().toLowerCase().startsWith("<button")) {
      if (ctx.iconHint) {
        elemPart = `${ctx.iconHint} button`;
      } else if (ctx.visibleText) {
        elemPart = `button ("${ctx.visibleText.slice(0, 50)}")`;
      }
    } else if (ctx.visibleText && !elemPart.includes('"')) {
      elemPart = `${elemPart} ("${ctx.visibleText.slice(0, 50)}")`;
    }
  }

  return `On ${pagePart}${bandPart}${regionPart}${headingPart} — look at the ${elemPart}.`;
}

function summarizeElementHtml(htmlSnippet: string, selector: string): string {
  const tagMatch = htmlSnippet.match(/^<([a-z0-9-]+)([^>]*)>/i);
  if (!tagMatch) return selector;
  const tag = tagMatch[1].toLowerCase();
  const attrs = tagMatch[2] ?? "";
  const idMatch = attrs.match(/\bid=["']([^"']+)["']/i);
  if (idMatch) return `${tag}#${idMatch[1]}`;
  const altMissing = tag === "img" && !/\balt=/i.test(attrs);
  if (altMissing) return "img (missing alt)";
  return `<${tag}>`;
}

function mapAxeResultsToFindings(
  results: AxeResults,
  scanLevel: ScanLevel,
  pageUrl = "",
  isMainPage = true,
  nodeContexts: NodeContextMap = {}
): WebsiteFinding[] {
  const findings: WebsiteFinding[] = [];

  for (const violation of results.violations) {
    const impact = (violation.impact ?? "moderate") as WebsiteFinding["impact"];
    const statusLabel = `Automated check failed · ${impact}`;
    const citation = buildCitation(
      violation.help,
      scanLevel,
      violation.tags,
      violation.helpUrl
    );

    if (violation.nodes.length === 0) {
      findings.push({
        ruleId: violation.id,
        title: violation.help,
        statusLabel,
        plainEnglish: violation.description,
        offendingHtml: "<html>...</html>",
        suggestedFix: `${violation.help}. See guidance at ${violation.helpUrl}`,
        impact,
        citation,
        selector: "document",
        locationContext: "Document root",
        lineNumber: null,
        elementSummary: "<html>",
      });
      continue;
    }

    violation.nodes.forEach((node) => {
      const selector =
        Array.isArray(node.target) && node.target.length > 0
          ? node.target.map((t) => globalThis.String(t)).join(" > ")
          : "document";
      const snippet = globalThis.String(node.html ?? "").slice(0, 600) || null;
      const failureSummary = globalThis.String(node.failureSummary ?? "")
        .replace(/^Fix (all|any) of the following:\s*/i, "")
        .replace(/\s+/g, " ")
        .trim();

      let actionFix = buildActionableFix(
        violation.id,
        violation.help,
        failureSummary,
        selector,
        snippet,
        violation.helpUrl
      );

      let humanTitle = getHumanRuleTitle(violation.id, violation.help);
      let plainEnglish = getPlainEnglishProblem(
        violation.id,
        violation.description
      );
      const ctx = nodeContexts[selector];
      const isBigBanner = (ctx?.width ?? 0) >= 260 && (ctx?.height ?? 0) >= 120;
      const destText =
        ctx?.href && ctx.href !== "#" && !ctx.href.startsWith("javascript:")
          ? ` (goes to "${ctx.href.slice(0, 60)}")`
          : "";
      const visibleQuote = ctx?.visibleText
        ? ` ("${ctx.visibleText.slice(0, 45)}")`
        : "";

      if (violation.id === "link-name") {
        if (isBigBanner) {
          humanTitle = `Clickable banner${visibleQuote} has no screen-reader label`;
          plainEnglish = `The large clickable banner${visibleQuote}${destText} works like a link, but it has no screen-reader label explaining where clicking it will take blind or low-vision visitors.`;
          actionFix = `1. Open this banner slide${visibleQuote} in your website editor.\n2. Add a clear Accessibility Label (or Alt Text on the banner image) describing where it goes${ctx?.visibleText ? ` (for example, "${ctx.visibleText.slice(0, 45)}")` : ""}.`;
        } else if (ctx?.iconHint) {
          humanTitle = `${ctx.iconHint} link${destText} has no label`;
          plainEnglish = `This ${ctx.iconHint} is clickable${destText}, but has no words or screen-reader label, so someone listening to the page won't know what it opens.`;
          actionFix = `1. Click this ${ctx.iconHint} link${destText} in your website editor.\n2. Add a clear Accessibility Label describing what it opens (for example, "Open ${ctx.iconHint.replace(/ icon$/i, "")}").`;
        } else if (destText || visibleQuote) {
          humanTitle = `Link${visibleQuote || destText} has no screen-reader words`;
          plainEnglish = `This clickable link${destText} has no readable text inside it, so screen readers only announce "link" without telling visitors where it goes.`;
          actionFix = `1. Click this link${destText} in your website editor.\n2. Add clear link words or an Accessibility Label explaining where it takes visitors.`;
        }
      } else if (
        violation.id === "button-name" &&
        (ctx?.iconHint || visibleQuote)
      ) {
        const btnLabel = ctx?.iconHint
          ? `${ctx.iconHint} button`
          : `Button${visibleQuote}`;
        humanTitle = `${btnLabel} has no readable label`;
        actionFix = `1. Click this ${btnLabel} in your website editor.\n2. Give it a short, clear Accessibility Label describing what pressing it does.`;
      } else if (
        violation.id === "list" &&
        (/slide|carousel|owl|hero|banner|revslider|slick|swiper|nav|menu/i.test(
          `${snippet ?? ""} ${selector}`
        ) ||
          isBigBanner)
      ) {
        humanTitle = `Slideshow or grouped section${visibleQuote} uses list code improperly`;
        plainEnglish = `Even though this looks like a banner, slideshow, or menu${visibleQuote} (not a bullet list), its behind-the-scenes HTML wraps it inside a <ul> list tag with extra boxes directly inside it. Screen readers announce a confusing list.`;
        actionFix = `1. Open this slideshow or grouped section${visibleQuote} in your website editor.\n2. Ask your developer to change its outer wrapper from a <ul> list tag to a regular <div> box, or move stray <div> / <script> elements inside proper <li> items.`;
      }

      const humanLocation = pageUrl
        ? formatHumanLocation({
            pageUrl,
            isMainPage,
            ctx,
            htmlSnippet: snippet ?? "",
            selector,
            issueTitle: humanTitle,
          })
        : `Rendered DOM (${selector})`;

      findings.push({
        ruleId: violation.id,
        title: humanTitle,
        statusLabel,
        plainEnglish,
        offendingHtml: snippet,
        suggestedFix: actionFix,
        impact,
        citation,
        selector,
        locationContext: humanLocation,
        lineNumber: null,
        elementSummary: summarizeElementHtml(snippet ?? "", selector),
      });
    });
  }

  const impactRank: Record<WebsiteFinding["impact"], number> = {
    critical: 0,
    serious: 1,
    moderate: 2,
    minor: 3,
  };

  return findings.sort((a, b) => impactRank[a.impact] - impactRank[b.impact]);
}

async function getAxeSource(): Promise<string> {
  const axePkg = await import("axe-core");
  const fs = await import("fs");
  const path = await import("path");

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const axeAny = axePkg as any;
  if (typeof axeAny?.source === "string") return axeAny.source;
  if (typeof axeAny?.default?.source === "string") return axeAny.default.source;

  const directAxePath = path.resolve(
    process.cwd(),
    "node_modules",
    "axe-core",
    "axe.min.js"
  );
  return fs.readFileSync(directAxePath, "utf-8");
}

async function captureElementSpotlights(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  page: any,
  selectors: string[],
  maxCount: number
): Promise<Record<string, string>> {
  const previews: Record<string, string> = {};
  const unique = Array.from(new Set(selectors.filter((s) => s && s !== "document"))).slice(
    0,
    maxCount
  );

  await page
    .evaluate(() => {
      if (!document.getElementById("__eq_instant_reveal")) {
        const st = document.createElement("style");
        st.id = "__eq_instant_reveal";
        st.textContent =
          "*, *::before, *::after { animation-duration: 0.001s !important; animation-delay: 0s !important; transition-duration: 0.001s !important; transition-delay: 0s !important; } .et-waypoint { opacity: 1 !important; }";
        document.head?.appendChild(st);
      }
      document.querySelectorAll(".et-waypoint, [data-aos]").forEach((w) => {
        w.classList.add("et-animated", "aos-animate");
      });
      window.dispatchEvent(new Event("scroll"));
    })
    .catch(() => {});

  for (const sel of unique) {
    try {
      const clip = await page.evaluate(async (s: string) => {
        let el: HTMLElement | null = null;
        try {
          el = document.querySelector(s) as HTMLElement | null;
        } catch {
          // ignore
        }
        if (!el && /^iframe\b/i.test(s) && s.includes(" > ")) {
          try {
            el = document.querySelector(s.split(" > ")[0].trim()) as HTMLElement | null;
          } catch {
            // ignore
          }
        }
        if (!el) return null;

        // 1. Computed-style visibility check
        const cs = window.getComputedStyle(el);
        if (
          cs.display === "none" ||
          cs.visibility === "hidden" ||
          parseFloat(cs.opacity || "1") < 0.05
        ) {
          return null;
        }

        const prevHtmlScroll = document.documentElement.style.scrollBehavior;
        document.documentElement.style.scrollBehavior = "auto";
        el.scrollIntoView({
          behavior: "instant" as ScrollBehavior,
          block: "center",
          inline: "center",
        });

        // Allow lazy-loaded images and scroll-triggered fade-ins to settle
        const imgs = Array.from(el.querySelectorAll("img")) as HTMLImageElement[];
        if (el.tagName.toLowerCase() === "img") {
          imgs.push(el as HTMLImageElement);
        }
        await Promise.race([
          Promise.all(
            imgs.map((img) => {
              if (img.loading === "lazy") img.loading = "eager";
              if (img.complete && img.naturalWidth > 0) return Promise.resolve();
              return new Promise<void>((res) => {
                img.addEventListener("load", () => res(), { once: true });
                img.addEventListener("error", () => res(), { once: true });
              });
            })
          ),
          new Promise<void>((res) => setTimeout(res, 500)),
        ]);
        await new Promise<void>((resolve) =>
          setTimeout(() => requestAnimationFrame(() => resolve()), 250)
        );
        document.documentElement.style.scrollBehavior = prevHtmlScroll;

        const rect = el.getBoundingClientRect();
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        if (
          rect.width < 6 ||
          rect.height < 6 ||
          rect.bottom <= 0 ||
          rect.top >= vh ||
          rect.right <= 0 ||
          rect.left >= vw
        ) {
          return null;
        }

        // 2. Hit-test verification: ensure the element is actually visible at its own coordinates
        // (not covered by a hero banner, sticky header, or hidden behind another layer)
        const clampX = (v: number) => Math.max(1, Math.min(vw - 2, v));
        const clampY = (v: number) => Math.max(1, Math.min(vh - 2, v));
        const samplePoints = [
          [clampX(rect.left + rect.width / 2), clampY(rect.top + rect.height / 2)],
          [clampX(rect.left + Math.min(12, rect.width / 4)), clampY(rect.top + Math.min(12, rect.height / 4))],
          [clampX(rect.right - Math.min(12, rect.width / 4)), clampY(rect.bottom - Math.min(12, rect.height / 4))],
        ];
        const isHitVisible = samplePoints.some(([px, py]) => {
          const hit = document.elementFromPoint(px, py);
          return hit && (hit === el || el!.contains(hit) || hit.contains(el!));
        });
        if (!isHitVisible) {
          return null;
        }

        // 3. Draw a top-most fixed red highlight overlay so overflow:hidden never clips it
        const boxLeft = Math.max(0, rect.left);
        const boxTop = Math.max(0, rect.top);
        const boxRight = Math.min(vw, rect.right);
        const boxBottom = Math.min(vh, rect.bottom);
        const boxW = Math.max(8, boxRight - boxLeft);
        const boxH = Math.max(8, boxBottom - boxTop);

        const overlay = document.createElement("div");
        overlay.id = "__eq_spotlight_overlay";
        overlay.style.position = "fixed";
        overlay.style.left = `${boxLeft}px`;
        overlay.style.top = `${boxTop}px`;
        overlay.style.width = `${boxW}px`;
        overlay.style.height = `${boxH}px`;
        overlay.style.border = "4px solid #da1e28";
        overlay.style.backgroundColor = "transparent";
        overlay.style.boxSizing = "border-box";
        overlay.style.pointerEvents = "none";
        overlay.style.zIndex = "2147483647";
        document.body.appendChild(overlay);

        const padX = boxW > 900 ? 16 : 120;
        const padY = boxH > 400 ? 16 : 70;
        const x = Math.max(0, Math.floor(boxLeft - padX));
        const y = Math.max(0, Math.floor(boxTop - padY));
        const maxW = vw - x;
        const maxH = vh - y;
        const width = Math.max(120, Math.min(maxW, Math.ceil(boxW + padX * 2)));
        const height = Math.max(90, Math.min(maxH, Math.ceil(boxH + padY * 2)));
        return { x, y, width, height };
      }, sel);

      let resolvedClip = clip;
      if (
        !resolvedClip &&
        /^(html|head|meta|title|body)(\b|\[|#|\.)/i.test(sel.trim())
      ) {
        resolvedClip = await page.evaluate(() => {
          window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 800;
          return {
            x: 0,
            y: 0,
            width: Math.min(680, vw),
            height: Math.min(340, vh),
          };
        });
      }

      if (resolvedClip && resolvedClip.width > 10 && resolvedClip.height > 10) {
        const buf = (await page.screenshot({
          clip: resolvedClip,
          type: "jpeg",
          quality: 68,
        })) as Buffer;
        previews[sel] = `data:image/jpeg;base64,${buf.toString("base64")}`;
      }

      await page.evaluate(() => {
        document.getElementById("__eq_spotlight_overlay")?.remove();
      });
    } catch {
      // ignore screenshot errors for hidden/offscreen elements
    }
  }

  await page
    .evaluate(() => {
      document.getElementById("__eq_instant_reveal")?.remove();
    })
    .catch(() => {});

  return previews;
}

async function runPlaywrightAxeScan(
  targetUrl: string,
  level: ScanLevel,
  preFetchedHtml?: string,
  isMainPage = true
): Promise<{ findings: WebsiteFinding[]; html: string }> {
  const axeSource = await getAxeSource();

  const browser = await launchChromiumBrowser();

  try {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      viewport: { width: 1280, height: 800 },
      locale: "en-US",
      extraHTTPHeaders: {
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Upgrade-Insecure-Requests": "1",
      },
    });

    const page = await context.newPage();
    page.setDefaultTimeout(20_000);

    if (preFetchedHtml) {
      await page.setContent(preFetchedHtml, {
        waitUntil: "domcontentloaded",
      });
    } else {
      const response = await page.goto(targetUrl, {
        waitUntil: "domcontentloaded",
        timeout: 20_000,
      });

      if (response && response.status() >= 400) {
        const statusText = getStatusText(response);
        throw new Error(
          statusText
            ? `Target URL returned HTTP ${response.status()} (${statusText}).`
            : `Target URL returned HTTP ${response.status()}.`
        );
      }

      await Promise.race([
        page.waitForLoadState("networkidle", { timeout: 5_000 }),
        new Promise((resolve) => setTimeout(resolve, 2_000)),
      ]).catch(() => {});
    }

    await page.addScriptTag({ content: axeSource });

    const tags = AXE_TAGS_BY_LEVEL[level];
    const { axeResults, nodeContexts } = await page.evaluate(async (runTags: string[]) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const axe = (window as any).axe;
      const res = await axe.run(document, {
        iframes: true,
        runOnly: {
          type: "tag",
          values: runTags,
        },
        resultTypes: ["violations"],
      });

      const contexts: Record<
        string,
        {
          region: string;
          heading: string;
          visibleText: string;
          href: string;
          width: number;
          height: number;
          pageBand: string;
          iconHint: string;
        }
      > = {};
      const getRegionLabel = (el: Element | null): string => {
        let cur: Element | null = el;
        while (cur && cur !== document.body) {
          const tag = cur.tagName.toLowerCase();
          const role = (cur.getAttribute("role") || "").toLowerCase();
          if (tag === "header" || role === "banner") return "Header / Top Banner";
          if (tag === "nav" || role === "navigation") return "Navigation Menu";
          if (tag === "footer" || role === "contentinfo") return "Footer";
          if (tag === "aside" || role === "complementary") return "Sidebar";
          if (tag === "main" || role === "main") return "Main Content";
          cur = cur.parentElement;
        }
        return "Page Body";
      };

      const getNearestHeading = (el: Element | null): string => {
        if (!el) return "";
        const section = el.closest("section, article, main, div[class]");
        if (section) {
          const h = section.querySelector("h1, h2, h3, h4");
          if (h?.textContent) return h.textContent.replace(/\s+/g, " ").trim().slice(0, 60);
        }
        return "";
      };

      const detectIconHint = (el: Element): string => {
        const probe = `${el.className || ""} ${el.innerHTML || ""} ${el.getAttribute("aria-label") || ""} ${el.getAttribute("title") || ""}`.toLowerCase();
        if (/facebook|fb-/.test(probe)) return "Facebook icon";
        if (/instagram|insta/.test(probe)) return "Instagram icon";
        if (/youtube/.test(probe)) return "YouTube icon";
        if (/linkedin/.test(probe)) return "LinkedIn icon";
        if (/twitter|x-twitter/.test(probe)) return "Twitter / X icon";
        if (/search|magnif/.test(probe)) return "Search icon";
        if (/next|arrow-right|chevron-right/.test(probe)) return "Next slide arrow";
        if (/prev|arrow-left|chevron-left/.test(probe)) return "Previous slide arrow";
        if (/close|dismiss|times/.test(probe)) return "Close icon";
        if (/hamburger|bars|menu-toggle/.test(probe)) return "Menu icon";
        return "";
      };

      const docHeight = Math.max(document.body?.scrollHeight || 1, 1);

      for (const v of res.violations ?? []) {
        for (const n of v.nodes ?? []) {
          const sel = Array.isArray(n.target) ? n.target.map(String).join(" > ") : "";
          if (!sel || contexts[sel]) continue;
          try {
            const firstSel = Array.isArray(n.target) ? String(n.target[0]) : sel;
            const domEl = document.querySelector(firstSel) as HTMLElement | null;
            if (domEl) {
              const r = domEl.getBoundingClientRect();
              const absY = r.top + window.scrollY;
              const ratio = absY / docHeight;
              const pageBand =
                ratio < 0.25
                  ? "near the top of the page"
                  : ratio > 0.72
                    ? "near the bottom of the page"
                    : "in the middle of the page";
              let visibleText = (domEl.innerText || domEl.textContent || "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 70);
              if (!visibleText && r.width >= 260 && r.height >= 120) {
                const parentSlide = domEl.closest("li, .tp-revslider-slidesli, .slide, .item, section");
                const parentText = (parentSlide as HTMLElement | null)?.innerText
                  ?.replace(/\s+/g, " ")
                  .trim()
                  .slice(0, 70);
                if (parentText) visibleText = parentText;
              }
              contexts[sel] = {
                region: getRegionLabel(domEl),
                heading: getNearestHeading(domEl),
                visibleText,
                href: domEl.getAttribute("href") || "",
                width: Math.round(r.width),
                height: Math.round(r.height),
                pageBand,
                iconHint: detectIconHint(domEl),
              };
            }
          } catch {
            // ignore complex/iframe selectors
          }
        }
      }

      return { axeResults: res, nodeContexts: contexts };
    }, tags);

    const mapped = mapAxeResultsToFindings(
      axeResults as AxeResults,
      level,
      targetUrl,
      isMainPage,
      nodeContexts
    );

    const isVercel = Boolean(process.env.VERCEL);
    const spotlightMap = await captureElementSpotlights(
      page,
      mapped.map((f) => f.selector || ""),
      isMainPage ? (isVercel ? 15 : 35) : (isVercel ? 5 : 30)
    );

    const renderedHtml =
      preFetchedHtml || (await page.content().catch(() => ""));

    return {
      findings: mapped.map((f) => ({
        ...f,
        visualPreviewUrl: f.selector ? spotlightMap[f.selector] ?? null : null,
      })),
      html: renderedHtml,
    };
  } finally {
    await browser.close();
  }
}

function runCheerioFallbackScan(
  html: string,
  level: ScanLevel
): WebsiteFinding[] {
  const $ = cheerio.load(html);
  const findings: WebsiteFinding[] = [];

  const addFinding = (
    ruleId: string,
    title: string,
    plainEnglish: string,
    impact: WebsiteFinding["impact"],
    selector: string,
    offendingHtml: string | null,
    suggestedFix: string,
    tags: string[],
    locationContext: string
  ) => {
    findings.push({
      ruleId,
      title,
      statusLabel: `Potential accessibility barrier · ${impact}`,
      plainEnglish,
      offendingHtml,
      suggestedFix,
      impact,
      citation: buildCitation(title, level, tags),
      selector,
      locationContext,
      lineNumber: null,
      elementSummary: summarizeElementHtml(offendingHtml ?? "", selector),
    });
  };

  const htmlLang = ($("html").attr("lang") ?? "").trim();
  if (!htmlLang) {
    addFinding(
      "html-has-lang",
      "<html> element must have a lang attribute",
      "Screen readers rely on the lang attribute on <html> to select the right pronunciation rules and voice.",
      "serious",
      "html",
      "<html>",
      'Add a primary language attribute to the root element: <html lang="en">.',
      ["wcag311", "wcag2a"],
      "Document root element"
    );
  }

  const pageTitle = $("head > title").first().text().trim();
  if (!pageTitle) {
    addFinding(
      "document-title",
      "Documents must have a non-empty <title> element",
      "Page titles help users orient themselves and distinguish tabs or browser history entries.",
      "serious",
      "head > title",
      "<head>...</head>",
      "Include a clear, descriptive <title> inside <head>, such as <title>Home — Example Site</title>.",
      ["wcag242", "wcag2a"],
      "Document <head>"
    );
  }

  $("img").each((idx, el) => {
    const alt = $(el).attr("alt");
    const role = $(el).attr("role");
    const ariaHidden = $(el).attr("aria-hidden");
    if (alt === undefined && role !== "presentation" && ariaHidden !== "true") {
      const src = $(el).attr("src") ?? "(inline image)";
      const snippet = $.html(el).slice(0, 200);
      addFinding(
        "image-alt",
        "Images must have alternate text",
        "Images without an alt attribute are announced unpredictably or skipped by screen readers.",
        "critical",
        `img[src="${src.slice(0, 60)}"]`,
        snippet,
        `Add an alt attribute describing the image purpose, or alt="" if purely decorative:\n${snippet.replace(
          "<img",
          '<img alt="Describe the image content here"'
        )}`,
        ["wcag111", "wcag2a"],
        `Image #${idx + 1} in page body`
      );
    }
  });

  $("input, select, textarea").each((idx, el) => {
    const type = ($(el).attr("type") ?? "text").toLowerCase();
    if (["hidden", "submit", "button", "reset", "image"].includes(type)) return;

    const id = $(el).attr("id");
    const ariaLabel = ($(el).attr("aria-label") ?? "").trim();
    const ariaLabelledBy = ($(el).attr("aria-labelledby") ?? "").trim();
    const title = ($(el).attr("title") ?? "").trim();
    const hasWrappingLabel = $(el).parents("label").length > 0;
    const hasForLabel = id ? $(`label[for="${id}"]`).length > 0 : false;

    if (
      !ariaLabel &&
      !ariaLabelledBy &&
      !title &&
      !hasWrappingLabel &&
      !hasForLabel
    ) {
      const tagName =
        "tagName" in el && typeof el.tagName === "string"
          ? el.tagName.toLowerCase()
          : "input";
      const selector = id ? `#${id}` : `${tagName}[type="${type}"]`;
      addFinding(
        "label",
        "Form fields must have an accessible label",
        "Unlabeled form controls leave screen-reader users guessing what information to enter.",
        "critical",
        selector,
        $.html(el).slice(0, 200),
        `Pair the form control with a <label for="${id ?? "field-id"}"> element or add an aria-label attribute.`,
        ["wcag412", "wcag2a"],
        `Form control #${idx + 1}`
      );
    }
  });

  $("a[href]").each((idx, el) => {
    const text = $(el).text().replace(/\s+/g, " ").trim();
    const ariaLabel = ($(el).attr("aria-label") ?? "").trim();
    const imgAlt = ($(el).find("img[alt]").first().attr("alt") ?? "").trim();
    if (!text && !ariaLabel && !imgAlt) {
      const href = $(el).attr("href") ?? "";
      addFinding(
        "link-name",
        "Links must have discernible text",
        "Links with no text or accessible label do not tell screen-reader users where the link leads.",
        "serious",
        `a[href="${href.slice(0, 50)}"]`,
        $.html(el).slice(0, 200),
        "Add descriptive link text inside the <a> tag or provide a clear aria-label.",
        ["wcag244", "wcag2a"],
        `Link #${idx + 1}`
      );
    }
  });

  $("button").each((idx, el) => {
    const text = $(el).text().replace(/\s+/g, " ").trim();
    const ariaLabel = ($(el).attr("aria-label") ?? "").trim();
    const ariaLabelledBy = ($(el).attr("aria-labelledby") ?? "").trim();
    if (!text && !ariaLabel && !ariaLabelledBy) {
      addFinding(
        "button-name",
        "Buttons must have discernible text",
        "Buttons without visible text or an aria-label have no accessible name for assistive technology.",
        "critical",
        "button",
        $.html(el).slice(0, 200),
        'Add clear action text inside <button> or set aria-label="Action description".',
        ["wcag412", "wcag2a"],
        `Button #${idx + 1}`
      );
    }
  });

  if ($("main, [role='main']").length === 0) {
    addFinding(
      "landmark-one-main",
      "Page should include a <main> landmark",
      "A <main> landmark lets keyboard and screen-reader users jump directly to primary content.",
      "moderate",
      "body",
      "<body>...</body>",
      'Wrap the primary content region in <main id="main-content">...</main>.',
      ["wcag131", "wcag21aa"],
      "Page layout landmarks"
    );
  }

  const viewport = $('meta[name="viewport"]').attr("content") ?? "";
  if (
    /user-scalable\s*=\s*no/i.test(viewport) ||
    /maximum-scale\s*=\s*1(\.0)?/i.test(viewport)
  ) {
    addFinding(
      "meta-viewport",
      "Viewport must allow zooming and text scaling",
      "Disabling pinch-zoom or capping maximum-scale at 1 prevents low-vision users from enlarging text.",
      "serious",
      'meta[name="viewport"]',
      `<meta name="viewport" content="${viewport}">`,
      'Update viewport to <meta name="viewport" content="width=device-width, initial-scale=1">.',
      ["wcag144", "wcag21aa"],
      "Document <head> viewport"
    );
  }

  if (level === "strict") {
    const hasSkipLink =
      $('a[href^="#"]').filter((_i, el) => /skip/i.test($(el).text()))
        .length > 0;
    if (!hasSkipLink) {
      addFinding(
        "bypass",
        "Provide a skip link to bypass repeated navigation",
        "A skip-to-content link helps keyboard users bypass repeated headers and navigation menus.",
        "moderate",
        "body",
        "<body>...</body>",
        'Add <a href="#main-content" class="skip-link">Skip to main content</a> at the top of <body>.',
        ["wcag241", "wcag22aaa"],
        "Top of <body>"
      );
    }
  }

  return findings;
}

async function fetchHtmlViaHttps(
  targetUrl: string,
  redirectsLeft = 5
): Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  html: string;
}> {
  const parsed = new URL(targetUrl);
  if (parsed.protocol !== "https:") {
    throw new Error("Unsupported protocol for HTTPS fallback.");
  }

  return await new Promise((resolve, reject) => {
    const req = https.request(
      parsed,
      {
        method: "GET",
        rejectUnauthorized: false,
        family: 4,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
        },
        timeout: 12_000,
      },
      (res) => {
        const status = res.statusCode ?? 200;
        const loc = res.headers.location;
        if (loc && status >= 300 && status < 400 && redirectsLeft > 0) {
          res.resume();
          const nextUrl = new URL(loc, parsed).toString();
          resolve(fetchHtmlViaHttps(nextUrl, redirectsLeft - 1));
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const html = Buffer.concat(chunks).toString("utf-8");
          resolve({
            ok: status >= 200 && status < 300,
            status,
            statusText: res.statusMessage ?? "",
            html: status >= 200 && status < 300 ? html : "",
          });
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Request timed out.")));
    req.on("error", reject);
    req.end();
  });
}

async function fetchPageHtml(targetUrl: string): Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  html: string;
}> {
  try {
    const response = await fetch(targetUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; EquiReadAccessibilityBot/2.0; +https://equiread.org)",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12_000),
    });
    const statusText = getStatusText(response);
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        statusText,
        html: "",
      };
    }
    const html = await response.text();
    return {
      ok: true,
      status: response.status,
      statusText,
      html,
    };
  } catch (err) {
    if (targetUrl.startsWith("https://")) {
      return await fetchHtmlViaHttps(targetUrl);
    }
    throw err;
  }
}

function extractEmbeddedSameOriginLinks(
  html: string,
  baseUrl: string,
  maxLinks = 20
): string[] {
  const $ = cheerio.load(html);
  let baseHost = "";
  try {
    baseHost = new URL(baseUrl).hostname.replace(/^www\./, "");
  } catch {
    return [];
  }

  const normalizedBase = baseUrl.replace(/\/$/, "");
  const seen = new Set<string>([normalizedBase]);
  const links: string[] = [];

  $("a[href], iframe[src]").each((_i, el) => {
    if (links.length >= maxLinks) return false;
    const rawHref = ($(el).attr("href") ?? $(el).attr("src") ?? "").trim();
    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      rawHref.startsWith("mailto:") ||
      rawHref.startsWith("tel:") ||
      rawHref.startsWith("javascript:")
    ) {
      return;
    }
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return;
      const host = resolved.hostname.replace(/^www\./, "");
      const isIframe = el.tagName.toLowerCase() === "iframe";
      // Include all same-site / subdomain links and any embedded iframe URLs
      if (!isIframe && host !== baseHost && !host.endsWith(`.${baseHost}`)) {
        return;
      }
      resolved.hash = "";
      const clean = resolved.toString().replace(/\/$/, "");
      if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp4|mp3)$/i.test(resolved.pathname)) {
        return;
      }
      if (!seen.has(clean)) {
        seen.add(clean);
        links.push(resolved.toString());
      }
    } catch {
      // ignore invalid URLs
    }
  });

  return links;
}

async function scanEmbeddedUrlsWithSharedBrowser(
  urls: string[],
  level: ScanLevel,
  mainSharedIssueKeys: Set<string> = new Set()
): Promise<
  Array<{
    url: string;
    findings: WebsiteFinding[];
    discoveredLinks?: string[];
    error?: string;
  }>
> {
  if (urls.length === 0) return [];
  const results: Array<{
    url: string;
    findings: WebsiteFinding[];
    discoveredLinks?: string[];
    error?: string;
  }> = [];

  try {
    const axeSource = await getAxeSource();
    const browser = await launchChromiumBrowser();

    try {
      const context = await browser.newContext({
        ignoreHTTPSErrors: true,
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        viewport: { width: 1280, height: 800 },
        locale: "en-US",
      });
      const tags = AXE_TAGS_BY_LEVEL[level];
      const BATCH_SIZE = 4;

      for (let i = 0; i < urls.length; i += BATCH_SIZE) {
        const batch = urls.slice(i, i + BATCH_SIZE);
        const settled = await Promise.all(
          batch.map(async (linkUrl) => {
            const page = await context.newPage();
            page.setDefaultTimeout(12_000);
            try {
              const resp = await page.goto(linkUrl, {
                waitUntil: "domcontentloaded",
                timeout: 12_000,
              });
              if (resp && resp.status() >= 400) {
                throw new Error(`HTTP ${resp.status()}`);
              }
              await Promise.race([
                page.waitForLoadState("networkidle", { timeout: 4_000 }),
                new Promise((resolve) => setTimeout(resolve, 1_200)),
              ]).catch(() => {});
              await page.addScriptTag({ content: axeSource });
              const { axeResults, nodeContexts, discoveredLinks } = await page.evaluate(
                async (runTags: string[]) => {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const axe = (window as any).axe;
                  const res = await axe.run(document, {
                    iframes: true,
                    runOnly: { type: "tag", values: runTags },
                    resultTypes: ["violations"],
                  });

                  // Extract same-origin links embedded inside this page (prioritizing main content & iframes)
                  const discovered: string[] = [];
                  const seenDiscovered = new Set<string>([
                    window.location.href.replace(/\/$/, ""),
                  ]);
                  const baseHost = window.location.hostname.replace(/^www\./, "");
                  const candidateNodes: Element[] = [
                    ...Array.from(document.querySelectorAll("iframe[src]")),
                    ...Array.from(
                      document.querySelectorAll(
                        'main a[href], article a[href], [role="main"] a[href], .content a[href], #content a[href]'
                      )
                    ),
                    ...Array.from(document.querySelectorAll("a[href]")),
                  ];
                  for (const el of candidateNodes) {
                    if (discovered.length >= 10) break;
                    const raw = (
                      el.getAttribute("href") ??
                      el.getAttribute("src") ??
                      ""
                    ).trim();
                    if (
                      !raw ||
                      raw.startsWith("#") ||
                      raw.startsWith("mailto:") ||
                      raw.startsWith("tel:") ||
                      raw.startsWith("javascript:")
                    ) {
                      continue;
                    }
                    try {
                      const resolved = new URL(raw, window.location.href);
                      if (
                        resolved.protocol !== "http:" &&
                        resolved.protocol !== "https:"
                      ) {
                        continue;
                      }
                      const host = resolved.hostname.replace(/^www\./, "");
                      const isIframe = el.tagName.toLowerCase() === "iframe";
                      if (
                        !isIframe &&
                        host !== baseHost &&
                        !host.endsWith(`.${baseHost}`)
                      ) {
                        continue;
                      }
                      resolved.hash = "";
                      if (
                        /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp4|mp3)$/i.test(
                          resolved.pathname
                        )
                      ) {
                        continue;
                      }
                      const clean = resolved.toString().replace(/\/$/, "");
                      if (!seenDiscovered.has(clean)) {
                        seenDiscovered.add(clean);
                        discovered.push(resolved.toString());
                      }
                    } catch {
                      // ignore invalid URLs
                    }
                  }
                const contexts: Record<
                  string,
                  {
                    region: string;
                    heading: string;
                    visibleText: string;
                    href: string;
                    width: number;
                    height: number;
                    pageBand: string;
                    iconHint: string;
                  }
                > = {};
                const getRegion = (el: Element | null): string => {
                  let cur: Element | null = el;
                  while (cur && cur !== document.body) {
                    const tag = cur.tagName.toLowerCase();
                    const role = (cur.getAttribute("role") || "").toLowerCase();
                    if (tag === "header" || role === "banner") return "Header / Top Banner";
                    if (tag === "nav" || role === "navigation") return "Navigation Menu";
                    if (tag === "footer" || role === "contentinfo") return "Footer";
                    if (tag === "aside" || role === "complementary") return "Sidebar";
                    if (tag === "main" || role === "main") return "Main Content";
                    cur = cur.parentElement;
                  }
                  return "Page Body";
                };
                const docHeight = Math.max(document.body?.scrollHeight || 1, 1);
                for (const v of res.violations ?? []) {
                  for (const n of v.nodes ?? []) {
                    const sel = Array.isArray(n.target) ? n.target.map(String).join(" > ") : "";
                    if (!sel || contexts[sel]) continue;
                    try {
                      const firstSel = Array.isArray(n.target) ? String(n.target[0]) : sel;
                      const domEl = document.querySelector(firstSel) as HTMLElement | null;
                      if (domEl) {
                        const sec = domEl.closest("section, article, main, div[class]");
                        const h = sec?.querySelector("h1, h2, h3, h4")?.textContent?.replace(/\s+/g, " ").trim().slice(0, 60) ?? "";
                        const r = domEl.getBoundingClientRect();
                        const ratio = (r.top + window.scrollY) / docHeight;
                        const pageBand =
                          ratio < 0.25
                            ? "near the top of the page"
                            : ratio > 0.72
                              ? "near the bottom of the page"
                              : "in the middle of the page";
                        const probe = `${domEl.className || ""} ${domEl.innerHTML || ""} ${domEl.getAttribute("aria-label") || ""} ${domEl.getAttribute("title") || ""}`.toLowerCase();
                        const iconHint = /facebook|fb-/.test(probe)
                          ? "Facebook icon"
                          : /instagram|insta/.test(probe)
                            ? "Instagram icon"
                            : /youtube/.test(probe)
                              ? "YouTube icon"
                              : /linkedin/.test(probe)
                                ? "LinkedIn icon"
                                : /twitter|x-twitter/.test(probe)
                                  ? "Twitter / X icon"
                                  : /search|magnif/.test(probe)
                                    ? "Search icon"
                                    : /next|arrow-right|chevron-right/.test(probe)
                                      ? "Next slide arrow"
                                      : /prev|arrow-left|chevron-left/.test(probe)
                                        ? "Previous slide arrow"
                                        : /close|dismiss|times/.test(probe)
                                          ? "Close icon"
                                          : "";
                        const visibleText = (domEl.innerText || domEl.textContent || "")
                          .replace(/\s+/g, " ")
                          .trim()
                          .slice(0, 70);
                        contexts[sel] = {
                          region: getRegion(domEl),
                          heading: h,
                          visibleText,
                          href: domEl.getAttribute("href") || "",
                          width: Math.round(r.width),
                          height: Math.round(r.height),
                          pageBand,
                          iconHint,
                        };
                      }
                    } catch {
                      // ignore
                    }
                  }
                }
                return { axeResults: res, nodeContexts: contexts, discoveredLinks: discovered };
              }, tags);
              const mappedLinkedAll = mapAxeResultsToFindings(
                axeResults as AxeResults,
                level,
                linkUrl,
                false,
                nodeContexts
              );
              const isThirdPartyEmbed =
                /(youtube\.com\/embed|youtu\.be|player\.vimeo\.com|google\.com\/maps)/i.test(
                  linkUrl
                );
              // Deduplicate site-wide Header / Navigation / Footer issues already reported on earlier pages
              const mappedLinked = mappedLinkedAll.filter((f) => {
                if (
                  isThirdPartyEmbed &&
                  /^(landmark-one-main|page-has-heading-one|region|bypass|html-has-lang|document-title)$/i.test(
                    f.ruleId
                  )
                ) {
                  return false;
                }
                const region = f.selector
                  ? nodeContexts[f.selector]?.region ?? ""
                  : "";
                const isSharedChrome =
                  region === "Header / Top Banner" ||
                  region === "Navigation Menu" ||
                  region === "Footer";
                if (!isSharedChrome) return true;
                const selKey = f.selector ? `${f.ruleId}::${f.selector}` : "";
                const htmlKey = f.offendingHtml ? `${f.ruleId}::${f.offendingHtml}` : "";
                if ((selKey && mainSharedIssueKeys.has(selKey)) || (htmlKey && mainSharedIssueKeys.has(htmlKey))) {
                  return false;
                }
                return true;
              });
              const linkedSpotlights = await captureElementSpotlights(
                page,
                mappedLinked.map((f) => f.selector || ""),
                30
              );
              return {
                url: linkUrl,
                findings: mappedLinked.map((f) => ({
                  ...f,
                  visualPreviewUrl: f.selector
                    ? linkedSpotlights[f.selector] ?? null
                    : null,
                })),
                discoveredLinks,
              };
            } catch (err) {
              // Fall back to static Cheerio scan if Playwright fails on a sub-link
              try {
                const fetched = await fetchPageHtml(linkUrl);
                if (fetched.ok) {
                  return {
                    url: linkUrl,
                    findings: runCheerioFallbackScan(fetched.html, level),
                  };
                }
              } catch {
                // ignore
              }
              return {
                url: linkUrl,
                findings: [] as WebsiteFinding[],
                error: err instanceof Error ? err.message : "Failed to scan link",
              };
            } finally {
              await page.close().catch(() => {});
            }
          })
        );
        results.push(...settled);
      }
    } finally {
      await browser.close();
    }
  } catch {
    // Full Cheerio fallback if Chromium cannot launch (runs in parallel batches of 6)
    const FALLBACK_BATCH = 6;
    for (let i = 0; i < urls.length; i += FALLBACK_BATCH) {
      const batch = urls.slice(i, i + FALLBACK_BATCH);
      const settled = await Promise.all(
        batch.map(async (linkUrl) => {
          try {
            const fetched = await fetchPageHtml(linkUrl);
            if (!fetched.ok) {
              return { url: linkUrl, findings: [] as WebsiteFinding[], error: `HTTP ${fetched.status}` };
            }
            return {
              url: linkUrl,
              findings: runCheerioFallbackScan(fetched.html, level),
              discoveredLinks: extractEmbeddedSameOriginLinks(fetched.html, linkUrl, 10),
            };
          } catch (err) {
            return {
              url: linkUrl,
              findings: [] as WebsiteFinding[],
              error: err instanceof Error ? err.message : "Failed to scan link",
            };
          }
        })
      );
      results.push(...settled);
    }
  }

  return results;
}

async function scanSingleUrlWithFallback(
  url: string,
  level: ScanLevel
): Promise<{
  findings: WebsiteFinding[];
  scanMethod: "axe-playwright" | "cheerio-fallback";
  playwrightErrorMessage: string | null;
  htmlForLinks: string | null;
}> {
  try {
    const { findings, html } = await runPlaywrightAxeScan(url, level);
    const htmlForLinks =
      html || (await fetchPageHtml(url).catch(() => null))?.html || null;
    return {
      findings,
      scanMethod: "axe-playwright",
      playwrightErrorMessage: null,
      htmlForLinks,
    };
  } catch (directErr) {
    const directMsg =
      directErr instanceof Error ? directErr.message : globalThis.String(directErr);
    const fetched = await fetchPageHtml(url);
    if (!fetched.ok) {
      throw new Error(
        fetched.statusText
          ? `Target URL returned HTTP ${fetched.status} (${fetched.statusText}).`
          : `Target URL returned HTTP ${fetched.status}.`
      );
    }
    try {
      const { findings } = await runPlaywrightAxeScan(url, level, fetched.html);
      return {
        findings,
        scanMethod: "axe-playwright",
        playwrightErrorMessage: null,
        htmlForLinks: fetched.html,
      };
    } catch (secondaryErr) {
      const playwrightErrorMessage = `${directMsg} (setContent render: ${
        secondaryErr instanceof Error
          ? secondaryErr.message
          : globalThis.String(secondaryErr)
      })`;
      return {
        findings: runCheerioFallbackScan(fetched.html, level),
        scanMethod: "cheerio-fallback",
        playwrightErrorMessage,
        htmlForLinks: fetched.html,
      };
    }
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  try {
    const body = await req.json();
    const targetUrl = normalizeUrl(globalThis.String(body?.url ?? ""));
    const rawLevel = globalThis.String(
      body?.level ?? body?.standard ?? "standard"
    ).toLowerCase();
    const level: ScanLevel = VALID_LEVELS.includes(rawLevel as ScanLevel)
      ? (rawLevel as ScanLevel)
      : "standard";
    const includeEmbeddedLinks = body?.includeEmbeddedLinks !== false;

    const { wcagVersion, conformanceLevel } = getWcagMetaForLevel(level);

    let mainScan;
    try {
      mainScan = await scanSingleUrlWithFallback(targetUrl, level);
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof Error
              ? err.message
              : "Failed to fetch or scan target URL.",
        },
        { status: 400 }
      );
    }

    const scanMethod = mainScan.scanMethod;
    const playwrightErrorMessage = mainScan.playwrightErrorMessage;
    const allFindings: WebsiteFinding[] = mainScan.findings.map((f) => ({
      ...f,
      sourceUrl: targetUrl,
    }));

    const scannedPages: ScannedPageSummary[] = [
      {
        url: targetUrl,
        isMainPage: true,
        findingCount: mainScan.findings.length,
        status: mainScan.findings.length === 0 ? "passed" : "issues_found",
      },
    ];

    // Scan embedded same-site links & iframes (depth 1 + links embedded inside those pages)
    if (includeEmbeddedLinks && mainScan.htmlForLinks) {
      const isSharedChromeLoc = (loc?: string | null) =>
        /Header \/ Top Banner|Navigation Menu|Footer/i.test(loc ?? "");

      const sharedChromeKeys = new Set<string>();
      for (const f of mainScan.findings) {
        if (isSharedChromeLoc(f.locationContext)) {
          if (f.selector) sharedChromeKeys.add(`${f.ruleId}::${f.selector}`);
          if (f.offendingHtml) sharedChromeKeys.add(`${f.ruleId}::${f.offendingHtml}`);
        }
      }

      const appendBatchResults = (
        batch: Array<{
          url: string;
          findings: WebsiteFinding[];
          discoveredLinks?: string[];
          error?: string;
        }>
      ) => {
        for (const sub of batch) {
          if (sub.error) {
            scannedPages.push({
              url: sub.url,
              isMainPage: false,
              findingCount: 0,
              status: "error",
              error: sub.error,
            });
          } else {
            const deduped = sub.findings.filter((f) => {
              if (!isSharedChromeLoc(f.locationContext)) return true;
              const selKey = f.selector ? `${f.ruleId}::${f.selector}` : "";
              const htmlKey = f.offendingHtml ? `${f.ruleId}::${f.offendingHtml}` : "";
              if ((selKey && sharedChromeKeys.has(selKey)) || (htmlKey && sharedChromeKeys.has(htmlKey))) {
                return false;
              }
              if (selKey) sharedChromeKeys.add(selKey);
              if (htmlKey) sharedChromeKeys.add(htmlKey);
              return true;
            });
            const tagged = deduped.map((f) => ({
              ...f,
              sourceUrl: sub.url,
              locationContext:
                f.locationContext && !f.locationContext.startsWith("Rendered DOM")
                  ? f.locationContext
                  : formatHumanLocation({
                      pageUrl: sub.url,
                      isMainPage: false,
                      htmlSnippet: f.offendingHtml ?? "",
                      selector: f.selector ?? "document",
                      issueTitle: f.title,
                    }),
            }));
            allFindings.push(...tagged);
            scannedPages.push({
              url: sub.url,
              isMainPage: false,
              findingCount: tagged.length,
              status: tagged.length === 0 ? "passed" : "issues_found",
            });
          }
        }
      };

      const isVercel = Boolean(process.env.VERCEL);
      const embeddedLinks = extractEmbeddedSameOriginLinks(
        mainScan.htmlForLinks,
        targetUrl,
        isVercel ? 6 : 20
      );
      const scannedUrlSet = new Set<string>([
        targetUrl.replace(/\/$/, ""),
        ...embeddedLinks.map((u) => u.replace(/\/$/, "")),
      ]);

      const batchResults = await scanEmbeddedUrlsWithSharedBrowser(
        embeddedLinks,
        level,
        sharedChromeKeys
      );
      appendBatchResults(batchResults);

      // Depth 2: also scan unique same-site links embedded inside the linked pages
      if (!isVercel) {
        const depth2Links: string[] = [];
        for (const sub of batchResults) {
          if (!sub.discoveredLinks || sub.discoveredLinks.length === 0) continue;
          for (const candidate of sub.discoveredLinks) {
            if (depth2Links.length >= 12) break;
            const clean = candidate.replace(/\/$/, "");
            if (!scannedUrlSet.has(clean)) {
              scannedUrlSet.add(clean);
              depth2Links.push(candidate);
            }
          }
          if (depth2Links.length >= 12) break;
        }

        if (depth2Links.length > 0) {
          const depth2Results = await scanEmbeddedUrlsWithSharedBrowser(
            depth2Links,
            level,
            sharedChromeKeys
          );
          appendBatchResults(depth2Results);
        }
      }
    }

    // KB enrichment removed from raw textarea to keep Suggested Fix plain-English and readable

    const findings = allFindings;
    const overallStatus = findings.length === 0 ? "passed" : "issues_found";

    let auditId: string | null = null;
    try {
      const session = await auth0.getSession();
      const auth0Sub = session?.user?.sub ?? null;
      const db = createAdminClient();
      const { data: saved } = await db
        .from("accessibility_audits")
        .insert({
          auth0_sub: auth0Sub,
          target_url: targetUrl,
          audit_type: level,
          findings: {
            overallStatus,
            scanMethod,
            playwrightErrorMessage,
            scannedPages,
            findings,
          } as never,
          is_private: false,
        })
        .select("id")
        .single();
      auditId = saved?.id ?? null;
    } catch (err) {
      console.error("[website-audit] audit persist failed:", err);
    }

    return NextResponse.json({
      auditId,
      url: targetUrl,
      targetUrl,
      level,
      standard: level,
      wcagVersion,
      conformanceLevel,
      scanMethod,
      playwrightErrorMessage,
      overallStatus,
      findingCount: findings.length,
      scannedPages,
      findings,
    });
  } catch (err) {
    console.error("[website-audit] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to run website accessibility audit.",
      },
      { status: 500 }
    );
  }
}