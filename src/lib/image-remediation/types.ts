export type ImageCategory =
  | "photograph"
  | "decorative"
  | "low_contrast"
  | "text_heavy"
  | "chart_graph"
  | "scientific_diagram"
  | "geographic_map"
  | "transportation_map"
  | "infographic"
  | "other";

export type RemediationMethod =
  | "preserve_with_alt"
  | "optional_decorative_regen"
  | "deterministic_contrast"
  | "ocr_text_overlay"
  | "programmatic_chart"
  | "preserve_diagram_labels"
  | "preserve_map_structured"
  | "preserve_infographic_readability";

export type VerificationStatusValue =
  | "Passed"
  | "Failed"
  | "Pending Verification"
  | "Not Applicable"
  | "Human Review Required";

export interface ContrastMetrics {
  minContrastRatio: number;
  medianContrastRatio: number;
  backgroundHex: string;
  foregroundHex: string;
  passesNormalTextAA: boolean;
  passesLargeTextOrNonTextAA: boolean;
}

export interface OcrComparisonMetrics {
  originalTokenCount: number;
  preservedTokenRatio: number;
  missingNumbers: string[];
  fabricatedNumbers: string[];
  missingKeyLabels: string[];
}

export interface AxeValidationSummary {
  passed: boolean;
  violationCount: number;
  violations: string[];
}

export interface EvidenceBasedVerification {
  visualReadability: VerificationStatusValue;
  textContrast: VerificationStatusValue;
  nonTextContrast: VerificationStatusValue;
  altTextQuality: VerificationStatusValue;
  detailedDescriptionCompleteness: VerificationStatusValue;
  originalContentPreservation: VerificationStatusValue;
  numericalAccuracy: VerificationStatusValue;
  semanticRelationshipPreservation: VerificationStatusValue;
  humanReviewRequirements: VerificationStatusValue;
  overallApproved: boolean;
  remediationMethodUsed: RemediationMethod;
  generativeUsed: boolean;
  rejectedGeneratedImage: boolean;
  rejectionReason?: string;
  summary: string;
  contrastBefore?: ContrastMetrics;
  contrastAfter?: ContrastMetrics;
  ocrComparison?: OcrComparisonMetrics;
  axeValidation?: AxeValidationSummary;
}

export interface WcagCriterionAssessment {
  criterion: "1.1.1" | "1.3.1" | "1.4.1" | "1.4.3" | "1.4.5" | "1.4.11";
  title: string;
  level: "A" | "AA";
  status: VerificationStatusValue;
  evidence: string;
  officialSourceUrl?: string;
  sectionAnchor?: string;
}

export interface ChartSeriesPoint {
  x: string;
  y: number;
}

export interface VerifiedChartData {
  title: string;
  xAxisLabel: string;
  yAxisLabel: string;
  unit?: string;
  series: Array<{
    name: string;
    points: ChartSeriesPoint[];
  }>;
  dataVerifiedFromSource: boolean;
}

export interface RemediationCheckboxes {
  altTextAndDescription: boolean;
  extractVisibleText: boolean;
  highContrastVisual: boolean;
  preserveFactualContent: boolean;
  colorblindSafe: boolean;
}

export const DEFAULT_REMEDIATION_CHECKBOXES: RemediationCheckboxes = {
  altTextAndDescription: true,
  extractVisibleText: true,
  highContrastVisual: true,
  preserveFactualContent: true,
  colorblindSafe: true,
};

export interface RemediationRoutePlan {
  category: ImageCategory;
  method: RemediationMethod;
  allowGenerative: boolean;
  rationale: string;
}

export function selectRemediationRoute(
  category: ImageCategory,
  hasLowContrast: boolean
): RemediationRoutePlan {
  switch (category) {
    case "photograph":
      return {
        category,
        method: "preserve_with_alt",
        allowGenerative: true,
        rationale:
          "Photographs include alt text, detailed description, and optional high-contrast visual enhancement.",
      };
    case "decorative":
      return {
        category,
        method: "optional_decorative_regen",
        allowGenerative: true,
        rationale:
          "Decorative images use alt=\"\" (aria-hidden) with optional generative visual enhancement.",
      };
    case "low_contrast":
      return {
        category,
        method: "deterministic_contrast",
        allowGenerative: true,
        rationale:
          "Low-contrast images receive high-contrast accessible visual remediation verified with Color.js.",
      };
    case "text_heavy":
      return {
        category,
        method: "ocr_text_overlay",
        allowGenerative: true,
        rationale:
          "Images containing text use OCR extraction, editable text equivalents, and high-contrast visual remediation.",
      };
    case "chart_graph":
      return {
        category,
        method: "programmatic_chart",
        allowGenerative: true,
        rationale:
          "Charts and graphs use verified data extraction, accessible visual remediation, and independent numerical verification.",
      };
    case "scientific_diagram":
      return {
        category,
        method: "preserve_diagram_labels",
        allowGenerative: true,
        rationale:
          "Scientific diagrams receive high-contrast accessible visual remediation with arrow/relationship verification.",
      };
    case "geographic_map":
      return {
        category,
        method: "preserve_map_structured",
        allowGenerative: true,
        rationale:
          "Geographic maps receive high-contrast accessible visual remediation paired with structured spatial descriptions.",
      };
    case "transportation_map":
      return {
        category,
        method: "preserve_map_structured",
        allowGenerative: true,
        rationale:
          "Transportation maps receive high-contrast accessible visual remediation with station, route, and accessibility verification.",
      };
    case "infographic":
      return {
        category,
        method: "preserve_infographic_readability",
        allowGenerative: true,
        rationale:
          "Infographics receive high-contrast accessible visual remediation preserving factual text, numbers, and attribution.",
      };
    default:
      return hasLowContrast
        ? {
            category: "low_contrast",
            method: "deterministic_contrast",
            allowGenerative: true,
            rationale:
              "Informative image with measured low contrast receives high-contrast visual remediation and accessible text equivalents.",
          }
        : {
            category: "other",
            method: "preserve_with_alt",
            allowGenerative: true,
            rationale:
              "Accessible visual remediation paired with alt text, detailed description, and extracted text.",
          };
  }
}
