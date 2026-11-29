/**
 * Knowledge Retrieval
 *
 * Priority order for WCAG lookups:
 *  1. Exact criterion_number match (e.g. "1.1.1") filtered by version + level
 *  2. PostgreSQL ts_rank full-text search, filtered by version + level
 *  3. Rule-mapping table lookup by axe rule ID
 *
 * All queries run against service-role client so RLS is bypassed.
 * Only verified=true rows are returned to callers.
 */

import { createAdminClient } from "@/lib/supabase/server";
import type { WcagVersion, ConformanceLevel } from "@/types/database";

export interface WcagCriterionResult {
  id: string;
  criterion_number: string;
  wcag_version: WcagVersion;
  conformance_level: ConformanceLevel;
  title: string;
  plain_language: string;
  official_source_url: string;
  section_anchor: string;
}

export interface RuleMappingResult {
  axe_rule_id: string;
  wcag_criterion: string | null;
  wcag_version: WcagVersion | null;
  plain_english: string;
  remediation_hint: string;
  technique_ids: string[];
  criterion?: WcagCriterionResult;
}

/**
 * Look up a WCAG criterion by its number, version, and level.
 * Returns the first verified row or null.
 */
export async function getCriterionByNumber(
  criterionNumber: string,
  wcagVersion: WcagVersion
): Promise<WcagCriterionResult | null> {
  const db = createAdminClient();
  const { data } = await db
    .from("wcag_criteria")
    .select(
      "id, criterion_number, wcag_version, conformance_level, title, plain_language, official_source_url, section_anchor"
    )
    .eq("criterion_number", criterionNumber)
    .eq("wcag_version", wcagVersion)
    .eq("verified", true)
    .limit(1)
    .maybeSingle();

  return data ?? null;
}

/**
 * Full-text search for WCAG criteria, filtered by version and conformance level.
 * Returns up to `limit` verified rows ranked by relevance.
 */
export async function searchCriteria(
  query: string,
  wcagVersion: WcagVersion,
  maxLevel: ConformanceLevel,
  limit = 5
): Promise<WcagCriterionResult[]> {
  const db = createAdminClient();
  const levels = levelsUpTo(maxLevel);

  const { data } = await db
    .from("wcag_criteria")
    .select(
      "id, criterion_number, wcag_version, conformance_level, title, plain_language, official_source_url, section_anchor"
    )
    .eq("wcag_version", wcagVersion)
    .in("conformance_level", levels)
    .eq("verified", true)
    .textSearch(
      "title",
      query
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.replace(/[^a-zA-Z0-9]/g, ""))
        .filter(Boolean)
        .join(" & "),
      { type: "plain" }
    )
    .limit(limit);

  return data ?? [];
}

/**
 * Retrieve the rule mapping for a given axe-core rule ID,
 * and optionally enrich it with the matching WCAG criterion row.
 */
export async function getRuleMappingForAxeRule(
  axeRuleId: string,
  wcagVersion: WcagVersion
): Promise<RuleMappingResult | null> {
  const db = createAdminClient();

  const { data: mapping } = await db
    .from("accessibility_rule_mappings")
    .select("axe_rule_id, wcag_criterion, wcag_version, plain_english, remediation_hint, technique_ids")
    .eq("axe_rule_id", axeRuleId)
    .maybeSingle();

  if (!mapping) return null;

  let criterion: WcagCriterionResult | undefined;
  if (mapping.wcag_criterion) {
    const c = await getCriterionByNumber(mapping.wcag_criterion, wcagVersion);
    if (c) criterion = c;
  }

  return {
    axe_rule_id: mapping.axe_rule_id,
    wcag_criterion: mapping.wcag_criterion,
    wcag_version: mapping.wcag_version as WcagVersion | null,
    plain_english: mapping.plain_english,
    remediation_hint: mapping.remediation_hint,
    technique_ids: mapping.technique_ids ?? [],
    criterion,
  };
}

/**
 * Bulk-fetch rule mappings for a list of axe rule IDs.
 * Returns a map of axeRuleId → RuleMappingResult.
 */
export async function getRuleMappingsBulk(
  axeRuleIds: string[],
  wcagVersion: WcagVersion
): Promise<Map<string, RuleMappingResult>> {
  if (axeRuleIds.length === 0) return new Map();

  const db = createAdminClient();
  const { data: mappings } = await db
    .from("accessibility_rule_mappings")
    .select("axe_rule_id, wcag_criterion, wcag_version, plain_english, remediation_hint, technique_ids")
    .in("axe_rule_id", axeRuleIds);

  if (!mappings || mappings.length === 0) return new Map();

  // Collect unique criterion numbers to fetch in one query
  const criterionNumbers = [
    ...new Set(
      mappings
        .map((m) => m.wcag_criterion)
        .filter((c): c is string => c !== null)
    ),
  ];

  const criteriaMap = new Map<string, WcagCriterionResult>();
  if (criterionNumbers.length > 0) {
    const { data: criteria } = await db
      .from("wcag_criteria")
      .select(
        "id, criterion_number, wcag_version, conformance_level, title, plain_language, official_source_url, section_anchor"
      )
      .in("criterion_number", criterionNumbers)
      .eq("wcag_version", wcagVersion)
      .eq("verified", true);

    for (const c of criteria ?? []) {
      criteriaMap.set(c.criterion_number, c as WcagCriterionResult);
    }
  }

  const result = new Map<string, RuleMappingResult>();
  for (const m of mappings) {
    result.set(m.axe_rule_id, {
      axe_rule_id: m.axe_rule_id,
      wcag_criterion: m.wcag_criterion,
      wcag_version: m.wcag_version as WcagVersion | null,
      plain_english: m.plain_english,
      remediation_hint: m.remediation_hint,
      technique_ids: m.technique_ids ?? [],
      criterion: m.wcag_criterion ? criteriaMap.get(m.wcag_criterion) : undefined,
    });
  }

  return result;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function levelsUpTo(maxLevel: ConformanceLevel): ConformanceLevel[] {
  const order: ConformanceLevel[] = ["A", "AA", "AAA"];
  const idx = order.indexOf(maxLevel);
  return order.slice(0, idx + 1);
}
