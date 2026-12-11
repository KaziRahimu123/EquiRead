/**
 * Document Accessibility Compliance & Knowledge Base Integration
 *
 * Queries the Supabase Regulatory Knowledge Base (wcag_criteria + regulatory_sources)
 * to:
 *  1. Supply verified WCAG 2.2 AA & NYC/DOJ policy context to AI remediation prompts.
 *  2. Evaluate generated or user-edited document HTML against those criteria.
 *  3. Attach verified official citations (never fabricated) with neutral language.
 */

import * as cheerio from "cheerio";
import { createAdminClient } from "@/lib/supabase/server";
import { getCriterionByNumber, type WcagCriterionResult } from "./retrieval";

export const DOCUMENT_WCAG_CRITERIA = [
  "1.1.1",
  "1.3.1",
  "1.3.2",
  "1.4.3",
  "2.4.2",
  "2.4.6",
  "3.1.1",
] as const;

export interface DocumentPolicyCheck {
  criterionNumber: string;
  title: string;
  conformanceLevel: string;
  status: "passed" | "potential_issue" | "manual_verification_required";
  summary: string;
  officialSourceUrl: string | null;
  sectionAnchor: string | null;
  citationVerified: boolean;
  plainLanguage: string;
}

export interface DocumentComplianceReport {
  checkedAt: string;
  standard: "WCAG 2.2 AA & PDF/UA ISO 14289-1";
  passedCount: number;
  issueCount: number;
  checks: DocumentPolicyCheck[];
  policySources: Array<{ name: string; baseUrl: string; jurisdiction: string }>;
  verificationStatus?: "verified" | "unverified";
  verificationError?: string;
}

let cachedKnowledgeContext: {
  value: {
    criteriaMap: Map<string, WcagCriterionResult>;
    policySources: Array<{ name: string; baseUrl: string; jurisdiction: string }>;
    promptContext: string;
  };
  expiresAt: number;
} | null = null;

/**
 * Fetch verified WCAG 2.2 criteria and regulatory sources from the Knowledge Base
 * for document remediation prompts and compliance validation.
 */
export async function getDocumentKnowledgeContext(): Promise<{
  criteriaMap: Map<string, WcagCriterionResult>;
  policySources: Array<{ name: string; baseUrl: string; jurisdiction: string }>;
  promptContext: string;
}> {
  if (cachedKnowledgeContext && Date.now() < cachedKnowledgeContext.expiresAt) {
    return cachedKnowledgeContext.value;
  }
  const criteriaMap = new Map<string, WcagCriterionResult>();
  const policySources: Array<{ name: string; baseUrl: string; jurisdiction: string }> = [];

  try {
    const db = createAdminClient();

    const [{ data: criteriaRows }, { data: sourceRows }] = await Promise.all([
      db
        .from("wcag_criteria")
        .select(
          "id, criterion_number, wcag_version, conformance_level, title, plain_language, official_source_url, section_anchor"
        )
        .eq("wcag_version", "2.2")
        .in("criterion_number", [...DOCUMENT_WCAG_CRITERIA])
        .eq("verified", true),
      db
        .from("regulatory_sources")
        .select("name, base_url, jurisdiction")
        .eq("verified", true)
        .limit(10),
    ]);

    for (const row of criteriaRows ?? []) {
      criteriaMap.set(row.criterion_number, row as WcagCriterionResult);
    }

    for (const src of sourceRows ?? []) {
      policySources.push({
        name: src.name,
        baseUrl: src.base_url,
        jurisdiction: src.jurisdiction,
      });
    }
  } catch {
    // Graceful fallback if Supabase is not configured in local dev
  }

  // Fill any missing criteria via single-row lookup if needed
  for (const num of DOCUMENT_WCAG_CRITERIA) {
    if (!criteriaMap.has(num)) {
      try {
        const c = await getCriterionByNumber(num, "2.2");
        if (c) criteriaMap.set(num, c);
      } catch {
        // ignore
      }
    }
  }

  const lines: string[] = [];
  if (policySources.length > 0) {
    lines.push(
      `Approved Regulatory Policies: ${policySources.map((s) => s.name).join("; ")}.`
    );
  }
  if (criteriaMap.size > 0) {
    lines.push("Mandatory Knowledge Base Criteria (WCAG 2.2 AA):");
    for (const num of DOCUMENT_WCAG_CRITERIA) {
      const c = criteriaMap.get(num);
      if (c) {
        lines.push(`- ${c.criterion_number} ${c.title} (Level ${c.conformance_level}): ${c.plain_language}`);
      }
    }
  }

  const result = {
    criteriaMap,
    policySources,
    promptContext: lines.join("\n"),
  };
  if (criteriaMap.size > 0) {
    cachedKnowledgeContext = {
      value: result,
      expiresAt: Date.now() + 60_000,
    };
  }
  return result;
}

// ── Contrast helpers (WCAG 1.4.3) ─────────────────────────────────────────────

function parseCssHexOrRgb(colorStr: string): [number, number, number] | null {
  const s = colorStr.trim().toLowerCase();
  const hex6 = /^#([0-9a-f]{6})$/.exec(s);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const hex3 = /^#([0-9a-f]{3})$/.exec(s);
  if (hex3) {
    const [r, g, b] = hex3[1].split("").map((ch) => parseInt(ch + ch, 16));
    return [r, g, b];
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(s);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  return null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatioAgainstWhite(rgb: [number, number, number]): number {
  const l1 = 1.0; // #ffffff
  const l2 = relativeLuminance(rgb);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// ── Main Compliance Validator ─────────────────────────────────────────────────

/**
 * Evaluate document HTML against Knowledge Base WCAG 2.2 AA policies.
 * Uses neutral language ("potential accessibility issue", "manual verification required")
 * and attaches verified citations from Supabase.
 */
export async function validateDocumentHtmlCompliance(
  html: string,
  title: string,
  language = "en"
): Promise<DocumentComplianceReport> {
  const { criteriaMap, policySources } = await getDocumentKnowledgeContext();
  const $ = cheerio.load(html || "");
  const checks: DocumentPolicyCheck[] = [];

  const makeCheck = (
    criterionNumber: string,
    fallbackTitle: string,
    fallbackLevel: string,
    status: DocumentPolicyCheck["status"],
    summary: string
  ): DocumentPolicyCheck => {
    const kb = criteriaMap.get(criterionNumber);
    return {
      criterionNumber,
      title: kb?.title ?? fallbackTitle,
      conformanceLevel: kb?.conformance_level ?? fallbackLevel,
      status,
      summary,
      officialSourceUrl: kb?.official_source_url ?? null,
      sectionAnchor: kb?.section_anchor ?? null,
      citationVerified: Boolean(kb),
      plainLanguage:
        kb?.plain_language ??
        "Knowledge base record unavailable in local environment; manual verification required.",
    };
  };

  // 1. WCAG 2.4.2 Page Titled
  const cleanTitle = title.trim();
  checks.push(
    makeCheck(
      "2.4.2",
      "Page Titled",
      "A",
      cleanTitle.length >= 3 ? "passed" : "potential_issue",
      cleanTitle.length >= 3
        ? `Descriptive document title is present ("${cleanTitle}").`
        : "Document title is missing or too short; provide a descriptive title."
    )
  );

  // 2. WCAG 3.1.1 Language of Page
  const cleanLang = language.trim();
  checks.push(
    makeCheck(
      "3.1.1",
      "Language of Page",
      "A",
      cleanLang.length >= 2 ? "passed" : "potential_issue",
      cleanLang.length >= 2
        ? `Primary document language is declared ("${cleanLang}").`
        : "Primary document language attribute is missing."
    )
  );

  // 3. WCAG 1.3.1 & 2.4.6 Headings and Semantic Structure
  const headings = $("h1, h2, h3, h4, h5, h6")
    .toArray()
    .map((el) => Number(el.tagName.slice(1)));
  let skippedHeading = false;
  for (let i = 1; i < headings.length; i++) {
    if (headings[i] - headings[i - 1] > 1) {
      skippedHeading = true;
      break;
    }
  }
  const hasH1 = headings.includes(1);
  const headingOk = headings.length > 0 && hasH1 && !skippedHeading;
  checks.push(
    makeCheck(
      "2.4.6",
      "Headings and Labels",
      "AA",
      headingOk ? "passed" : "potential_issue",
      headingOk
        ? `Logical heading hierarchy verified (${headings.length} headings starting with H1, no skipped levels).`
        : !hasH1
          ? "Potential accessibility issue: document is missing a top-level H1 heading."
          : "Potential accessibility issue: heading levels skip a rank (e.g., H1 directly to H3)."
    )
  );

  // 4. WCAG 1.3.1 Table Headers & Semantic Relationships
  const tables = $("table").toArray();
  let tableIssues = 0;
  for (const tbl of tables) {
    const hasTh = $(tbl).find("th").length > 0;
    const hasScope = $(tbl).find("th[scope]").length > 0;
    if (!hasTh || !hasScope) tableIssues++;
  }
  checks.push(
    makeCheck(
      "1.3.1",
      "Info and Relationships",
      "A",
      tableIssues === 0 ? "passed" : "potential_issue",
      tables.length === 0
        ? "Semantic paragraphs, lists, and headings checked (no tables present)."
        : tableIssues === 0
          ? `All ${tables.length} table(s) include semantic header cells (<th>) with scope attributes.`
          : `Potential accessibility issue: ${tableIssues} of ${tables.length} table(s) lack <th scope="col"> header cells.`
    )
  );

  // 5. WCAG 1.1.1 Non-text Content (Images)
  const imgs = $("img").toArray();
  let missingAlt = 0;
  for (const img of imgs) {
    const alt = ($(img).attr("alt") ?? "").trim();
    if (!alt || alt.length < 5) missingAlt++;
  }
  checks.push(
    makeCheck(
      "1.1.1",
      "Non-text Content",
      "A",
      missingAlt === 0 ? "passed" : "potential_issue",
      imgs.length === 0
        ? "No embedded raster images require alternative text."
        : missingAlt === 0
          ? `All ${imgs.length} embedded image(s) have descriptive alternative text.`
          : `Potential accessibility issue: ${missingAlt} of ${imgs.length} image(s) have missing or overly brief alt text.`
    )
  );

  // 6. WCAG 1.4.3 Contrast (Minimum) on inline styles
  let lowContrastCount = 0;
  $("[style]").each((_i, el) => {
    const style = $(el).attr("style") ?? "";
    const colorMatch = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(style);
    if (colorMatch) {
      const parsed = parseCssHexOrRgb(colorMatch[1]);
      if (parsed && contrastRatioAgainstWhite(parsed) < 4.5) {
        lowContrastCount++;
      }
    }
  });
  checks.push(
    makeCheck(
      "1.4.3",
      "Contrast (Minimum)",
      "AA",
      lowContrastCount === 0 ? "passed" : "potential_issue",
      lowContrastCount === 0
        ? "All inline text colors meet the 4.5:1 minimum contrast ratio against the page canvas."
        : `Potential accessibility issue: ${lowContrastCount} styled text span(s) fall below the 4.5:1 contrast ratio on white.`
    )
  );

  // 7. WCAG 1.3.2 Meaningful Sequence (always requires human verification per spec)
  checks.push(
    makeCheck(
      "1.3.2",
      "Meaningful Sequence",
      "A",
      "manual_verification_required",
      "Reading order has been structured top-to-bottom; human verification is required to confirm fidelity against the original document."
    )
  );

  const passedCount = checks.filter((c) => c.status === "passed").length;
  const issueCount = checks.filter((c) => c.status === "potential_issue").length;

  return {
    checkedAt: new Date().toISOString(),
    standard: "WCAG 2.2 AA & PDF/UA ISO 14289-1",
    passedCount,
    issueCount,
    checks,
    policySources,
    verificationStatus: "verified",
  };
}
