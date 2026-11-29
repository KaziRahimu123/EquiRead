/**
 * POST /api/accessibility/website
 *
 * Standards-Compliant WCAG 2.2 AA / AAA Website Accessibility Scanner:
 *  - Primary engine: Headless Chromium (Playwright) + Deque `axe-core`
 *  - Secondary browser path: Fetch HTML + render in Chromium via `setContent` + `axe-core`
 *  - Last-resort fallback: Deep Cheerio static DOM audit if browser execution fails.
 */

import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import type { AxeResults } from "axe-core";
import { auth0 } from "@/lib/auth0";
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
  scanLevel: ScanLevel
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
      const snippet = globalThis.String(node.html ?? "").slice(0, 240) || null;
      const failureSummary = globalThis.String(node.failureSummary ?? "")
        .replace(/^Fix (all|any) of the following:\s*/i, "")
        .replace(/\s+/g, " ")
        .trim();

      findings.push({
        ruleId: violation.id,
        title: violation.help,
        statusLabel,
        plainEnglish: violation.description,
        offendingHtml: snippet,
        suggestedFix: failureSummary
          ? `${failureSummary}\nReference: ${violation.helpUrl}`
          : `${violation.help}\nReference: ${violation.helpUrl}`,
        impact,
        citation,
        selector,
        locationContext: `Rendered DOM (${selector})`,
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

async function runPlaywrightAxeScan(
  targetUrl: string,
  level: ScanLevel,
  preFetchedHtml?: string
): Promise<WebsiteFinding[]> {
  const { chromium } = await import("playwright");
  const axeSource = await getAxeSource();

  const browser = await chromium.launch({
    headless: true,
  });

  try {
    const context = await browser.newContext({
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
        url: targetUrl,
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
    const axeResults = await page.evaluate(async (runTags: string[]) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const axe = (window as any).axe;
      return await axe.run(document, {
        runOnly: {
          type: "tag",
          values: runTags,
        },
        resultTypes: ["violations"],
      });
    }, tags);

    return mapAxeResultsToFindings(axeResults as AxeResults, level);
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

async function fetchPageHtml(targetUrl: string): Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  html: string;
}> {
  const response = await fetch(targetUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; EquiReadAccessibilityBot/2.0; +https://equiread.org)",
      Accept: "text/html,application/xhtml+xml",
    },
    redirect: "follow",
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

    const { wcagVersion, conformanceLevel } = getWcagMetaForLevel(level);

    let findings: WebsiteFinding[] = [];
    let scanMethod: "axe-playwright" | "cheerio-fallback" = "axe-playwright";
    let playwrightErrorMessage: string | null = null;

    try {
      findings = await runPlaywrightAxeScan(targetUrl, level);
    } catch (directErr) {
      const directMsg =
        directErr instanceof Error
          ? directErr.message
          : globalThis.String(directErr);

      const fetched = await fetchPageHtml(targetUrl);
      if (!fetched.ok) {
        return NextResponse.json(
          {
            error: fetched.statusText
              ? `Target URL returned HTTP ${fetched.status} (${fetched.statusText}).`
              : `Target URL returned HTTP ${fetched.status}.`,
          },
          { status: 400 }
        );
      }

      try {
        findings = await runPlaywrightAxeScan(targetUrl, level, fetched.html);
        scanMethod = "axe-playwright";
      } catch (secondaryErr) {
        playwrightErrorMessage = `${directMsg} (setContent render: ${
          secondaryErr instanceof Error
            ? secondaryErr.message
            : globalThis.String(secondaryErr)
        })`;
        console.warn(
          "[website-audit] Playwright/axe-core unavailable or timed out, falling back to static Cheerio:",
          secondaryErr instanceof Error ? secondaryErr.stack : secondaryErr
        );
        findings = runCheerioFallbackScan(fetched.html, level);
        scanMethod = "cheerio-fallback";
      }
    }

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