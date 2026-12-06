import { getCriterionByNumber } from "@/lib/knowledge/retrieval";
import type {
  AxeValidationSummary,
  ContrastMetrics,
  EvidenceBasedVerification,
  ImageCategory,
  RemediationMethod,
  VerificationStatusValue,
  WcagCriterionAssessment,
} from "./types";
import type { ContentValidationOutcome } from "./validation";

const AA_CRITERIA: Array<{
  criterion: WcagCriterionAssessment["criterion"];
  title: string;
  level: "A" | "AA";
}> = [
  { criterion: "1.1.1", title: "Non-text Content", level: "A" },
  { criterion: "1.3.1", title: "Info and Relationships", level: "A" },
  { criterion: "1.4.1", title: "Use of Color", level: "A" },
  { criterion: "1.4.3", title: "Contrast (Minimum)", level: "AA" },
  { criterion: "1.4.5", title: "Images of Text", level: "AA" },
  { criterion: "1.4.11", title: "Non-text Contrast", level: "AA" },
];

export async function fetchWcag22ImageKnowledgeBase(): Promise<
  Map<
    string,
    {
      title: string;
      plain_language: string;
      official_source_url: string;
      section_anchor: string;
    }
  >
> {
  const map = new Map<
    string,
    {
      title: string;
      plain_language: string;
      official_source_url: string;
      section_anchor: string;
    }
  >();

  await Promise.all(
    AA_CRITERIA.map(async ({ criterion }) => {
      try {
        const row = await getCriterionByNumber(criterion, "2.2");
        if (row) {
          map.set(criterion, {
            title: row.title,
            plain_language: row.plain_language,
            official_source_url: row.official_source_url,
            section_anchor: row.section_anchor,
          });
        }
      } catch {
        // Fallback to built-in official WCAG 2.2 AA titles if DB unreachable
      }
    })
  );

  return map;
}

export async function assessWcag22AAImageCompliance(params: {
  category: ImageCategory;
  isDecorative: boolean;
  altText: string;
  longDescription: string;
  extractedVisibleText: string;
  structuredRows: string[][];
  hasArrowsWithShapeOrDirection: boolean;
  usesColorAloneForMeaning: boolean;
  contrastMetrics: ContrastMetrics;
  contentPreservationPassed?: boolean;
}): Promise<WcagCriterionAssessment[]> {
  const kb = await fetchWcag22ImageKnowledgeBase();

  const getKbMeta = (num: WcagCriterionAssessment["criterion"], fallbackTitle: string) => {
    const row = kb.get(num);
    return {
      title: row?.title ?? fallbackTitle,
      officialSourceUrl: row?.official_source_url,
      sectionAnchor: row?.section_anchor,
    };
  };

  const hasAlt = params.isDecorative || params.altText.trim().length > 0;
  const isComplex = [
    "chart_graph",
    "scientific_diagram",
    "geographic_map",
    "transportation_map",
    "infographic",
  ].includes(params.category);
  const hasLongDesc = params.longDescription.trim().length >= 30;
  const hasExtractedText = params.extractedVisibleText.trim().length > 0;

  const assessments: WcagCriterionAssessment[] = [];

  // 1.1.1 Non-text Content (Level A)
  const m111 = getKbMeta("1.1.1", "Non-text Content");
  assessments.push({
    criterion: "1.1.1",
    level: "A",
    title: m111.title,
    status: params.isDecorative
      ? "Passed"
      : hasAlt && (!isComplex || hasLongDesc)
        ? "Passed"
        : "Needs Review" as unknown as VerificationStatusValue,
    evidence: params.isDecorative
      ? 'Marked as decorative (alt="" and aria-hidden="true").'
      : hasAlt
        ? `Concise alt text (${params.altText.trim().length} chars)${isComplex ? (hasLongDesc ? " paired with detailed description." : " — complex image needs detailed description.") : "."}`
        : "Missing alternative text.",
    officialSourceUrl: m111.officialSourceUrl,
    sectionAnchor: m111.sectionAnchor,
  });

  // Fix status to allowed enum values
  if (assessments[0].status !== "Passed") {
    assessments[0].status = hasAlt ? "Human Review Required" : "Failed";
  }

  // 1.3.1 Info and Relationships (Level A)
  const m131 = getKbMeta("1.3.1", "Info and Relationships");
  const preservationFailed = params.contentPreservationPassed === false;
  assessments.push({
    criterion: "1.3.1",
    level: "A",
    title: m131.title,
    status: params.isDecorative
      ? "Not Applicable"
      : preservationFailed
        ? "Failed"
        : params.structuredRows.length > 0 || hasLongDesc
          ? "Passed"
          : "Human Review Required",
    evidence: params.isDecorative
      ? "Decorative image conveys no structural relationships."
      : preservationFailed
        ? "Generated visual failed content/relationship preservation check against original image; cannot be marked compliant."
        : params.structuredRows.length > 0
          ? `Structured into semantic HTML table (${params.structuredRows.length} rows) and descriptive text.`
          : hasLongDesc
            ? "Relationships and layout hierarchy described in semantic HTML."
            : "Complex relationships may require structured table or hierarchical description.",
    officialSourceUrl: m131.officialSourceUrl,
    sectionAnchor: m131.sectionAnchor,
  });

  // 1.4.1 Use of Color (Level A) — Do NOT flag colored arrows when shape/direction independently convey meaning
  const m141 = getKbMeta("1.4.1", "Use of Color");
  const colorAloneFail =
    !params.isDecorative &&
    params.usesColorAloneForMeaning &&
    !params.hasArrowsWithShapeOrDirection;
  assessments.push({
    criterion: "1.4.1",
    level: "A",
    title: m141.title,
    status: params.isDecorative
      ? "Not Applicable"
      : colorAloneFail
        ? "Failed"
        : "Passed",
    evidence: params.isDecorative
      ? "Decorative image."
      : params.hasArrowsWithShapeOrDirection && !colorAloneFail
        ? "Directional arrows and labels independently convey meaning alongside color (not a 1.4.1 violation)."
        : colorAloneFail
          ? "Color is used without redundant labels, patterns, or shape cues in part of the visual; text equivalents compensate."
          : "Meaning is conveyed through text labels, shapes, or spatial structure in addition to color.",
    officialSourceUrl: m141.officialSourceUrl,
    sectionAnchor: m141.sectionAnchor,
  });

  // 1.4.3 Contrast (Minimum) (Level AA) — Normal text >= 4.5:1, Large text >= 3:1 (NOT 1.4.6 AAA)
  const m143 = getKbMeta("1.4.3", "Contrast (Minimum)");
  assessments.push({
    criterion: "1.4.3",
    level: "AA",
    title: m143.title,
    status:
      params.category === "photograph" || params.isDecorative
        ? "Not Applicable"
        : params.contrastMetrics.passesNormalTextAA
          ? "Passed"
          : "Failed",
    evidence:
      params.category === "photograph" || params.isDecorative
        ? "Photographs and decorative images are exempt from 1.4.3 text contrast thresholds."
        : `Measured median contrast ${params.contrastMetrics.medianContrastRatio}:1 (${params.contrastMetrics.foregroundHex} on ${params.contrastMetrics.backgroundHex}); WCAG 2.2 AA requires >= 4.5:1 for normal text (>= 3:1 large text).`,
    officialSourceUrl: m143.officialSourceUrl,
    sectionAnchor: m143.sectionAnchor,
  });

  // 1.4.5 Images of Text (Level AA)
  const m145 = getKbMeta("1.4.5", "Images of Text");
  const isPurePhotoOrDecorative =
    params.category === "photograph" || params.isDecorative;
  assessments.push({
    criterion: "1.4.5",
    level: "AA",
    title: m145.title,
    status: isPurePhotoOrDecorative
      ? "Not Applicable"
      : hasExtractedText
        ? "Passed"
        : "Human Review Required",
    evidence: isPurePhotoOrDecorative
      ? "No essential text locked in pixels."
      : hasExtractedText
        ? "Visible text extracted into selectable, editable HTML text equivalents."
        : "Verify whether any text inside the image requires selectable HTML transcription.",
    officialSourceUrl: m145.officialSourceUrl,
    sectionAnchor: m145.sectionAnchor,
  });

  // 1.4.11 Non-text Contrast (Level AA) — >= 3:1 for meaningful graphical elements
  const m1411 = getKbMeta("1.4.11", "Non-text Contrast");
  assessments.push({
    criterion: "1.4.11",
    level: "AA",
    title: m1411.title,
    status:
      params.category === "photograph" || params.isDecorative
        ? "Not Applicable"
        : params.contrastMetrics.passesLargeTextOrNonTextAA
          ? "Passed"
          : "Failed",
    evidence:
      params.category === "photograph" || params.isDecorative
        ? "Photographs and decorative visuals are exempt from 1.4.11 graphical contrast."
        : `Measured non-text/graphical contrast ${params.contrastMetrics.medianContrastRatio}:1 (WCAG 2.2 AA requires >= 3.0:1 for meaningful graphical elements).`,
    officialSourceUrl: m1411.officialSourceUrl,
    sectionAnchor: m1411.sectionAnchor,
  });

  return assessments;
}

/**
 * Build evidence-based verification statuses across all 9 required dimensions.
 * Never claims unconditional compliance from AI inspection alone.
 */
export function buildEvidenceBasedVerification(params: {
  category: ImageCategory;
  remediationMethod: RemediationMethod;
  generativeUsed: boolean;
  rejectedGeneratedImage: boolean;
  rejectionReason?: string;
  isDecorative: boolean;
  altText: string;
  longDescription: string;
  hasUncertainties: boolean;
  contrastBefore: ContrastMetrics;
  contrastAfter: ContrastMetrics;
  validation: ContentValidationOutcome;
  axeValidation?: AxeValidationSummary;
  humanVerified: boolean;
}): EvidenceBasedVerification {
  const activeContrast = params.contrastAfter;
  const isExemptContrast =
    params.category === "photograph" || params.isDecorative;

  const textContrast: VerificationStatusValue = isExemptContrast
    ? "Not Applicable"
    : activeContrast.passesNormalTextAA
      ? "Passed"
      : "Failed";

  const nonTextContrast: VerificationStatusValue = isExemptContrast
    ? "Not Applicable"
    : activeContrast.passesLargeTextOrNonTextAA
      ? "Passed"
      : "Failed";

  const visualReadability: VerificationStatusValue =
    params.rejectedGeneratedImage || !params.validation.approved
      ? "Failed"
      : isExemptContrast
        ? "Passed"
        : activeContrast.passesLargeTextOrNonTextAA
          ? "Passed"
          : "Human Review Required";

  const altTextQuality: VerificationStatusValue = params.isDecorative
    ? "Not Applicable"
    : params.altText.trim().length > 0 && params.altText.trim().length <= 140
      ? "Passed"
      : "Failed";

  const isComplex = [
    "chart_graph",
    "scientific_diagram",
    "geographic_map",
    "transportation_map",
    "infographic",
  ].includes(params.category);

  const detailedDescriptionCompleteness: VerificationStatusValue =
    params.isDecorative
      ? "Not Applicable"
      : !isComplex
        ? params.longDescription.trim().length > 0
          ? "Passed"
          : "Not Applicable"
        : params.longDescription.trim().length >= 60
          ? params.hasUncertainties
            ? "Human Review Required"
            : "Passed"
          : "Failed";

  const originalContentPreservation: VerificationStatusValue =
    params.rejectedGeneratedImage
      ? "Failed"
      : params.validation.approved
        ? "Passed"
        : "Failed";

  const hasNumbers =
    params.validation.ocrComparison.missingNumbers.length > 0 ||
    params.validation.ocrComparison.fabricatedNumbers.length > 0 ||
    ["chart_graph", "scientific_diagram", "transportation_map", "infographic"].includes(
      params.category
    );

  const numericalAccuracy: VerificationStatusValue = !hasNumbers
    ? "Not Applicable"
    : params.validation.numericalAccuracyOk
      ? "Passed"
      : "Failed";

  const semanticRelationshipPreservation: VerificationStatusValue =
    params.isDecorative || params.category === "photograph"
      ? "Not Applicable"
      : params.validation.semanticRelationshipsOk
        ? "Passed"
        : "Failed";

  const needsHuman =
    !params.humanVerified &&
    (isComplex ||
      params.hasUncertainties ||
      params.rejectedGeneratedImage ||
      !params.validation.approved ||
      textContrast === "Failed" ||
      nonTextContrast === "Failed");

  const humanReviewRequirements: VerificationStatusValue =
    !params.validation.approved || params.rejectedGeneratedImage
      ? "Human Review Required"
      : params.humanVerified
        ? "Passed"
        : needsHuman
          ? "Human Review Required"
          : "Passed";

  const overallApproved =
    !params.rejectedGeneratedImage &&
    params.validation.approved &&
    originalContentPreservation === "Passed" &&
    numericalAccuracy !== "Failed" &&
    semanticRelationshipPreservation !== "Failed";

  const summary = !params.validation.approved
    ? `Verification failed (${params.rejectionReason ?? "content discrepancy detected"}). Generated visual is displayed for inspection with Human Review Required and is NOT marked WCAG compliant.`
    : `Remediated using "${params.remediationMethod}". Measured contrast: ${activeContrast.medianContrastRatio}:1 (${activeContrast.foregroundHex} on ${activeContrast.backgroundHex}). ${needsHuman ? "Human review recommended for complex/uncertain details." : "All automated preservation and contrast checks passed."}`;

  return {
    visualReadability,
    textContrast,
    nonTextContrast,
    altTextQuality,
    detailedDescriptionCompleteness,
    originalContentPreservation,
    numericalAccuracy,
    semanticRelationshipPreservation,
    humanReviewRequirements,
    overallApproved,
    remediationMethodUsed: params.remediationMethod,
    generativeUsed: params.generativeUsed,
    rejectedGeneratedImage: params.rejectedGeneratedImage,
    ...(params.rejectionReason ? { rejectionReason: params.rejectionReason } : {}),
    summary,
    contrastBefore: params.contrastBefore,
    contrastAfter: params.contrastAfter,
    ocrComparison: params.validation.ocrComparison,
    axeValidation: params.axeValidation,
  };
}
