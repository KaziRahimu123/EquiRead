/**
 * Citation Validation
 *
 * Every AI-generated finding must be validated against real Supabase rows.
 * Unsupported claims are flagged for human review. Citations are never fabricated.
 */

import { z } from "zod";
import { getCriterionByNumber } from "./retrieval";
import type { WcagVersion, ConformanceLevel } from "@/types/database";

// ── Zod schema for a raw AI-generated finding ────────────────────────────────

export const AiFindingSchema = z.object({
  /** axe-core rule ID or similar identifier */
  ruleId: z.string().min(1),
  /** Short human-readable title */
  title: z.string().min(1),
  /** Plain-English explanation of the issue */
  plainEnglish: z.string().min(1),
  /** WCAG criterion number e.g. "1.4.3" */
  criterionNumber: z.string().regex(/^\d+\.\d+\.\d+$/, "Must be in format N.N.N"),
  /** WCAG version the criterion belongs to */
  wcagVersion: z.enum(["2.1", "2.2"]),
  /** Conformance level */
  conformanceLevel: z.enum(["A", "AA", "AAA"]),
  /** Official W3C URL for the criterion */
  officialSourceUrl: z.string().url(),
  /** Anchor fragment, e.g. "#non-text-content" */
  sectionAnchor: z.string().startsWith("#"),
  /** Snippet of the offending HTML from the page */
  offendingHtml: z.string().optional(),
  /** Suggested HTML fix */
  suggestedFix: z.string().optional(),
  /** Impact level per axe-core */
  impact: z.enum(["minor", "moderate", "serious", "critical"]).optional(),
});

export type AiFinding = z.infer<typeof AiFindingSchema>;

export interface ValidatedFinding extends AiFinding {
  /** True when citation was confirmed against a Supabase row */
  citationVerified: boolean;
  /** Human-readable note if citation could not be verified */
  verificationNote?: string;
}

// ── Validator ─────────────────────────────────────────────────────────────────

/**
 * Validate a list of AI-generated findings against real Supabase WCAG records.
 * Returns validated findings — unverified ones are still included but flagged.
 */
export async function validateFindings(
  rawFindings: unknown[],
  wcagVersion: WcagVersion
): Promise<ValidatedFinding[]> {
  const validated: ValidatedFinding[] = [];

  for (const raw of rawFindings) {
    // 1. Schema validation
    const parsed = AiFindingSchema.safeParse(raw);
    if (!parsed.success) {
      // Skip findings that don't even match the schema shape
      continue;
    }

    const finding = parsed.data;

    // 2. Cross-check criterion against Supabase
    const dbRow = await getCriterionByNumber(finding.criterionNumber, wcagVersion);

    if (!dbRow) {
      validated.push({
        ...finding,
        citationVerified: false,
        verificationNote: `Criterion ${finding.criterionNumber} not found in knowledge base — manual verification required`,
      });
      continue;
    }

    // 3. Verify URL and anchor match the DB record
    const urlMatches =
      finding.officialSourceUrl.startsWith(dbRow.official_source_url) ||
      dbRow.official_source_url.startsWith(finding.officialSourceUrl.split("#")[0]);

    const anchorMatches =
      dbRow.section_anchor === finding.sectionAnchor ||
      finding.sectionAnchor === "#" + finding.criterionNumber.replace(/\./g, "");

    if (!urlMatches || !anchorMatches) {
      // Correct the citation from the DB row (do not trust AI-fabricated URLs)
      validated.push({
        ...finding,
        officialSourceUrl: dbRow.official_source_url,
        sectionAnchor: dbRow.section_anchor,
        citationVerified: true,
        verificationNote: "Citation URL corrected to match verified knowledge base record",
      });
      continue;
    }

    validated.push({
      ...finding,
      citationVerified: true,
    });
  }

  return validated;
}

// ── Sanitize AI output against prompt injection ───────────────────────────────

const INJECTION_PATTERNS = [
  /ignore (previous|prior|above|all) instructions/i,
  /system prompt/i,
  /jailbreak/i,
  /DAN mode/i,
  /<script[\s>]/i,
  /javascript:/i,
];

export function sanitizeAiOutput(text: string): string {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return "[Content removed: potential prompt injection detected — manual review required]";
    }
  }
  return text;
}

// ── Neutral-phrasing helpers ──────────────────────────────────────────────────

export function neutraliseImpact(impact?: string): string {
  switch (impact) {
    case "critical":
    case "serious":
      return "Potential accessibility barrier";
    case "moderate":
      return "Automated check failed";
    case "minor":
      return "Manual verification required";
    default:
      return "Automated check failed";
  }
}

// ── Build verified citation link ──────────────────────────────────────────────

export function buildCitationUrl(
  criterionNumber: string,
  wcagVersion: WcagVersion,
  conformanceLevel: ConformanceLevel,
  sectionAnchor: string
): string {
  const base =
    wcagVersion === "2.2"
      ? "https://www.w3.org/TR/WCAG22/"
      : "https://www.w3.org/TR/WCAG21/";
  return `${base}${sectionAnchor}`;
}
