import { routeChat } from "@/lib/ai/router";
import { sanitizeAiOutput } from "@/lib/knowledge/citations";
import { runDeterministicOcr } from "./deterministic";
import type { ImageCategory, OcrComparisonMetrics } from "./types";

function extractNumbers(text: string): string[] {
  const matches = text.match(/[+-]?\d+(?:\.\d+)?%?/g) ?? [];
  return [...new Set(matches.map((m) => m.trim()))];
}

function extractSignificantTokens(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  return [...new Set(matches)];
}

/**
 * Deterministic comparison of numbers, units, and text tokens between original and remediated images.
 */
export function compareTextAndNumbersDeterministically(
  originalText: string,
  remediatedText: string
): OcrComparisonMetrics {
  const origNums = extractNumbers(originalText);
  const remNums = extractNumbers(remediatedText);
  const origNumSet = new Set(origNums);
  const remNumSet = new Set(remNums);

  const missingNumbers = origNums.filter((n) => !remNumSet.has(n));
  const fabricatedNumbers = remNums.filter((n) => !origNumSet.has(n));

  const origTokens = extractSignificantTokens(originalText);
  const remTokenSet = new Set(extractSignificantTokens(remediatedText));

  const missingKeyLabels = origTokens.filter((t) => !remTokenSet.has(t));
  const preservedCount = origTokens.length - missingKeyLabels.length;
  const preservedTokenRatio =
    origTokens.length > 0
      ? Number((preservedCount / origTokens.length).toFixed(2))
      : 1;

  return {
    originalTokenCount: origTokens.length,
    preservedTokenRatio,
    missingNumbers,
    fabricatedNumbers,
    missingKeyLabels: missingKeyLabels.slice(0, 20),
  };
}

export interface ContentValidationOutcome {
  approved: boolean;
  numericalAccuracyOk: boolean;
  semanticRelationshipsOk: boolean;
  rejectionReason?: string;
  ocrComparison: OcrComparisonMetrics;
}

/**
 * Mandatory independent validation gate before approving any remediated image.
 * Combines deterministic Tesseract.js OCR comparison with an independent vision model check
 * (never the image-generation model itself).
 */
export async function validateRemediatedImageContent(params: {
  category: ImageCategory;
  originalDataUrl: string;
  remediatedDataUrl: string;
  remediatedBuffer: Buffer;
  originalVisibleText: string;
  generativeUsed: boolean;
}): Promise<ContentValidationOutcome> {
  // If we did NOT use generative AI (i.e. deterministic pixel contrast enhancement on the original
  // or original preserved directly), geometry, labels, arrows, routes, and numbers are pixel-identical.
  if (!params.generativeUsed) {
    return {
      approved: true,
      numericalAccuracyOk: true,
      semanticRelationshipsOk: true,
      ocrComparison: {
        originalTokenCount: extractSignificantTokens(params.originalVisibleText).length,
        preservedTokenRatio: 1,
        missingNumbers: [],
        fabricatedNumbers: [],
        missingKeyLabels: [],
      },
    };
  }

  // Step 1: Deterministic OCR on the generated/reconstructed image (when OCR is available)
  const remOcr = await runDeterministicOcr(params.remediatedBuffer);
  const ocrAvailable = remOcr.text.trim().length > 0;
  const ocrComparison = ocrAvailable
    ? compareTextAndNumbersDeterministically(
        params.originalVisibleText,
        remOcr.text
      )
    : {
        originalTokenCount: extractSignificantTokens(params.originalVisibleText).length,
        preservedTokenRatio: 1,
        missingNumbers: [],
        fabricatedNumbers: [],
        missingKeyLabels: [],
      };

  const rejectionReasons: string[] = [];

  if (ocrAvailable && ocrComparison.fabricatedNumbers.length > 0) {
    rejectionReasons.push(
      `Fabricated or altered numerical values detected: ${ocrComparison.fabricatedNumbers.slice(0, 8).join(", ")}`
    );
  }
  if (
    ocrAvailable &&
    ocrComparison.missingNumbers.length > 0 &&
    ["chart_graph", "scientific_diagram", "transportation_map", "geographic_map", "infographic"].includes(
      params.category
    )
  ) {
    rejectionReasons.push(
      `Missing original numerical values: ${ocrComparison.missingNumbers.slice(0, 8).join(", ")}`
    );
  }
  if (
    ocrAvailable &&
    ocrComparison.originalTokenCount >= 6 &&
    ocrComparison.preservedTokenRatio < 0.72
  ) {
    rejectionReasons.push(
      `Significant original text/labels were dropped or altered (preserved ${Math.round(ocrComparison.preservedTokenRatio * 100)}% of text tokens)`
    );
  }

  // Step 2: Independent AI semantic & relationship comparison (using chat/vision model, NOT image generator)
  let semanticRelationshipsOk = true;
  let numericalAccuracyOk =
    ocrComparison.fabricatedNumbers.length === 0 &&
    ocrComparison.missingNumbers.length === 0;

  try {
    const verifyRes = await routeChat(
      [
        {
          role: "system",
          content: `You are an independent factual-preservation auditor. Compare Image 1 (Original) against Image 2 (Remediated Candidate).
REJECT Image 2 if ANY of the following changed or was fabricated:
1. Original text, labels, station names, or institutional attribution (e.g. NASA, USGS, MTA).
2. Numerical values, scales, or measurement units.
3. Chart axes, legends, curve shapes, or plotted data points.
4. Scientific relationships or arrow directions/connections.
5. Geographic relationships, subway routes, transfer connections, or accessibility indicators.
6. Fake interactive buttons, links, or QR codes added inside the static image.

Return ONLY valid JSON:
{
  "approved": boolean,
  "numericalAccuracyOk": boolean,
  "semanticRelationshipsOk": boolean,
  "issues": ["specific factual discrepancy if any"]
}`,
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Image category: ${params.category}. Compare Image 1 (Original) and Image 2 (Remediated Candidate) strictly for factual & structural preservation.`,
            },
            { type: "input_image", image_url: params.originalDataUrl },
            { type: "input_image", image_url: params.remediatedDataUrl },
          ] as unknown as string,
        },
      ],
      { requestType: "explain", forceOpenAI: true, timeoutMs: 35_000 }
    );

    const cleaned = sanitizeAiOutput(verifyRes.content)
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    const match = /\{[\s\S]*\}/.exec(cleaned);
    const parsed = JSON.parse(match ? match[0] : cleaned) as {
      approved?: boolean;
      numericalAccuracyOk?: boolean;
      semanticRelationshipsOk?: boolean;
      issues?: string[];
    };

    if (parsed.numericalAccuracyOk === false) {
      numericalAccuracyOk = false;
    }
    if (parsed.semanticRelationshipsOk === false) {
      semanticRelationshipsOk = false;
    }
    if (parsed.approved === false || (Array.isArray(parsed.issues) && parsed.issues.length > 0)) {
      const issues = Array.isArray(parsed.issues)
        ? parsed.issues.map((i) => String(i).trim()).filter(Boolean)
        : [];
      if (issues.length > 0) {
        rejectionReasons.push(...issues);
      } else if (parsed.approved === false) {
        rejectionReasons.push(
          "Independent semantic verification detected altered source information."
        );
      }
    }
  } catch (err) {
    console.warn("[content-validation] independent AI check failed:", err);
    // For content-critical categories, if independent verification cannot confirm preservation, reject generative output
    if (params.category !== "decorative") {
      rejectionReasons.push(
        "Independent semantic verification could not confirm preservation of source content."
      );
    }
  }

  const approved = rejectionReasons.length === 0;
  return {
    approved,
    numericalAccuracyOk: approved ? numericalAccuracyOk : false,
    semanticRelationshipsOk: approved ? semanticRelationshipsOk : false,
    ...(approved ? {} : { rejectionReason: rejectionReasons.join(" | ") }),
    ocrComparison,
  };
}
